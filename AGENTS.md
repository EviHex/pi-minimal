# pi-minimal

Small, single-purpose pi extensions. Each subfolder is an npm workspace package
(`@pi-minimal/<name>`) with its own `package.json`, `AGENTS.md`, `tsconfig.json`, and
`npm run check`. Run `npm run check` at the root (or `npm run check -w <name>`).

- `bash-timeout/` — default (60s) and max (1800s) timeout for `bash` and `powershell` tools.
- `btw/` — `/btw` asks a side question that reuses the prompt cache and is not saved.
- `dynamic-prompt/` — adds a prompt file to the system prompt only when its rule matches.
- `mcp-auto-auth/` — signs in sequentially to OAuth MCP servers on startup, plus `/mcp-auth-all`.
- `mention-skills/` — `$` autocompletes skills and prompt templates; the agent gets file paths.
- `nested-agent-md/` — subdirectory `AGENTS.md`/`CLAUDE.md` reach the agent on first access.
- `plan-mode/` — `/plan` toggles a read-only instruction in the system prompt.
- `polyglot/` — `/lang` selects a saved language reminder, with tag completion.
- `rewind/` — `/rewind` jumps back along the current conversation branch without tree clutter.
- `subagents/` — `subagent` tool and `/sa`: conversation forks that reuse the prompt cache.
- `todo/` — `todo` tool and `/todo`: declarative todo list widget persisted to the session branch.

## What qualifies as a package

- **Sane defaults.** Works after install with no config. `README.md` `## Settings` lists every key (type, default, meaning, whether it needs `/reload`). A settings menu is optional.
- **One thing well.** One sentence states the problem; few tools and commands.
- **Minimal implementation.** No runtime deps beyond pi peer deps. Never duplicate pi built-ins.
- **Minimal context cost.** Keep static prompt text short and note its size in the package `AGENTS.md`. Never mutate tools, descriptions, or system sections mid-session on your own (prompt cache). User-triggered changes (commands, settings menus) update their section in `before_agent_start`; runtime notices go at the conversation tail. Values read at load time must say "applies after /reload" in `README.md`. Do not call `pi.getSettings()` during load.
- **Coexists.** Standalone; edits only its own system prompt section (never replace the whole prompt), settings keys, and UI.
- **Safe without UI.** Check `ctx.hasUI` before UI work or processes outliving the turn.
- **Peek/redirect tools** (status, steer, stop) state in their descriptions that the agent uses them only when asked.
- **Disqualified:** needs a daemon/network/database, adds "just in case" features, or copies pi.

## Publishing

A publishable `package.json` needs:

- `"type": "module"`, `"license": "MIT"`, and a copy of the root `LICENSE`.
- `files`: runtime files only (`*.ts`, `README.md`, `LICENSE`, data dirs — no `AGENTS.md`, `tsconfig.json`, or tests).
- `publishConfig: { "access": "public" }`, `repository` (`url: "git+https://github.com/EviHex/pi-minimal.git"`, `directory`), and `peerDependencies` on pi packages.
- `description` (< 250 chars) for [pi.dev/packages](https://pi.dev/packages): lead with user value, name the command/tool and one concrete benefit. Add search `keywords` beside `pi-package` and `pi-extension`.
- `README.md` with a short opener + example, `## Install` ("Not on npm yet" + clone until first publish), and `## Settings`. Update the root `README.md` table too. Add `pi.image`/`pi.video` (absolute URL) when available.

Check with `npm pack -w <name> --dry-run`. Bump version before `npm publish -w <name>`.
Packages at `>= 1.0.0` must stay backward compatible (no breaking renames/removals/default changes without migration or major bump).

## Conventions

- Open source and general purpose: never name the maintainer's company or assume user identity.
- No shared internal library: copy a few lines rather than adding a dependency.
- Settings live under `"pi-minimal"."<name>"` in `settings.json`. Only write settings when the user explicitly saves in a settings menu (merge own keys only; menus write global `settings.json`). Mutable user state goes to a separate file or session entry. Every `SettingsList` item needs a `description`.
- Never silently override a pi built-in shortcut; document conflicts in package `AGENTS.md`.
- Lowercase fixed UI words; reuse the widget style and colour tokens from `subagents`/`todo`.
- Tests: pure logic in modules tested with `node --test test.ts` (except `polyglot`, which runs `check.mjs` against an installed pi). Note in package `AGENTS.md` if real-pi smoke testing is not done.
- Package `AGENTS.md` records design decisions, static prompt size, and files — no changelogs, no repeated repo conventions.
- Conventional commits, always `jj ... -m`.
