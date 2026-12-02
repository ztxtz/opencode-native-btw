import { expect, test } from "@playwright/test"
import type { OpenCodeEvent, SessionMessageInfo } from "@opencode/client/promise"
import type { Schema } from "effect"
import { base64Encode } from "@opencode/util/encode"
import { pageMessagesFrom, provider, sessionHref, workspaceKey } from "../utils/app"
import { openSession } from "../utils/workspace"
import {
  assistantMessage,
  inboxDelivered,
  inboxEnqueued,
  messageUpdated,
  partUpdated,
  status,
  stepStarted,
  toolPart,
  userMessage,
  userText,
  validateTimelineEvent,
} from "../utils/timeline"

test.use({ viewport: { width: 1440, height: 900 } })

test("native /btw uses the real composer and an independent tool session, never the parent", async ({ page }) => {
  const parentID = "ses_btw_native"
  const forkID = `${parentID}_fork`
  const prompts: { sessionID: string; body: Schema.JsonObject }[] = []
  const interrupts: string[] = []
  const switches: { sessionID: string; body: Schema.JsonObject }[] = []
  const replies: { sessionID: string; permissionID: string; body: unknown }[] = []

  const histories = new Map<string, SessionMessageInfo[]>([
    [parentID, [userMessage([userText("Parent history stays in the main timeline")])]],
    [forkID, [userMessage([userText("Parent history stays in the main timeline")])]],
  ])

  const running: Record<string, { type: string }> = {}
  const permissions: Record<string, unknown[]> = {}

  const workspace = await openSession(page, {
    name: "BtwNative",
    sessions: [{ id: parentID, title: "Native parent", agent: "build", model: { providerID: "opencode", id: "test" } }],
    provider: provider({ id: "test", name: "Test" }, { id: "other", name: "Other model" }),
    pageMessages: pageMessagesFrom(Object.fromEntries(histories)),
    sessionStatus: running,
    sessionPermissions: permissions,
    onPrompt: (input) => prompts.push(input),
    onInterrupt: (input) => interrupts.push(input.sessionID),
    onSwitchModel: (input) => switches.push(input),
    onPermissionReply: (input) => replies.push(input),
  })

  const panel = page.locator('[data-slot="session-btw-panel"]')

  const mainPrompt = page
    .getByRole("textbox", { name: "Prompt", exact: true })
    .and(page.locator(':not([data-slot="session-btw-panel"] *)'))

  const mainComposer = page
    .locator('[data-component="composer"]')
    .and(page.locator(':not([data-slot="session-btw-panel"] *)'))

  await mainPrompt.fill("/btw")
  await page.locator('[data-suggestion-id="btw.ask"]').click()
  await mainPrompt.press("Enter")
  await expect(page.getByText("Add a question after /btw", { exact: true })).toBeVisible()
  expect(prompts).toEqual([])
  await mainPrompt.fill("/btw inspect the repository")
  await mainPrompt.press("Enter")

  const sidePrompt = panel.getByRole("textbox", { name: "Prompt", exact: true })
  const sideComposer = panel.locator('[data-component="composer"]')
  await expect(sidePrompt).toBeEditable()
  await expect.poll(() => prompts.map((input) => input.sessionID)).toEqual([forkID])
  expect(prompts[0]?.body.text).toBe("inspect the repository")
  await expect(page).toHaveURL(new RegExp(`${sessionHref(parentID)}$`))
  const fork = workspace.sessions.find((item) => item.id === forkID)
  expect(fork).toMatchObject({ metadata: { hidden: true, embedded: true, sourceSessionID: parentID } })
  expect(fork).toMatchObject({ parentID: undefined, time: { archived: expect.any(Number) } })
  await expect(panel.getByText("Parent history stays in the main timeline", { exact: true })).toHaveCount(0)
  await expect(mainComposer.getByRole("button", { name: "Test Free", exact: true })).toBeVisible()
  await expect(sideComposer.getByRole("button", { name: "Test Free", exact: true })).toBeVisible()
  await expect(sideComposer.getByRole("button", { name: "Send", exact: true })).toBeVisible()

  await mainPrompt.fill("/model")
  await expect(page.locator('[data-suggestion-id="model.choose"]')).toHaveCount(1)
  await expect(page.locator('[data-suggestion-id="model.choose"]')).toHaveAttribute("data-active", "")
  await mainPrompt.press("Escape")
  await mainPrompt.fill("Unsent parent draft")
  await sidePrompt.fill("Unsent side draft")
  await sideComposer.getByRole("button", { name: "Test Free", exact: true }).click()
  const picker = page.getByRole("dialog", { name: "Select model", exact: true })
  await picker.getByRole("button", { name: "Other model Free", exact: true }).click()
  await expect(sideComposer.getByRole("button", { name: /Other model/ })).toBeVisible()
  await expect(mainComposer.getByRole("button", { name: "Test Free", exact: true })).toBeVisible()
  await expect(mainPrompt).toHaveText("Unsent parent draft")
  expect(switches.every((input) => input.sessionID === forkID)).toBe(true)

  const initial = prompts[0]!
  const initialID = String(initial.body.id)

  const tool = toolPart(
    "tool_btw_read",
    "shell",
    "completed",
    { command: "git status" },
    {
      output: "SIDE TOOL OUTPUT: clean working tree",
      title: "git status",
    },
  )

  const toolEvents = partUpdated({ ...tool, messageID: "msg_btw_tool" })
  const response = assistantMessage([tool], { id: "msg_btw_tool", parentID: initialID, created: Date.now() + 1 })

  histories
    .get(forkID)!
    .push(userMessage([userText("inspect the repository")], { id: initialID, created: Date.now() }), response)
  running[parentID] = { type: "running" }
  running[forkID] = { type: "running" }
  await workspace.push([status("busy", 1, parentID)])
  await stream(workspace, forkID, [
    inboxEnqueued({
      sessionID: forkID,
      inboxID: initialID,
      item: { type: "user", payload: { text: "inspect the repository" }, delivery: "steer" },
    }),
    inboxDelivered({ sessionID: forkID, inboxID: initialID }),
    stepStarted(response),
    ...toolEvents,
    messageUpdated(response),
    status("idle", 1, forkID),
  ])
  await panel.getByRole("button", { name: "Used 1 Shell", exact: true }).click()
  await panel.getByRole("button", { name: "Shell git status", exact: true }).click()
  await expect(panel.getByText("SIDE TOOL OUTPUT: clean working tree", { exact: false })).toBeVisible()
  await expect(
    page
      .getByText("SIDE TOOL OUTPUT: clean working tree", { exact: false })
      .and(page.locator(':not([data-slot="session-btw-panel"] *)')),
  ).toHaveCount(0)

  permissions[forkID] = [
    {
      id: "perm_btw",
      sessionID: forkID,
      permission: "shell",
      patterns: ["git diff"],
      metadata: {},
      always: [],
    },
  ]
  await workspace.push([
    {
      id: "evt_btw_permission",
      created: Date.now(),
      type: "permission.asked",
      location: { directory: workspace.directory },
      data: { id: "perm_btw", sessionID: forkID, action: "shell", resources: ["git diff"], save: [], metadata: {} },
    },
  ])
  const dock = panel.locator('[data-component="dock-prompt"][data-kind="permission"]')
  await expect(dock).toBeVisible()
  await expect(page.locator('[data-component="dock-prompt"][data-kind="permission"]')).toHaveCount(1)
  await expect(mainPrompt).toHaveText("Unsent parent draft")
  await dock.getByRole("button", { name: "Allow once", exact: true }).click()
  await expect(dock).toHaveCount(0)
  expect(replies).toEqual([{ sessionID: forkID, permissionID: "perm_btw", body: { decision: "once" } }])

  await sidePrompt.fill("")
  await mainPrompt.fill("")
  await workspace.push([status("busy", 1, forkID)])
  await expect(sideComposer.getByRole("button", { name: "Stop", exact: true })).toBeVisible()
  await expect(mainComposer.getByRole("button", { name: "Stop", exact: true })).toBeVisible()
  await sideComposer.getByRole("button", { name: "Stop", exact: true }).click()
  await expect.poll(() => interrupts).toEqual([forkID])
  await expect(mainComposer.getByRole("button", { name: "Stop", exact: true })).toBeVisible()
  expect(prompts.filter((input) => input.sessionID === parentID)).toEqual([])
  await page.getByRole("banner").getByRole("button", { name: "Search sessions", exact: true }).click()
  const search = page.getByRole("dialog")

  const archived = page.waitForResponse((response) => {
    const url = new URL(response.url())

    return (
      url.pathname === "/api/session" &&
      url.searchParams.get("archived") === "true" &&
      url.searchParams.get("search") === "Native parent"
    )
  })

  await search.getByRole("combobox").fill("Native parent")
  await archived
  await expect(search.getByRole("option")).toHaveCount(1)
  await expect(search.getByRole("option", { name: /Native parent/ })).toBeVisible()
})

test("keeps native /btw threads, drafts and follow-ups independent and restores their histories", async ({ page }) => {
  const parentID = "ses_btw_threads"
  const firstID = `${parentID}_fork`
  const secondID = `${parentID}_fork_2`
  const prompts: { sessionID: string; body: Schema.JsonObject }[] = []
  const running: Record<string, { type: string }> = {}
  const permissions: Record<string, unknown[]> = {}
  const interrupts: string[] = []

  const histories = new Map<string, SessionMessageInfo[]>([
    [parentID, [userMessage([userText("Parent transcript")])]],
    [firstID, []],
    [secondID, []],
  ])

  const workspace = await openSession(page, {
    name: "BtwThreads",
    sessions: [{ id: parentID, title: "Side threads" }],
    pageMessages: pageMessagesFrom(Object.fromEntries(histories)),
    onPrompt: (input) => prompts.push(input),
    sessionStatus: running,
    sessionPermissions: permissions,
    onPermissionReply: () => undefined,
    onInterrupt: (input) => interrupts.push(input.sessionID),
  })

  const panel = page.locator('[data-slot="session-btw-panel"]')

  const main = page
    .getByRole("textbox", { name: "Prompt", exact: true })
    .and(page.locator(':not([data-slot="session-btw-panel"] *)'))

  const side = panel.getByRole("textbox", { name: "Prompt", exact: true })
  const first = page.getByRole("tab", { name: "first question", exact: true })
  const second = page.getByRole("tab", { name: "second question", exact: true })

  await main.fill("/btw first question")
  await main.press("Enter")
  await expect.poll(() => prompts.length).toBe(1)
  await expect(side).toBeEditable()
  await workspace.push([status("busy", 1, firstID)])
  await expect(panel.getByRole("button", { name: "Stop", exact: true })).toBeVisible()
  await answer(workspace, histories, prompts[0]!, "First answer")
  await expect(panel.getByText("First answer", { exact: true })).toBeVisible()
  await side.fill("First thread draft")
  await main.fill("/btw second question")
  await main.press("Enter")
  await expect.poll(() => prompts.length).toBe(2)
  await expect(side).toBeEditable()
  await answer(workspace, histories, prompts[1]!, "Second answer")
  await expect(panel.getByText("Second answer", { exact: true })).toBeVisible()
  await expect(side).toHaveText("")
  await side.fill("Second thread draft")
  await first.click()
  await expect(side).toHaveText("First thread draft")
  await expect(panel.getByText("Second answer", { exact: true })).toHaveCount(0)
  await side.fill("Explain the first answer")
  await side.press("Shift+Enter")
  await side.pressSequentially("with an example")
  await expect(side).toHaveText("Explain the first answer\nwith an example")
  await side.press("Enter")
  await expect.poll(() => prompts.length).toBe(3)
  expect(prompts[2]?.sessionID).toBe(firstID)
  expect(prompts[2]?.body.text).toBe("Explain the first answer\nwith an example")
  await expect(panel.getByText("First answer", { exact: true })).toBeVisible()
  await expect(first).toHaveAttribute("data-selected", "")
  await answer(workspace, histories, prompts[2]!, "Follow-up answer")
  await expect(panel.getByText("Follow-up answer", { exact: true })).toBeVisible()
  await second.click()
  await expect(side).toHaveText("Second thread draft")
  await expect(panel.getByText("First answer", { exact: true })).toHaveCount(0)
  await first.click()

  await page.reload()
  await expect(first).toHaveAttribute("data-selected", "")
  await expect(panel.getByText("First answer", { exact: true })).toBeVisible()
  await expect(panel.getByText("Follow-up answer", { exact: true })).toBeVisible()

  // The newest page omits the first prompt; confirmed admission must not replay it on remount.
  histories.get(firstID)!.push(
    ...Array.from({ length: 30 }, (_, index) => {
      const created = Date.now() + index * 2
      const id = `msg_later_${index}`

      return [
        userMessage([userText(`Later question ${index}`)], { id, created }),
        assistantMessage([{ id: `prt_later_${index}`, type: "text", text: `Later answer ${index}` }], {
          id: `${id}_answer`,
          parentID: id,
          created: created + 1,
        }),
      ]
    }).flat(),
  )
  running[firstID] = { type: "running" }
  permissions[firstID] = [
    {
      id: "perm_restored",
      sessionID: firstID,
      permission: "shell",
      patterns: ["git status"],
      metadata: {},
      always: [],
    },
  ]
  const admitted = prompts.length
  await page.reload()
  await expect(first).toHaveAttribute("data-selected", "")
  const restoredDock = panel.locator('[data-component="dock-prompt"][data-kind="permission"]')
  await expect(restoredDock).toBeVisible()
  await expect(page.locator('[data-component="dock-prompt"][data-kind="permission"]')).toHaveCount(1)
  await restoredDock.getByRole("button", { name: "Allow once", exact: true }).click()
  await expect(panel.getByRole("button", { name: "Stop", exact: true })).toBeVisible()
  await panel.getByRole("button", { name: "Stop", exact: true }).click()
  await expect.poll(() => interrupts).toEqual([firstID])
  running[firstID] = { type: "idle" }
  await workspace.push([status("idle", 1, firstID)])
  await expect(panel.getByText("Later answer 29", { exact: true })).toBeVisible()
  expect(prompts).toHaveLength(admitted)
  await second.click()
  await expect(panel.getByText("Second answer", { exact: true })).toBeVisible()
  expect(new Set(prompts.map((input) => input.sessionID))).toEqual(new Set([firstID, secondID]))
  expect(new Set(prompts.map((input) => input.body.id)).size).toBe(3)
  await first.click({ button: "middle" })
  await expect(first).toHaveCount(0)
  await expect(second).toHaveAttribute("data-selected", "")
  await expect(panel.getByText("Second answer", { exact: true })).toBeVisible()
})

test("restores legacy tool-free answers as reference without replaying old questions", async ({ page }) => {
  const parentID = "ses_btw_legacy"
  const directory = "C:/OpenCode/BtwLegacy"
  const prompts: { sessionID: string; body: Schema.JsonObject }[] = []
  const synthetic: { sessionID: string; body: Schema.JsonObject }[] = []
  const chatID = "legacy-thread"
  const tab = `btw:${chatID}`

  await openSession(page, {
    name: "BtwLegacy",
    directory,
    sessions: [{ id: parentID, title: "Legacy parent" }],
    pageMessages: () => ({ items: [userMessage([userText("Parent history")])] }),
    onPrompt: (input) => prompts.push(input),
    onSynthetic: (input) => synthetic.push(input),
    seed: {
      panes: { [parentID]: { review: true } },
      storage: {
        [workspaceKey(base64Encode(directory), `session:${parentID}:plugin.btw.chats`).replace(":workspace:", ":")]: {
          chats: [
            {
              id: chatID,
              question: "Legacy question",
              answer: "Legacy answer",
              turns: [
                { question: "Legacy question", answer: "Legacy answer" },
                { question: "Legacy follow-up", answer: "Legacy follow-up answer" },
              ],
            },
          ],
        },
        "opencode.global.dat:layout": {
          sessionTabs: {
            [`local\u0000${base64Encode(directory)}/${parentID}`]: { all: [tab], active: tab, selected: { side: tab } },
          },
        },
      },
    },
  })

  const panel = page.locator('[data-slot="session-btw-panel"]')
  await expect(page.getByRole("tab", { name: "Legacy question", exact: true })).toBeVisible()
  await page.getByRole("tab", { name: "Legacy question", exact: true }).click()
  await expect(panel.getByText("Legacy answer", { exact: true })).toBeVisible()
  await expect(panel.getByText("Legacy follow-up answer", { exact: true })).toBeVisible()
  await expect(panel.getByRole("textbox", { name: "Prompt", exact: true })).toBeEditable()
  await expect.poll(() => synthetic.length).toBe(1)
  expect(synthetic[0]?.sessionID).toBe(`${parentID}_fork`)
  expect(synthetic[0]?.body.resume).toBe(false)
  expect(synthetic[0]?.body.text).toContain("Legacy follow-up answer")
  expect(prompts).toEqual([])
  await page.reload()
  await expect(panel.getByText("Legacy follow-up answer", { exact: true })).toBeVisible()
  expect(prompts).toEqual([])
  expect(new Set(synthetic.map((input) => input.body.id)).size).toBe(1)
})

async function answer(
  workspace: Awaited<ReturnType<typeof openSession>>,
  histories: Map<string, SessionMessageInfo[]>,
  input: { sessionID: string; body: Schema.JsonObject },
  text: string,
) {
  const id = String(input.body.id)
  const textEvents = partUpdated({ id: `prt_${id}`, messageID: `${id}_answer`, type: "text", text })

  const response = assistantMessage([{ id: `prt_${id}`, type: "text", text }], {
    id: `${id}_answer`,
    parentID: id,
    created: Date.now() + 1,
  })

  histories
    .get(input.sessionID)!
    .push(userMessage([userText(String(input.body.text))], { id, created: Date.now() }), response)
  await stream(workspace, input.sessionID, [
    inboxEnqueued({
      sessionID: input.sessionID,
      inboxID: id,
      item: { type: "user", payload: { text: String(input.body.text) }, delivery: "steer" },
    }),
    inboxDelivered({ sessionID: input.sessionID, inboxID: id }),
    stepStarted(response),
    ...textEvents,
    messageUpdated(response),
    status("idle", 1, input.sessionID),
  ])
}

async function stream(
  workspace: Awaited<ReturnType<typeof openSession>>,
  sessionID: string,
  events: readonly OpenCodeEvent[],
) {
  await workspace.push(
    events.map((event) => {
      const input = {
        ...event,
        created: Date.now(),
        location: { directory: workspace.directory },
        data: { ...event.data, sessionID },
      }

      if ("durable" in input) input.durable = { ...input.durable, aggregateID: sessionID }

      return validateTimelineEvent(input)
    }),
  )
}
