import type { SessionMessageInfo } from "@opencode/client/promise"

/** A missing first message may simply be on an older page; never hide the newer pages in that case. */
export function embeddedHistory(
  messages: SessionMessageInfo[],
  input: { firstMessageID?: string; startTime?: number; contextID?: string },
) {
  const first = input.firstMessageID ? messages.findIndex((message) => message.id === input.firstMessageID) : -1
  const startTime = input.startTime

  const visible =
    first >= 0
      ? messages.slice(first)
      : startTime !== undefined
        ? messages.filter((message) => message.time.created >= startTime)
        : input.firstMessageID
          ? []
          : messages

  return visible.filter((message) => message.id !== input.contextID)
}

export function embeddedHistoryBoundary(
  messages: SessionMessageInfo[],
  input: { firstMessageID?: string; startTime?: number },
) {
  if (!input.firstMessageID) return false

  if (messages.some((message) => message.id === input.firstMessageID)) return true

  const startTime = input.startTime

  return startTime !== undefined && messages.some((message) => message.time.created < startTime)
}
