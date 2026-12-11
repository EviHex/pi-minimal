# @pi-minimal/btw

Have a quick question about what the agent is doing, but don't want to interrupt it or clutter your session history? Type `/btw` to pop open a throwaway side-chat panel while the main run keeps going.

```text
/btw why did you pick that approach instead of a mutex?
```

The panel opens right over your session with full context of the conversation. Ask as many follow-ups as you like, then hit `Esc` or `Ctrl+C` to close it. Nothing is saved, and the main agent never sees the side thread.

## Why it stays cheap

The side thread snapshots your current conversation and uses the exact same model and thinking level as the main agent. Because the prefix matches, a warm prompt cache covers the whole history (and each earlier side turn)—you only pay full price for the new question and answer. Once the cache expires after a few idle minutes, the conversation is billed normally again.

## Install

Not on npm yet. Install from source:

```sh
git clone https://github.com/EviHex/pi-minimal
pi install ./pi-minimal/btw
```

## Usage

- `/btw <question>` — open the panel and send your question immediately.
- `/btw` — open an empty panel and type your question inside.
- Press `Enter` in the panel to send follow-ups in the same side thread.
- Scroll long answers with `PageUp` / `PageDown`, `Ctrl+↑` / `Ctrl+↓`, or the mouse wheel.
- Press `Esc` or `Ctrl+C` once to stop a streaming reply, or again when idle to close the panel.
- Read-only by design: the side thread keeps the main agent's tool declarations in context (so the prompt cache still hits), but is instructed to answer from the conversation alone without calling tools.

## Settings

None. `/btw` always uses your current model and thinking level—switching models would miss the prompt cache.
