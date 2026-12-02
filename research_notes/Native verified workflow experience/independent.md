# Independent primary-source research: native verified-work experience

Research date: 2026-12-02. Independent reading of official documentation, not a synthesis of the other research agents. Evidence below describes what the fetched pages say, not a live-app test. Recommendations are explicitly inferences/design proposals.

## 1. What does Claude actually provide, versus the stronger requested contract?

### Takeaway

Claude now documents considerably more than “spawn a worker and trust its summary”: script-driven workflows, adversarial cross-checking, review cards and completion-blocking hooks exist. But those capabilities do **not** establish a universal default contract that every ordinary coding request gets independent review, repair, fresh re-review, and evidence-bound acceptance.

### Cited Findings

- Ordinary subagents are specialized contexts; Claude uses descriptions to decide when to delegate. Built-in examples include Explore, Plan and general-purpose. A reviewer can be defined, but the existence of a reviewer definition is not a mandatory review gate. Each subagent spends from the same usage limits. — [Subagents](https://code.claude.com/docs/en/sub-agents)
- Agent teams are experimental and disabled by default. Once enabled, named delegations can become teammates even without an explicit team request. The documented limitations include a lead deciding it is finished before tasks are actually complete and task statuses lagging actual work. — [Agent teams](https://code.claude.com/docs/en/agent-teams)
- Dynamic workflows put orchestration in a script rather than leaving every next action to the lead model. They can perform adversarial review. `/deep-research` cross-checks claims; inability to verify, including API/rate-limit errors, is reported as unverified, not refuted. This is a useful epistemic distinction, not evidence that every coding workflow already enforces it. — [Workflows](https://code.claude.com/docs/en/workflows)
- Workflow opt-in can be a plain-language request or a highlighted `ultracode` keyword on one request. Session-level ultracode makes Claude plan workflows for substantive tasks; a persistent setting also exists. The docs explicitly warn that this uses more tokens and takes longer. A size guideline is advice, not a cap; the “Large workflow” warning is advisory, not a stop. — [Workflows: opt-in and cost](https://code.claude.com/docs/en/workflows#have-claude-write-a-workflow)
- Important counterexample to “Claude never verifies by default”: Desktop documents **Auto-verify changes as on by default**, using screenshots and error checks before finishing its response. This is the Browser/preview workflow; SSH sessions lack those tools. It is not described as an independent fresh reviewer accepting an immutable revision. — [Desktop: auto-verify](https://code.claude.com/docs/en/desktop#auto-verify-changes), [preview limitations](https://code.claude.com/docs/en/desktop#preview-your-app)
- `/code-review` is a review command that can also start from a plain-language request. `--fix` requests repairs; without it the instructions request a report. Desktop findings appear in a Code review card with file locations, “Walk through in changes,” “Fix this one,” and “Apply fixes.” Updated findings can be fixed, skipped or no change needed. This is not a documented guarantee of fresh acceptance after every repair. — [Local review](https://code.claude.com/docs/en/code-review-local), [Desktop review](https://code.claude.com/docs/en/desktop#review-your-code)
- `TaskCompleted` and `TeammateIdle` hooks can prevent completion/idle and return feedback. `Stop` and `SubagentStop` support continued work. Agent hooks can inspect evidence with tools, but are experimental; hook failures can be non-blocking unless configured otherwise. Stop hooks expose `stop_hook_active` and have loop protections. A hook's existence alone is therefore not a reliable verified-work contract. — [Hooks](https://code.claude.com/docs/en/hooks), [team quality gates](https://code.claude.com/docs/en/agent-teams#enforce-quality-gates-with-hooks)
- The supplied reference contains a user asking for a close Claude-style orchestration duplicate with verification, fixing and re-verification, and asking for research rather than assumptions. That request does not establish that Claude universally does all of this by default. — [Supplied session export](</private/var/folders/jm/d_x432q92wd8hwt0714r8t640000gn/T/opencode/subagent-plugins-reference.json>)

### Inferences

- The product goal should be named **Verified work**, not “Claude parity” or “agent teams.” The distinguishing promise is evidence-backed completion, not the number of agents.
- Define the stronger promise narrowly: a worker's completion makes a **candidate**; independent checking of the current result can accept it; defects trigger bounded repairs; changes after a review invalidate its acceptance. A fresh reviewer must not merely endorse the previous worker's conclusion.
- An evidence check and a model review are complementary: passing commands cannot prove all requirements, and a reviewer saying “looks good” cannot substitute for commands or UI evidence where required.
- Do not equate permission approval with quality approval. A user allowing a command authorizes execution, not correctness.

### Gaps

- No live Claude Desktop inspection was performed. Official docs describe behavior but do not establish reliability or performance.
- The fetched docs do not establish a general default of fresh independent reviewer + automatic repair + re-review + durable revision-scoped acceptance for every normal request.
- No comparative latency, cost, defect-detection or user-effort figures were found or inferred.

## 2. Which native interaction patterns reduce the user's management burden?

### Takeaway

Keep the normal composer and conversation as the home surface. Show one truthful run summary inline, with optional drill-down to workers and evidence; do not make a board, status footer or recurring approval ceremony the price of getting verified work.

### Cited Findings

- Claude Desktop allows corrections through the normal prompt while work runs; the correction is read after the current action. Stop interrupts immediately. Background tasks show subagents, commands and workflows; an entry opens its output or stops it. Normal transcript view collapses tool calls rather than displaying all logs. — [Desktop composer](https://code.claude.com/docs/en/desktop#use-the-prompt-box), [background tasks](https://code.claude.com/docs/en/desktop#watch-background-tasks), [view modes](https://code.claude.com/docs/en/desktop#switch-view-modes)
- Workflow progress is a one-line summary below the input, expandable into phases and agents. Detail exposes prompts, tool calls and results. Controls include pause/resume, stopping a selected agent or whole run, and restarting an agent. Desktop has a workflow consent card with Once/Always/Deny and a Background tasks pane. — [Watch workflows](https://code.claude.com/docs/en/workflows#watch-the-run), [workflow approval](https://code.claude.com/docs/en/workflows#approve-the-plan-before-it-runs)
- Team UX offers selecting a worker, reading its transcript and messaging it directly without opening another terminal; permission prompts surface at the lead. The documentation acknowledges excessive permission prompts as friction. — [Team controls](https://code.claude.com/docs/en/agent-teams#control-your-agent-team)
- Cursor's official subagent documentation explicitly presents a skeptical verifier that runs tests and distinguishes verified work from incomplete claims. It also offers natural-language invocation. This is a **custom pattern**, not proof of an always-enforced product default. — [Cursor subagents](https://cursor.com/docs/subagents)
- Cursor's official Agents Window release notes document subagent task cards/trays, attention states for a question or sign-in, parent-linked tabs, and Stop all cascading into nested agents. They also document fixes for misleading running/stopped states and unsupported video reviews. These are concrete interaction and trust failure modes, not outcome benchmarks. — [Agents Window release notes](https://cursor.com/docs/release-notes/agents-window)
- The fork already uses the real production session pane inside native BTW, including its initial prompt and inherited transcript support, rather than a separate imitation chat. Project memory states that BTW is a forked independent side session, not a reporting subagent, and that closing a BTW tab interrupts that side session. It also records the user's removal of the Usage/CPU/memory plugin. — [BTW panel](</Users/x/code/projects/opencode-native-btw/packages/gui-plugins/src/btw/panel.tsx>), [fork memory](</Users/x/code/projects/opencode-native-btw/SELF_NOTES.md>)

### Inferences

- **Per-request by default:** let “Implement this and independently verify it” opt into the stronger contract in the normal composer. Also offer an explicit **Verified work** composer option or `/verified` shortcut for discoverability. Both resolve to the same visible run contract. Do not silently interpret ordinary “check this” research as permission for parallel editing and repair.
- Echo the resolved contract once: “Independent review · relevant checks · up to 2 repair rounds.” The two-round limit is a proposed initial design value, not research evidence or a universal optimum.
- Offer **Use for coding requests in this conversation** as a deliberate later choice. A global always-review default should be an advanced explicit preference, not installed implicitly from this request. A globally *mandatory* gate is a distinct policy product, not just another composer toggle.
- The run belongs to the originating session, including when that session is a tool-capable BTW fork. A worker is not a BTW chat; BTW is not an implicit orchestrator. Never require users to start a side chat to get verified work.
- Worker visibility should prioritize **what and why**: “Implementing persistence,” “Checking keyboard behavior,” “Reviewing latest changes.” Agent names and model details belong in expanded rows.
- Owner steering should normally go through the parent composer to preserve a coherent request. Worker transcript drill-down can offer **Send instruction via coordinator**; unrestricted worker chat is optional and risks conflicting direction.
- Leave the main transcript readable. An expandable native activity card plus an optional side detail pane is sufficient initially. No permanent CPU/usage footer, no duplicate dashboard.

### Gaps

- Cursor's fetched subagent page now uses “Grok Build” branding while retaining Cursor paths; its release notes still say Cursor. Treat these as fetched first-party descriptions, not evidence about an earlier installed Cursor version.
- The attempted official Codex app-features URL resolved to a broad reorganized features page, not specific agent UI documentation. No Codex UI claims are used.
- Detailed fork API/source feasibility is intentionally outside this assignment; the panel observation is lightweight UX grounding, not a conclusion that existing plugin APIs can enforce the contract.

## 3. Minimal proposed UX specification and alternatives

### Takeaway

Build a **completion contract with receipts**, not a worker-control center. The user should be able to ask once, see why it is still running, intervene when necessary, and tell exactly what “verified” covers without reading every worker transcript.

### Cited Findings

- Precedents supporting this proposal are expandable workflow progress and per-agent evidence, structured review findings linked to diffs, and explicit unverified results when verification cannot run. — [Workflow progress](https://code.claude.com/docs/en/workflows#watch-the-run), [Desktop findings](https://code.claude.com/docs/en/desktop#review-your-code), [cross-check uncertainty](https://code.claude.com/docs/en/workflows#run-a-bundled-workflow)
- Claude documents token counts and stop controls but distinguishes advisory size/cost guidance from actual runtime limits. This matters when promising spend control. — [Workflow cost](https://code.claude.com/docs/en/workflows#cost), [size guidelines](https://code.claude.com/docs/en/workflows#set-a-size-guideline)

### Inferences

**One-screen wireframe (proposed; all counts below are illustrative UI content, not measured results):**

```text
Project / normal conversation

You: Add persistent filter selection and independently verify it.

Verified work                                      Reviewing
Relevant checks + independent review · Repair limit: 2 rounds
  ✓ Implement selection persistence       Candidate ready
  ✓ Run regression checks                 Passed
  ● Independent review                    Checking latest changes
  [View workers] [View verification]       [Stop run]

... ordinary conversation stays here ...

[Type a correction or ask a question…                         ]
                                              [Verified work]

Optional right pane — Verification
  Scope: filter persistence, reload, keyboard use
  Result reviewed: <revision / working-tree snapshot>
  Checks: command, working directory, outcome, log link
  Review: findings, evidence links, reviewer, result reviewed
  Repairs: issue → patch → rerun → fresh review
  Not checked: <explicit gaps>
```

**Interaction and states**

1. **Start:** sending an opted-in request starts work with a compact contract card. Clarify only consequential missing criteria or extra authorization; do not force a plan-approval dialog on every small change.
2. **Worker completion:** use **Candidate ready**, never Accepted. Tool failure, exhausted steps, cancellation and successful execution must not all appear as “Done.”
3. **Run states:** **Working**, **Verifying**, **Repairing**, **Needs input**, **Blocked**, **Failed**, **Verified**, **Stopped**. Keep child execution state separate from the overall verdict. A check can be failed while repair is proceeding.
4. **Needs input:** a specific question or permission, with actor and requested action. Reuse native approval surfaces. **Allow once** authorizes the operation; it does not waive checks.
5. **Blocked:** necessary evidence cannot be obtained, e.g. browser access unavailable, credentials missing, or budget reached. Show the blocker and options such as **Provide access**, **Retry check**, **Continue with higher limit**, **Stop**. Inability to check is neither a failed assertion nor acceptance.
6. **Failed:** reproducible unmet criteria remain after allowed repair, or execution cannot recover. Include the failing evidence and retained changes. Do not erase work or auto-rollback unrelated edits.
7. **Verified:** all required evidence and independent review cover the current candidate. Qualify the label as **Verified against agreed checks**, not “bug-free.” Changes afterwards show **Verification out of date**.
8. **Human override:** separate **Accept without verification** action, available only when allowed, records who waived which check and why. It produces **Accepted by you — verification incomplete**, not a green Verified badge. Approval to merge/push remains separate.
9. **Interruption:** **Stop run** stops descendant work and future retries; show **Stopping…** until acknowledgment. Closing the evidence pane merely closes the view. A closing BTW tab must follow the fork's documented session-stop semantics, not hide an uncontrolled run.
10. **Repairs:** repair only actionable failures within the requested scope. Do not weaken assertions, change criteria, or silently dismiss findings to manufacture acceptance. Use fresh independent review after repair; retain previous attempts and superseded evidence.
11. **Bounds:** show a repair-round limit and concurrency limit; advance a round only after a real repair/check cycle. Stop on repeated no-progress, exhausted limit, or required owner action. If exact prices cannot be enforced, show token/step/time bounds honestly rather than promising a hard dollar cap. All automatic retries count toward the same visible run limits.
12. **Completion:** one short summary: what changed; what passed; what was not checked; final verdict; **View verification** and **View changes**. Avoid a wall of agent biographies or bare “all agents finished.” Notify principally on verified completion or intervention required, not every child stopping.

**Verification record (minimum user-visible receipt):** requested outcome and criteria; exact result identity; each check's command/action and environment, timestamp, outcome and evidence link; independent reviewer identity/context and findings; repair/re-review links; skipped requirements/waivers; final verdict. A screenshot is evidence of a particular observed state, not blanket proof of a functioning workflow. Keep sensitive output access-controlled; do not expose credentials in a receipt.

**Alternatives and tradeoffs**

| Choice | Advantage | Cost / reason not to lead with it |
|---|---|---|
| Plain-language delegation only | No added UI | Model can omit review, change the promise or finish early; weak discoverability and no enforceable acceptance |
| Review button after ordinary work | Lowest initial cost; user chooses when | User must remember; repair and re-review become manual; useful fallback, not the requested automatic contract |
| Verified request + inline card + optional detail | Low setup; bounded scope; evidence stays attached to request | Requires explicit state and receipt semantics; recommended minimum |
| Session default for coding requests | Convenient for frequent use | Must visibly distinguish questions from coding changes and allow per-request opt-out |
| Global mandatory review | Strong consistent policy | Expensive for trivial/read-only tasks; blocking environment failures everywhere; needs explicit owner/admin policy and waiver semantics |
| Separate board / agent command center | Useful across many unrelated runs | Adds navigation, duplicate state and maintenance; defer until users actually need cross-session portfolio management |

### Gaps

- Proposed labels and interaction costs have not been usability-tested. No preferred numerical budget can be justified from these sources.
- Hard acceptance, cascade cancellation, persistence and spend bounds must be verified by the architecture research; a polished card cannot create those guarantees by itself.
- No implementation, live GUI interaction, settings change, git commit or secret access was performed for this research.
