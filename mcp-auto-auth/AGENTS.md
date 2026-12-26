# @pi-minimal/mcp-auto-auth

Background sequential OAuth sign-in for pi's built-in MCP servers. See `README.md` for users.

## Decisions

- Wraps `pi mcp list --json` and `pi mcp login <server>` via `pi.exec` + `piInvocation` instead of replacing `builtin:mcp`: preserves native `codemode`, `tool_search`, CIMD, and `mcp-auth.json`. `builtin:mcp` detects updated tokens automatically on `turn_start`.
- Runs sequentially (120s timeout per server) rather than in parallel to avoid colliding on fixed loopback callback ports or flooding the browser with tabs within one session (does not coordinate across multiple pi processes).
- Guards on `ctx.mode === "tui"` (not `ctx.hasUI`, which is also true in `--mode rpc` sub-agents) and `event.reason === "startup"` (so `/new`, `/resume`, `/fork`, and `/reload` do not abort or duplicate logins). Aborts active child processes on `session_shutdown`.
- When `ctx.isProjectTrusted()` is false, runs the CLI from `os.tmpdir()` so it never probes project `.pi/mcp.json` (while still authenticating global servers).
- Startup cost note: `pi mcp list --json` spawns a second pi process that connects to every enabled server (including stdio servers) concurrently with `builtin:mcp`.
- Static prompt size: 0 chars (0 tokens). Registers no tools and edits no system prompt sections.

## Files

- `auth.ts` — `piInvocation`, `parseNeedsAuth`, `buildLoginArgs`, and `runAutoAuth`.
- `index.ts` — pi wiring (`session_start`, `session_shutdown`, `/mcp-auth-all`, `pi.exec`).
- `test.ts` — `node:test` unit tests (run by `npm run check`; not published).
- `README.md` — usage and install (single source).
- `package.json` — pi manifest and package metadata.

## Checks

`npm run check -w mcp-auto-auth`. Tested interactively in live pi against real OAuth MCP servers; automated tests mock `runPi`.
