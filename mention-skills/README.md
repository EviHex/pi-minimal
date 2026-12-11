# @pi-minimal/mention-skills

Bring skills and prompt templates into any sentence with `$`, just like `@` for files.
You get fuzzy autocomplete as you type, your chat stays clean, and nothing eats up
context until you actually mention it.

```text
You type:     Review this diff with $code-review and commit using $jj
The LLM sees: Review this diff with $code-review (prompt: /path/to/code-review.md) and commit using $jj (skill: /path/to/jj/SKILL.md)
```

By default, only the file path is added before each LLM call so the agent can read it on
demand. Want the agent to get the full instructions right away without a tool call? Turn
on `inlineSkills` or `inlinePrompts` below.

## Install

```sh
pi install npm:@pi-minimal/mention-skills
```

## Settings

Add settings to `~/.pi/agent/settings.json` (global) or `.pi/settings.json` (project)
under `"pi-minimal"."mention-skills"`. Merge your keys — do not overwrite the file.
Settings load at session start (run `/reload` after editing).

| Key | Type | Default | Meaning |
| --- | --- | --- | --- |
| `disableSkillCommands` | boolean | `false` | Hide `/skill:*` entries from the `/` menu to cut clutter. `$` still lists all skills, and typing `/skill:name` directly still works. |
| `inlineSkills` | boolean | `false` | Attach the skill body (frontmatter stripped) right after the first message that mentions it, so the agent does not need to read the file. Appears collapsed as `[skill] name` in chat; expand to inspect. |
| `inlinePrompts` | boolean | `false` | Same as `inlineSkills`, for prompt templates (`[prompt] name`). |

```json
{
  "pi-minimal": {
    "mention-skills": {
      "disableSkillCommands": true,
      "inlineSkills": true
    }
  }
}
```

## How it works

- **Zero clutter in chat:** Session history and the UI keep your short `$name`; the path
  annotation is only injected into the copy sent to the model.
- **Safe around variables:** `$` triggers at the start of a line or after whitespace or
  `( [ { <`, followed by `[\w-]+`. Unknown names like `$HOME` or `$1` are left untouched.
- **Name clashes:** If a skill and a prompt template share a name, the skill wins.
- **Smart inlining:** With `inlineSkills` or `inlinePrompts` enabled, each file is
  attached once while it remains in context. If compaction removes it, mentioning it
  again re-attaches it. Unreadable files fall back gracefully to the path.

## Limits

- Prompt templates do not take positional arguments (`$1`, `$@`). Just write what you
  need after the mention, e.g. `$vocab serendipity`.
- Only prompts that start a turn get inline attachments; steering messages sent while
  the agent is already running receive the file path only.
