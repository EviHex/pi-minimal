# @pi-minimal/btw

`/btw` (or `/btw <question>`) opens a side-question panel about the conversation while the
agent keeps working. You can ask as many follow-up questions as you want; press `Ctrl+C` (or
`Esc`) to close it. Nothing is saved: the main agent never sees the side thread.

The side thread starts from the same conversation, model and thinking level as the main agent,
and each follow-up appends cleanly to it. A warm prompt cache serves the conversation (and
earlier side turns): you pay full price only for each new question and answer. After a few
idle minutes the cache expires, and the conversation is billed again.

## Install

Not on npm yet. From source:

```sh
git clone https://github.com/EviHex/pi-minimal.git
pi install ./pi-minimal/btw
```

## Usage

- `/btw why did you pick that approach?` — opens the panel and asks right away.
- `/btw` — opens an empty panel ready for your question.
- Type follow-up questions in the panel input and press `Enter`.
- `PageUp` / `PageDown`, `Ctrl+↑` / `Ctrl+↓`, or mouse wheel scroll long answers.
- `Ctrl+C` or `Esc` stops a streaming answer, or closes the panel when idle.
- The side thread has the agent's tools in its context (that keeps the cache), but it is told
  to answer from the conversation only, without tools.

## Settings

None. It always uses the current model and thinking level: another model could not read the
conversation from the cache.
