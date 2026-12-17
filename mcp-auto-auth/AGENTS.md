# @pi-minimal/mcp-auto-auth

Background sequential OAuth sign-in for pi's built-in MCP servers. See `README.md` for users.

## Decisions

- Wraps `pi mcp list --json` and `pi mcp login <server>` as child processes instead of replacing `builtin:mcp`: preserves native `codemode`, `tool_search`, CIMD, and `mcp-auth.json`. `builtin:mcp` detects updated tokens automatically on `turn_start`.
- Runs sequentially (120s timeout per server) rather than in parallel to avoid colliding on fixed loopback callback ports or flooding the browser with tabs.
- Only runs when `ctx.hasUI` is true; aborts active child processes on `session_shutdown`.
- Static prompt size: 0 chars (0 tokens). Registers no tools and edits no system prompt sections.

## Files

- `auth.ts` — pure parsing/arg builders (`parseNeedsAuth`, `buildLoginArgs`), `spawnPi`, and `runAutoAuth`.
- `index.ts` — pi wiring (`session_start`, `session_shutdown`, `/mcp-auth-all`).
- `test.ts` — `node:test` unit tests (run by `npm run check`; not published).
- `README.md` — usage and install (single source).
- `package.json` — pi manifest and package metadata.

## Checks

`npm run check -w mcp-auto-auth`. Tested interactively in live pi against real OAuth MCP servers; automated tests mock `runPi`.
