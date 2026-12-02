# @pi-minimal/btw

`/btw <question>` sends one side request with `ctx.modelRegistry.streamSimple` and shows the
answer in a widget above the editor. Nothing is written to the session. See `README.md` for users.

## Decisions

- Cache: the request is the conversation the main agent would send, plus one user message.
  The conversation is `convertToLlm(buildSessionContext(entries, leaf).messages)`: pi 1.7 keeps
  the prompt and tool declarations as system messages in it, so prompt and tools match. Same
  model, thinking level, `thinkingBudgets` setting and `sessionId` as the agent. The
  `images.blockImages` setting is applied the way pi applies it (`withImagesBlocked`). Checked in a real
  pi (rpc, Haiku): idle, the side request read 21756 tokens from the cache (the main agent's
  whole last prefix); during a tool call, 18647.
- No model or thinking setting: a different one cannot hit the cache, and the user asked for
  the same model always.
- `disableContinuation: true` (as pi's cache warmer does): with the same `sessionId`, Anthropic
  message threads would otherwise take the main conversation's continuation state.
- A turn whose tool calls have no result yet is cut (`sideQuestionMessages`), so `/btw` works
  while a tool runs. The cut prefix is the agent's previous request, so it is still cached.
- No tool choice `none`: tool choice is part of the cached request. The prompt says "do not
  call tools"; a tool call that still comes is ignored and only the text is shown.
- One shot, no follow-up thread: not needed yet.
- UI: pi-tui `Markdown` in a `setWidget` component; text deltas update it. The command does
  not block the editor. The user's next message (`input` event, not `source: "extension"`:
  pi-intercom and others send messages that way) aborts and clears it. A failed request keeps
  the text that already came. No height limit on the widget. In print and
  json mode (`!ctx.hasUI`) the command does nothing.
- Known gaps: other extensions' `context` hooks are not run (a tail reminder there only changes
  the tail, the cache still hits). Provider hooks (`before_provider_request`, `_headers`),
  `transport`, retry and timeout settings are not applied either: a gateway that needs a header
  from an extension can fail on `/btw` only.
- Static prompt text: none (no tool, no system section). Per `/btw`: about 345 chars
  (~85 tokens) around the question, not cached.

## Files

- `index.ts` — `/btw` command, request, widget (checked by hand in a real pi, see below).
- `side-question.ts` — pure: the side prompt, `sideQuestionMessages`, `answerText`, `withImagesBlocked`.
- `test.ts` — `node:test` for `side-question.ts`.

## Checks

`npm run check -w btw`. `index.ts` was smoke-tested in a real pi (tmux, TUI): the answer shows
while you type, and your next message clears it. Cache hits were measured in `--mode rpc` with
a temporary usage notify (not kept).
