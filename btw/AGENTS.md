# @pi-minimal/btw

`/btw` opens a modal overlay panel (`ctx.ui.custom`, `overlay: true`) for a multi-turn side
thread using `ctx.modelRegistry.streamSimple`. Nothing is written to the session. See
`README.md` for users.

## Decisions

- Cache: when the panel opens, it snapshots the main conversation once
  (`settledConversation(convertToLlm(buildSessionContext(entries, leaf).messages))`), with
  `images.blockImages` applied (`withImagesBlocked`). pi 1.7 keeps the prompt and tool
  declarations as system messages in that list, so prompt and tools match. Each follow-up
  appends `[userMessage, assistantMessage]` to that snapshot with the same model, thinking
  level, `thinkingBudgets` setting and `sessionId`. Measured in a real pi (tmux, Haiku):
  turn 1 read 18,735 tokens from the main cache (`cacheWrite: 274`); turn 2 read 19,009
  tokens (main + turn 1, 100% hit, `cacheWrite: 110`).
- Snapshot on open: if the main agent keeps running in the background, mutating the prefix
  between follow-ups would bust the side thread's cache. Closing and reopening `/btw` starts
  fresh from the latest main conversation.
- No model or thinking setting: a different one cannot hit the cache, and the user asked for
  the same model always.
- `disableContinuation: true` (as pi's cache warmer does): with the same `sessionId`, Anthropic
  message threads would otherwise take the main conversation's continuation state.
- A turn whose tool calls have no result yet is cut (`settledConversation`), so `/btw` works
  while a tool runs. The cut prefix is the agent's previous request, so it is still cached.
- No tool choice `none`: tool choice is part of the cached request. The prompt says "do not
  call tools"; any stray `toolCall` blocks are stripped before keeping a reply for follow-ups
  (`keepSideAnswer`) so the next turn is not rejected for missing `toolResult`.
- UI: large centered rounded-border overlay (`anchor: "center"`, `width: "88%"`,
  `maxHeight: "85%"`, fixed height so it does not jump while streaming) using terminal default
  background inside the border so it matches the user's theme. Reuses pi's native
  `UserMessageComponent`, `AssistantMessageComponent` (respecting `hideThinkingBlock` and
  streaming `thinking_delta`/`text_delta`), and multi-line `Editor` (with
  `theme.getThinkingBorderColor(level)`). Strips OSC 133 zone markers from rendered lines.
  `sliceViewport` keeps `followEnd` pinned to the tail until the reader scrolls up
  (`PgUp`/`PgDn`, `Ctrl+↑`/`↓`, mouse wheel), with a right-edge scrollbar (`scrollbarThumb` /
  `scrollbarTrack`) only on overflow. While waiting/streaming, footer shows an animated
  spinner with elapsed seconds; pressing Enter while streaming keeps the draft and shows a
  warning. `Ctrl+C` or `Esc` aborts a streaming reply first, then closes when idle. In print
  and json mode (`!ctx.hasUI`) the command does nothing.
- Known gaps: other extensions' `context` hooks are not run (a tail reminder there only changes
  the tail, the cache still hits). Provider hooks (`before_provider_request`, `_headers`),
  `transport`, retry and timeout settings are not applied either: a gateway that needs a header
  from an extension can fail on `/btw` only.
- Static prompt text: none (no tool, no system section). Per side question: about 320 chars
  (~80 tokens) around the question.

## Files

- `index.ts` — `/btw` command and `BtwPanel` overlay (smoke-tested in tmux TUI).
- `side-question.ts` — pure: prompt, `settledConversation`, `sideUserMessage`, `keepSideAnswer`,
  `answerText`, `withImagesBlocked`, `sliceViewport`.
- `test.ts` — `node:test` for `side-question.ts`.
- `README.md` — usage and settings (single source).
- `package.json` — `pi` manifest and package metadata.

## Checks

`npm run check -w btw`. `index.ts` was smoke-tested in a real pi (tmux, TUI): multi-turn
follow-up, `Ctrl+C` close, and cache hit measurements on turn 1 and turn 2.
