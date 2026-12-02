# Fork memory

- Fork: https://github.com/ztxtz/opencode-native-btw; upstream https://github.com/anomalyco/opencode. Work is on `native-btw`, based on upstream `dev` (`d94fbc49`, source version 2.4.3). Push task work to this fork, not upstream.
- The requested feature belongs to the existing native `/btw` implementation in `packages/gui-plugins/src/btw/`, not a third-party plugin. Preserve `session.generate` history isolation and existing native tabs; add ordered side-thread exchanges and an inline follow-up composer.
- The original `/Applications/OpenCode.app` must remain untouched. Build a separately identified OpenCode BTW application using the compatible installed CLI, shared server-owned sessions/config, a separate Electron profile, and no official updater feed or protocol takeover.
- Existing third-party `/sidechat` is a rejected workaround in `/Users/x/code/projects/opencode-plugins`; do not build on it. Keep unrelated CPU/memory/Usage features intact when retiring its UI.
- Root/package AGENTS and `.opencode/skills/{unit-tests,app-e2e-tests}` own build/test conventions. Tests run from the affected package, not the repository root.
- Use `bun install --frozen-lockfile --filter @opencode/desktop --filter @opencode/app --filter @opencode/gui-plugins` for this Desktop task. An unrestricted workspace install also downloads the website's large `@ibm/plex` font archive, which is not needed to build Desktop.
- Native BTW checks: `bun test src/btw/machine.test.ts src/btw/prompt.test.ts` from `packages/gui-plugins`; root `bun run check` and `bun run lint:changed`. The full GUI-plugin suite additionally requires the pinned Electron runtime; missing Electron is not a native-BTW test failure.
