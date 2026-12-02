import { batch } from "solid-js"
import type { Data } from "@opencode/client/solid"
import type { ServerSDK } from "@/runtime/server/client"

/**
 * An embedded cache may mount after server.connected, so it must hydrate active ownership as well as messages.
 * Lifecycle events received while the HTTP snapshot is in flight always win over that older snapshot.
 */
export async function syncEmbeddedSession(input: {
  data: Pick<Data, "session">
  sdk: Pick<ServerSDK, "api" | "event">
  sessionID: string
  signal: AbortSignal
}) {
  const updated = new Set<string>()

  const unsubscribe = input.sdk.event.listen((event) => {
    if (
      event.type === "session.execution.started" ||
      event.type === "session.execution.succeeded" ||
      event.type === "session.execution.failed" ||
      event.type === "session.execution.interrupted" ||
      event.type === "session.deleted"
    )
      updated.add(event.data.sessionID)
  })

  const release = () => unsubscribe()

  input.signal.addEventListener("abort", release, { once: true })

  // Cleanup is required on rejection too; using finally keeps failed reads from leaving an event observer behind.
  return Promise.all([
    input.data.session.sync(input.sessionID, { children: true }),
    input.data.session.message.sync(input.sessionID),
    input.data.session.pending.sync(input.sessionID),
    input.sdk.api.session.active({ signal: input.signal }),
  ])
    .then(async ([, , , active]) => {
      input.signal.throwIfAborted()
      // Include running descendants that were created before this pane's private event listener existed.
      await Promise.all(Object.keys(active).map((id) => input.data.session.sync(id)))
      input.signal.throwIfAborted()

      batch(() => {
        input.data.session.list().forEach((session) => {
          if (updated.has(session.id)) return

          input.data.session.setStatus(session.id, Object.hasOwn(active, session.id) ? "running" : "idle")
        })
      })
    })
    .finally(() => {
      input.signal.removeEventListener("abort", release)
      release()
    })
}
