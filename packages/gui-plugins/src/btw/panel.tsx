import { createMemo, For, Match, Show, Switch } from "solid-js"
import { Button } from "@opencode/ui/button"
import { Loader } from "@opencode/ui/loader"
import { Markdown } from "@opencode/session-ui/markdown"
import { createKeyed, usePanel, usePlugin, type MountedSession } from "@opencode/plugin/gui"
import { builtinContext } from "@opencode/plugin/gui/builtin"
import { btwLegacyTurns, type BtwTurn } from "./machine"
import { btwLegacyContext } from "./prompt"
import type { BtwModel } from "./model"

export default function SessionBtwPanel(props: { btw: BtwModel; session: MountedSession; id: string }) {
  const ctx = usePlugin()
  const Ui = builtinContext(ctx).ui
  const panel = usePanel()
  const view = createMemo(() => props.btw.view(props.session, props.id))

  const chat = createMemo(() => {
    const current = view()

    return "chat" in current ? current.chat : undefined
  })

  const ready = createMemo(() => {
    const current = view()

    return current.phase === "ready" && current.chat.forkID
      ? { ...current.chat, forkID: current.chat.forkID }
      : undefined
  })

  const failed = createMemo(() => {
    const current = view()

    return current.phase === "failed" ? current.message : undefined
  })

  const legacy = createMemo(() => {
    const current = chat()

    return current ? btwLegacyTurns(current) : []
  })

  const initialPrompt = createMemo(() => {
    const current = ready()
    const id = current?.firstMessageID

    return current?.native && id ? { id, text: current.question } : undefined
  })

  const initialContext = createMemo(() => {
    const current = ready()
    const id = current?.contextID

    return current && !current.native && id ? { id, text: btwLegacyContext(legacy()) } : undefined
  })

  // Store readiness, not route selection, decides when an old tab may safely acquire its fork.
  createKeyed(
    () => view().phase === "unbound" && props.id,
    () => props.btw.activate(props.session, props.id),
  )

  return (
    <div class="flex h-full min-h-0 flex-col bg-v2-background-bg-base" data-slot="session-btw-panel">
      <Show when={!ready() && legacy().length}>
        <div class="min-h-0 flex-1 overflow-y-auto" data-scrollable>
          <LegacyHistory turns={legacy()} />
        </div>
      </Show>
      <Switch>
        <Match when={ready()}>
          {(current) => (
            <Ui.SessionPane
              sessionID={current().forkID}
              firstMessageID={current().native ? current().firstMessageID : current().contextID}
              startTime={current().startTime}
              visible={panel.visible()}
              excludeSlashCommands={["btw"]}
              initialPrompt={initialPrompt()}
              initialContext={initialContext()}
              onInitialPrompt={(input) => props.btw.admitted(props.session, props.id, input.created)}
              prefix={
                <Show when={legacy().length}>
                  <LegacyHistory turns={legacy()} />
                </Show>
              }
            />
          )}
        </Match>
        <Match when={failed()}>
          {(message) => (
            <div class="flex flex-col items-start gap-3 p-4">
              <div class="text-13-regular text-text-weak">{ctx.t("error")}</div>
              <div class="text-12-regular text-text-weak break-words">{message()}</div>
              <Button size="small" variant="outline" onClick={() => props.btw.retry(props.session, props.id)}>
                {ctx.t("retry")}
              </Button>
            </div>
          )}
        </Match>
        <Match when={view().phase === "preparing" || view().phase === "loading" || view().phase === "unbound"}>
          <div class="flex items-center gap-2 p-4 text-text-weak">
            <Loader />
            {ctx.t("preparing")}
          </div>
        </Match>
      </Switch>
    </div>
  )
}

function LegacyHistory(props: { turns: readonly BtwTurn[] }) {
  const ctx = usePlugin()

  return (
    <section class="px-4 pt-4" aria-label={ctx.t("legacy.title")}>
      <div class="text-12-regular text-text-weak mb-3">{ctx.t("legacy.title")}</div>
      <For each={props.turns}>
        {(turn) => (
          <div class="mb-5">
            <div data-component="user-message" class="mb-3 whitespace-pre-wrap">
              {turn.question}
            </div>
            <Show when={turn.answer}>{(answer) => <Markdown text={answer()} class="text-14-regular" />}</Show>
          </div>
        )}
      </For>
    </section>
  )
}
