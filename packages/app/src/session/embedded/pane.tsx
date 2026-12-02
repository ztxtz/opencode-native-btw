import { createData } from "@opencode/client/solid"
import type { BuiltinSessionPaneProps } from "@opencode/plugin/gui/builtin"
import { DataProvider } from "@opencode/session-ui/context"
import { SessionTimeline } from "@opencode/session-ui/timeline"
import { Button } from "@opencode/ui/button"
import { Loader } from "@opencode/ui/loader"
import { base64Encode } from "@opencode/util/encode"
import {
  createEffect,
  createMemo,
  createSignal,
  Match,
  on,
  onCleanup,
  Show,
  Switch,
  untrack,
} from "solid-js"
import { Composer } from "@/composer/composer"
import type { ActiveComposerAdapter } from "@/composer/adapter"
import { CommentsProvider } from "@/composer/comments"
import { readPromptPresentation } from "@/composer/comment-note"
import { createComposerModel } from "@/composer/model"
import { createComposerControls } from "@/composer/selection"
import { createComposerState } from "@/composer/state"
import { setCursorPosition } from "@/composer/editor/dom"
import { LocalProvider, useLocal } from "@/providers/models/selection"
import { useProviders } from "@/providers/catalog/providers"
import { useLanguage } from "@/runtime/i18n/language"
import { usePlatform } from "@/runtime/platform/platform"
import { useServerSDK } from "@/runtime/server/client"
import { ServerDataProvider, useData, useServer } from "@/runtime/server/current"
import { createDesktopData } from "@/runtime/server/data"
import { useSettings } from "@/settings/model"
import { showToast } from "@/shell/notifications/toast"
import { useWorkspaceLocation } from "@/workspaces/location"
import { createSessionMessageHandoffs } from "../handoff"
import { SessionQueuePanel } from "../composer/queue-panel"
import { createSessionQueue } from "../composer/queue"
import { SessionComposerRegion } from "../composer/session-composer-region"
import { createSessionRequestModel } from "../requests/model"
import { syncPromptModel } from "../session-model-helpers"
import { embeddedHistory, embeddedHistoryBoundary } from "./history"
import { transitionEmbeddedSession, type EmbeddedSessionState } from "./machine"
import { syncEmbeddedSession } from "./sync"
import { createSessionAttachmentOpener } from "../open-attachment"
import { admitEmbeddedInitial } from "./admission"

export default function EmbeddedSessionPane(props: BuiltinSessionPaneProps) {
  // Session identity is an ownership boundary: no request, queue edit or DOM ref survives a retarget.
  return (
    <Show when={props.sessionID} keyed>
      {(sessionID) => <SessionCache {...props} sessionID={sessionID} />}
    </Show>
  )
}

function SessionCache(props: BuiltinSessionPaneProps) {
  const sdk = useServerSDK()
  const shared = useData()
  const server = useServer()
  const location = useWorkspaceLocation()

  // Unlike routed sessions, this cache is never a candidate for the shell tab retention eviction.
  const source = createData({
    api: () => sdk.api,
    directory: location().directory,
    connection: sdk.connection,
    event: {
      on: sdk.event.on,
      listen: (handler) => sdk.event.listen((event) => handler({ name: event.type, details: event })),
    },
    omitToolFileData: true,
  })

  const data = createDesktopData({
    data: { ...source, location: shared.location, project: shared.project },
    remove: (sessionID) => sdk.api.session.remove({ sessionID }),
  })

  onCleanup(server.ctx.autoApprove.observe(data))

  return (
    <ServerDataProvider value={data}>
      <LocalProvider sessionID={props.sessionID}>
        <CommentsProvider sessionID={props.sessionID}>
          <SessionPaneContent {...props} />
        </CommentsProvider>
      </LocalProvider>
    </ServerDataProvider>
  )
}

function SessionPaneContent(props: BuiltinSessionPaneProps) {
  const data = useData()
  const sdk = useServerSDK()
  const location = useWorkspaceLocation()
  const settings = useSettings()
  const language = useLanguage()
  const platform = usePlatform()
  const local = useLocal()
  const providers = useProviders(() => location().directory)
  const [lifecycle, setLifecycle] = createSignal<EmbeddedSessionState>({ status: "loading", attempt: 1 })
  const [root, setRoot] = createSignal<HTMLDivElement>()
  const [viewport, setViewport] = createSignal<HTMLDivElement>()
  const [body, setBody] = createSignal<HTMLDivElement>()
  const [editor, setEditor] = createSignal<HTMLDivElement>()
  const [following, setFollowing] = createSignal(true)
  const requests = createSessionRequestModel({ sessionID: () => props.sessionID })

  const draft = createComposerState(
    sdk.scope,
    { dir: base64Encode(location().directory), id: props.sessionID },
  )

  const controls = createComposerControls({ sessionID: () => props.sessionID })
  const handoffs = createSessionMessageHandoffs({ sdk, data })
  const openAttachment = createSessionAttachmentOpener({ media: sdk.media, revealPath: platform.revealPath })

  const working = () => data.session.status(props.sessionID) === "running"

  const focus = (cursor: number) => {
    const target = editor()

    if (!target || !props.visible) return

    target.focus({ preventScroll: true })
    setCursorPosition(target, cursor)
  }

  const background = () => requests.background.steer(props.sessionID)

  const queue = createSessionQueue({
    sessionID: props.sessionID,
    draft,
    working,
    behavior: settings.general.followUpBehavior,
    restoreFocus: focus,
    background,
  })

  const adapter: ActiveComposerAdapter = {
    kind: "active-session",
    state: draft.capture(),
    ready: () => draft.ready() && lifecycle().status === "ready",
    controls,
    working,
    submitted: () => setFollowing(true),
    setEditor,
    session: () => ({
      id: props.sessionID,
      directory: location().directory,
      handoff: handoffs.forSession(props.sessionID),
      api: sdk.api.session,
      file: sdk.api.file,
      data,
      current: () => data.session.get(props.sessionID),
      admitted: (id) => data.session.input.has(props.sessionID, id) || !!data.session.message.get(props.sessionID, id),
      background,
    }),
    // This pane's Stop never interrupts the routed session or takes its prompt back.
    interrupt: () => sdk.api.session.interrupt({ sessionID: props.sessionID, resume: true }).then(() => undefined),
  }

  const composer = createComposerModel(adapter, {
    queue,
    embedded: { root, excludeSlashCommands: props.excludeSlashCommands },
  })

  createEffect(() => {
    if (!draft.ready() || !local.session.ready()) return

    syncPromptModel(local, draft)
  })

  createEffect(
    on(
      () => {
        const state = lifecycle()

        return state.status === "loading" ? state.attempt : undefined
      },
      (attempt) => {
        if (attempt === undefined) return

        const controller = new AbortController()

        const timer = setTimeout(() => {
          controller.abort()
          setLifecycle((state) =>
            transitionEmbeddedSession(state, {
              type: "failed",
              attempt,
              message: language.t("common.requestFailed"),
            }),
          )
        }, 30_000)

        onCleanup(() => {
          clearTimeout(timer)
          controller.abort()
        })

        const load = async () => {
          await syncEmbeddedSession({ data, sdk, sessionID: props.sessionID, signal: controller.signal })

          return admitEmbeddedInitial({
            sessionID: props.sessionID,
            startTime: props.startTime,
            initialPrompt: props.initialPrompt,
            initialContext: props.initialContext,
            api: sdk.api,
            data,
            signal: controller.signal,
          })
        }

        void load().then(
          (created) => {
            if (controller.signal.aborted) return

            clearTimeout(timer)

            const initialID = props.initialPrompt?.id ?? props.initialContext?.id

            if (created !== undefined && initialID)
              props.onInitialPrompt?.({ id: initialID, created })

            setLifecycle((state) => transitionEmbeddedSession(state, { type: "loaded", attempt, created }))
          },
          (error) => {
            if (controller.signal.aborted) return

            clearTimeout(timer)
            setLifecycle((state) =>
              transitionEmbeddedSession(state, {
                type: "failed",
                attempt,
                message: error instanceof Error ? error.message : language.t("common.requestFailed"),
              }),
            )
          },
        )
      },
    ),
  )
  onCleanup(() => setLifecycle((state) => transitionEmbeddedSession(state, { type: "disposed" })))

  // Reconnect and reveal refresh only this pane's private records, never replacing the main transcript.
  createEffect(
    on(
      () => props.visible && sdk.connection.status() === "connected",
      (connected) => {
        if (!connected) return

        const controller = new AbortController()

        onCleanup(() => controller.abort())
        void syncEmbeddedSession({ data, sdk, sessionID: props.sessionID, signal: controller.signal }).catch(() => undefined)
      },
      { defer: true },
    ),
  )

  const boundary = () => {
    const state = lifecycle()

    return {
      firstMessageID: props.firstMessageID ?? props.initialPrompt?.id,
      startTime: props.startTime ?? (state.status === "ready" ? state.created : undefined),
      contextID: props.initialContext?.id,
    }
  }

  const messages = createMemo(() => embeddedHistory(data.session.message.list(props.sessionID), boundary()))

  const more = createMemo(
    () =>
      data.session.message.more(props.sessionID) &&
      !embeddedHistoryBoundary(data.session.message.list(props.sessionID), boundary()),
  )

  const document = createMemo(() => {
    const handoff = handoffs.get(props.sessionID)
    const current = messages()

    return {
      sessionID: props.sessionID,
      messages:
        handoff && !current.some((message) => message.id === handoff.message.id)
          ? [...current, handoff.message]
          : current,
      status: working() ? ({ type: "busy" } as const) : ({ type: "idle" } as const),
      diffs: [],
    }
  })

  const presentation = createMemo(() =>
    Object.fromEntries(
      messages().flatMap((message) =>
        message.type === "user" ? [[message.id, readPromptPresentation(message.metadata)]] : [],
      ),
    ),
  )

  const failure = createMemo(() => {
    const state = lifecycle()

    return state.status === "failed" ? state.message : undefined
  })

  // Resize-driven following never moves a reader who scrolled back, or a hidden pane's focused element.
  createEffect(() => {
    const scroller = viewport()
    const content = body()

    if (!scroller || !content) return

    const observer = new ResizeObserver(() => {
      if (props.visible && untrack(following)) scroller.scrollTop = scroller.scrollHeight
    })

    observer.observe(scroller)
    observer.observe(content)
    onCleanup(() => observer.disconnect())
  })

  const loadMore = () => {
    if (!more()) return

    void data.session.message.loadMore(props.sessionID).catch((error) =>
      showToast({
        title: language.t("common.requestFailed"),
        description: error instanceof Error ? error.message : language.t("common.requestFailed"),
      }),
    )
  }

  return (
    <DataProvider
      directory={location().directory}
      sessionID={props.sessionID}
      agents={settings.visibility.customAgents()}
      flags={data.location.flags.list({ directory: location().directory })}
      data={{
        session: data.session.list(),
        session_status: { [props.sessionID]: document().status },
        session_diff: {},
        provider: {
          all: providers.all(),
          default: providers.default(),
          connected: providers.connected().map((provider) => provider.id),
        },
      }}
      shellRunning={(id) => !!data.shell.get(id)}
      shellOutput={(input) => sdk.api.shell.output(input)}
      readMedia={(uri, mime, signal) => sdk.media.load(uri, mime, signal)}
      peekMedia={(uri, mime) => sdk.media.peek(uri, mime)}
      toolFile={{
        peek: (input) => sdk.toolFiles.peek(input.callID, input.index),
        read: (input, signal) => {
          const message = data.session.message
            .list(input.sessionID)
            .findLast(
              (message) =>
                message.type === "assistant" &&
                message.content.some((part) => part.type === "tool" && part.id === input.callID),
            )

          return message ? sdk.toolFiles.load({ ...input, messageID: message.id }, signal) : Promise.resolve(undefined)
        },
      }}
    >
      <div
        ref={setRoot}
        class="flex h-full min-h-0 flex-col"
        data-component="embedded-session-pane"
        data-focus-scope
        data-prevent-autofocus
      >
        <div
          ref={setViewport}
          class="min-h-0 flex-1 overflow-y-auto"
          data-scrollable
          onScroll={(event) => {
            const target = event.currentTarget
            setFollowing(target.scrollHeight - target.scrollTop - target.clientHeight < 64)
          }}
        >
          <div ref={setBody} class="min-w-0 px-4 py-6">
            {props.prefix}
            <Show when={more()}>
              <Button
                size="small"
                variant="ghost"
                disabled={data.session.message.loading(props.sessionID)}
                onClick={loadMore}
              >
                {language.t("common.loadMore")}
              </Button>
            </Show>
            <SessionTimeline
              document={document()}
              presentation={presentation()}
              actions={{ openAttachment }}
              timelineDetail={settings.general.timelineDetail()}
              shellToolDefaultOpen={settings.general.timelineDetail().shell.details === "expanded"}
              editToolDefaultOpen={settings.general.timelineDetail().edit.details === "expanded"}
              reasoningMode={
                settings.general.timelineDetail().thinking.placement === "hidden"
                  ? "hidden"
                  : settings.general.timelineDetail().thinking.details === "expanded"
                    ? "full"
                    : "compact"
              }
            />
            <Switch>
              <Match when={lifecycle().status === "loading"}>
                <div class="flex justify-center py-4" role="status"><Loader /></div>
              </Match>
              <Match when={failure()}>
                {(message) => (
                  <div class="flex flex-col items-start gap-2 py-4" role="alert">
                    <span class="text-13-regular text-text-weak">{message()}</span>
                    <Button
                      size="small"
                      variant="outline"
                      onClick={() => setLifecycle((state) => transitionEmbeddedSession(state, { type: "retry" }))}
                    >
                      {language.t("common.retry")}
                    </Button>
                  </div>
                )}
              </Match>
            </Switch>
          </div>
        </div>
        <Show when={props.visible}>
          <SessionComposerRegion
            controller={{
              state: requests,
              centered: () => false,
              child: () => false,
              showComposer: () => !requests.blocked(),
              onResponseSubmit: () => setFollowing(true),
              setDockRef: () => undefined,
            }}
            subagent={null}
            above={<SessionQueuePanel queue={queue} hidden={requests.blocked()} />}
            composer={
              <div class="@container">
                <Composer
                  model={composer}
                  borderUnderlay
                  readOnly={queue.undoing() || lifecycle().status !== "ready"}
                  suggestionBoundary={root}
                />
              </div>
            }
          />
        </Show>
      </div>
    </DataProvider>
  )
}
