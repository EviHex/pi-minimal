# @pi-minimal/todo

See what the agent is working on at a glance. The agent sends its full task list (`pending`, `in_progress`, `done`) to the `todo` tool whenever plans change, and a compact live widget above your editor tracks every step—surviving `/reload`, `/compact`, and `/tree` branch switches.

```text
● todos (1/4)
├─ ✓ Read code
├─ ◐ Write tests
├─ ○ Run check
└─ ○ Ship
```

## Why declarative?

- **No drift:** Sending the complete list on every update means no stale IDs, no partial patches getting out of sync, and at most one active `in_progress` item at a time (extras automatically become `pending`).
- **Tiny context footprint:** The tool returns a one-line echo like `1/4 done · active: "Write tests" · next: "Run check"`.
- **Gentle nudges:** If items are still unfinished after `reminderInterval` tool calls without an update, one short line is appended to a tool result (`[todo: 1/4 done, active: "..." — call todo if progress changed.]`) without touching earlier messages or breaking the prompt cache.
- **Gets out of your way:** Once everything is done, the widget hides automatically on your next turn.

## Install

```sh
pi install npm:@pi-minimal/todo
```

Remove other extensions that register a `todo` tool first: two tools with the same name will conflict.

## Commands

- `/todo minimize` — switch between the full tree and a single line (`● todos (1/4) › ◐ Write tests`).
- `/todo clear` — wipe the list and notify the agent with a hidden message at the end of the conversation (prompt cache stays intact).
- `/todo settings` — open an interactive menu to adjust the settings below; saves to `~/.pi/agent/settings.json` (project `.pi/settings.json` overrides still win in that repo).

## Settings

Put settings in `~/.pi/agent/settings.json` (global) or `.pi/settings.json` (project), under `"pi-minimal"."todo"`. Merge your keys—do not overwrite the file. File edits are read at session start (run `/reload` after editing); in `/todo settings`, `hideCompletedOnNextTurn` and `reminderInterval` apply immediately, `defaultMinimized` applies to new sessions (or after `/reload`), and `guidelines` always needs `/reload` (read at extension load).

| Key | Type | Default | Meaning |
| --- | --- | --- | --- |
| `defaultMinimized` | boolean | `false` | Start sessions with the compact one-line widget instead of the full tree. |
| `hideCompletedOnNextTurn` | boolean | `true` | Hide the widget automatically on the next turn once every item is `done`. |
| `reminderInterval` | integer | `8` | Number of tool calls without a `todo` update before appending a reminder while items remain unfinished. Set to `0` to turn reminders off. |
| `guidelines` | `"default"` \| `"always"` \| `"off"` \| string[] | `"default"` | Prompt lines attached to the `todo` tool. `default`: use for 3+ step tasks, skip trivial ones. `always`: use on every task that needs tools. `off`: none. A string array is used verbatim. Invalid values fall back to `default`. Needs `/reload`. |

```json
{
  "pi-minimal": {
    "todo": {
      "defaultMinimized": true,
      "reminderInterval": 5
    }
  }
}
```
