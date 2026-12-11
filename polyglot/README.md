# @pi-minimal/polyglot

Keep the agent thinking and replying in your preferred language—without translating your code, identifiers, or existing docs. Run `/lang` to pick one of 11 built-in languages (or drop in your own Markdown prompt), and pi remembers your choice across sessions.

```text
> /lang fr
  Language: fr
  Polyglot Français   (shown in the footer)

> /lang zh-Hans
  Language: zh-hans
  Polyglot 简体中文

> /lang off
  Language: off
```

It injects only its own `polyglot_language` system prompt section, so it plays nicely alongside other extensions like `plan-mode`.

## Install

Not on npm yet. Clone the repo and install from the folder:

```sh
git clone https://github.com/EviHex/pi-minimal
pi install ./pi-minimal/polyglot
```

## Usage

- `/lang <code>` — switch language (for example `/lang en`, `/lang zh-Hans`, `/lang es`) and save it.
- `/lang off` — turn off language reminders and save that choice.
- `/lang` — show the current language and usage.

Type `/lang ` and press **Tab** to autocomplete built-in tags and `off`. You can filter by tag (`zh`, `fr`) or native name (`Français`, `日本語`). Custom language filenames can be typed directly.

Tags are case-insensitive and saved in lowercase (`zh-Hans` → `zh-hans`) as `defaultLang` in `<agent-dir>/polyglot.json` (defaults to `zh-hans` if nothing is saved yet). New and resumed sessions restore that choice automatically, including legacy `zhs` / `zh` values mapped to `zh-hans` / `zh-hant`.

If saving fails, the new language still applies for the current session and an error is shown. Invalid codes leave your current language untouched.

## Built-in languages

Languages use BCP 47 tags rather than country flags, and prompts avoid tying a language to a specific country or regional dialect (Arabic uses Modern Standard Arabic; Chinese distinguishes simplified vs. traditional script).

| Tag | Language |
| --- | --- |
| `en` | English |
| `zh-Hans` | 简体中文 |
| `zh-Hant` | 繁體中文 |
| `fr` | Français |
| `es` | Español |
| `ja` | 日本語 |
| `ko` | 한국어 |
| `ru` | Русский |
| `ar` | العربية |
| `de` | Deutsch |
| `pt` | Português |

## Custom prompts

Each built-in language is a plain Markdown file in `langs/<code>.md`. To customize a built-in language—or add a new one—place a Markdown file at:

```text
<agent-dir>/polyglot-languages/<code>.md
```

(`<agent-dir>` is `~/.pi/agent` by default.)

- **Live reload:** prompt files are read before each turn, so edits take effect immediately without restarting pi.
- **Code stays intact:** built-in prompts separate explanation language from code comments, quotes, translations, and existing documents.
- **No silent fallback:** if a prompt file is empty or unreadable, you get an error once per code and no language section is added for that turn. Any YAML frontmatter in custom files is stripped.
- **Prompt guidance only:** it does not translate messages or restrict tools. During compaction, it also asks the summarizer not to bake language preferences into the summary.

## Settings

Put settings in `~/.pi/agent/settings.json` (global) or `.pi/settings.json`
(project), under `"pi-minimal"."polyglot"`. Merge the keys; do not overwrite
the file. Settings are read at session start (use `/reload`).

| Key | Type | Default | Meaning |
| --- | --- | --- | --- |
| `showStatus` | boolean | `true` | Show the current language in the footer (e.g. `Polyglot 简体中文`, or `Polyglot <code>` for custom files; hidden when `off`). |

```json
{ "pi-minimal": { "polyglot": { "showStatus": false } } }
```

The selected language itself is user state, not a setting: `/lang` saves it as `defaultLang` in `<agent-dir>/polyglot.json`.

## Check

From a clone of the repo:

```sh
npm run check -w polyglot
# Optional: point at a different installed pi package
PI_CHECK_HOST=/path/to/@earendil-works/pi-coding-agent npm run check -w polyglot
```
