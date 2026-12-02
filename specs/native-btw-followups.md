# Native `/btw` follow-ups

## Purpose and scope

Continue a tool-capable side conversation inside the existing native `/btw` tab, using the actual main-thread composer. Do not introduce another command, user plugin, footer button, app shell, or theme. The main conversation must remain unmodified.

## Implementation plan

- Keep the pure BTW machine responsible for provisioning and persisted tab identity. The independent server transcript owns new exchanges; read legacy saved exchanges without replaying old questions.
- Keep the original question as the tab title. Preserve earlier answers, independent drafts and restoration. Closing a tab interrupts only its side session; switching tabs or sessions does not interrupt execution.
- Use existing `session.fork` and ordinary prompt execution for tool use, inheriting settled parent context, agent, model, and permission rules. Never use a reporting subagent (`parentID`), admit parent prompts, or mix independent threads. Empty parents use a standalone session with the same location and selections.
- Expose a generic host-owned embedded conversation through the built-in SDK. Reuse production `Composer`, native tool messages, and permission/form docks rather than a lookalike textarea. Scope selection, comments, attachments, slash commands, keyboard shortcuts, requests, and drafts to the embedded session.
- Archive embedded sessions and hide them from ordinary session lists/search. Conversation isolation does not isolate workspace files; tools can change the shared workspace.
- Package an isolated, named fork alongside the official app. Reuse its compatible CLI/service without copying credentials or databases; do not allow official updates to overwrite the fork.

## Acceptance

Native `/btw initial question` opens its usual tab with the real main-thread composer, accepts multiple follow-ups, and executes tools with native approvals and outputs. Independent tabs and their model selections/drafts remain independent; the parent transcript stays unchanged. Cover legacy restoration without re-execution, retry, duplicate submission, failure/abort/stale results, asynchronous storage, tab/session switching, keyboard input and narrow layouts using the existing machine and E2E keeper suites. Build and verify the actual installed fork, not a reconstruction of its UI.
