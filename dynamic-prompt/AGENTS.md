# pi-minimal-dynamic-prompt

Personal prompts with conditions. `~/.pi/agent/dynamic-prompt/rules.ts` exports
`{ file | name+text, when }[]`; each prompt (a `.md` file, or an inline `text`) whose
`when(c)` returns true is added to the
system prompt (section `dynamic_prompt_<file name or name>`). See `README.md` for the format.

## Scope

- `c` is a read-only four-bucket object: `session` (`cwd`, `mode`, `hasUI`,
  `projectTrusted`), `agent` (`extensions`, `mcpServers`, `tools`, `skills`,
  `slashCommands`), optional `model` (`id`, `provider`, `reasoning`,
  `contextWindow`, `thinkingLevel`), and `system` (`platform`, `hostname`, `env`).
  No helpers: rules use plain TS (regex, `startsWith`, `&&`).
- `c.agent.extensions`: ids (`source`, or the path when the source is `auto`) of
  the extensions enabled in the resolved pi config (`DefaultPackageManager.resolve()`,
  same logic as `pi config`; covers hook-only extensions), plus the ones that
  registered a tool or command (`sourceInfo`; covers `-e <path>`).
- `c.agent.mcpServers`: names of servers registered by extensions (`pi.getMcpServers()`)
  merged with `mcp.json` (user file, plus the project file when `ctx.isProjectTrusted()`),
  keeping entries that are not `enabled: false`. Read from config/registry because
  MCP tools are not registered yet at `session_start`.
- `c.agent.tools`: non-hidden tool names from `pi.getAllTools()` at `session_start`
  (includes `direct`, `model-only`, `codemode`, `deferred`; excludes `hidden`).
  Intentionally a `session_start` snapshot so async MCP connections never mutate
  system prompt sections mid-session and break prompt cache.
- `c.agent.skills` / `c.agent.slashCommands`: split from `pi.getCommands()` by
  `source === "skill"` (stripping the `skill:` prefix) vs everything else.
- `c.model`: `{ id, provider, reasoning, contextWindow, thinkingLevel }` from
  `ctx.model` and `pi.getThinkingLevel()` (or `undefined`). Object shape prevents
  half-present model states and avoids leaking internal `Model` fields.
- `c.system`: `{ platform, hostname, env }` (`process.platform`, `os.hostname()`,
  `process.env`) so rules need no `node:os` import and do not expose `process` methods.
- Not handled: `--no-extensions`; extensions that are enabled but failed to load;
  `-e` extensions that register their tools only after `session_start` started;
  async MCP tools in `c.agent.tools` (use `c.agent.mcpServers`).
- Rules are loaded at `session_start` (all session state is reset first so `/new`,
  `/resume`, `/fork`, `/reload` cannot leak stale rules), and re-evaluated on
  `model_select` and `thinking_level_select` when model or thinking level changes.
  Prompt file contents are cached per session (no repeated disk I/O or mid-session
  file drift), and rule errors are deduplicated per session. `before_agent_start`
  only copies the cached sections.
- `rules.ts` is loaded with `import()`, which pi's jiti rewrites (so full TS works).
  The `?t=` query skips jiti's cache, which pi reuses on `/new` and `/resume`.
- One always-on section `dynamic-prompt` (hyphen, so no rule name can clash) tells
  the agent where `rules.ts` and this `README.md` are. About 30 tokens; keep it short.
- Static prompt: the `dynamic-prompt` section, about 30 tokens. Matching rules add their own text.
- Smoke test (0.4.0, pi 1.8.0): a probe extension read `ctx.getSystemPrompt()` in print, json and
  rpc modes; rule sections, `mode`/`hasUI`, and `set_model`/`set_thinking_level` re-evaluation
  worked with no notifications. Not tested: interactive TUI, `/reload`, and whether Studio's
  `dd-studio` server appears in `pi.getMcpServers()` (it did not in a run without Studio).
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
