# OpenCode BTW

Personal Desktop fork with multi-turn conversations in the existing native `/btw` tab.

## Use

Enter `/btw your question` in a main session, then continue in that native tab using the same composer as the main chat, including model selection and attachments. Enter sends; Shift+Enter adds a line. Each BTW tab keeps its own conversation and unsent draft.

Each new thread uses an independent session fork, inheriting the main session's settled context, agent, model, and permissions. Its ordinary session runner supports tools, streaming output, and approval dialogs without admitting side messages or tool results into the main conversation. Threads started before this upgrade retain their earlier answers rather than re-running old questions.

Conversation isolation is not filesystem isolation: tools share the parent session's workspace and can change its files. Normal permission rules still apply. Closing a BTW tab stops its side session and removes the tab; its tool-capable session history remains archived.

The separate third-party `/sidechat` UI is not part of this implementation.

## Build on this Mac

Requires the repository's pinned Bun and a compatible installed OpenCode CLI:

```sh
bun install --frozen-lockfile --filter @opencode/desktop --filter @opencode/app --filter @opencode/gui-plugins
cd packages/desktop
OPENCODE_CHANNEL=prod OPENCODE_TARGET=darwin-arm64 \
  OPENCODE_DESKTOP_CLI_SOURCE=/Applications/OpenCode.app/Contents/Resources/opencode-cli \
  bun run build
OPENCODE_CHANNEL=prod OPENCODE_TARGET=darwin-arm64 \
  OPENCODE_DESKTOP_ELECTRON_DIST=/Applications \
  OPENCODE_DESKTOP_ELECTRON_NAME=OpenCode bun run pack
```

The pack command reuses the installed compatible Electron runtime through electron-builder's `electronDist` support; only the build copy is changed and signed. Without those two Electron variables, electron-builder downloads the pinned runtime.

Install `packages/desktop/dist/mac-arm64/OpenCode BTW.app` as **`/Applications/OpenCode BTW.app`** alongside—not over—the official app. The fork uses its own Electron profile, adopts the shared service, and does not stop or replace that service on exit. Server-owned sessions, providers and configuration remain shared; window state and desktop preferences are separate. Official updates and OS-level `opencode://` registration are disabled for this fork.

## Verify

- Root: `bun run check` and `bun run lint:changed`.
- `packages/gui-plugins`: `bun test src/btw/machine.test.ts src/btw/prompt.test.ts`.
- `packages/app`: `PLAYWRIGHT_PORT=4317 bun run test:e2e:built -- e2e/regression/btw-sidebar.spec.ts --project=chromium --retries=0`.

The native keeper suite covers composer/model/draft isolation, tools and permissions, side-only Stop, independent threads, restoration beyond one history page, and legacy answers without replay. Real-provider verification must also confirm tool execution and that the main transcript remains unchanged.
