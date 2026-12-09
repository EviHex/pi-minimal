# @pi-minimal/dynamic-prompt

Personal prompts with conditions. A rule decides when a prompt file is added to the
system prompt: for example, only when a given extension is loaded, or only under
a given directory. Your `AGENTS.md` never holds instructions that do not apply.

## Install

Not on npm yet. Clone the repo and install from the folder:

```sh
git clone https://github.com/EviHex/pi-minimal
pi install ./pi-minimal/dynamic-prompt
```

## Usage

Everything lives in `~/.pi/agent/dynamic-prompt/`: one `rules.ts` file, and the
prompt files (`.md`) it names. A short prompt can be written in `rules.ts` itself.

```ts
// ~/.pi/agent/dynamic-prompt/rules.ts
import { homedir } from "node:os";

const work = `${homedir()}/work`;

export default [
	// Fork-proof: match the extension by a regex.
	{ file: "subagents.md", when: ({ agent }) => agent.extensions.some((e) => /pi-subagents/.test(e)) },
	// Only under ~/work (not ~/work-backup).
	{ file: "work.md", when: ({ session }) => session.cwd === work || session.cwd.startsWith(`${work}/`) },
	// Short prompt written inline. `name` is its section name; always on.
	{ name: "sd", text: "Use `sd` instead of `sed`.", when: () => true },
	// Only when an MCP server named "github" is enabled.
	{ name: "github", text: "Prefer the GitHub MCP over `gh`.", when: ({ agent }) => agent.mcpServers.includes("github") },
	// Only when a tool is registered and a dialog-capable UI is available.
	{ name: "search", text: "Use `grep` and `find` instead of shell search.", when: ({ agent, session }) => agent.tools.includes("grep") && session.hasUI },
	// Model-specific guidance (updates when you switch models or thinking level).
	{ file: "claude.md", when: ({ model }) => model?.provider === "anthropic" && model.thinkingLevel !== "off" },
	// Host platform / env check without extra imports.
	{ name: "mac", text: "Use `pbcopy` for clipboard.", when: ({ system }) => system.platform === "darwin" },
];
```

`when(c)` gets a read-only object grouped into four buckets:

- `c.session`:
  - `cwd`: the session's working directory.
  - `mode`: `"tui" | "rpc" | "json" | "print"`.
  - `hasUI`: whether dialog-capable UI is available (`true` in TUI and RPC modes, `false` in print/json modes).
  - `projectTrusted`: whether project-local trust is active (`ctx.isProjectTrusted()`).
- `c.agent`:
  - `extensions`: the extensions loaded in this session, as their `source` in
    `settings.json` (for example `npm:pi-lens`). Auto-discovered extensions in
    `~/.pi/agent/extensions/` all have the source `auto`, so they appear as their file
    path. Holds extensions enabled in `pi config` plus those that registered a tool
    or command (covers `-e <path>`).
  - `mcpServers`: names of the MCP servers enabled in `~/.pi/agent/mcp.json` (and
    in `.pi/mcp.json` when the project is trusted), merged with servers registered by
    extensions via `pi.registerMcpServer()`. Means "configured", not "connected":
    servers connect in the background after rules run.
  - `tools`: names of the non-hidden tools registered at session start (built-in and
    extension tools, including `codemode` and `deferred`). Does not include MCP tools
    that connect asynchronously in the background; use `c.agent.mcpServers` for MCP servers.
  - `skills`: names of loaded skills (registered as `/skill:<name>` commands, without the `skill:` prefix).
  - `slashCommands`: names of loaded non-skill slash commands (extensions and prompt templates).
- `c.model` (`undefined` if no model is selected):
  - `id`, `provider`, `reasoning`, `contextWindow`, and `thinkingLevel` (effective, clamped to the active model).
- `c.system`:
  - `platform` (`process.platform`, e.g. `"darwin"`, `"linux"`), `hostname`, and `env` (`process.env`).

Combine conditions with `&&`, `||` and `!`. Reuse a condition as a plain function.

A matching prompt goes in a `<dynamic_prompt_<file name or name>>` system prompt section, once.
Keep it short.

One more short section, `<dynamic-prompt>`, is always added: it tells the agent
where `rules.ts` and this README are, so it can help you write rules.

Rules are evaluated at session start and re-evaluated when you switch models (`model_select`)
or thinking level (`thinking_level_select`).
Prompt files read during a session are cached until `/reload` or a new session.
Use `/reload` after editing `rules.ts` or prompt files. `rules.ts` is loaded like a pi extension,
so TypeScript works as is.

An error (in `rules.ts`, a `when()`, or a missing `.md` file) is shown as a notification. A
rule that throws is skipped; the other rules still apply. A default export that is not
an array, and a failure to read the pi config (then `c.agent.extensions` lists only the extensions
that registered a tool or command), are notified too.

A rule whose prompt is empty is skipped. Two rules with the same section name (file `x.md`
and name `x`) clash: the last one wins, and a notification says so.

## Settings

None.
