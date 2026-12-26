# @pi-minimal/rewind

`/rewind` opens an inline selector containing only the active branch (`ctx.sessionManager.getBranch()`) and navigates with `ctx.navigateTree()`. `/tree` is left untouched.

## Design

- Uses only public Pi APIs (`getBranch()`, `getTree()`, `setLabel()`, `TreeSelectorComponent`, `copyToClipboard`, `ctx.ui.custom()`, `ctx.navigateTree()`). No monkey-patching.
- `buildBranchTree()` chains the linear entries into a single-child `SessionTreeNode[]` while preserving `label` and `labelTimestamp` from `getTree()`, so `TreeSelectorComponent` naturally renders at indent 0 with no connectors or gutters.
- Reads Pi's native `treeFilterMode` and `branchSummary.skipPrompt` directly; only optional custom setting is `"pi-minimal".rewind.keyboardShortcut` (unset by default, registered on `session_start`, dispatches `/rewind` via `pi.sendUserMessage("/rewind", { expandPromptTemplates: true })`).
- Refuses to run when `!ctx.isIdle()` (streaming or compacting) instead of aborting the active run.
- Known limits:
  - Only runs in TUI mode (`ctx.hasUI && ctx.mode === "tui"`).
  - Reusing `TreeSelectorComponent` keeps its built-in `"Session Tree"` title and fold help text.
  - During branch summarization, `ctx.ui.setWorkingMessage` shows progress, but public extension APIs cannot bind `Esc` to abort an in-flight summary.
- Static prompt size: 0 chars (0 tokens). No system prompt or tool changes.
- Tests: `buildBranchTree`, `isNoOpTarget`, and `runRewind` state machine in `test.ts`. Real-pi TUI smoke test: not done.

## Files

- `index.ts` — `/rewind` command, inline selector wiring, summary prompt, and `navigateTree` call.
- `branch.ts` — pure `buildBranchTree()` and `isNoOpTarget()` helpers.
- `test.ts` — `node:test` unit tests (run by `npm run check`; not published).
- `README.md` — usage and settings (single source).
- `package.json` — `pi` manifest and package metadata.
