# @pi-minimal/subagents

Spin off background sub-agents without re-explaining your whole session. By default, a sub-agent **forks your current conversation**—same system prompt, same tools, same model—so the provider's prompt cache serves the entire history and you only pay full price for the new task.

```text
main agent:  [system prompt + tools][conversation ...............]
sub-agent:   [system prompt + tools][conversation ...............][task]
              \_______________ read from the prompt cache _______/
```

While sub-agents run, a live tree sits above your editor so you can see what each one is doing without waiting on them:

```text
● main agent (1/3)
├─ ✓ audit auth  claude-sonnet-4 · 6 tools · 14s
├─ ◐ write tests  claude-sonnet-4 · edit test.ts · 4 tools · 22s
└─ ◐ check docs  claude-haiku-4 · read README.md · 2 tools · 9s
```

## What you get

- **Fork, fresh, or resume:** The agent calls `subagent` to fork this conversation by default. Pass `fresh: true` for a clean, unbiased context, or `resume: <id>` to pick up a finished, failed, or stopped sub-agent right where it left off. Override `model` (`provider/id` or `id`), `thinking` (`off` to `max`), a short `label`, or a shared `group`.
- **Background by default:** Top-level sub-agents return immediately so you can keep working with the main agent. When one finishes, its report lands as a `[subagent]` card (left-click or press `Ctrl+O` to expand) and wakes the agent automatically—or once for the whole batch when several share a `group`. Pass `wait: true` to block instead.
- **Inspect, steer, or stop on demand:** When you ask, the agent can peek at a running sub-agent with `subagent_status`, nudge it mid-run with `subagent_steer`, or halt it cleanly with `subagent_stop` (no surprise wake-up; you can resume it later).
- **Spawn them yourself:** Run `/subtask <task>` for a quick forked sub-agent with the current model and thinking level, or `/ss <task>` (`/sa spawn ...`) with Tab completion for `--fresh`, `--model`, and `--thinking`. The main agent sees what you kicked off and gets woken up when the result lands.
- **Nested & resilient:** Sub-agents can spawn their own sub-agents (up to 3 levels deep, configurable via `allowNested`). Background sub-agents keep running across `/compact` and `/reload`. Press `Escape` while the main agent is working to stop everything at once.

## Install

```sh
pi install npm:@pi-minimal/subagents
```

Remove other sub-agent extensions first: two tools named `subagent` will conflict.

## Commands

All commands work under `/subagents` or `/sa`, with quick aliases `/subtask`, `/ss`, and `/sh`:

- `/subtask <task>`: start a forked background sub-agent with the current model and thinking level (no flag parsing; the entire argument is the task).
- `/ss [--fresh] [--model <provider/id>] [--thinking <level>] <task>` (or `/sa spawn ...`): start a background sub-agent with Tab completion for flags, models, and thinking levels.
- `/sa inspect [id]`: open a live read-only viewer overlay for a sub-agent (or left-click any sub-agent row in the widget; use `←`/`→` or `Tab` to switch, `PgUp`/`PgDn` or mouse wheel to scroll, `Esc` to close).
- `/sh` (or `/sa hide`, `/sa minimize`): toggle the widget between the full tree and a compact one-line summary.
- `/sa settings`: open an interactive menu for `usage guidelines` (with a live preview of the prompt line), `guidelines override` (opens an editor; blank clears, `Esc` cancels), `allowNested`, `finished`, `colors`, and widget `fields`. Saves to `~/.pi/agent/settings.json` under `"pi-minimal"."subagents"` (a project `.pi/settings.json` still overrides it there; malformed files are left untouched with an error).

## Settings

Put settings in `~/.pi/agent/settings.json` (global) or `.pi/settings.json` (project), under `"pi-minimal"."subagents"`. Merge your keys—do not overwrite the file. File edits are read at session start (`/reload`); changes made in `/sa settings` apply immediately or on your next prompt as noted below.

| Key | Type | Default | Meaning |
| --- | --- | --- | --- |
| `guidelines` | `"off"` \| `"manual"` \| `"default"` \| `"often"` \| `"always"` | `"default"` | How eagerly the agent delegates via the `subagents` prompt section (details below). Invalid values fall back to `default`. In `/sa settings`: applies on your next prompt; in `settings.json`: after `/reload`. |
| `guidelinesOverride` | string \| string[] | none | Your own sub-agent rules (array items joined with newlines). Injected as `user_subagent_guidelines` only when non-empty, overriding default rules on conflict. In `/sa settings`: applies on your next prompt; in `settings.json`: after `/reload`. |
| `fields` | string[] | `["model", "activity", "tools", "elapsed"]` | Columns shown in the widget. Valid values: `id`, `context`, `model`, `thinking`, `activity`, `tools`, `tokens`, `cost`, `elapsed`, `group`, `summary`. Read at session start; configurable in `/sa settings`. |
| `allowNested` | boolean | `true` | Let sub-agents spawn nested sub-agents. Enforced in code and in the child prompt without breaking prompt caching. Read at session start; configurable in `/sa settings`. |
| `finished` | `"next-prompt"` \| `"immediately"` \| `"never"` | `"next-prompt"` | When finished rows leave the widget: on your next prompt, right when they end (also prunes finished nested rows unless a branch is still running), or never (stays for the session and survives `/reload`). Running rows always show. Applies immediately in `/sa settings`. |
| `colors` | boolean | `true` | Set to `false` for plain, uncoloured widget text in your terminal's default colour. Applies immediately in `/sa settings`. |
| `colorOverrides` | object | `{}` | Recolour individual widget parts, e.g. `{ "model": "accent", "cost": "success" }`. Keys: any `fields` name plus `status`, `separator`, `branch`, `count`, `marker`. Values: pi theme colour names (`accent`, `success`, `error`, `warning`, `muted`, `dim`, `text`, `syntaxKeyword`…; unknown keys/values are ignored). Active rows use the override while per-row finished fields stay dimmed (`separator`, `branch`, `count`, `marker`, `elapsed`, and `summary` apply to all rows). `thinking` and `tokens` replace the level/usage colours; `status` also colours the failed count when minimized. Read at session start. |

### `guidelines` presets

- `off` — omit the default `subagents` section (tools keep their descriptions, and `guidelinesOverride` still applies if set).
- `manual` — only when you explicitly ask, or for background/parallel work.
- `default` — independent parallel tracks and noisy exploration; quick lookups stay with the main agent.
- `often` — delegate self-contained parts by default; the main agent plans and synthesizes.
- `always` — delegate almost every task that needs tools; the main agent plans, briefs, and synthesizes.

```json
{
  "pi-minimal": {
    "subagents": {
      "guidelines": "often",
      "guidelinesOverride": ["Use a fast model for search.", "Do edits yourself."]
    }
  }
}
```

At `default`, the `subagents` section (plus an `Available models: …` shortlist read at session start) tells the agent:

> - Usage: Use `subagent` for independent parallel tracks, or noisy exploration (docs, broad search, logs, tests) that reduces to a concise report with sources. Sub-agents add cost: do quick lookups, sequential steps and routine checks yourself, and prefer one sub-agent over many.
> - Context: A fork (default) sees this conversation, so a brief task suffices; your model and thinking reuse its prompt cache. `fresh: true` starts empty and unbiased: the task must carry paths, facts and constraints. `resume` continues an ended sub-agent with its context (follow-ups). A lighter model or lower `thinking` costs less (retrieval, summaries, mechanical edits); higher `thinking` helps hard judgment and debugging.
> - Execution: At top level a sub-agent runs in the background: keep working or end your turn; its report wakes you as a message, and the user sees only a preview, so summarize it. Sub-agents sharing a `group` wake you once, when the last ends. `wait: true` blocks. Do not poll or sleep; if asked about a pending one, say it is running. Sub-agents share your working directory: give each files no one else edits, and do not redo delegated work.

`subagent_status`, `subagent_steer`, and `subagent_stop` always carry "Use only when the user asks" in their own tool descriptions, regardless of `guidelines`.

## How it works

- **Real `pi` processes:** Each sub-agent runs a `pi` process on a copy of your session (or an empty one for `fresh`), loading your settings, extensions, skills, and MCP servers. In-memory state (like plan mode or a todo list) is separate, while files on disk and external services are shared. Every sub-agent's transcript is saved at `<session>/subagents/<id>.jsonl`—open it anytime with `pi --session <file>`.
- **Clean fork boundary:** The copied branch stops before the currently running turn, so the sub-agent sees your conversation up to that point plus its own task—not the tool call that spawned it. Prompt drift from in-memory extensions (such as plan mode) is stripped so the child keeps your prompt.
- **Stopping & resuming:** Pressing `Escape` while the main agent is active stops all running sub-agents without triggering a new turn. While idle, `Escape` leaves them alone—just ask the agent to stop one. Only one sub-agent can write a session file at a time, so resuming one that is still running returns an error naming the active `#id`.
- **Safe, non-lossy output:** Finished reports are labelled as informational data rather than user instructions. Stopped sub-agents still return their last text; failed ones return both the error and their last text so partial work isn't lost.
- **Session close vs. `/reload`:** Closing pi (quit, crash, `/new`, switching sessions) stops running sub-agents; reopening that session posts one quiet notice listing which ones were interrupted so the agent can inspect (`subagent_status`) or `resume` them. `/reload` hands live background sub-agents over seamlessly.
- **Terminal & event integration:** While background sub-agents run and the main agent is idle, standard OSC 7501 (`setProgramStatus`) and OSC 9;4 (`setProgress`) keep terminal tab indicators active, and `subagents:status` (`{ running, total }`) is emitted on `pi.events`.

## Limits

- Each sub-agent boots a new `pi` process (a few seconds of startup and a fresh connection per MCP server).
- CLI flags passed to pi (`-e`, `--tools`, `--no-extensions`) are not forwarded; `settings.json` is.
- Prompt cache reuse relies on content-based caching (e.g. Anthropic). Providers that also key caches on session ID (e.g. OpenAI) may miss because each sub-agent gets its own session ID.
- Nested sub-agents always run in the foreground and cap at 3 levels deep. No concurrency cap or timeout is enforced.
