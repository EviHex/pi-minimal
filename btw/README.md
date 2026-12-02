# @pi-minimal/btw

`/btw <question>` asks a quick side question about the conversation while the agent keeps
working. The answer shows above the editor and is not saved: the main agent never sees the
question or the answer.

The side request sends the same conversation, model and thinking level as the main agent, so
a warm prompt cache serves the conversation: you pay full price only for the question and the
answer. After a few idle minutes the cache expires, and the conversation is billed again.

## Install

Not on npm yet. From source:

```sh
git clone https://github.com/EviHex/pi-minimal.git
pi install ./pi-minimal/btw
```

## Usage

- `/btw why did you pick that approach?` — works while the agent is busy or idle.
- The answer stays until you send your next message. A new `/btw` replaces it.
- The side request has the agent's tools in its context (that keeps the cache), but it is told
  to answer from the conversation only, without tools.

## Settings

None. It always uses the current model and thinking level: another model could not read the
conversation from the cache.
