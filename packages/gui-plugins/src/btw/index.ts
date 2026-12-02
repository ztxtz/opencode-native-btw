import { Schema } from "effect"
import { Plugin, Store } from "@opencode/plugin/gui"
import en from "./i18n/en"

const ChatModel = Schema.Struct({
  providerID: Schema.String,
  id: Schema.String,
  variant: Schema.optional(Schema.String),
})

const Turn = Schema.Struct({
  question: Schema.String,
  answer: Schema.optional(Schema.String),
  agent: Schema.optional(Schema.String),
  model: Schema.optional(ChatModel),
  created: Schema.optional(Schema.Number),
  duration: Schema.optional(Schema.Number),
})

const Chats = Schema.Struct({
  chats: Schema.Array(
    Schema.Struct({
      id: Schema.String,
      question: Schema.String,
      answer: Schema.optional(Schema.String),
      agent: Schema.optional(Schema.String),
      model: Schema.optional(ChatModel),
      created: Schema.optional(Schema.Number),
      duration: Schema.optional(Schema.Number),
      turns: Schema.optional(Schema.Array(Turn)),
      native: Schema.optional(Schema.Boolean),
      firstMessageID: Schema.optional(Schema.String),
      contextID: Schema.optional(Schema.String),
      forkID: Schema.optional(Schema.String),
      startTime: Schema.optional(Schema.Number),
      prepared: Schema.optional(Schema.Boolean),
    }),
  ),
})

export default Plugin.define({
  stores: {
    // Legacy question/answer fields remain readable; turns holds the full thread after its first follow-up.
    chats: Store.session(Chats, { chats: [] }),
  },
  i18n: { en },
})
