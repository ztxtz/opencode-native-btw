# Make verified work feel native here

**Add opt-in “Verified work” through `/verify` and the normal composer: one preflight card, one floating progress pill, and native worker/evidence drill-down only on request.** Keep normal chats unchanged, preserve independent agent-profile and model selection, and add neither a footer nor an always-visible board. A deterministic controller—not the lead model—must decide whether the current candidate passed approved checks and fresh independent review. For this existing BTW fork, put the first local, interactive controller in **Electron main**, using the unchanged official server’s session/worktree APIs. This supersedes the earlier Core-first suggestion: the final source check found the required main-process endpoint, storage, IPC and subprocess seams. This is a research-backed design recommendation, **not an implemented or runtime-proven workflow**.

## One explicit run keeps ordinary chat ordinary

The supplied session `ses_dc95a00b8ffeC3XD5wpysBiCXK` establishes the important distinction: model “done,” model-step completion, native execution completion and **controller acceptance** are different events. Its stock-Desktop plugin recommendation remains useful background, but this request already has a native frontend fork with better integration options. The updated architecture notes therefore take precedence over that earlier delivery choice. ([Reference session](file:///private/var/folders/jm/d_x432q92wd8hwt0714r8t640000gn/T/opencode/subagent-plugins-reference.json), [final architecture check](../research_notes/Native%20verified%20workflow%20experience/architecture.md#final-targeted-gap-check-phase-1a-should-use-electron-main-not-require-a-new-backend))

Invoke `/verify Add persistent filter selection`, or choose **Verified work…** while composing normally. An explicitly requested natural-language verification workflow can offer the same card; ordinary “check this” must not silently authorize editing and repair. Opt in **once per run**, remembering repository defaults without turning later messages into verified runs automatically. Normal follow-ups remain conversational; changes to the agreed objective go through the coordinator and invalidate affected evidence.

The preflight should expose just **objective, approved checks and bounds**: for example, “Persist selection across reload,” the relevant regression command, and “up to 2 repair rounds · stage timeout.” Two rounds is an initial design choice, not a researched optimum. Collapse role/model assignments, worktree/base selection, concurrency and detailed check environment under **Advanced**. Ask again only for consequential scope, policy or authorization changes—not on every prompt. Keep the existing Build/Plan profile selector and model dropdown independent: profiles determine permissions/instructions, models determine execution, and Verified work determines workflow policy.

```text
Normal composer
  /verify Persist filter selection across reload
             |
  Preflight: objective · approved tests · repair/time bounds
             [Advanced ▸] [Start verified work]
             |
  Conversation stays here; no permanent board or footer
  [Reviewing · candidate 2 · repair 1/2]  ← floating pill
  [Type a question or correction…                    ]
             |
       click for details
  Run: checks → findings → repair → fresh review
       [Native worker session] [Evidence] [Review diff]
             |
  Accepted against agreed checks · candidate 2
       [View verification] [View changes]
```

Claude’s documented workflow summary and expandable agent details support this progressive-disclosure pattern. They do **not** establish universal independent verification for normal coding requests. Desktop’s default-on browser auto-verification is a different mechanism, not fresh-reviewer acceptance of an immutable revision. ([Workflow progress](https://code.claude.com/docs/en/workflows#watch-the-run), [Desktop auto-verification](https://code.claude.com/docs/en/desktop#auto-verify-changes))

## Reuse the native pill, sessions and diffs

Use `/goal`’s existing `ComposerPill` interaction grammar, **not its implementation as the verification engine**. The composer lane already floats above the input without resizing it. A click reveals a compact status popover; evidence or worker selection opens a transient native side panel. Keep only kickoff and final receipt milestones in the parent timeline. No custom transcript clone, duplicate diff viewer, or stream of agent biographies is needed. ([Goal renderer](../packages/gui-plugins/src/goal/renderer.tsx#L204), [composer lane](../packages/app/src/session/composer/composer-lane.tsx#L28), [review contribution](../packages/gui-plugins/src/review/renderer.tsx))

Expose authoritative states **Planning → Working → Checking → Reviewing → Fixing**, with **Needs approval, Blocked, Accepted and Cancelled** explicit. Fixing returns to Checking, then a new Reviewing attempt. A worker’s successful execution means **Candidate ready**, never Accepted. Missing evidence, denied access, malformed review, no progress or exhausted bounds becomes Blocked with a concrete next action. Permission approval authorizes an operation; it does not certify quality.

The pill should say what matters now—“Checking regression,” “Needs approval · 1,” or “Blocked · browser unavailable”—rather than enumerate model names. Its inspector shows the candidate, current check results, numbered review attempts and superseded evidence. Completion produces a short receipt stating what changed, what passed, what was not checked, and the controller verdict. **Accepted means accepted against the agreed policy, not applied, merged or bug-free.** A user waiver, if later supported, must remain visibly “verification incomplete,” never green verified.

Workers and reviewers should open their **real native sessions**, with native permission/question docks and a route back to the run. There is one concrete UI gap: `Ui.SessionPane` currently derives directory-sensitive cache/provider/draft/composer context from the surrounding routed Location, not the embedded worker’s Location. Fix its full Location binding before embedding cross-worktree sessions; otherwise use ordinary native session navigation. Changing a displayed directory label alone is insufficient. ([Pane implementation](../packages/app/src/session/embedded/pane.tsx#L58), [pane contract](../packages/plugin/src/gui/builtin.ts#L398))

For initial worktree isolation, prefer hidden independent root sessions, logically owned by the controller. **Creating with `parentID` does not also bind a different `location`: the endpoint ignores that location.** These roots consequently do not inherit parent-tree approval aggregation or native subagent tracking. Aggregate permission/form/question attention across every mapped run session, show actor and worktree, and jump to its native approval surface. Do not silently auto-approve or assume native descendant chips cover them. ([Create endpoint](../packages/protocol/src/groups/session.ts#L194), [request-tree traversal](../packages/app/src/session/requests/session-request-tree.ts#L21))

## Evidence—not agent agreement—earns acceptance

Start with **one writer, approved checks, one fresh reviewer, and bounded repair**. Parallel read-only research can follow; multiple concurrent writers and a generic task DAG are unnecessary to prove the contract.

After the writer and known owned work settle, snapshot the complete intended candidate. Identity must cover the base, tracked content, **dirty and intended untracked files**, relevant tests/configuration, dependency locks and resolved dependency/environment inputs. A commit SHA alone cannot identify dirty files or mutable dependencies. Check a clean candidate checkout; record approved command/argv, cwd, toolchain/environment, actual exit/timeout/cancellation, and bounded logs/artifacts. Main executes these approved checks directly; an agent’s pasted “PASS” is not a receipt. Test-policy changes require approval rather than letting a worker redefine success.

Create a **new reviewer Session ID for every candidate**, supplying requirements, candidate source/diff and machine evidence—not the implementer’s conversation. Do not fork or resume the previous reviewer. Different models/providers are optional policy, not the definition of independence. Restrict reviewer writes and delegation using actual execution permissions. A repair creates another candidate, supersedes prior evidence, reruns required checks and launches a fresh review. Acceptance requires all current-candidate gates and a valid current review.

These are proposed guarantees, not capabilities supplied automatically by existing delegation. Native `/goal` judges in the same session and enqueues continuations; `experimental.idle` is a continuation seam, not a typed acceptance veto, and cannot retract streamed prose. ([Goal implementation](../packages/core/src/plugin/goal.ts#L105), [release runner](https://github.com/anomalyco/opencode/blob/4e517ca4987fd57daffef1b47dd16c31c165b114/packages/core/src/session/runner/llm.ts#L180-L194))

**Cancel must persist revocation first**, reject future dispatch/acceptance and late results, then interrupt mapped sessions and owned checks/jobs. Retain worktrees and evidence by default. Display unresolved cleanup honestly; an interruption acknowledgment does not prove every mutating process settled. Closing an inspector only closes the view. Worktrees and fresh context are not security sandboxes: same-user agents, repository test code and other clients remain outside a hostile-agent-proof boundary. ([Execution interface](../packages/core/src/session/execution.ts#L29), [verification contract analysis](../research_notes/Native%20verified%20workflow%20experience/architecture.md#what-is-the-minimum-credible-verification-contract-and-migration-plan))

## Electron main fits this fork’s interactive boundary

The fork deliberately uses the official installed CLI and adopts its shared background server. Core edits here would not change that deployed server. Electron’s `MainContext`, however, already provides one app-wide instance across windows, namespaced synchronous storage, authenticated endpoint access and typed IPC. Existing main built-ins use Node subprocesses. Thus the local MVP needs **no server-plugin installation, new HTTP API, custom CLI or shared configuration migration**. Restrict it to `sameMachine` endpoints; local processes cannot validate remote/WSL paths. Keep credentials exclusively in main, never renderer state, receipts or logs. ([Deployment contract](../FORK.md#L15), [main contract](../packages/plugin/src/gui/main.ts#L112), [subprocess precedent](../packages/gui-plugins/src/pairing/main.ts#L80))

Proposed MVP files are `packages/gui-plugins/src/verified-workflow/{index.ts,main.ts,ipc.ts,controller.ts,renderer.tsx,panel.tsx}` with adjacent policy/receipt tests and built-in registration following package conventions. Main owns serialized run transitions, persisted revisioned snapshots/receipts, dispatch intent, session mappings and cancellation epochs. Typed IPC provides start/get/cancel/resume and revisioned UI updates; unchanged HTTP/SSE supplies execution observations. Reconcile durable intent and deterministic session/message identities rather than treating events as the database. The generic pane fix belongs in `packages/app/src/session/embedded/pane.tsx` and `packages/plugin/src/gui/builtin.ts`, only if embedding is selected.

**Window reload recovery is achievable; unattended execution is not this MVP’s promise.** Receipts persist across app restart, but active runs return paused/unknown pending reconciliation. Main cleanup is bounded to three seconds; shared-server workers can outlive an app crash and native recovery can resume them. Normal quit should revoke/pause and attempt owned cancellation, but apparent UI closure must never imply orphan workers stopped. A later headless supervisor is justified when orchestration must outlive Desktop. A dedicated Core/backend feature is justified only by a reproduced missing invariant such as server-owned recovery or atomic native lifecycle integration. ([Main lifecycle limit](../packages/plugin/src/gui/main.ts#L176), [final architecture boundaries](../research_notes/Native%20verified%20workflow%20experience/architecture.md#final-targeted-gap-check-phase-1a-should-use-electron-main-not-require-a-new-backend))

Release gates must prove premature “done” stays unaccepted; a defective repair triggers fresh checks/review; dirty/untracked/test/config/dependency changes invalidate evidence; isolated-worker approvals surface; cancellation rejects late success; reload/restart/missed events and two windows cannot duplicate authority; unresolved workers block acceptance; and normal chat, `/goal`, `/btw` and the official app remain unchanged. Run these against a disposable project and isolated compatible service—not the user’s live server. **No runtime proof of concept or usability test was performed.**

## Conclusion

Reject always-on review and a new primary “Orchestrator” agent: both confuse optional policy with ordinary conversation and can multiply work unexpectedly. Reject full Kanban, a persistent footer and repurposed BTW tabs: they introduce management UI instead of trustworthy completion. Reject overloading Goal and premature Core forking: neither solves candidate provenance, and backend replacement breaks this fork’s present deployment advantage.

The useful product boundary is small: **ask once, see truthful progress, inspect only when needed, and receive a candidate-bound receipt**. Build that local interactive slice first; let failed acceptance tests—not a desire for a larger agent platform—determine the next architectural change. ([Neon synthesis](../research_notes/Native%20verified%20workflow%20experience/neon.md), [independent primary-source research](../research_notes/Native%20verified%20workflow%20experience/independent.md))
