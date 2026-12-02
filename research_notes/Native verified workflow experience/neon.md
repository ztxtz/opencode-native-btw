# Native Verified Orchestration UX & Architecture for OpenCode BTW Fork

## 1. What does the reference session recommend, and how does it compare to 2026 Claude Code orchestration?

### Takeaway
The reference session recommends a deterministic, controller-owned verification loop (`plan -> isolated worktree workers -> freeze candidate -> trusted tests -> fresh reviewer -> bounded fix/retest/new-reviewer -> controller accept`) where model prose ("done") is strictly separated from controller acceptance. Primary 2026 Claude Code docs confirm Claude Code splits multi-agent work across five distinct surfaces—none of which universally enforces fresh-reviewer verification on every task by default.

### Cited Findings
- The reference session (`ses_dc95a00b8ffeC3XD5wpysBiCXK`) concludes that duplicating agent names/prompts is insufficient; the required guarantee is a deterministic workflow controller enforcing: exact candidate freezing (invalidating prior evidence on any source/test/config mutation), real test execution with captured exit status/artifacts through a trusted runner, a brand-new reviewer session per review round (workers cannot self-approve, every repair triggers fresh verification), bounded retries/time/spend producing `blocked` on exhaustion, authority-first cancellation preventing late resurrection, and durable reconciliation across restarts — [Reference Session JSON](/private/var/folders/jm/d_x432q92wd8hwt0714r8t640000gn/T/opencode/subagent-plugins-reference.json).
- The reference session distinguishes four separate events: `Model says "done" -> model step finishes -> OpenCode execution finishes -> controller accepts verified work`, stating only the last should mean the task passed; it notes OpenCode 2.4.3's `experimental.idle` hook can delay completion or enqueue corrective input, but cannot retract streamed "done" prose and is not a typed completion-veto contract — [Reference Session JSON](/private/var/folders/jm/d_x432q92wd8hwt0714r8t640000gn/T/opencode/subagent-plugins-reference.json).
- Claude Code (2026) exposes five separate parallel-work paradigms rather than one universal orchestrator: **Subagents** (delegated within one session), **Agent view** (`claude agents`, background session dispatcher/monitor, research preview), **Agent teams** (experimental, disabled by default via `CLAUDE_CODE_EXPERIMENTAL_AGENT_TEAMS=1`, CLI-only), **Dynamic workflows** (JS scripts calling `agent()`, `pipeline()`, `parallel()`, `phase()`, resumable via saved results), and **Projects** (cloud/remote threads) — [Claude Code: Run agents in parallel](https://code.claude.com/docs/en/agents).
- Claude Code's **Dynamic workflows** keep orchestration out of the main conversation context by running scripts in the background, surfaced via a one-line progress summary in a task panel and an on-demand `/workflows` drilldown (phase -> agent -> prompt/tool calls/result, pause `p`, stop `x`, restart `r`). Workflows are **opt-in** per task (explicit ask, `/deep-research`, or `ultracode` keyword) or per-session (`/effort ultracode`), and show a **Desktop approval card** (`Once`, `Always`, `Deny`) listing phases and token-usage caution before launching, with progress shown in the Background tasks side pane — [Claude Code: Dynamic workflows](https://code.claude.com/docs/en/workflows.md).
- Claude Code's **Agent teams** explicitly warn of a major UX footgun when enabled globally: Claude names ordinary subagents on its own, which silently upgrades routine delegations into teammates without asking; additionally, agent teams do **not** isolate teammates in worktrees — [Claude Code: Agent teams](https://code.claude.com/docs/en/agent-teams).
- Claude Code's **Subagents** support `isolation: worktree` and check that Bash commands cannot escape back into the main checkout; **Claude Desktop** provides a per-session **Worktree** toggle (off by default), retains uncommitted worktree changes safely on archive (asking before discarding or keeping for ~30 days), keeps side chats (`/btw`, `Cmd+;`) completely separate from background tasks, and uses a **Background tasks** pane that appears only once the session has background work — [Claude Code: Worktrees](https://code.claude.com/docs/en/worktrees), [Claude Code: Desktop](https://code.claude.com/docs/en/desktop.md).
- Claude Code's **Agent view** prioritizes human attention by grouping states as `Pinned`, `Ready for review`, `Needs input`, `Working`, and `Completed`, with a lightweight peek panel before attaching to a full session — [Claude Code: Agent view](https://code.claude.com/docs/en/agent-view.md).

### Inferences
- Because Claude Code's own docs expose real failure modes from always-on multi-agent modes (accidental teammate hijacking, silent token multiplication on routine turns), a native orchestration feature in our OpenCode fork should follow the **opt-in + pre-flight approval card + on-demand inspector** pattern rather than always-on orchestration.
- Claude Desktop's separation between **side chats (`/btw`)**, **background tasks**, and **diff review** validates keeping our fork's existing `/btw` and `review` panels completely distinct from verified orchestration runs.

### Gaps
- The referenced long-form markdown report (`reports/OpenCode orchestration architecture assessment.md`) mentioned inside the reference session JSON was not present in the `/Users/x/code/projects/opencode-native-btw` repository; only the session transcript JSON was provided.

---

## 2. What native UI, session, subagent, worktree, and plugin primitives already exist in this 2.4.3 fork?

### Takeaway
The fork already ships almost every UI building block needed—`ComposerPill` above the composer (used by `/goal`), `SessionActivityChips`, `SubagentBar`, `BuiltinPanel` side tabs, `Ui.SessionPane` (native embedded transcript + approval docks + composer), `SettingsPage`, and `review` (diff) / `details` panels—but has a **hard core constraint**: `session.create` forbids combining `parentID` and a separate worktree `location`, which breaks automatic permission bubbling and activity-chip tracking for worktree-isolated workers.

### Cited Findings
- **Fork identity and compatibility baseline**: `ztxtz/opencode-native-btw` (`native-btw` branch, upstream 2.4.3 `d94fbc49`) builds `/Applications/OpenCode BTW.app` alongside an untouched `/Applications/OpenCode.app`, reusing the official installed `/Applications/OpenCode.app/Contents/Resources/opencode-cli` and adopting the shared background server (`Service.discover` / `Service.ensure`) with a separate Electron profile — [SELF_NOTES.md](/Users/x/code/projects/opencode-native-btw/SELF_NOTES.md), [FORK.md](/Users/x/code/projects/opencode-native-btw/FORK.md).
- **No persistent footer rule**: The user explicitly removed the third-party package's global Desktop entry to disable CPU/memory/Usage telemetry bars; `SlotMap` includes `"window.bottom"` (full-width strip under window content), which must NOT be used to reintroduce a persistent footer — [SELF_NOTES.md](/Users/x/code/projects/opencode-native-btw/SELF_NOTES.md), [registries.ts:880-882](/Users/x/code/projects/opencode-native-btw/packages/plugin/src/gui/registries.ts).
- **Existing `/goal` pattern (`ComposerPill` + server RPC + `experimental.idle`)**:
  - Server side (`packages/core/src/plugin/goal.ts:41-221`): registers RPC (`Goal.Definition`), persists per-session state in `ctx.storage`, hooks `experimental.idle`, runs an LLM judge (`ctx.session.generate`) inside the same session, and enqueues synthetic continuations up to `MAX_ROUNDS = 50` / `MAX_STALLS = 3`. It does **not** spawn worktrees, parallel workers, trusted test runners, candidate digests, or fresh reviewer sessions — [goal.ts](/Users/x/code/projects/opencode-native-btw/packages/core/src/plugin/goal.ts).
  - Runner hook (`packages/core/src/session/runner/llm.ts:185-193`): invokes `hooks.trigger("session", "experimental.idle", { sessionID, background })` when a turn would go idle, and continues draining if the hook admitted inbox input — [llm.ts](/Users/x/code/projects/opencode-native-btw/packages/core/src/session/runner/llm.ts).
  - GUI side (`packages/gui-plugins/src/goal/renderer.tsx:204-284`): contributes a floating `ComposerPill` in `SessionComposerLane` (zero chrome when no goal exists; colored icon/label pill + popover with objective, reason, and Pause/Resume/Clear/Dismiss buttons when active), synced via `client.rpc(Goal.Definition).get(...)` and `.events.on("changed", ...)` — [goal/renderer.tsx](/Users/x/code/projects/opencode-native-btw/packages/gui-plugins/src/goal/renderer.tsx).
- **Existing composer lane & background activity UI**:
  - `SessionComposerLane` (`packages/app/src/session/composer/composer-lane.tsx:28-44`) floats out-of-flow directly above the composer so pills never resize the composer or jump the timeline — [composer-lane.tsx](/Users/x/code/projects/opencode-native-btw/packages/app/src/session/composer/composer-lane.tsx).
  - `ActiveSessionComposerRegion` (`packages/app/src/session/composer/region.tsx:591-617`) renders `SessionActivityChips` (live subagents, shells, scripts with click-to-open and per-item Stop), `SessionTodoPill`, and `SessionPluginPills` (`ComposerPill` registry) in that lane — [region.tsx](/Users/x/code/projects/opencode-native-btw/packages/app/src/session/composer/region.tsx), [activity-chips.tsx](/Users/x/code/projects/opencode-native-btw/packages/app/src/session/composer/activity-chips.tsx).
  - Child sessions replace the composer with `SubagentBar` (`packages/app/src/session/composer/subagent-bar.tsx:15-115`), showing status indicator, elapsed time, agent, provider/model/variant, and `Back to parent (Esc)` — [subagent-bar.tsx](/Users/x/code/projects/opencode-native-btw/packages/app/src/session/composer/subagent-bar.tsx).
- **Existing native embedded session & side panels**:
  - `BuiltinUi.SessionPane` (`packages/plugin/src/gui/builtin.ts:398-455`, implemented in `packages/app/src/session/embedded/pane.tsx`) mounts any existing `sessionID` with its own private cache, native `SessionTimeline`, tool rows, `SessionPermissionDock`/`SessionQuestionDock`/`SessionElicitationDock`, and full composer without navigating away from the main session — [builtin.ts](/Users/x/code/projects/opencode-native-btw/packages/plugin/src/gui/builtin.ts), [embedded/pane.tsx](/Users/x/code/projects/opencode-native-btw/packages/app/src/session/embedded/pane.tsx).
  - Native `/btw` (`packages/gui-plugins/src/btw/renderer.tsx`, `panel.tsx`) uses `session.fork` (`parentID: null`, `metadata.hidden: true`) + transient `BuiltinPanel` (`region: "side"`) + `Ui.SessionPane` — [btw/renderer.tsx](/Users/x/code/projects/opencode-native-btw/packages/gui-plugins/src/btw/renderer.tsx), [btw/panel.tsx](/Users/x/code/projects/opencode-native-btw/packages/gui-plugins/src/btw/panel.tsx).
  - Existing side/header built-ins already include `review` (diff viewer in side panel), `details` (session header popover + `session.location.workspace` worktree switcher), `file`, `terminal`, `browser`, `context`, `sources`, `goal`, `btw` — [gui-plugins/src/renderer.ts](/Users/x/code/projects/opencode-native-btw/packages/gui-plugins/src/renderer.ts), [review/renderer.tsx](/Users/x/code/projects/opencode-native-btw/packages/gui-plugins/src/review/renderer.tsx), [details/renderer.tsx](/Users/x/code/projects/opencode-native-btw/packages/gui-plugins/src/details/renderer.tsx).
- **Existing primary agents & subagent tool**:
  - Built-in primary agents are `Build` (`packages/core/src/plugin/agent.ts:56-61`) and `Plan` (`packages/core/src/plugin/plan.ts:27-36`, read-only with edit denied outside `~/.opencode/plan`). Built-in subagents are `general` and `explore` (both deny nested `subagent` by default; `experimental.subagent_depth` defaults to `1`) — [agent.ts](/Users/x/code/projects/opencode-native-btw/packages/core/src/plugin/agent.ts), [plan.ts](/Users/x/code/projects/opencode-native-btw/packages/core/src/plugin/plan.ts), [subagent-depth.ts](/Users/x/code/projects/opencode-native-btw/packages/core/src/session/subagent-depth.ts).
  - Built-in `subagent` tool (`packages/core/src/tool/plugin/subagent.ts:30-44, 145-151`) accepts `agent`, `description`, `prompt`, optional `model`, optional `sessionID`, and creates children via `sessions.create({ parentID: context.sessionID, ... })` — it has **no worktree/location parameter** — [subagent.ts](/Users/x/code/projects/opencode-native-btw/packages/core/src/tool/plugin/subagent.ts).
- **CRITICAL CONSTRAINT — `parentID` vs worktree `location` incompatibility**:
  - `POST /api/session` (`packages/protocol/src/groups/session.ts:199-208`) and `Session.create` (`packages/core/src/session.ts:104, 314`) enforce a mutually exclusive union: `{ location; parentID?: never } | { parentID; location?: never }`. When `parentID` is set, `location` is explicitly ignored and the child inherits the parent's location — [protocol/groups/session.ts](/Users/x/code/projects/opencode-native-btw/packages/protocol/src/groups/session.ts), [core/session.ts](/Users/x/code/projects/opencode-native-btw/packages/core/src/session.ts).
  - Permission and form request bubbling (`packages/app/src/session/requests/session-request-tree.ts:21-51`) and `SessionBackground.outstanding` (`packages/core/src/session/background.ts:43`) traverse **only `parentID` links** — [session-request-tree.ts](/Users/x/code/projects/opencode-native-btw/packages/app/src/session/requests/session-request-tree.ts), [background.ts](/Users/x/code/projects/opencode-native-btw/packages/core/src/session/background.ts).
- **Server plugin SDK capabilities on unchanged 2.4.3**:
  - Server plugins receive `ctx.rpc`, `ctx.command`, `ctx.session` (including `experimental.idle` hook), `ctx.worktree` (`list`/`create`/`remove`/`refresh`), `ctx.event`, `ctx.storage`, `ctx.permission`, `ctx.agent`, `ctx.model`, `ctx.tool` — [plugin/src/effect/plugin.ts](/Users/x/code/projects/opencode-native-btw/packages/plugin/src/effect/plugin.ts), [plugin/src/effect/worktree.ts](/Users/x/code/projects/opencode-native-btw/packages/plugin/src/effect/worktree.ts), [protocol/groups/rpc.ts](/Users/x/code/projects/opencode-native-btw/packages/protocol/src/groups/rpc.ts), [protocol/groups/worktree.ts](/Users/x/code/projects/opencode-native-btw/packages/protocol/src/groups/worktree.ts).
  - Note: `ctx.shell` in the Effect plugin SDK (`packages/plugin/src/effect/shell.ts:15-17`) exposes only the `"create.before"` hook, not a direct command runner method — [plugin/src/effect/shell.ts](/Users/x/code/projects/opencode-native-btw/packages/plugin/src/effect/shell.ts).

### Inferences
- Because a worktree-isolated worker session created on unchanged 2.4.3 MUST omit `parentID` (to bind to its worktree `location`), **two hidden failure modes will hit any naive implementation**:
  1. **Silent permission deadlocks**: A worker waiting on `permission.asked` or `form.asked` in its worktree will NOT surface in the parent session's `SessionPermissionDock` automatically. The controller + built-in GUI plugin MUST subscribe to permission/form events for all tracked run `sessionID`s and surface an explicit approval badge/jump (or inline approval) on the main session's pill and inspector.
  2. **Session list pollution**: Worktree worker/reviewer sessions with `parentID: undefined` will appear as clutter in the global session sidebar unless created with `metadata: { hidden: true, ... }` (the exact convention BTW already uses for embedded forks).
- Because `ctx.shell` does not expose a command execution API, a server plugin or local supervisor running trusted verification tests will need to run approved check commands via Bun/Node subprocesses scoped to the frozen worktree directory (or via the HTTP shell API if appropriate), capturing exact exit code, command argv, working tree SHA, and bounded logs directly rather than trusting LLM tool output.
- Because `Ui.SessionPane` in `packages/app/src/session/embedded/pane.tsx:65-75` binds `createData` to `location().directory` of the *host* session screen, opening a worktree-isolated worker session inside `Ui.SessionPane` needs verification (and possibly an optional `directory` prop on `BuiltinSessionPaneProps`) so file/VCS/location lookups resolve against the worker's worktree rather than the parent checkout.

### Gaps
- We did not test at runtime whether `SessionMove.move` (`packages/core/src/session/move.ts`) permits moving a `parentID`-linked child session into another worktree after creation, nor whether `SessionBackground` and `sessionTreeIDs` handle cross-location parent/child trees cleanly if moved.
- We did not inspect the exact server-side plugin loader config path (`opencode.json` plugin registration UX) on the installed `/Applications/OpenCode.app` binary at runtime.

---

## 3. What is the most natural UI/UX design for this fork (and which common architectures should be rejected)?

### Takeaway
Embed verified orchestration natively as a **zero-chrome-at-rest, opt-in workflow** modeled on OpenCode's own `/goal` + `Ui.SessionPane` + `BuiltinPanel` grammar: **slash command / palette / Plan-handoff trigger -> compact pre-flight contract card -> floating `ComposerPill` for inline status & approvals -> transient side-panel Run Inspector with exact candidate evidence -> native `Ui.SessionPane` drilldown for workers/reviewers**, keeping normal chat and `/btw` completely untouched.

### Cited Findings
- OpenCode's `packages/gui-plugins/AGENTS.md` enforces strict host/plugin boundaries: built-in features live in `packages/gui-plugins/src/<id>/`, never import `@opencode/app` directly, own their own `SettingsPage`, contribute `Command`, `ComposerPill`, `BuiltinPanel` (`region: "side"`), and reuse `Ui.SessionPane` via `@opencode/plugin/gui/builtin` — [gui-plugins/AGENTS.md](/Users/x/code/projects/opencode-native-btw/packages/gui-plugins/AGENTS.md).
- `ComposerPill` explicitly states it floats above the composer beside background work and todo pills without resizing the composer or disrupting timeline scroll stability, and is hidden in subagent sessions — [registries.ts:674-702](/Users/x/code/projects/opencode-native-btw/packages/plugin/src/gui/registries.ts).
- `packages/app/AGENTS.md` forbids adding per-row work to the session timeline and warns against layout shifts around the timeline — [app/AGENTS.md](/Users/x/code/projects/opencode-native-btw/packages/app/AGENTS.md).
- Existing `review` built-in already provides file-by-file diff review (`packages/gui-plugins/src/review/renderer.tsx`), and existing `btw` built-in owns side chats via `session.fork` (`packages/gui-plugins/src/btw/panel.tsx`) — [review/renderer.tsx](/Users/x/code/projects/opencode-native-btw/packages/gui-plugins/src/review/renderer.tsx), [btw/panel.tsx](/Users/x/code/projects/opencode-native-btw/packages/gui-plugins/src/btw/panel.tsx).

### Inferences (Concrete UX Proposal & Architecture Challenges)

#### A. Rejected Architectures & Anti-Patterns (Explicit Challenge)
1. **Reject: A new primary Agent mode ("Orchestrator" / "Verified") in the main composer's Build/Plan switcher.**
   - *Why it fails*: Primary agents (`Build`, `Plan`) are prompt + permission profiles (`plan.ts`), not deterministic controllers. Putting orchestration in the agent switcher invites accidental heavy multi-worktree runs on ordinary follow-up questions (the exact footgun Claude Code warns about for `ultracode` / always-on agent teams) and blurs "model step finished" with "controller accepted."
2. **Reject: Hijacking `/goal` or mutating `/goal` into multi-worktree orchestration.**
   - *Why it fails*: `/goal` is a lightweight single-session continuation loop on the current checkout. Users who want `/goal` to keep nudging one agent should not suddenly get worktrees, extra models, and multi-round fresh reviewers. Keep `/goal` separate and guard against running both simultaneously on the same session.
3. **Reject: Persistent status footer (`window.bottom`), always-open orchestration sidebar, or Kanban / Linear-style multi-column dashboard.**
   - *Why it fails*: Violates the user's explicit removal of footer bars, wastes horizontal space in a coding Desktop app, and forces context-switching out of the session where the work happens. A 3-to-8 task verified coding run needs a **compact causal chain** (`Task -> Candidate SHA -> Checks -> Fresh Reviewer #N -> Acceptance`), not a project-management board or node-graph canvas.
4. **Reject: Building a custom log viewer or custom diff viewer inside the workflow panel.**
   - *Why it fails*: OpenCode already has native `SessionTimeline` (`Ui.SessionPane`) for tool rows/approvals and native `review` (`Changes`) for diffs. Duplicating them guarantees visual drift, broken tool rendering, and missing permission docks.
5. **Reject: Mixing worker/reviewer panes into `/btw` tabs.**
   - *Why it fails*: `/btw` tabs are user-owned forked side conversations (`fork.sessionID`) sharing the parent checkout. Orchestration workers are controller-owned, worktree-isolated execution units with strict verification states. Keep `btw:main` tabs and `workflow` inspector tabs distinct.

#### B. Recommended Native UX Flow
1. **Entrypoint (Opt-In, Zero Chrome at Rest)**:
   - **Primary triggers**:
     - Slash command `/verify <objective>` (or `/orchestrate <objective>`) + Command Palette entry (`Verified run…`, optional shortcut).
     - Natural **Plan -> Verified Run handoff**: When working in `Plan` mode, offer a command/action to launch a verified run from the settled plan, so planning stays conversational in normal chat and execution becomes deterministic on opt-in.
   - **Pre-flight Contract Card (dialog or inline composer popover before first worker spawns)**:
     - Shows: Objective/task breakdown (or "Planner stage will split first"), **Approved Verification Command(s)** (e.g., `bun test ...`, `bun run check` — editable and explicitly human-approved), **Isolation** (`Git worktree per worker`), **Role Models** (compact editable 1-liner: `Worker · Reviewer (fresh) · Fixer`), and **Hard Budgets** (`Max fix rounds: 2`, `Max workers: 3`, `Timeout`).
     - Buttons: **Start verified run** / **Cancel**. (Mirrors Claude Desktop's approval card so users never trigger surprise multi-agent spend.)
   - **Main Chat stays clean**: Only two durable milestones appear in the main chat timeline—a compact run kickoff note and the controller's final **Accepted / Blocked / Cancelled** report with candidate SHA, check exit codes, reviewer verdict, and a link to open the inspector or integrate the worktree branch.

2. **Inline Status & Progressive Drilldown (3 Tiers)**:
   - **Tier 1 — Floating `ComposerPill` in `SessionComposerLane`**:
     - Hidden when the session has no active/recent unacknowledged run.
     - Displays authoritative controller state + semantic tone:
       - Working: `Verifying · 2/3 tasks` (dot-matrix `Spinner` only while agents run, per `packages/app/AGENTS.md` Loading Indicators rule).
       - Needs human action: `Needs approval (1)` (`tone: "warning"`).
       - Blocked / budget exhausted: `Blocked · Review rejected` (`tone: "danger"`).
       - Accepted: `Verified · Ready to apply` (`tone: "success"`).
     - Clicking opens a compact popover (exact `/goal` precedent): task status list, pending permission quick-jump, **Open Inspector**, **Pause / Resume**, **Cancel run**, and (when accepted) **Review diff / Apply**.
   - **Tier 2 — On-Demand Run Inspector (`BuiltinPanel`, `region: "side"`, `transient: true`)**:
     - Opens only when requested (clicking a task/pill/link); closing the tab never stops the run.
     - Layout (compact, scannable, anti-bloat):
       - **Authoritative Status Banner**: Distinguishes **Controller Verdict** (`Unverified` / `Testing` / `In Review` / `Accepted` / `Blocked` / `Cancelled`) from whatever a worker last wrote. Shows budget consumption (`Round 2/3 · 2 workers`).
       - **Task Rows**: Each task shows title, worktree branch, current stage badge (`Coding -> Frozen -> Testing -> Reviewing -> Fixing -> Accepted / Blocked`), and pending-approval badge if waiting.
       - **Exact Candidate Evidence Card (for selected task)**:
         - **Candidate Identity**: immutable digest (`candidate #2 · tree 9f3a1c2` / commit SHA) + stale/superseded indicator whenever a fixer creates `candidate #3` (prior checks & approvals visibly struck/dimmed as `Superseded`).
         - **Trusted Checks**: exact approved command, real exit code (`exit 0` / `exit 1`), duration, bound SHA checkmark (`Verified on 9f3a1c2` vs `Invalidated: dirty tree`), expandable/linkable raw output.
         - **Fresh Reviewer Trail**: numbered independent review attempts (`Reviewer #1 [fresh session · model X] -> REJECT (2 findings)` -> `Fixer #1` -> `Reviewer #2 [fresh session · model Y] -> APPROVE`), with structured findings clickable to file/line.
         - **Diff handoff**: button to inspect the candidate's diff (either opening the worktree diff or after integration in the existing `review` panel).
   - **Tier 3 — Native Worker / Reviewer Session Drilldown**:
     - Clicking any worker, fixer, or reviewer attempt inside the Run Inspector opens its **real native session** using `Ui.SessionPane` (in an adjacent transient inspector tab or inline split/drill view inside the side panel) with a quiet `SubagentBar`-style header strip: `[Role: Reviewer #2 (fresh)] · [Model] · [Worktree branch] · [Candidate SHA] · [Back to Run]`.
     - Default to **observe + approve** (permission/question docks active so user can unblock a worker immediately; composer collapsed or explicitly guarded with a warning before manually steering a controller-owned worker so human ad-hoc edits don't silently corrupt a frozen candidate).

3. **Permissions & Cancellation UX**:
   - **Permissions**: Controller aggregates `permission.asked` / `form.asked` across all tracked worktree worker/reviewer `sessionID`s. Pending approvals immediately flip the task row to `Needs approval`, elevate the `ComposerPill` to `warning` with count, and provide a one-click jump directly to that worker's native `SessionPermissionDock` (showing clearly *which worker* and *which worktree path* is requesting the action).
   - **Cancellation (3 explicit scopes)**:
     - *Stop single worker*: interrupts that session, marks attempt `Stopped`, controller either blocks or offers retry—does not corrupt other tasks.
     - *Pause run*: freezes transitions; running checks/agents finish or pause without scheduling new stages.
     - *Cancel run*: controller **atomically writes `cancelled` / revokes acceptance authority first**, then interrupts all active worker/reviewer sessions. Late tool outputs or reviewer responses are discarded by the state machine. Worktrees are **preserved by default** with an explicit `Discard worktrees` cleanup action (never silently deleting uncommitted changes).

4. **Worker / Model / Budget Settings Discoverability**:
   - **Defaults**: Native `SettingsPage` (`Settings > Workflows` or `Orchestration`, contributed via `ctx.add(SettingsPage, ...)`): default Planner/Worker/Reviewer/Fixer model assignments (encouraging a distinct or strong reviewer model, including OpenRouter models), default max fix rounds, max parallel workers, stall timeout, default test commands/presets per repo, and worktree cleanup policy.
   - **In-context**: Pre-flight Contract Card displays the resolved role models + test gate + caps with one-click per-run overrides (and a `Defaults…` link straight to `ctx.layout.settings("workflows")`). Zero extra dropdowns added to the normal main composer.

### Gaps
- `Ui.SessionPane` (`packages/app/src/session/embedded/pane.tsx:65-75`) currently creates its `createData` cache using the parent screen's `useWorkspaceLocation().directory`; supporting a worker session in a *different* git worktree directory cleanly inside `Ui.SessionPane` will require verifying whether `createData` needs an optional `directory` prop on `BuiltinSessionPaneProps` (a tiny UI-only fork change in `packages/app` + `packages/plugin/src/gui/builtin.ts`).

---

## 4. How does the official-2.4.3 server compatibility constraint shape rollout phases?

### Takeaway
Because `OpenCode BTW.app` reuses the official installed 2.4.3 `opencode-cli` and shared background server, **core/protocol edits inside this fork repo will NOT run unless you also ship a custom CLI and break shared-server adoption**. The cleanest path is a two-phase rollout: **Phase 1** pairs a native built-in GUI plugin in this fork with a deterministic controller running as a server plugin (or local supervisor + thin server plugin) on the *unchanged official 2.4.3 server*; **Phase 2** forks `packages/core` + bundles a custom CLI *only* if a concrete, reproduced invariant requires it.

### Cited Findings
- `FORK.md:20-32` and `SELF_NOTES.md:7` document that `OpenCode BTW.app` is built with `OPENCODE_DESKTOP_CLI_SOURCE=/Applications/OpenCode.app/Contents/Resources/opencode-cli`, adopts the shared background service, and shares server-owned sessions, providers, and configuration with `/Applications/OpenCode.app` — [FORK.md](/Users/x/code/projects/opencode-native-btw/FORK.md), [SELF_NOTES.md](/Users/x/code/projects/opencode-native-btw/SELF_NOTES.md).
- `AGENTS.md` (Live TUI Testing) notes that client/server version mismatches can replace or warn on the managed background service — [AGENTS.md](/Users/x/code/projects/opencode-native-btw/AGENTS.md).
- The unchanged 2.4.3 server already exposes plugin RPC routes (`POST /api/rpc/:rpcID/:method`), SSE `rpc.*` events, `worktree.*` routes, `session.*` routes, `session.permission.*` routes, and server plugin `ctx.rpc` / `ctx.command` / `ctx.storage` / `ctx.worktree` / `ctx.session` / `experimental.idle` — [protocol/groups/rpc.ts](/Users/x/code/projects/opencode-native-btw/packages/protocol/src/groups/rpc.ts), [protocol/groups/event.ts](/Users/x/code/projects/opencode-native-btw/packages/protocol/src/groups/event.ts), [protocol/groups/worktree.ts](/Users/x/code/projects/opencode-native-btw/packages/protocol/src/groups/worktree.ts), [plugin/src/effect/plugin.ts](/Users/x/code/projects/opencode-native-btw/packages/plugin/src/effect/plugin.ts).
- The reference session notes that keeping the controller inside a server plugin is best for attended Desktop use, whereas an external supervisor + thin server/GUI plugin is stronger if unattended recovery across OpenCode restarts is mandatory — [Reference Session JSON](/private/var/folders/jm/d_x432q92wd8hwt0714r8t640000gn/T/opencode/subagent-plugins-reference.json).

### Inferences (Phased Rollout Plan & Tradeoffs)

#### Phase 1 — Native Fork UI + Unchanged Official 2.4.3 Server (Recommended Proof & First Ship)
- **What changes in this fork repo (UI-only, builds with existing `FORK.md` command)**:
  1. New built-in GUI plugin under `packages/gui-plugins/src/<workflow>/` registered in `packages/gui-plugins/src/renderer.ts`: contributes slash command, pre-flight contract dialog, `ComposerPill`, transient `BuiltinPanel` Run Inspector, and `SettingsPage`.
  2. Small `packages/app` + `packages/plugin/src/gui/builtin.ts` enhancement (if verified needed): optional `directory?: string` and `readOnly?: boolean` / header slot on `BuiltinSessionPaneProps` (`packages/app/src/session/embedded/pane.tsx`) so inspecting a worktree worker session inside `Ui.SessionPane` resolves against the worker's worktree directory cleanly.
- **Where the deterministic controller runs (zero `opencode-cli` fork)**:
  - **Option 1A (Interactive Desktop — recommended first)**: A **server plugin** registered in OpenCode's plugin config so the *existing official 2.4.3 server* loads it. It owns the SQLite/KV state machine, worktree lifecycle (`ctx.worktree`), candidate freezing (`git` tree/commit digest), trusted execution of approved test commands, fresh reviewer session spawning (`ctx.session.create({ location: worktree, metadata: { hidden: true } })`), authority-first cancellation, permission/event forwarding, and typed RPC + `rpc.*` live events consumed by our fork's built-in GUI plugin.
    - *Important nuance*: Because the server is shared with `/Applications/OpenCode.app`, the server plugin stays completely silent unless explicitly invoked via `/verify` (so official OpenCode stays unaffected), while `OpenCode BTW.app` renders the full native pill + inspector + embedded session UX.
  - **Option 1B (If unattended recovery across server restarts is required from day 1)**: Run the deterministic controller in the **Electron main process** (`packages/gui-plugins/src/<workflow>/main.ts` — built-in GUI plugins already support a `main.ts` host entry with synchronous disk storage and IPC, per `packages/gui-plugins/AGENTS.md`!) OR a tiny local supervisor daemon talking to the official 2.4.3 HTTP/SSE API!
    - **WAIT — CHALLENGE THIS IDEA!** Putting the controller in **Electron `main.ts`** of `OpenCode BTW.app` is a surprisingly compelling Phase-1 option worth weighing explicitly:
      - *Pros*: 100% self-contained inside `OpenCode BTW.app` (zero user `opencode.json` setup, zero side effects on official `/Applications/OpenCode.app`, runs trusted test commands & `git` candidate freezing directly in Node/Electron main with its own SQLite/storage, survives window reloads, works against the **unchanged official 2.4.3 server** via HTTP/SSE!).
      - *Cons*: Runs only while `OpenCode BTW.app` is open (not headless CLI/TUI), cannot register server-side `experimental.idle` hooks directly on the official server (though the controller already owns worker/reviewer completion externally by polling/watching `session.execution.*` events, so it doesn't *need* `experimental.idle` to enforce controller-owned acceptance!).
- **Phase 1 Acceptance Proof**:
  - Prove all 6 reference-session invariants end-to-end against real official 2.4.3 server: premature "done" stays unaccepted; fixer regression caught by fresh reviewer #2; altered file/test invalidates candidate evidence; cancel mid-review prevents resurrection; worker permission in isolated worktree surfaces immediately in main session pill/inspector without deadlock; main chat & `/btw` remain completely unaffected.

#### Phase 2 — Custom Bundled CLI / Narrow Core Fork (Only If Triggered)
- **Trigger conditions** (do NOT enter Phase 2 without a concrete reproduced blocker from Phase 1):
  1. Requiring **native `parentID` + cross-worktree `location`** in `packages/core/src/session.ts` so worktree subagents natively inherit `sessionTreeIDs` permission bubbling and `SessionBackground` tracking.
  2. Requiring **universal fail-closed native completion** even if a plugin or Desktop app quits/crashes mid-run.
  3. Requiring the exact same verified workflow engine from **headless CLI / TUI** without installing a server plugin.
- **Cost of Phase 2**: Must build and bundle a custom `opencode-cli` binary into `OpenCode BTW.app`, isolate its background service from `/Applications/OpenCode.app` (losing shared live-server adoption), and carry ongoing upstream core rebases.

### Gaps
- Electron main-process `main.ts` built-in plugin capabilities (`packages/desktop/src/main/plugin/`) were confirmed from `packages/gui-plugins/AGENTS.md` and `packages/plugin/src/gui/builtin.ts`, but the exact `MainContext` API (`packages/plugin/src/gui/main.ts`) was not read line-by-line to confirm whether it can directly access the adopted server's HTTP endpoint and basic-auth credentials cleanly (`ctx.serverEndpoints` is named in `packages/gui-plugins/AGENTS.md`).
