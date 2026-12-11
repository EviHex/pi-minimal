# @pi-minimal/plan-mode

Sometimes you want the agent to read the codebase and think through an approach before it touches a single file. `/plan` (or `Ctrl+Alt+P`) flips your session into a lightweight, read-only planning mode—and flips it right back when you're ready to build.

```text
> /plan
  ⏸ plan   (shown in the footer)

> How should we split the auth middleware without breaking existing sessions?
  [agent reads files, searches, and proposes a step-by-step plan — no edits]

> /plan
  Plan mode OFF (from your next message)

> Looks good, go ahead with step 1.
```

## How it works

- **Zero overhead until you use it.** Sessions that never toggle `/plan` get nothing added to the system prompt.
- **Prompt-enforced, not tool-blocking.** Turning it on adds a short `plan_mode` system prompt section telling the agent to stick to read-only inspection (files, search, read-only shell/API/MCP calls) plus a one-line reminder while active. Nothing is hard-blocked—the agent is trusted to follow the rule, which keeps the extension tiny and predictable.
- **Session-scoped.** State lives in memory, so `/reload`, `/new`, `/resume`, or restarting pi starts back in normal mode.

## Install

```sh
pi install npm:@pi-minimal/plan-mode
```

## Settings

Put settings in `~/.pi/agent/settings.json` (global) or `.pi/settings.json`
(project), under `"pi-minimal"."plan-mode"`. Merge the keys; do not overwrite
the file. Settings are read at session start (use `/reload`).

| Key | Type | Default | Meaning |
| --- | --- | --- | --- |
| `keyboardShortcut` | string (key id) | `ctrl+alt+p` | Shortcut that toggles plan mode. No pi default uses it. Some terminals need Alt/Option set as Meta, and multiplexers such as tmux may drop modifiers. If it does not work, pick another key. |

```json
{ "pi-minimal": { "plan-mode": { "keyboardShortcut": "ctrl+alt+o" } } }
```
