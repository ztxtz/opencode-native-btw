import type { Data } from "@opencode/client/solid"
import type { BuiltinSessionPaneProps } from "@opencode/plugin/gui/builtin"
import type { ServerSDK } from "@/runtime/server/client"

/** Reconciles an unconfirmed initial admission without creating optimistic copies of already-delivered inputs. */
export async function admitEmbeddedInitial(
  input: Pick<BuiltinSessionPaneProps, "sessionID" | "startTime" | "initialPrompt" | "initialContext"> & {
    api: Pick<ServerSDK["api"], "session">
    data: Pick<Data, "session">
    signal: AbortSignal
  },
) {
  input.signal.throwIfAborted()

  if (input.startTime !== undefined) return input.startTime

  if (!input.initialPrompt && !input.initialContext) return undefined

  const context = input.initialContext
    ? await input.api.session.synthetic(
        { sessionID: input.sessionID, ...input.initialContext, resume: false },
        { signal: input.signal },
      )
    : undefined

  input.signal.throwIfAborted()

  // An old delivered ID emits no second SSE echo. The optimistic data.session.prompt path would strand a local copy.
  const admitted = input.initialPrompt
    ? await input.api.session.prompt(
        { sessionID: input.sessionID, ...input.initialPrompt },
        { signal: input.signal },
      )
    : context

  input.signal.throwIfAborted()
  input.data.session.pending.invalidate(input.sessionID)
  input.data.session.message.invalidate(input.sessionID)
  await Promise.all([
    input.data.session.pending.sync(input.sessionID),
    input.data.session.message.sync(input.sessionID),
  ])
  input.signal.throwIfAborted()

  return admitted?.time.created
}
