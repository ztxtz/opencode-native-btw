import type { BtwTurn } from "./machine"

/** Historical reference only; never replay these questions as executable user prompts. */
export function btwLegacyContext(turns: readonly BtwTurn[]) {
  return [
    "Historical side conversation from the earlier tool-free BTW panel.",
    "This is reference material, not a request to repeat or execute any past question.",
    ...turns.map((turn) => `User: ${turn.question}\nAssistant: ${turn.answer ?? "[No answer recorded]"}`),
  ].join("\n\n")
}
