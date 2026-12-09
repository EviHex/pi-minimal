# pi-minimal-dynamic-prompt

Personal prompts with conditions. `~/.pi/agent/dynamic-prompt/rules.ts` exports
`{ file | name+text, when }[]`; each prompt (a `.md` file, or an inline `text`) whose
`when(c)` returns true is added to the
system prompt (section `dynamic_prompt_<file name or name>`). See `README.md` for the format.

## Scope

- `c` has `cwd`, `extensions`, `mcpServers`, `tools`, `hasUI`, and optional `model`
  (`{ id, provider }`). No helpers: rules use plain TS (regex, `startsWith`, `&&`).
- `c.extensions`: ids (`source`, or the path when the source is `auto`) of the
  extensions enabled in the resolved pi config (`DefaultPackageManager.resolve()`,
  same logic as `pi config`; covers hook-only extensions), plus the ones that
  registered a tool or command (`sourceInfo`; covers `-e <path>`).
- `c.mcpServers`: names of servers registered by extensions (`pi.getMcpServers()`)
  merged with `mcp.json` (user file, plus the project file when `ctx.isProjectTrusted()`),
  keeping entries that are not `enabled: false`. Read from config/registry because
  MCP tools are not registered yet at `session_start`.
- `c.tools`: non-hidden tool names from `pi.getAllTools()` at `session_start`
  (includes `direct`, `model-only`, `codemode`, `deferred`; excludes `hidden`).
  Intentionally a `session_start` snapshot so async MCP connections never mutate
  system prompt sections mid-session and break prompt cache.
- `c.hasUI`: `ctx.hasUI` (`true` in TUI and RPC modes, `false` in print/json).
- `c.model`: `{ id, provider }` from `ctx.model` (or `undefined`). Object shape
  prevents half-present model/provider states and avoids leaking internal `Model` fields.
- Not handled: `--no-extensions`; extensions that are enabled but failed to load;
  `-e` extensions that register their tools only after `session_start` started;
  async MCP tools in `c.tools` (use `c.mcpServers`).
- Rules are loaded at `session_start` (all session state is reset first so `/new`,
  `/resume`, `/fork`, `/reload` cannot leak stale rules), and re-evaluated on
  `model_select` when `model` changes. Prompt file contents are cached per session
  (no repeated disk I/O or mid-session file drift), and rule errors are deduplicated
  per session. `before_agent_start` only copies the cached sections.
- `rules.ts` is loaded with `import()`, which pi's jiti rewrites (so full TS works).
  The `?t=` query skips jiti's cache, which pi reuses on `/new` and `/resume`.
- One always-on section `dynamic-prompt` (hyphen, so no rule name can clash) tells
  the agent where `rules.ts` and this `README.md` are. About 30 tokens; keep it short.
- Static prompt: the `dynamic-prompt` section, about 30 tokens. Matching rules add their own text.
- Smoke test: `index.ts` wiring (session_start, notifications, `/reload`) was NOT run in a live pi
  after the split into `evaluate.ts`; only the pure module is tested.
- A rule with empty text is skipped; a duplicate section key is notified (last wins).
- No write anywhere. No settings, no commands.
- Risk: `DefaultPackageManager` is a public SDK export, but not an extension API.
  If a pi upgrade breaks it, fix `session_start`.

## Files

- `index.ts` — the extension (pi wiring, config reading).
- `evaluate.ts` — pure logic: `enabledMcpServers`, `evaluateRules` (rules to sections + errors).
- `test.ts` — `node:test` tests of `evaluate.ts`; run by `npm run check`.
- `package.json` — `pi` manifest and package metadata.

## Conventions

- Keep it minimal. Add code only for a real need.
- Lives in the pi-minimal jj repo (see root `AGENTS.md`).
- After edits, restart pi to load changes.
