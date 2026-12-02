# Native `/btw` follow-ups

## Purpose and scope

Continue a side conversation inside the existing native `/btw` tab. Do not introduce another command, user plugin, footer button, app shell, theme, or backend session. The main conversation must remain unmodified.

## Implementation plan

- Extend the existing pure BTW machine and session-scoped store with ordered exchanges; read old one-question stores unchanged.
- Keep the original question as the tab title. Show earlier answers during subsequent generation, errors and retries. Retry only the failed last exchange. Keep existing close/abort and session-switch behavior.
- Continue using the native, tool-free `session.generate` endpoint. Include this thread's preceding exchanges in each follow-up request, with a bounded recent-history budget. Never admit parent prompts or mix independent threads.
- Repeat the existing native message components and add a compact labelled textarea and Send action at the bottom of the same panel. Use existing theme/font/spacing tokens and localized copy. Enter sends except during IME; Shift+Enter adds a line. Preserve drafts across tab switches; clear only accepted input.
- Package an isolated, named fork alongside the official app. Reuse its compatible CLI/service without copying credentials or databases; do not allow official updates to overwrite the fork.

## Acceptance

Native `/btw initial question` opens its usual tab, which accepts multiple follow-ups in place and remembers previous answers. Independent native tabs remain independent; the parent transcript stays unchanged. Cover legacy restoration, retry, duplicate submission, failure/abort/stale results, asynchronous storage, tab/session switching, keyboard input and narrow layouts using the existing machine and E2E keeper suites. Build and verify the actual installed fork, not a reconstruction of its UI.
