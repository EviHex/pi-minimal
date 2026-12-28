# @pi-minimal/dynamic-prompt

Stop stuffing every tool hint, repo rule, and model tweak into one bloated `AGENTS.md`. Write plain TypeScript rules that decide which prompts belong in the system prompt—so the agent only sees instructions that actually apply right now.

```ts
// ~/.pi/agent/dynamic-prompt/rules.ts
export default [
	{ name: "github", text: "Prefer the GitHub MCP over `gh`.", when: ({ agent }) => agent.mcpServers.includes("github") },
	{ file: "work.md", when: ({ session }) => session.cwd.startsWith("/Users/you/work/") },
	{ file: "claude.md", when: ({ model }) => model?.provider === "anthropic" && model.thinkingLevel !== "off" },
];
```

## Install

```sh
pi install npm:@pi-minimal/dynamic-prompt
```

## Usage

Put your rules and prompt files in `~/.pi/agent/dynamic-prompt/`: one `rules.ts` file plus any `.md` files it references. Short instructions can live inline right inside `rules.ts`.

```ts
// ~/.pi/agent/dynamic-prompt/rules.ts
import { homedir } from "node:os";

const work = `${homedir()}/work`;

export default [
	// Match an extension by regex so forks still match.
	{ file: "subagents.md", when: ({ agent }) => agent.extensions.some((e) => /pi-subagents/.test(e)) },
	// Only under ~/work (not ~/work-backup).
	{ file: "work.md", when: ({ session }) => session.cwd === work || session.cwd.startsWith(`${work}/`) },
	// Short inline prompt (`name` becomes the section name; always active).
	{ name: "sd", text: "Use `sd` instead of `sed`.", when: () => true },
	// Dynamic inline prompt derived from the current context (updates on model/thinking changes).
	{ name: "model", text: ({ model }) => `Active model: ${model!.provider}/${model!.id} (${model!.thinkingLevel}).`, when: ({ model }) => Boolean(model) },
	// Only when a "github" MCP server is enabled.
	{ name: "github", text: "Prefer the GitHub MCP over `gh`.", when: ({ agent }) => agent.mcpServers.includes("github") },
	// Only when a tool is registered and interactive UI is available.
	{ name: "search", text: "Use `grep` and `find` instead of shell search.", when: ({ agent, session }) => agent.tools.includes("grep") && session.hasUI },
	// Model-specific guidance (updates automatically when you switch models or thinking level).
	{ file: "claude.md", when: ({ model }) => model?.provider === "anthropic" && model.thinkingLevel !== "off" },
	// OS or env check without extra imports.
	{ name: "mac", text: "Use `pbcopy` for clipboard.", when: ({ system }) => system.platform === "darwin" },
];
```

### What `when(c)` receives

`c` is a read-only object organized into four buckets:

- **`c.session`**
  - `cwd`: current working directory.
  - `mode`: `"tui" | "rpc" | "json" | "print"`.
  - `hasUI`: `true` when interactive dialogs are available (TUI and RPC), `false` in print/json modes.
  - `projectTrusted`: whether project-local trust is active (`ctx.isProjectTrusted()`).
- **`c.agent`**
  - `extensions`: loaded extensions as their `source` in `settings.json` (e.g. `npm:pi-lens`), or file path for auto-discovered extensions in `~/.pi/agent/extensions/`. Includes extensions enabled in `pi config` plus any that registered a tool or command (including `-e <path>`).
  - `mcpServers`: enabled MCP server names from `~/.pi/agent/mcp.json` (plus `.pi/mcp.json` when the project is trusted), merged with servers registered via `pi.registerMcpServer()`. This reflects what is configured—servers connect in the background after rules run.
  - `tools`: non-hidden tools registered at session start (built-in and extension tools, including `codemode` and `deferred`). Async MCP tools are not included here; check `c.agent.mcpServers` instead.
  - `skills`: loaded skill names (without the `skill:` prefix).
  - `slashCommands`: loaded non-skill slash commands (extensions and prompt templates).
- **`c.model`** (`undefined` if no model is selected)
  - `id`, `provider`, `reasoning`, `contextWindow`, and `thinkingLevel` (effective level, clamped to the active model).
- **`c.system`**
  - `platform` (`process.platform`, e.g. `"darwin"`, `"linux"`), `hostname`, and `env` (`process.env`).

Combine conditions with regular TypeScript (`&&`, `||`, `!`) or extract shared helpers as plain functions. `rules.ts` is loaded just like a pi extension, so TypeScript works out of the box.

### How rules are applied

- Each matching rule is injected once as a `<dynamic_prompt_<name>>` system prompt section (using the `.md` filename without extension, or inline `name`). Keep prompts concise.
- A tiny `<dynamic-prompt>` section is always included so the agent knows where `rules.ts` and this README live and can help you write or edit rules.
- Rules run at session start and re-evaluate automatically when you switch models (`model_select`) or thinking level (`thinking_level_select`).
- Prompt files are cached for the session; run `/reload` after editing `rules.ts` or any `.md` file.
- Errors (bad `rules.ts`, a throwing `when()`, a missing `.md` file, a non-array default export, or an unreadable pi config) show a notification without breaking the rest of your rules. Empty prompts are skipped, and duplicate section names warn you (last rule wins).

## Settings

None.
