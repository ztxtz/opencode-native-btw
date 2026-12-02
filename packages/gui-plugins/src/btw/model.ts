import { batch, createSignal, onCleanup, untrack } from "solid-js"
import { showToast } from "@opencode/ui/toast"
import { uuid } from "@opencode/util/uuid"
import { SessionMessage } from "@opencode/schema/session-message"
import type { MountedSession, SetupContext } from "@opencode/plugin/gui"
import type Btw from "./index"
import {
  btwChatView,
  btwTabView,
  createBtwState,
  transitionBtw,
  type BtwEffect,
  type BtwEvent,
  type BtwSavedChat,
} from "./machine"

/** Owns side-session identity only. Native SessionPane owns all prompt admission and execution. */
export function createBtw(ctx: SetupContext<typeof Btw>) {
  const [state, setState] = createSignal(createBtwState())
  const bootstraps = new Map<number, AbortController>()

  const saved = (session: MountedSession) => {
    const store = ctx.stores.chats(session)

    return store.ready() ? (store.value?.chats ?? []) : undefined
  }

  const dispatch = (event: BtwEvent, session?: MountedSession) => {
    const result = transitionBtw(untrack(state), event)

    batch(() => {
      setState(result.state)
      result.effects.forEach((effect) => run(effect, session))
    })
  }

  const run = (effect: BtwEffect, session?: MountedSession) => {
    if (effect.type === "abort") {
      bootstraps.get(effect.attempt)?.abort(effect.reason)
      bootstraps.delete(effect.attempt)

      return
    }

    if (!session) return

    if (effect.type === "interrupt-fork") {
      void session.server.client.session.interrupt({ sessionID: effect.forkID }).catch(() => undefined)

      return
    }

    if (effect.type === "open-tab") {
      ctx.layout.open(`${ctx.id}:${effect.id}`, session, { tab: "select" })

      return
    }

    if (effect.type === "persist-chat") {
      ctx.stores.chats(session).update((draft) => {
        const index = draft.chats.findIndex((chat) => chat.id === effect.chat.id)

        const chat = {
          ...effect.chat,
          turns: effect.chat.turns?.map((turn) => ({ ...turn })),
        }

        if (index < 0) draft.chats.push(chat)

        if (index >= 0) draft.chats[index] = chat
      })

      return
    }

    if (effect.type === "delete-chat") {
      ctx.stores.chats(session).update((draft) => {
        draft.chats = draft.chats.filter((chat) => chat.id !== effect.id)
      })

      return
    }

    void bootstrap(session, effect)
  }

  const bootstrap = async (session: MountedSession, effect: Extract<BtwEffect, { type: "bootstrap" }>) => {
    const controller = new AbortController()
    bootstraps.set(effect.attempt, controller)
    const result = { sessionKey: session.key, id: effect.chat.id, attempt: effect.attempt }
    const inactive = () => controller.signal.aborted || ctx.signal.aborted

    try {
      const fork = effect.chat.forkID
        ? await session.server.client.session.get({ sessionID: effect.chat.forkID })
        : await session.server.client.session.fork({ sessionID: session.id }).catch(async (cause) => {
            if (!(cause instanceof Error) || !("kind" in cause) || cause.kind !== "empty_session") throw cause

            const parent = await session.server.client.session.get({ sessionID: session.id })

            if (inactive()) throw cause

            return session.server.client.session.create({
              location: parent.location,
              agent: effect.chat.agent ?? parent.agent,
              model: effect.chat.model ?? parent.model,
              permissions: parent.permissions,
            })
          })

      // Capture identity before preparation so retries reuse the same fork if archiving or selection fails.
      if (!inactive()) dispatch({ type: "fork.created", ...result, forkID: fork.id }, session)
      await session.server.client.session.update({
        sessionID: fork.id,
        archived: true,
        metadata: { ...fork.metadata, hidden: true, embedded: true, sourceSessionID: session.id },
      })

      if (inactive()) {
        if (controller.signal.reason === "closed") await session.server.client.session.interrupt({ sessionID: fork.id })

        return
      }

      if (!effect.chat.prepared && effect.chat.agent && fork.agent !== effect.chat.agent)
        await session.server.client.session.switchAgent({ sessionID: fork.id, agent: effect.chat.agent })

      if (!effect.chat.prepared && effect.chat.model)
        await session.server.client.session.switchModel({ sessionID: fork.id, model: effect.chat.model })

      if (inactive()) return
      dispatch({ type: "fork.ready", ...result }, session)
    } catch (cause) {
      if (inactive()) return
      dispatch(
        {
          type: "fork.failed",
          ...result,
          message: cause instanceof Error ? cause.message : String(cause),
        },
        session,
      )
    }
  }

  onCleanup(() => dispatch({ type: "disposed" }))

  const activate = (session: MountedSession, id: string, retry = false) => {
    const view = btwChatView(untrack(state), saved(session), session.key, id)

    if (!("chat" in view) || (view.phase !== "unbound" && !(retry && view.phase === "failed"))) return

    const chat: BtwSavedChat = {
      ...view.chat,
      firstMessageID: view.chat.firstMessageID ?? SessionMessage.ID.create(),
      contextID: view.chat.contextID ?? SessionMessage.ID.create(),
    }

    dispatch({ type: "chat.activated", sessionKey: session.key, chat, retry }, session)
  }

  return {
    ask: (value?: string) => {
      const question = value?.trim()

      if (!question) {
        showToast({ title: ctx.t("question.required") })

        return
      }

      const session = ctx.sessions.current()

      if (!session?.id) return
      const info = session.server.data.session.get(session.id)
      const selectedModel = ctx.screen.current()?.composer.model()

      dispatch(
        {
          type: "chat.asked",
          sessionKey: session.key,
          chat: {
            id: uuid(),
            question,
            created: Date.now(),
            native: true,
            firstMessageID: SessionMessage.ID.create(),
            // The GUI SDK exposes the selected model, but not a selected-agent accessor.
            agent: info?.agent,
            model: selectedModel
              ? { providerID: selectedModel.providerID, id: selectedModel.modelID, variant: selectedModel.variant }
              : info?.model,
          },
        },
        session,
      )
    },
    activate,
    tab: (session: MountedSession, id: string) => btwTabView(state(), saved(session), session.key, id),
    view: (session: MountedSession, id: string) => {
      const stored = saved(session)
      const view = btwChatView(state(), stored, session.key, id)

      // Do not mount SessionPane until the queued identity write has reached the loaded session store.
      if (
        view.phase === "ready" &&
        !stored?.some((chat) => chat.id === id && chat.forkID === view.chat.forkID && chat.prepared)
      )
        return { phase: "loading" } as const

      return view
    },
    admitted: (session: MountedSession, id: string, created: number) =>
      dispatch({ type: "chat.admitted", sessionKey: session.key, id, created }, session),
    retry: (session: MountedSession, id: string) => activate(session, id, true),
    remove: (session: MountedSession, id: string) => {
      const view = btwChatView(untrack(state), saved(session), session.key, id)

      // A restored tab can close before its panel activates and enters the machine.
      if ("chat" in view && view.phase === "unbound" && view.chat.forkID)
        void session.server.client.session.interrupt({ sessionID: view.chat.forkID }).catch(() => undefined)

      dispatch({ type: "chat.removed", sessionKey: session.key, id }, session)
    },
    prune: (keep: ReadonlySet<string>) => dispatch({ type: "sessions.pruned", keep }),
  }
}

export type BtwModel = ReturnType<typeof createBtw>
