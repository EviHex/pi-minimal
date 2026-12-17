# pi-minimal

Small yet powerful [pi](https://pi.dev) extensions. Each one does one thing, costs little context, and is easy to fork.

## What "minimal" means here

Each package does one thing, works with sane defaults, and costs little context. The full criteria are in [`AGENTS.md`](./AGENTS.md#what-qualifies-as-a-package).

## Extensions

Extensions with an `npm:` command are published. The rest are in development and can be installed from source or forked.

| Package                                | What it does                                                                    | Install                                      |
| -------------------------------------- | ------------------------------------------------------------------------------- | -------------------------------------------- |
| [`bash-timeout`](./bash-timeout)       | Default (60s) and max (1800s) timeout for `bash` and `powershell` tools.        | From source (not yet published)              |
| [`btw`](./btw)                         | `/btw` asks a side question that reuses the prompt cache and is not saved.      | `pi install npm:@pi-minimal/btw`             |
| [`dynamic-prompt`](./dynamic-prompt)   | Adds a prompt file to the system prompt only when its rule matches.             | `pi install npm:@pi-minimal/dynamic-prompt`  |
| [`mcp-auto-auth`](./mcp-auto-auth)     | Signs in sequentially to OAuth MCP servers on startup, plus `/mcp-auth-all`.    | From source (not yet published)              |
| [`mention-skills`](./mention-skills)   | `$` autocompletes skills and prompt templates. The agent gets their file paths. | `pi install npm:@pi-minimal/mention-skills`  |
| [`nested-agent-md`](./nested-agent-md) | Subdirectory `AGENTS.md`/`CLAUDE.md` reach the agent on first access.           | `pi install npm:@pi-minimal/nested-agent-md` |
| [`plan-mode`](./plan-mode)             | `/plan` toggles a read-only instruction in the system prompt.                   | `pi install npm:@pi-minimal/plan-mode`       |
| [`polyglot`](./polyglot)               | `/lang` selects a saved language reminder.                                      | From source (not yet published)              |
| [`rewind`](./rewind)                   | `/rewind` jumps back along the current branch without tree clutter.             | `pi install npm:@pi-minimal/rewind`          |
| [`subagents`](./subagents)             | Sub-agents that fork the conversation and reuse its prompt cache.               | From source (not yet published)              |
| [`todo`](./todo)                       | `todo` tool and `/todo`: a todo list widget the agent keeps up to date.         | From source (not yet published)              |

To try one without installing it: `pi -e npm:@pi-minimal/<extension-name>`.

## Settings

Extensions come with sane defaults. Let your agent explain settings to you and configure the plugins for you.

All settings are in pi's `settings.json` (`~/.pi/agent/settings.json` or `.pi/settings.json`), under `"pi-minimal"` and the extension name:

*e.g.*
```json
{ "pi-minimal": { "plan-mode": { "keyboardShortcut": "ctrl+alt+o" } } }
```

Each extension lists its keys in the `## Settings` section of its own README.

The repo is an npm workspace. Conventions are in [`AGENTS.md`](./AGENTS.md).

## Contributions

You're welcome to submit issues or proof-of-concept pull requests. 

## License

[MIT](./LICENSE)
