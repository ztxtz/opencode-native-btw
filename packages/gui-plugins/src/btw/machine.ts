export type BtwChatModel = {
  readonly providerID: string
  readonly id: string
  readonly variant?: string
}

/** Historical tool-free exchange, retained for users who already used the old panel. */
export type BtwTurn = {
  readonly question: string
  readonly answer?: string
  readonly agent?: string
  readonly model?: BtwChatModel
  readonly created?: number
  readonly duration?: number
}

export type BtwSavedChat = BtwTurn & {
  readonly id: string
  readonly turns?: readonly BtwTurn[]
  /** Only threads created by the native runner may automatically submit their initial question. */
  readonly native?: boolean
  readonly firstMessageID?: string
  readonly contextID?: string
  readonly forkID?: string
  readonly startTime?: number
  readonly prepared?: boolean
}

export type BtwThread =
  | { readonly phase: "preparing"; readonly chat: BtwSavedChat; readonly attempt: number }
  | { readonly phase: "ready"; readonly chat: BtwSavedChat }
  | { readonly phase: "failed"; readonly chat: BtwSavedChat; readonly message: string }

export type BtwState = {
  readonly status: "active" | "disposed"
  readonly issued: number
  readonly sessions: ReadonlyMap<string, ReadonlyMap<string, BtwThread>>
}

export type BtwEvent =
  | { readonly type: "chat.asked"; readonly sessionKey: string; readonly chat: BtwSavedChat }
  | {
      readonly type: "chat.activated"
      readonly sessionKey: string
      readonly chat: BtwSavedChat
      readonly retry?: boolean
    }
  | {
      readonly type: "fork.created"
      readonly sessionKey: string
      readonly id: string
      readonly attempt: number
      readonly forkID: string
    }
  | { readonly type: "fork.ready"; readonly sessionKey: string; readonly id: string; readonly attempt: number }
  | {
      readonly type: "fork.failed"
      readonly sessionKey: string
      readonly id: string
      readonly attempt: number
      readonly message: string
    }
  | { readonly type: "chat.removed"; readonly sessionKey: string; readonly id: string }
  | { readonly type: "chat.admitted"; readonly sessionKey: string; readonly id: string; readonly created: number }
  | { readonly type: "sessions.pruned"; readonly keep: ReadonlySet<string> }
  | { readonly type: "disposed" }

export type BtwEffect =
  | { readonly type: "persist-chat"; readonly chat: BtwSavedChat }
  | { readonly type: "open-tab"; readonly id: string }
  | { readonly type: "bootstrap"; readonly chat: BtwSavedChat; readonly attempt: number }
  | { readonly type: "abort"; readonly attempt: number; readonly reason?: "closed" }
  | { readonly type: "interrupt-fork"; readonly forkID: string }
  | { readonly type: "delete-chat"; readonly id: string }

export function createBtwState(): BtwState {
  return { status: "active", issued: 0, sessions: new Map() }
}

export type BtwTransition = { readonly state: BtwState; readonly effects: readonly BtwEffect[] }

export function transitionBtw(state: BtwState, event: BtwEvent): BtwTransition {
  if (state.status === "disposed") return { state, effects: [] }

  if (event.type === "disposed") {
    return {
      state: { ...state, status: "disposed" },
      effects: [...state.sessions.values()].flatMap((threads) =>
        [...threads.values()].flatMap((thread): BtwEffect[] =>
          thread.phase === "preparing" ? [{ type: "abort", attempt: thread.attempt }] : [],
        ),
      ),
    }
  }

  if (event.type === "sessions.pruned") {
    // Closing a routed shell must not stop independent server-owned side conversations.
    const sessions = new Map([...state.sessions].filter(([key]) => event.keep.has(key)))

    return {
      state: { ...state, sessions },
      effects: [...state.sessions].flatMap(([key, threads]) =>
        event.keep.has(key)
          ? []
          : [...threads.values()].flatMap((thread): BtwEffect[] =>
              thread.phase === "preparing" ? [{ type: "abort", attempt: thread.attempt }] : [],
            ),
      ),
    }
  }

  const id = event.type === "chat.asked" || event.type === "chat.activated" ? event.chat.id : event.id
  const thread = state.sessions.get(event.sessionKey)?.get(id)

  if (event.type === "chat.admitted") {
    if (!thread || thread.chat.startTime === event.created) return { state, effects: [] }

    const chat = { ...thread.chat, startTime: event.created }

    return {
      state: put(state, event.sessionKey, id, { ...thread, chat }),
      effects: [{ type: "persist-chat", chat }],
    }
  }

  if (event.type === "chat.removed") {
    const sessions = new Map(state.sessions)
    const threads = new Map(sessions.get(event.sessionKey))
    threads.delete(id)
    sessions.set(event.sessionKey, threads)

    return {
      state: { ...state, sessions },
      effects: [
        ...(thread?.phase === "preparing"
          ? [{ type: "abort", attempt: thread.attempt, reason: "closed" } as const]
          : []),
        ...(thread?.chat.forkID ? [{ type: "interrupt-fork", forkID: thread.chat.forkID } as const] : []),
        { type: "delete-chat", id },
      ],
    }
  }

  if (event.type === "chat.asked" || event.type === "chat.activated") {
    if (thread && (thread.phase !== "failed" || event.type !== "chat.activated" || !event.retry))
      return { state, effects: [] }
    const chat = thread?.chat ?? event.chat
    const attempt = state.issued + 1
    const effects: BtwEffect[] = [{ type: "persist-chat", chat }]

    if (event.type === "chat.asked") effects.push({ type: "open-tab", id })
    effects.push({ type: "bootstrap", chat, attempt })

    return {
      state: put({ ...state, issued: attempt }, event.sessionKey, id, { phase: "preparing", chat, attempt }),
      effects,
    }
  }

  if (thread?.phase !== "preparing" || thread.attempt !== event.attempt) return { state, effects: [] }

  if (event.type === "fork.created") {
    const chat = { ...thread.chat, forkID: event.forkID }

    return {
      state: put(state, event.sessionKey, id, { ...thread, chat }),
      effects: [{ type: "persist-chat", chat }],
    }
  }

  const chat = event.type === "fork.ready" ? { ...thread.chat, prepared: true } : thread.chat

  return {
    state: put(
      state,
      event.sessionKey,
      id,
      event.type === "fork.ready"
        ? { phase: "ready", chat }
        : { phase: "failed", chat: thread.chat, message: event.message },
    ),
    effects:
      event.type === "fork.ready"
        ? [
            { type: "persist-chat", chat },
            { type: "abort", attempt: thread.attempt },
          ]
        : [{ type: "abort", attempt: thread.attempt }],
  }
}

export type BtwChatView =
  | { readonly phase: "loading" | "missing" }
  | { readonly phase: "unbound"; readonly chat: BtwSavedChat }
  | BtwThread

export function btwChatView(
  state: BtwState,
  saved: readonly BtwSavedChat[] | undefined,
  sessionKey: string,
  id: string,
): BtwChatView {
  const live = state.sessions.get(sessionKey)?.get(id)

  if (live) return live

  if (!saved) return { phase: "loading" }

  const chat = saved.find((item) => item.id === id)

  return chat ? { phase: "unbound", chat } : { phase: "missing" }
}

export type BtwTabView =
  | { readonly status: "loading" | "missing" }
  | { readonly status: "ready"; readonly question: string }

export function btwTabView(
  state: BtwState,
  saved: readonly BtwSavedChat[] | undefined,
  sessionKey: string,
  id: string,
): BtwTabView {
  const view = btwChatView(state, saved, sessionKey, id)

  return "chat" in view ? { status: "ready", question: view.chat.question } : { status: view.phase }
}

export function btwLegacyTurns(chat: BtwSavedChat): readonly BtwTurn[] {
  if (chat.native) return []

  return chat.turns?.length ? chat.turns : [chat]
}

function put(state: BtwState, key: string, id: string, thread: BtwThread): BtwState {
  const sessions = new Map(state.sessions)
  sessions.set(key, new Map(sessions.get(key)).set(id, thread))

  return { ...state, sessions }
}
