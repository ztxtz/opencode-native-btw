import { describe, expect, test } from "bun:test"
import {
  btwChatView,
  btwTabView,
  createBtwState,
  transitionBtw,
  type BtwEffect,
  type BtwEvent,
  type BtwSavedChat,
  type BtwState,
} from "./machine"

const model = { providerID: "anthropic", id: "claude" }

const asked: BtwEvent = {
  type: "chat.asked",
  sessionKey: "s1",
  id: "c1",
  question: "  Why?  ",
  created: 1_000,
  agent: "build",
  model,
}

// Replays events through the pure machine and collects every effect it asked for, in order.
function play(state: BtwState, ...events: BtwEvent[]) {
  return events.reduce<{ state: BtwState; effects: readonly BtwEffect[] }>(
    (result, event) => {
      const transition = transitionBtw(result.state, event)

      return { state: transition.state, effects: [...result.effects, ...transition.effects] }
    },
    { state, effects: [] },
  )
}

function succeeded(attempt: number, text: string, now = 1_450): BtwEvent {
  return { type: "generate.succeeded", sessionKey: "s1", id: "c1", attempt, text, now }
}

function retried(saved?: BtwSavedChat): Extract<BtwEvent, { type: "chat.retried" }> {
  return { type: "chat.retried", sessionKey: "s1", id: "c1", now: 2_000, saved }
}

describe("bug replays", () => {
  test.each(["   \n\t  ", ""])(
    "a reply without visible text (%j) fails with Retry instead of a blank panel",
    (text) => {
      const empty = play(createBtwState(), asked, succeeded(1, text))

      expect(btwChatView(empty.state, [], "s1", "c1")).toEqual({
        phase: "failed",
        question: "Why?",
        created: 1_000,
        agent: "build",
        model,
        turns: [{ question: "Why?", created: 1_000, agent: "build", model }],
        failure: { reason: "empty" },
      })
      expect(transitionBtw(play(createBtwState(), asked).state, succeeded(1, text)).effects).toEqual([
        { type: "abort", attempt: 1 },
      ])

      const recovered = play(empty.state, retried(), succeeded(2, "Because.", 2_300))

      expect(recovered.effects[0]).toEqual({
        type: "generate",
        id: "c1",
        attempt: 2,
        question: "Why?",
      })
      expect(btwChatView(recovered.state, [], "s1", "c1")).toMatchObject({
        phase: "answered",
        answer: "Because.",
        duration: 300,
      })
    },
  )

  test("a blank answer stored by an older build is a retryable failure", () => {
    const stored = { id: "c1", question: "Why?", answer: "  " }

    expect(btwChatView(createBtwState(), [stored], "s1", "c1")).toEqual({
      phase: "failed",
      question: "Why?",
      created: undefined,
      agent: undefined,
      model: undefined,
      turns: [{ question: "Why?", answer: "  ", created: undefined, agent: undefined, model: undefined, duration: undefined }],
      failure: { reason: "empty" },
    })
    expect(transitionBtw(createBtwState(), retried(stored)).effects).toEqual([
      { type: "generate", id: "c1", attempt: 1, question: "Why?" },
    ])
  })

  test("a question asked before the desktop store loads shows, fails and retries without it", () => {
    const running = play(createBtwState(), asked).state

    expect(btwTabView(running, undefined, "s1", "c1")).toEqual({ status: "ready", question: "Why?" })
    expect(btwChatView(running, undefined, "s1", "c1")).toMatchObject({ phase: "running", question: "Why?" })

    const failed = transitionBtw(running, {
      type: "generate.failed",
      sessionKey: "s1",
      id: "c1",
      attempt: 1,
      message: "Offline",
    }).state

    expect(btwChatView(failed, undefined, "s1", "c1")).toMatchObject({
      phase: "failed",
      question: "Why?",
      failure: { reason: "error", message: "Offline" },
    })
    expect(transitionBtw(failed, retried()).effects).toEqual([
      { type: "generate", id: "c1", attempt: 2, question: "Why?" },
    ])
  })

  test("a restored tab waits for the store, then shows what it holds", () => {
    const state = createBtwState()

    const saved = [
      { id: "answered", question: "Q1", answer: "A1", duration: 5 },
      { id: "interrupted", question: "Q2" },
    ]

    expect(btwTabView(state, undefined, "s1", "answered")).toEqual({ status: "loading" })
    expect(btwChatView(state, undefined, "s1", "answered")).toEqual({ phase: "loading" })
    expect(btwTabView(state, saved, "s1", "gone")).toEqual({ status: "missing" })
    expect(btwChatView(state, saved, "s1", "gone")).toEqual({ phase: "missing" })
    expect(btwTabView(state, saved, "s1", "answered")).toEqual({ status: "ready", question: "Q1" })
    expect(btwChatView(state, saved, "s1", "answered")).toMatchObject({ phase: "answered", answer: "A1", duration: 5 })
    expect(btwChatView(state, saved, "s1", "interrupted")).toMatchObject({
      phase: "failed",
      failure: { reason: "interrupted" },
    })
  })

  test("a slow answer keeps running and lets the server's timeout end it", () => {
    const running = play(createBtwState(), asked).state
    const timeout = "Response headers timed out"

    const failed = transitionBtw(running, {
      type: "generate.failed",
      sessionKey: "s1",
      id: "c1",
      attempt: 1,
      message: timeout,
    })

    expect(failed.effects).toEqual([{ type: "abort", attempt: 1 }])
    expect(btwChatView(failed.state, [], "s1", "c1")).toMatchObject({
      phase: "failed",
      failure: { reason: "error", message: timeout },
    })

    const late = transitionBtw(failed.state, succeeded(1, "Too late"))

    expect(late.state).toBe(failed.state)
    expect(late.effects).toEqual([])
  })
})

describe("side-thread exchanges", () => {
  const first = { question: "Why?", answer: "Because.", created: 1_000, agent: "build", model, duration: 450 }

  const followup: BtwEvent = {
    type: "chat.followed-up",
    sessionKey: "s1",
    id: "c1",
    question: "  How?  ",
    created: 2_000,
    agent: "plan",
    model: { providerID: "openai", id: "gpt" },
  }

  const second = {
    question: "How?",
    created: 2_000,
    agent: "plan",
    model: { providerID: "openai", id: "gpt" },
  }

  test("a follow-up appends in place and generates from preceding answers without changing the root", () => {
    const answered = play(createBtwState(), asked, succeeded(1, "Because.")).state
    const following = transitionBtw(answered, followup)

    expect(following.effects).toEqual([
      { type: "persist-turns", id: "c1", turns: [first, second] },
      { type: "generate", id: "c1", attempt: 2, question: "How?", history: [first] },
    ])
    expect(btwTabView(following.state, undefined, "s1", "c1")).toEqual({ status: "ready", question: "Why?" })
    expect(btwChatView(following.state, undefined, "s1", "c1")).toMatchObject({
      phase: "running",
      question: "Why?",
      created: 1_000,
      agent: "build",
      model,
      turns: [first, second],
    })

    const completed = transitionBtw(following.state, succeeded(2, "  Like this.  ", 2_250))
    const turns = [first, { ...second, answer: "Like this.", duration: 250 }]

    expect(completed.effects).toEqual([
      { type: "abort", attempt: 2 },
      { type: "persist-turns", id: "c1", turns },
    ])
    expect(btwChatView(completed.state, undefined, "s1", "c1")).toMatchObject({
      phase: "answered",
      answer: "Like this.",
      duration: 250,
      turns,
    })
    const third = transitionBtw(completed.state, { ...followup, question: "Next?", created: 3_000 })

    expect(third.effects[1]).toEqual({
      type: "generate", id: "c1", attempt: 3, question: "Next?", history: turns,
    })
  })

  test("follow-ups require a completed tail and do not duplicate concurrent submissions", () => {
    const running = play(createBtwState(), asked).state
    const answered = transitionBtw(running, succeeded(1, "Because.")).state
    const following = transitionBtw(answered, followup).state
    const failed = transitionBtw(following, succeeded(2, "")).state

    const blocked = [createBtwState(), running, following, failed]

    blocked.forEach((state) => {
      expect(transitionBtw(state, followup)).toEqual({ state, effects: [] })
    })
    expect(transitionBtw(answered, { ...followup, question: " \n " })).toEqual({ state: answered, effects: [] })
  })

  test("legacy answered storage accepts a follow-up only after it has loaded", () => {
    const saved = { id: "c1", ...first }
    const state = createBtwState()

    expect(transitionBtw(state, followup).effects).toEqual([])
    expect(transitionBtw(state, { ...followup, saved }).effects).toEqual([
      { type: "persist-turns", id: "c1", turns: [first, second] },
      { type: "generate", id: "c1", attempt: 1, question: "How?", history: [first] },
    ])
    expect(btwChatView(state, [saved], "s1", "c1")).toMatchObject({ phase: "answered", turns: [first] })
  })

  test.each([undefined, "  "])("a restored unanswered tail (%j) retries only that question", (answer) => {
    const saved: BtwSavedChat = { id: "c1", ...first, turns: [first, { ...second, answer }] }
    const state = createBtwState()

    expect(btwChatView(state, [saved], "s1", "c1")).toMatchObject({
      phase: "failed",
      question: "Why?",
      failure: { reason: answer === undefined ? "interrupted" : "empty" },
      turns: [first, { ...second, answer }],
    })
    expect(transitionBtw(state, { ...followup, saved }).effects).toEqual([])
    const retry = transitionBtw(state, { ...retried(saved), agent: "review", model })

    expect(retry.effects).toEqual([
      { type: "generate", id: "c1", attempt: 1, question: "How?", history: [first] },
    ])
    expect(btwChatView(retry.state, undefined, "s1", "c1")).toMatchObject({
      phase: "running",
      agent: "build",
      model,
      turns: [first, { ...second, answer: undefined, agent: "review", model }],
    })
    const completed = transitionBtw(retry.state, succeeded(1, "Recovered.", 2_300))

    expect(completed.effects[1]).toEqual({
      type: "persist-turns",
      id: "c1",
      turns: [first, { ...second, agent: "review", model, answer: "Recovered.", duration: 300 }],
    })
  })

  test("a restored completed thread uses its last answer, not the legacy root answer", () => {
    const saved: BtwSavedChat = {
      id: "c1", ...first, turns: [first, { ...second, answer: "Second.", duration: 100 }],
    }

    expect(btwChatView(createBtwState(), [saved], "s1", "c1")).toMatchObject({
      phase: "answered", question: "Why?", agent: "build", answer: "Second.", duration: 100,
    })
    expect(transitionBtw(createBtwState(), retried(saved)).effects).toEqual([])
  })

  test("failed live follow-ups retain history, reject stale replies, and retry without appending", () => {
    const failed = play(createBtwState(), asked, succeeded(1, "Because."), followup, {
      type: "generate.failed", sessionKey: "s1", id: "c1", attempt: 2, message: "Offline",
    }).state

    const retry = transitionBtw(failed, retried())

    expect(retry.effects).toEqual([
      { type: "generate", id: "c1", attempt: 3, question: "How?", history: [first] },
    ])
    expect(transitionBtw(retry.state, succeeded(2, "Late")).state).toBe(retry.state)
    expect(btwChatView(retry.state, undefined, "s1", "c1")).toMatchObject({ turns: [first, second] })
  })

  test("closing a follow-up aborts its attempt without touching another thread", () => {
    const running = play(
      createBtwState(), asked, succeeded(1, "Because."), followup, { ...asked, id: "c2" },
    ).state

    const closed = transitionBtw(running, { type: "chat.removed", sessionKey: "s1", id: "c1" })

    expect(closed.effects).toEqual([{ type: "abort", attempt: 2 }, { type: "delete-chat", id: "c1" }])
    expect(transitionBtw(closed.state, succeeded(2, "Late")).state).toBe(closed.state)
    expect(btwChatView(closed.state, undefined, "s1", "c2")).toMatchObject({ phase: "running" })
  })
})

describe("requests", () => {
  test("an answer is trimmed, timed from the question and stored", () => {
    const result = transitionBtw(play(createBtwState(), asked).state, succeeded(1, "  Direct answer  "))

    expect(btwChatView(result.state, undefined, "s1", "c1")).toMatchObject({
      phase: "answered",
      answer: "Direct answer",
      duration: 450,
    })
    expect(result.effects).toEqual([
      { type: "abort", attempt: 1 },
      { type: "persist-answer", id: "c1", answer: "Direct answer", duration: 450, agent: "build", model },
    ])
    expect(
      btwChatView(transitionBtw(play(createBtwState(), asked).state, succeeded(1, "x", 10)).state, [], "s1", "c1"),
    ).toMatchObject({ duration: 0 })
  })

  test("asking stores the question, opens its tab and starts one attempt", () => {
    expect(transitionBtw(createBtwState(), asked).effects).toEqual([
      { type: "persist-question", id: "c1", question: "Why?", created: 1_000, agent: "build", model },
      { type: "open-tab", id: "c1" },
      { type: "generate", id: "c1", attempt: 1, question: "Why?" },
    ])

    const running = play(createBtwState(), asked).state

    expect(transitionBtw(running, asked).state).toBe(running)
    expect(transitionBtw(createBtwState(), { ...asked, question: "  " }).effects).toEqual([])
  })

  test("retry starts only from a failure", () => {
    const running = play(createBtwState(), asked).state
    const answered = transitionBtw(running, succeeded(1, "A")).state

    expect(transitionBtw(running, retried()).state).toBe(running)
    expect(transitionBtw(answered, retried()).state).toBe(answered)
    expect(transitionBtw(createBtwState(), retried()).effects).toEqual([])
    expect(transitionBtw(createBtwState(), retried({ id: "c1", question: "Why?", answer: "A" })).effects).toEqual([])
  })

  test("results of an earlier attempt never settle a retry", () => {
    const retrying = play(
      createBtwState(),
      asked,
      { type: "generate.failed", sessionKey: "s1", id: "c1", attempt: 1 },
      retried(),
    ).state

    const stale: BtwEvent[] = [
      succeeded(1, "Old"),
      { type: "generate.failed", sessionKey: "s1", id: "c1", attempt: 1, message: "Old" },
    ]

    stale.forEach((event) => expect(transitionBtw(retrying, event).state).toBe(retrying))
  })

  test("a server error keeps its message until the retry, and a blank message reads as none", () => {
    const failed = play(createBtwState(), asked, {
      type: "generate.failed",
      sessionKey: "s1",
      id: "c1",
      attempt: 1,
      message: " 429 Too Many Requests ",
    }).state

    expect(btwChatView(failed, [], "s1", "c1")).toMatchObject({
      failure: { reason: "error", message: "429 Too Many Requests" },
    })
    expect(btwChatView(transitionBtw(failed, retried()).state, [], "s1", "c1").phase).toBe("running")

    const blank = play(createBtwState(), asked, {
      type: "generate.failed",
      sessionKey: "s1",
      id: "c1",
      attempt: 1,
      message: "  ",
    }).state

    expect(btwChatView(blank, [], "s1", "c1")).toMatchObject({ failure: { reason: "error", message: undefined } })
  })
})

describe("exits", () => {
  test("closing a running chat's tab ends its request and forgets it", () => {
    const removed = transitionBtw(play(createBtwState(), asked).state, {
      type: "chat.removed",
      sessionKey: "s1",
      id: "c1",
    })

    expect(removed.effects).toEqual([
      { type: "abort", attempt: 1 },
      { type: "delete-chat", id: "c1" },
    ])
    expect(removed.state).toEqual({ status: "active", issued: 1, sessions: new Map() })
    expect(transitionBtw(removed.state, succeeded(1, "Late")).state).toBe(removed.state)

    const restored = createBtwState()
    const forgotten = transitionBtw(restored, { type: "chat.removed", sessionKey: "s1", id: "c1" })

    expect(forgotten.state).toBe(restored)
    expect(forgotten.effects).toEqual([{ type: "delete-chat", id: "c1" }])
  })

  test("closing a session ends only its requests", () => {
    const both = play(createBtwState(), asked, { ...asked, sessionKey: "s2", id: "c2" }).state
    const pruned = transitionBtw(both, { type: "sessions.pruned", keep: new Set(["s2"]) })

    expect(pruned.effects).toEqual([{ type: "abort", attempt: 1 }])
    expect(btwChatView(pruned.state, undefined, "s1", "c1")).toEqual({ phase: "loading" })
    expect(btwChatView(pruned.state, undefined, "s2", "c2").phase).toBe("running")
    expect(transitionBtw(pruned.state, { type: "sessions.pruned", keep: new Set(["s2"]) }).state).toBe(pruned.state)
  })

  test("disposing ends every request and ignores everything after", () => {
    const disposed = transitionBtw(play(createBtwState(), asked, { ...asked, sessionKey: "s2", id: "c2" }).state, {
      type: "disposed",
    })

    expect(disposed.state).toEqual({ status: "disposed" })
    expect(disposed.effects).toEqual([
      { type: "abort", attempt: 1 },
      { type: "abort", attempt: 2 },
    ])
    const later: BtwEvent[] = [asked, retried(), succeeded(1, "Late"), { type: "disposed" }]

    later.forEach((event) => expect(transitionBtw(disposed.state, event).state).toBe(disposed.state))
  })
})
