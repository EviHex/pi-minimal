# @pi-minimal/rewind

Rewind along the current conversation branch without tree clutter.

```text
/rewind
```

`/rewind` opens Pi's native tree selector populated with **only the active branch** (`root → current leaf`). Because there are no side branches, every entry stays flush-left with no indentation or vertical gutters, while `/tree` remains untouched for full multi-branch navigation.

Selecting a past user message rewinds to its parent and restores its text into the editor so you can tweak and resend. Previous branches remain intact in `/tree`; files on disk are not reverted.

Requires interactive TUI mode (no-op in headless/RPC modes).

## Install

```sh
pi install npm:@pi-minimal/rewind
```

## Settings

`/rewind` follows Pi's native `treeFilterMode` and `branchSummary.skipPrompt` settings (configure via `/settings` to take effect immediately, or edit `settings.json` and `/reload`).

Optional shortcut under `"pi-minimal"."rewind"` in `~/.pi/agent/settings.json` or `.pi/settings.json` (merge keys, do not overwrite; applies after `/reload`):

| Key                | Type     | Default | Meaning                                                |
| ------------------ | -------- | ------- | ------------------------------------------------------ |
| `keyboardShortcut` | `string` | unset   | Optional shortcut (e.g. `"ctrl+r"`) to open `/rewind`. |

```json
{
  "pi-minimal": {
    "rewind": {
      "keyboardShortcut": "ctrl+r"
    }
  }
}
```
