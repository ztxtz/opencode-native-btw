import { describe, expect, test } from "bun:test"
import type { SessionMessageInfo } from "@opencode/client/promise"
import { embeddedHistory, embeddedHistoryBoundary } from "./history"
import { transitionEmbeddedSession } from "./machine"

const message = (id: string, created: number): SessionMessageInfo => ({
  id,
  type: "user",
  text: id,
  time: { created },
})

describe("embedded history boundary", () => {
  test("hides copied context and keeps the first admitted input", () => {
    const messages = [message("copied", 1), message("context", 2), message("first", 3), message("reply", 4)]
    const boundary = { firstMessageID: "first", startTime: 3, contextID: "context" }

    expect(embeddedHistory(messages, boundary).map((item) => item.id)).toEqual(["first", "reply"])
    expect(embeddedHistoryBoundary(messages, boundary)).toBe(true)
  })

  test("keeps newer pages visible when the first input is on an older page", () => {
    const messages = Array.from({ length: 40 }, (_, index) => message(`newer-${index}`, 100 + index))
    const boundary = { firstMessageID: "first", startTime: 3 }

    expect(embeddedHistory(messages, boundary)).toEqual(messages)
    expect(embeddedHistoryBoundary(messages, boundary)).toBe(false)
    expect(embeddedHistoryBoundary([message("copied", 1), ...messages], boundary)).toBe(true)
  })

  test("does not flash copied history before the admission watermark is known", () => {
    expect(embeddedHistory([message("copied", 1)], { firstMessageID: "first" })).toEqual([])
    expect(embeddedHistory([message("copied", 1)], {}).map((item) => item.id)).toEqual(["copied"])
  })
})

describe("embedded session bootstrap", () => {
  test("failed admission retries reject late results and settle only the live attempt", () => {
    const loading = { status: "loading", attempt: 1 } as const
    const failed = transitionEmbeddedSession(loading, { type: "failed", attempt: 1, message: "offline" })
    const retry = transitionEmbeddedSession(failed, { type: "retry" })

    expect(retry).toEqual({ status: "loading", attempt: 2 })
    expect(transitionEmbeddedSession(retry, { type: "loaded", attempt: 1, created: 3 })).toBe(retry)
    expect(transitionEmbeddedSession(retry, { type: "failed", attempt: 1, message: "late" })).toBe(retry)
    expect(transitionEmbeddedSession(retry, { type: "loaded", attempt: 2, created: 4 })).toEqual({
      status: "ready",
      attempt: 2,
      created: 4,
    })
  })

  test("disposal rejects admission results and retry", () => {
    const disposed = transitionEmbeddedSession({ status: "loading", attempt: 1 }, { type: "disposed" })

    expect(transitionEmbeddedSession(disposed, { type: "loaded", attempt: 1, created: 3 })).toBe(disposed)
    expect(transitionEmbeddedSession(disposed, { type: "retry" })).toBe(disposed)
  })
})
