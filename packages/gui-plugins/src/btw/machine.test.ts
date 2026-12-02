import { describe, expect, test } from "bun:test"
import {
  btwChatView,
  btwLegacyTurns,
  btwTabView,
  createBtwState,
  transitionBtw,
  type BtwEvent,
  type BtwSavedChat,
  type BtwState,
} from "./machine"

const chat: BtwSavedChat = {
  id: "c1",
  question: "Why?",
  native: true,
  firstMessageID: "msg_initial",
  agent: "build",
  model: { providerID: "openai", id: "gpt" },
}

const asked: BtwEvent = { type: "chat.asked", sessionKey: "s1", chat }

const created: BtwEvent = { type: "fork.created", sessionKey: "s1", id: "c1", attempt: 1, forkID: "ses_side" }

const ready: BtwEvent = { type: "fork.ready", sessionKey: "s1", id: "c1", attempt: 1 }

const failed: BtwEvent = { type: "fork.failed", sessionKey: "s1", id: "c1", attempt: 1, message: "Offline" }

function play(...events: BtwEvent[]): BtwState {
  return events.reduce((state, event) => transitionBtw(state, event).state, createBtwState())
}

describe("native BTW identity lifecycle", () => {
  test("stores native initial identity before opening the tab and bootstrapping", () => {
    const result = transitionBtw(createBtwState(), asked)

    expect(result.effects).toEqual([
      { type: "persist-chat", chat },
      { type: "open-tab", id: "c1" },
      { type: "bootstrap", chat, attempt: 1 },
    ])
    expect(btwChatView(result.state, undefined, "s1", "c1")).toEqual({ phase: "preparing", chat, attempt: 1 })
    expect(transitionBtw(result.state, asked).effects).toEqual([])
  })

  test("persists known fork before exposing native conversation UI", () => {
    const bound = transitionBtw(play(asked), created)
    const saved = { ...chat, forkID: "ses_side" }

    expect(bound.effects).toEqual([{ type: "persist-chat", chat: saved }])
    expect(btwChatView(bound.state, undefined, "s1", "c1").phase).toBe("preparing")
    const prepared = transitionBtw(bound.state, ready)

    expect(btwChatView(prepared.state, undefined, "s1", "c1")).toEqual({
      phase: "ready",
      chat: { ...saved, prepared: true },
    })
    expect(prepared.effects).toEqual([
      { type: "persist-chat", chat: { ...saved, prepared: true } },
      { type: "abort", attempt: 1 },
    ])
    expect(btwTabView(prepared.state, undefined, "s1", "c1")).toEqual({ status: "ready", question: "Why?" })
  })

  test("preparation failure retries the known fork, preserving stable prompt identity", () => {
    const state = play(asked, created, failed)
    const retried = transitionBtw(state, { type: "chat.activated", sessionKey: "s1", chat, retry: true })
    const saved = { ...chat, forkID: "ses_side" }

    expect(retried.effects).toEqual([
      { type: "persist-chat", chat: saved },
      { type: "bootstrap", chat: saved, attempt: 2 },
    ])
    expect(transitionBtw(retried.state, ready).state).toBe(retried.state)
    expect(transitionBtw(retried.state, created).state).toBe(retried.state)
  })

  test("a failed bootstrap does not silently retry on remount", () => {
    const state = play(asked, failed)

    expect(transitionBtw(state, { type: "chat.activated", sessionKey: "s1", chat }).effects).toEqual([])
    expect(btwChatView(state, undefined, "s1", "c1")).toMatchObject({ phase: "failed", message: "Offline" })
  })

  test("legacy restoration waits for storage and retains unanswered questions without marking them native", () => {
    const legacy = { id: "legacy", question: "Old unanswered question" }
    const state = createBtwState()

    expect(btwChatView(state, undefined, "s1", "legacy")).toEqual({ phase: "loading" })
    expect(btwTabView(state, undefined, "s1", "legacy")).toEqual({ status: "loading" })
    expect(btwChatView(state, [legacy], "s1", "legacy")).toEqual({ phase: "unbound", chat: legacy })
    expect(btwLegacyTurns(legacy)).toEqual([legacy])
    expect(btwLegacyTurns(chat)).toEqual([])

    const migrated = { ...legacy, firstMessageID: "msg_first", contextID: "msg_context" }
    const result = transitionBtw(state, { type: "chat.activated", sessionKey: "s1", chat: migrated })

    expect(result.effects).toEqual([
      { type: "persist-chat", chat: migrated },
      { type: "bootstrap", chat: migrated, attempt: 1 },
    ])
  })

  test("legacy full conversations remain readable without replacing the original tab question", () => {
    const legacy = {
      id: "c1",
      question: "Original",
      turns: [
        { question: "Original", answer: "First" },
        { question: "Follow-up", answer: "Second" },
      ],
    }

    expect(btwLegacyTurns(legacy)).toEqual(legacy.turns)
    expect(btwTabView(createBtwState(), [legacy], "s1", "c1")).toEqual({ status: "ready", question: "Original" })
  })

  test("restored native bindings prepare their existing session without allocating another identity", () => {
    const saved = { ...chat, forkID: "ses_existing", startTime: 123 }
    const result = transitionBtw(createBtwState(), { type: "chat.activated", sessionKey: "s1", chat: saved })

    expect(result.effects).toEqual([
      { type: "persist-chat", chat: saved },
      { type: "bootstrap", chat: saved, attempt: 1 },
    ])
  })

  test("the server admission watermark is persisted without changing the thread binding", () => {
    const result = transitionBtw(play(asked, created, ready), {
      type: "chat.admitted",
      sessionKey: "s1",
      id: "c1",
      created: 456,
    })

    expect(result.effects).toEqual([
      { type: "persist-chat", chat: { ...chat, forkID: "ses_side", prepared: true, startTime: 456 } },
    ])
  })

  test("closing a thread interrupts only its fork and retains server history", () => {
    const result = transitionBtw(play(asked, created, ready), { type: "chat.removed", sessionKey: "s1", id: "c1" })

    expect(result.effects).toEqual([
      { type: "interrupt-fork", forkID: "ses_side" },
      { type: "delete-chat", id: "c1" },
    ])
    expect(transitionBtw(result.state, created).effects).toEqual([])
    expect(btwChatView(result.state, [], "s1", "c1")).toEqual({ phase: "missing" })
  })

  test("closing during preparation cancels bootstrap and rejects late binding", () => {
    const result = transitionBtw(play(asked), { type: "chat.removed", sessionKey: "s1", id: "c1" })

    expect(result.effects).toEqual([
      { type: "abort", attempt: 1, reason: "closed" },
      { type: "delete-chat", id: "c1" },
    ])
    expect(transitionBtw(result.state, created).effects).toEqual([])
  })

  test("pruning and disposal never interrupt ready server executions", () => {
    const state = play(asked, created, ready)

    expect(transitionBtw(state, { type: "sessions.pruned", keep: new Set() }).effects).toEqual([])
    expect(transitionBtw(state, { type: "disposed" }).effects).toEqual([])
    const preparing = play(asked, created)

    expect(transitionBtw(preparing, { type: "disposed" }).effects).toEqual([{ type: "abort", attempt: 1 }])
    const disposed = transitionBtw(preparing, { type: "disposed" }).state

    expect(transitionBtw(disposed, ready).effects).toEqual([])
  })

  test("two tabs never share bindings or attempt identities", () => {
    const state = play(asked, { type: "chat.asked", sessionKey: "s1", chat: { ...chat, id: "c2" } }, created, ready)

    expect(btwChatView(state, undefined, "s1", "c1")).toMatchObject({ phase: "ready", chat: { forkID: "ses_side" } })
    expect(btwChatView(state, undefined, "s1", "c2")).toMatchObject({ phase: "preparing", attempt: 2 })
    expect(btwChatView(state, undefined, "other", "c1")).toEqual({ phase: "loading" })
  })
})
