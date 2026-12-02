import { createMemo, createSignal, For, Match, onCleanup, Show, Switch } from "solid-js"
import { Button } from "@opencode/ui/button"
import { useI18n } from "@opencode/ui/context/i18n"
import { Icon } from "@opencode/ui/icon"
import { IconButton } from "@opencode/ui/icon-button"
import { TextShimmer } from "@opencode/ui/text-shimmer"
import { TextField } from "@opencode/ui/text-field"
import { Tooltip } from "@opencode/ui/tooltip"
import { showToast } from "@opencode/ui/toast"
import { createCopyFeedback } from "@opencode/session-ui/copy"
import { Markdown } from "@opencode/session-ui/markdown"
import { createKeyed, usePlugin, type MountedSession } from "@opencode/plugin/gui"
import type { BtwFailure, BtwTurn } from "./machine"
import type { BtwModel } from "./model"

export default function SessionBtwPanel(props: { btw: BtwModel; session: MountedSession; id: string }) {
  const ctx = usePlugin()
  const view = createMemo(() => props.btw.view(props.session, props.id))
  const [viewport, setViewport] = createSignal<HTMLDivElement>()
  const [content, setContent] = createSignal<HTMLDivElement>()

  const chat = createMemo(() => {
    const current = view()

    return current.phase === "loading" || current.phase === "missing" ? undefined : current
  })

  const running = createMemo(() => view().phase === "running")

  const failure = createMemo(() => {
    const current = view()

    return current.phase === "failed" ? current.failure : undefined
  })

  const draft = () => props.btw.draft(props.session, props.id)
  const disabled = () => view().phase !== "answered"

  const send = () => {
    if (disabled() || !draft().trim()) return

    if (!props.btw.followup(props.session, props.id, draft().trim())) return
    props.btw.setDraft(props.session, props.id, "")
  }

  const failureDetail = (value: BtwFailure) => {
    if (value.reason === "empty") return ctx.t("error.empty")

    if (value.reason === "error") return value.message

    return undefined
  }

  // Follow content/viewport resizing only while the reader remains near the bottom.
  createKeyed(
    () => {
      const scroller = viewport()
      const body = content()

      return scroller && body ? { scroller, body, session: props.session.key, id: props.id } : undefined
    },
    (elements) => {
      let following = true

      const scroll = () => {
        following = elements.scroller.scrollHeight - elements.scroller.scrollTop - elements.scroller.clientHeight <= 64
      }

      const observer = new ResizeObserver(() => {
        if (following) elements.scroller.scrollTop = elements.scroller.scrollHeight
      })

      elements.scroller.addEventListener("scroll", scroll, { passive: true })
      observer.observe(elements.body)
      observer.observe(elements.scroller)
      onCleanup(() => {
        observer.disconnect()
        elements.scroller.removeEventListener("scroll", scroll)
      })
    },
    {
      equals: (previous, next) =>
        previous.scroller === next.scroller &&
        previous.body === next.body &&
        previous.session === next.session &&
        previous.id === next.id,
    },
  )

  return (
    <div class="flex h-full min-h-0 flex-col bg-v2-background-bg-base" data-slot="session-btw-panel" data-focus-scope>
      <div ref={setViewport} class="min-h-0 flex-1 overflow-y-auto" data-scrollable>
        <div ref={setContent} class="min-w-0 w-full max-w-full px-4 pt-6 pb-8 md:max-w-session md:mx-auto md:px-6">
          <div class="flex flex-col gap-6">
            <For each={chat()?.turns}>{(turn) => <Exchange turn={turn} session={props.session} />}</For>
          </div>
          <Switch>
            <Match when={running()}>
              <div
                data-component="session-working"
                role="status"
                class="flex h-9 items-center pt-3 text-[13px] font-[530] leading-text-compact"
              >
                <TextShimmer text={ctx.t("session.timeline.working")} active />
              </div>
            </Match>
            <Match when={failure()}>
              {(current) => (
                <div class="flex flex-col items-start gap-3 pt-4">
                  <div class="flex flex-col gap-1" role="alert">
                    <div class="text-13-regular text-text-weak">{ctx.t("error")}</div>
                    <Show when={failureDetail(current())}>
                      {(detail) => <div class="text-12-regular text-text-weak break-words">{detail()}</div>}
                    </Show>
                  </div>
                  <Button size="small" variant="outline" onClick={() => props.btw.retry(props.session, props.id)}>
                    {ctx.t("retry")}
                  </Button>
                </div>
              )}
            </Match>
          </Switch>
        </div>
      </div>
      <Show when={chat()}>
        <form
          class="shrink-0 min-w-0 w-full px-4 pb-4 md:max-w-session md:mx-auto md:px-6"
          data-slot="session-btw-composer"
          onSubmit={(event) => {
            event.preventDefault()
            send()
          }}
        >
          <TextField
            name="btw-followup"
            label={ctx.t("followup.label")}
            placeholder={ctx.t("followup.placeholder")}
            description={failure() ? ctx.t("followup.retry") : ctx.t("followup.hint")}
            multiline
            class="max-h-40 overflow-y-auto"
            dir="auto"
            value={draft()}
            disabled={disabled()}
            onChange={(text) => props.btw.setDraft(props.session, props.id, text)}
            onKeyDown={(event: KeyboardEvent) => {
              if (event.key !== "Enter" || event.shiftKey || event.isComposing || event.keyCode === 229) return
              event.preventDefault()
              event.stopPropagation()
              send()
            }}
          />
          <div class="flex justify-end pt-2">
            <Button type="submit" size="small" variant="submit" disabled={disabled() || !draft().trim()}>
              {ctx.t("followup.send")}
            </Button>
          </div>
        </form>
      </Show>
    </div>
  )
}

function Exchange(props: { turn: BtwTurn; session: MountedSession }) {
  const ctx = usePlugin()
  const i18n = useI18n()
  const question = () => props.turn.question
  const timefmt = createMemo(() => new Intl.DateTimeFormat(i18n.locale(), { timeStyle: "short" }))
  const numfmt = createMemo(() => new Intl.NumberFormat(i18n.locale()))

  const agentLabel = createMemo(() => {
    const agent = props.turn.agent

    return agent ? agent[0]?.toUpperCase() + agent.slice(1) : ""
  })

  const modelLabel = createMemo(() => {
    const model = props.turn.model

    if (!model) return ""
    const ref = props.session.directory ? { directory: props.session.directory } : undefined
    const models = props.session.server.data.location.model.list(ref)

    const found = models?.findLast(
      (item) => item.providerID === model.providerID && item.id === model.id && item.status !== "deprecated",
    )

    const name = found?.name ?? model.id

    if (!model.variant || model.variant === "default") return name

    return i18n.t("ui.message.modelVariant", {
      model: name,
      variant: model.variant[0]?.toUpperCase() + model.variant.slice(1),
    })
  })

  const userMeta = createMemo(() => [agentLabel(), modelLabel()].filter(Boolean).join("\u00A0\u00B7\u00A0"))

  const stamp = createMemo(() => {
    const created = props.turn.created

    return created !== undefined ? timefmt().format(created) : ""
  })

  const durationLabel = createMemo(() => {
    const ms = props.turn.duration

    if (ms === undefined || !(ms >= 0)) return ""
    const total = Math.round(ms / 1000)

    if (total < 60) return i18n.t("ui.message.duration.seconds", { count: numfmt().format(total) })

    return i18n.t("ui.message.duration.minutesSeconds", {
      minutes: numfmt().format(Math.floor(total / 60)),
      seconds: numfmt().format(total % 60),
    })
  })

  const answerMeta = createMemo(() => [agentLabel(), modelLabel(), durationLabel()].filter(Boolean).join(" \u00B7 "))

  return (
    <div data-slot="session-btw-exchange">
      <div data-component="user-message">
        <div data-slot="user-message-body">
          <div data-slot="user-message-text" dir="auto">
            {question()}
          </div>
        </div>
        <Show when={question()}>
          <div data-slot="user-message-copy-wrapper">
            <span data-slot="user-message-meta-wrap">
              <Show when={userMeta()}>
                <span data-slot="user-message-meta" class="text-12-regular text-text-weak cursor-default">
                  {userMeta()}
                </span>
              </Show>
              <Show when={userMeta() && stamp()}>
                <span data-slot="user-message-meta-sep" class="text-12-regular text-text-weak cursor-default">
                  {"\u00A0\u00B7\u00A0"}
                </span>
              </Show>
              <Show when={stamp()}>
                <span data-slot="user-message-meta-tail" class="text-12-regular text-text-weak cursor-default">
                  {stamp()}
                </span>
              </Show>
            </span>
            <CopyButton
              text={question()}
              label={i18n.t("ui.message.copyMessage")}
              copiedLabel={i18n.t("ui.message.copied")}
            />
          </div>
        </Show>
      </div>
      <Show when={props.turn.answer}>
        {(answer) => (
          <div data-component="text-part">
            <div data-slot="text-part-body">
              <Markdown text={answer()} class="text-14-regular" />
            </div>
            <div data-slot="text-part-copy-wrapper">
              <CopyButton text={answer()} label={ctx.t("copy")} copiedLabel={ctx.t("common.copied")} />
              <Show when={answerMeta()}>
                <span data-slot="text-part-meta" class="text-12-regular text-text-weak cursor-default">
                  {answerMeta()}
                </span>
              </Show>
            </div>
          </div>
        )}
      </Show>
    </div>
  )
}

function CopyButton(props: { text?: string; label: string; copiedLabel: string }) {
  const ctx = usePlugin()

  const system = ctx.system

  return (
    <Show when={props.text} keyed>
      {(text) => {
        const copy = createCopyFeedback({
          write: system.copy,
          onError: () => showToast({ title: ctx.t("common.requestFailed") }),
        })

        const label = () => (copy.copied() ? props.copiedLabel : props.label)

        return (
          <Tooltip
            appearance="compact"
            value={label()}
            placement="top"
            gutter={4}
            forceOpen={copy.copied() || undefined}
          >
            <IconButton
              size="normal"
              variant="ghost-muted"
              icon={<Icon name={copy.copied() ? "check" : "copy"} />}
              aria-label={label()}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => copy.copy(text)}
            />
          </Tooltip>
        )
      }}
    </Show>
  )
}
