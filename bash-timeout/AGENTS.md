# @pi-minimal/bash-timeout

Pure-hook timeout guardrail for pi's built-in `bash` and `powershell` tools. See `README.md` for users.

## Decisions

- Pure `tool_call` / `tool_result` hooks, never `pi.registerTool()`: preserves built-in tool ownership, renderers, `shellPath`, and `shellCommandPrefix`.
- Settings are loaded in `session_start` via `pi.getSettings()` (never during extension load).
- Per-call `TimeoutReason` (`"defaulted" | "clamped" | "explicit"`) is tracked by `toolCallId` in memory and cleared on `tool_result` / `session_start`, so timeout hints match what actually happened.
- Static prompt size: 0 chars (0 tokens). Hints are appended only to timed-out tool results.

## Files

- `resolve.ts` — pure: defaults, `loadSettings`, `resolveTimeout`, `timeoutHint`.
- `index.ts` — pi wiring (`session_start`, `tool_call`, `tool_result`).
- `test.ts` — `node:test` unit tests (run by `npm run check`; not published).
- `README.md` — usage and settings (single source).
- `package.json` — pi manifest and package metadata.

## Checks

`npm run check -w bash-timeout`. Smoke-tested in live pi via `bash("sleep 10", timeout: 2)`; not smoke-tested with `powershell`.
