export type EmbeddedSessionState =
  | { readonly status: "loading"; readonly attempt: number }
  | { readonly status: "ready"; readonly attempt: number; readonly created?: number }
  | { readonly status: "failed"; readonly attempt: number; readonly message: string }
  | { readonly status: "disposed"; readonly attempt: number }

export type EmbeddedSessionEvent =
  | { readonly type: "loaded"; readonly attempt: number; readonly created?: number }
  | { readonly type: "failed"; readonly attempt: number; readonly message: string }
  | { readonly type: "retry" }
  | { readonly type: "disposed" }

export function transitionEmbeddedSession(
  state: EmbeddedSessionState,
  event: EmbeddedSessionEvent,
): EmbeddedSessionState {
  if (state.status === "disposed") return state

  if (event.type === "disposed") return { status: "disposed", attempt: state.attempt }

  if (event.type === "retry")
    return state.status === "failed" ? { status: "loading", attempt: state.attempt + 1 } : state

  if (state.status !== "loading" || state.attempt !== event.attempt) return state

  if (event.type === "failed") return { status: "failed", attempt: state.attempt, message: event.message }

  return { status: "ready", attempt: state.attempt, created: event.created }
}
