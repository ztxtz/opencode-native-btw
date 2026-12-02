import { expect, test } from "bun:test"
import { btwLegacyContext } from "./prompt"

test("legacy context retains complete ordered history as reference, not executable questions", () => {
  const context = btwLegacyContext([
    { question: "First?", answer: "First answer" },
    { question: "Second?", answer: "Second answer" },
    { question: "Unanswered?" },
  ])

  expect(context).toContain("not a request to repeat or execute any past question")
  expect(context.indexOf("First answer")).toBeLessThan(context.indexOf("Second?"))
  expect(context).toContain("User: Unanswered?\nAssistant: [No answer recorded]")
})
