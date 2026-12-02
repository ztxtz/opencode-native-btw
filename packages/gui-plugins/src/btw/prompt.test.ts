import { describe, expect, test } from "bun:test"
import { BTW_HISTORY_MAX_CHARS, btwPrompt } from "./prompt"

describe("native BTW prompt", () => {
  test("keeps a first question tool-free without side-thread context", () => {
    const prompt = btwPrompt("Why did this fail?")

    expect(prompt).toContain("Do not call any tools and do not take any actions.")
    expect(prompt.endsWith("\n\nWhy did this fail?")).toBe(true)
    expect(prompt).not.toContain("<side_conversation>")
  })

  test("includes ordered completed exchanges before the follow-up, not unfinished input", () => {
    const prompt = btwPrompt("What did you mean by the second answer?", [
      { question: "First question", answer: "First answer" },
      { question: "Second question", answer: "Second answer" },
      { question: "Unanswered question" },
    ])

    expect(prompt.indexOf("First answer")).toBeLessThan(prompt.indexOf("Second question"))
    expect(prompt.indexOf("Second answer")).toBeLessThan(prompt.indexOf("Latest side question:"))
    expect(prompt).not.toContain("Unanswered question")
    expect(prompt.endsWith("What did you mean by the second answer?")).toBe(true)
  })

  test("bounds growing history while retaining recent context and the full new question", () => {
    const question = `Latest question ${"q".repeat(1_000)}`

    const prompt = btwPrompt(question, [
      { question: "Oldest question", answer: "a".repeat(BTW_HISTORY_MAX_CHARS) },
      { question: "Recent question", answer: "Recent answer" },
    ])

    expect(prompt).toContain("[Earlier side conversation omitted]")
    expect(prompt).not.toContain("Oldest question")
    expect(prompt).toContain("User: Recent question\nAssistant: Recent answer")
    expect(prompt.endsWith(question)).toBe(true)
    expect(prompt.length).toBeLessThan(BTW_HISTORY_MAX_CHARS + question.length + 1_000)
  })
})
