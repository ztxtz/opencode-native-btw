import { expect, test } from "bun:test"
import { createRoot } from "solid-js"
import { createData } from "@opencode/client/solid"
import { OpenCode, withMediaRefs, type SessionInfo } from "@opencode/client/promise"
import { createOpenCodeEventSource } from "@/runtime/server/client"
import { admitEmbeddedInitial } from "./admission"
import { syncEmbeddedSession } from "./sync"

const session = (id: string, parentID?: string): SessionInfo => ({
  id,
  parentID,
  projectID: "project",
  cost: 0,
  tokens: { input: 0, output: 0, reasoning: 0, cache: { read: 0, write: 0 } },
  time: { created: 0, updated: 0 },
  location: { directory: "/project" },
})

function fixture(active?: () => Promise<Response>) {
  const admissions: string[] = []
  const controller = new AbortController()

  const api = withMediaRefs(OpenCode.make({
    baseUrl: "http://opencode.local",
    fetch: Object.assign(async (input: RequestInfo | URL, init?: RequestInit) => {
      const request = input instanceof Request ? input : new Request(input, init)
      const path = new URL(request.url).pathname

      if (path === "/api/session/active")
        return active?.() ?? Response.json({ data: { ses_embedded: { type: "running" }, ses_child: { type: "running" } } })

      if (path === "/api/session")
        return Response.json({ data: [session("ses_child", "ses_embedded")], cursor: {} })

      if (path.endsWith("/inbox")) return Response.json({ data: [] })

      if (path.endsWith("/message"))
        return Response.json({
          data: Array.from({ length: 20 }, (_, index) => ({
            id: `msg_newer_${index}`,
            type: "user",
            text: `Newer ${index}`,
            time: { created: index + 10 },
          })).reverse(),
          cursor: { next: "older" },
        })

      if (path.endsWith("/prompt") || path.endsWith("/synthetic")) {
        admissions.push(path)

        return Response.json({
          data: {
            id: path.endsWith("/prompt") ? "msg_initial" : "msg_context",
            sessionID: "ses_embedded",
            type: path.endsWith("/prompt") ? "user" : "synthetic",
            delivery: "steer",
            payload: { text: "Original input" },
            time: { created: 1 },
          },
        })
      }

      if (path === "/api/session/ses_embedded") return Response.json({ data: session("ses_embedded") })

      if (path === "/api/session/ses_child") return Response.json({ data: session("ses_child", "ses_embedded") })

      throw new Error(`Unexpected request: ${request.method} ${path}`)
    }, { preconnect() {} }),
  }))

  return createRoot((dispose) => {
    const events = createOpenCodeEventSource()

    const data = createData({
      api: () => api,
      directory: "/project",
      event: {
        on: events.event.on,
        listen: (handler) => events.event.listen((event) => handler({ name: event.type, details: event })),
      },
    })

    return {
      api,
      data,
      sdk: { api, event: events.event },
      events,
      admissions,
      signal: controller.signal,
      dispose() {
        controller.abort()
        dispose()
      },
    }
  })
}

test("unconfirmed recovery of a paged-out input never inserts an optimistic duplicate", async () => {
  const setup = fixture()

  try {
    await syncEmbeddedSession({ ...setup, sessionID: "ses_embedded" })
    expect(setup.data.session.message.get("ses_embedded", "msg_initial")).toBeUndefined()
    expect(
      await admitEmbeddedInitial({
        ...setup,
        sessionID: "ses_embedded",
        initialPrompt: { id: "msg_initial", text: "Original input" },
      }),
    ).toBe(1)
    expect(setup.admissions).toEqual(["/api/session/ses_embedded/prompt"])
    expect(setup.data.session.pending.list("ses_embedded")).toEqual([])
    expect(setup.data.session.message.list("ses_embedded")).toHaveLength(20)
    expect(setup.data.session.message.get("ses_embedded", "msg_initial")).toBeUndefined()

    expect(
      await admitEmbeddedInitial({
        ...setup,
        sessionID: "ses_embedded",
        startTime: 1,
        initialPrompt: { id: "msg_initial", text: "Original input" },
        initialContext: { id: "msg_context", text: "Legacy reference" },
      }),
    ).toBe(1)
    expect(setup.admissions).toEqual(["/api/session/ses_embedded/prompt"])
  } finally {
    setup.dispose()
  }
})

test("a private cache mounted after connection hydrates root and child execution status", async () => {
  const setup = fixture()

  try {
    expect(setup.data.session.status("ses_embedded")).toBe("idle")
    await syncEmbeddedSession({ ...setup, sessionID: "ses_embedded" })
    expect(setup.data.session.status("ses_embedded")).toBe("running")
    expect(setup.data.session.status("ses_child")).toBe("running")
    expect(setup.data.session.family("ses_embedded")).toContain("ses_child")
  } finally {
    setup.dispose()
  }
})

test("a newer completion event wins over the in-flight active snapshot", async () => {
  const requested = Promise.withResolvers<void>()
  const snapshot = Promise.withResolvers<Response>()

  const setup = fixture(() => {
    requested.resolve()

    return snapshot.promise
  })

  try {
    const syncing = syncEmbeddedSession({ ...setup, sessionID: "ses_embedded" })

    await requested.promise
    setup.events.publish({
      id: "evt_finished",
      created: 50,
      type: "session.execution.succeeded",
      durable: { aggregateID: "ses_embedded", seq: 1, version: 1 },
      data: { sessionID: "ses_embedded" },
    })
    snapshot.resolve(Response.json({ data: { ses_embedded: { type: "running" }, ses_child: { type: "running" } } }))
    await syncing
    expect(setup.data.session.status("ses_embedded")).toBe("idle")
    expect(setup.data.session.status("ses_child")).toBe("running")
  } finally {
    setup.dispose()
  }
})
