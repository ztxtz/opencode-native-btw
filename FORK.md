# OpenCode BTW

Personal Desktop fork with multi-turn conversations in the existing native `/btw` tab.

## Use

Enter `/btw your question` in a main session, then continue with the **Follow-up question** field in that same native tab. Enter sends; Shift+Enter adds a line. Each BTW tab keeps its own conversation and unsent draft. Failed replies can be retried without losing earlier answers. Closing a BTW tab keeps the upstream behavior of discarding that side thread.

Side exchanges are included only in subsequent requests for that thread. They are never admitted as main-session prompts. The native tool-free generation endpoint and its usage accounting are unchanged. Recent side-thread context is bounded to prevent unlimited prompt growth.

The separate third-party `/sidechat` UI is not part of this implementation.

## Build on this Mac

Requires the repository's pinned Bun and a compatible installed OpenCode CLI:

```sh
bun install --frozen-lockfile --filter @opencode/desktop --filter @opencode/app --filter @opencode/gui-plugins
cd packages/desktop
OPENCODE_CHANNEL=prod OPENCODE_TARGET=darwin-arm64 \
  OPENCODE_DESKTOP_CLI_SOURCE=/Applications/OpenCode.app/Contents/Resources/opencode-cli \
  bun run build
OPENCODE_CHANNEL=prod OPENCODE_TARGET=darwin-arm64 bun run pack
```

Install the resulting **OpenCode BTW.app** alongside—not over—the official app. The fork uses its own Electron profile, adopts the shared service, and does not stop or replace that service on exit. Server-owned sessions, providers and configuration remain shared; window state and desktop preferences are separate. Official updates and OS-level `opencode://` registration are disabled for this fork.

## Verify

- Root: `bun run check` and `bun run lint:changed`.
- `packages/gui-plugins`: `bun test src/btw/machine.test.ts src/btw/prompt.test.ts`.
- `packages/app`: `PLAYWRIGHT_PORT=4317 bun run test:e2e:built -- e2e/regression/btw-sidebar.spec.ts --project=chromium --retries=0`.

The keeper suite checks follow-ups, in-flight history, retries, keyboard input, independent drafts/tabs, restoration, and that no main prompt is admitted. Real-provider verification must also confirm the main transcript remains unchanged.
