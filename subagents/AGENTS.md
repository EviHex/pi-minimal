# @pi-minimal/subagents

A sub-agent is a `pi --mode rpc --session <copy>` process (prompt and optional `steer`
commands are sent over stdin JSONL; stdin closes when `agent_settled` arrives). By
default it forks the parent's branch with one new user message (`childPrompt(task, "fork")`); with
`fresh: true` (or `/sa spawn --fresh`) the copied session file has only the header and
starts empty with `childPrompt(task, "fresh")`; with `resume: <id>` it cleans any
truncated tail or unfinished tool-call turn in the prior child's `.jsonl`
(`sanitizeSessionText`) and continues it with `childPrompt(task, "resume")`. Both
`fresh` and `resume` leave `PI_MINIMAL_SUBAGENT_FORKED_AT` unset so `dropForkDrift` is
inactive. See `README.md` for users.

## Glossary

- **parent**: the pi that starts a sub-agent. **child**: the sub-agent process (`Child`).
- **fork point**: the end of the copied branch (`forkBranch`): the whole branch, minus the
  last assistant message when one of its tool calls has no result yet.
- **depth**: `PI_MINIMAL_SUBAGENT_DEPTH`, 0 in the user's pi. **forkedAt**:
  `PI_MINIMAL_SUBAGENT_FORKED_AT`, set only in a child.
- **drift**: system messages pi adds in a child before its task because the child's prompt
  or tools differ from the transcript's (`dropForkDrift`).

## Decisions

- Process, not an in-process `AgentSession`: the child loads exactly what the CLI loads
  (settings packages, built-in codemode/MCP/tool_search, `replaceable` rules), so it has the
  parent's tools without copying them. An in-process session would also need a fresh
  resource loader (MCP reconnects either way: its state lives in the factory closure) and
  shares per-session-id state with the parent. A process also gives Escape a clean meaning:
  SIGTERM; pi's print mode then disposes, `session_shutdown` stops the child's own children.
- Cache: pi 1.6 stores the prompt and tool declarations as `role: "system"` messages in the
  transcript, and a session only adds a system message when something differs. So a copied
  branch plus the same model gives the same request prefix. Checked with a real run: the
  child's first request read the parent's whole prefix from the cache (`cacheRead` 16192,
  `input` 4).
- `dropForkDrift` (`context_with_system`, child only): Anthropic and OpenAI keep a
  mid-conversation system message in place (the cache still hits; checked with plan mode on),
  but Google and Bedrock collapse every system message to the top (`collapseSystemMessages`
  in pi-ai). It also keeps the parent's prompt when an extension keeps state in memory
  (plan mode). Only the messages before the child's first non-system message are dropped:
  later ones (tool_search activations) are the child's own.
- The tool is registered in every child, even at `MAX_DEPTH` (it refuses there): tools are
  part of the cached prefix. Same for the `subagents` prompt section.
- `childPrompt` says the conversation above is context only: without it a fork followed the
  last user message ("call the subagent tool") and forked again, down to `MAX_DEPTH`.
- Tools: `subagent`, `subagent_status`, `subagent_steer`, `subagent_stop`. Background is the
  default; `wait: true` blocks. It is only at depth 0 with a UI: print mode exits when its run
  ends, which would stop the children. A child's sub-agents run in the foreground, in
  parallel when the model calls several at once.
- Groups: children sharing `group` wake the agent once, when the last one ends (`deliverLater`
  sets `triggerTurn: false` for the others).
- Commands: `/sa` (alias `/subagents`) with `spawn`, `inspect`, `minimize` (`hide`), `settings`, plus
  short aliases `/ss` (spawn), `/subtask` (forked spawn with current model/thinking, raw task),
  and `/sh` (hide/minimize). Clicking any row in the live widget opens `SubagentInspectorPanel`
  (a read-only overlay reusing the `sliceViewport` / rounded-border pattern from `btw`, with
  `←`/`→` switching and wheel/`PgUp`/`PgDn` scrolling); `/sa inspect [id]` is the keyboard fallback
  when mouse hit-testing is unavailable.
- `subtask` alias: `TOOL_DESCRIPTION` notes `background fork ("subtask")` (~3 tokens) instead of registering a separate `subtask` tool, since default `subagent` already uses the parent's model, thinking level, and forked context.
- Message cards: background `customType: "subagent"` messages render via `SubagentMessageCard`
  (`Box` with `customMessageBg` and `[subagent]` label, wrapped in `MouseRegion` so a left-click
  toggles expand/collapse independently alongside global `Ctrl+O`). Foreground tool results still use
  `resultView` inside pi's `ToolExecutionComponent`.
- Settings: `fields` (default: `model`,
  `activity`, `tools`, `elapsed` — minimal by default; extra columns opt-in), `allowNested`
  (children may spawn), `guidelines` and `guidelinesOverride` (below), `finished`, `colors`
  and `colorOverrides`, written by `/sa settings` (all but `colorOverrides`) under
  `"pi-minimal"."subagents"`. Read at `session_start`; the menu also applies `finished` and
  `colors` at once (UI only), and `guidelines` and `guidelinesOverride` at the next run (below).
- `finished` (`next-prompt` default, `immediately`, `never`): `visibleChildren` is the one
  place that decides what the widget shows; the `dismissed` set (filled by the `input`
  event, as before) only matters for `next-prompt`, so switching modes needs no reset.
  `immediately` also prunes finished nested snapshots (`stillRunning`), keeping a branch that
  leads to a running one. `never` makes `session_shutdown` hand over finished children too,
  otherwise an idle `/reload` would empty the widget.
  Timed hiding was left out: a clock is another thing to configure; the three modes cover
  "when I look" (next prompt), "never show" and "always show".
- Colours: every widget colour goes through one `Paint` (`makePaint`), with a table of
  default theme colours per part (`DEFAULT_COLORS`). `colors: false` makes it return plain
  text. `colorOverrides` is checked at the boundary (known part, string) and against the
  theme at paint time (`getFgAnsi` throws for an unknown name: keep the default). Overrides
  replace the colour of an active row only; the per-row fields of a finished row stay dim
  (that is how it differs from a running one), while `separator`, `branch`, `count`,
  `marker`, `elapsed` and `summary` colour every row. `thinking` and `tokens` replace the
  level and ratio colours; `status` also paints the failed count in the one-line view. No menu items per part: 16 parts would bury the
  menu, and `settings.json` is where a theme tweak belongs.
- Usage guidelines & override (`guidelines`: `off | manual | default | often | always`,
  `guidelinesOverride`: `string | string[]`): `subagents` section is `<usage line>` +
  `MECHANICS` + `Available models` (`off` omits it). One ordered `LEVELS` table in
  `prompts.ts` gives the valid values, menu order and usage texts; `parseGuidelines` parses
  presets (bad value: `default`). `guidelinesOverride` is separate so switching presets never
  erases user rules: when non-empty, `userSubagentGuidelinesSection` emits a separate
  `user_subagent_guidelines` section stating that user guidelines override the default
  instructions when in conflict; when empty, that section is omitted completely (zero tokens).
  `before_agent_start` builds both sections from the live values, so a `/sa settings` change
  applies at the next run without `/reload`: pi diffs the sections and appends one system
  message (`Updated system prompt section "subagents"`) at that point, so the cached prefix
  stays and the model sees that earlier turns ran under the old guidelines. A section left
  unset (`off`, cleared override) is removed by the same patch. `/reload` gives the same
  patch, only later; freezing saved nothing. Only the model shortlist is read at
  `session_start`. Edits to `settings.json` still need `/reload`. In `/sa settings`,
  `usage guidelines` previews the usage line (`guidelinesHelp`) and `guidelines override`
  closes the menu, opens `ctx.ui.editor` pre-filled with the current override, saves lines
  (blank clears `guidelinesOverride`, Esc cancels without writing), and reopens the menu.
  Both menu descriptions state that overrides win when in conflict and that a change applies
  at the next prompt. A menu change is kept
  only when the settings file took it; otherwise the value goes back and an error shows.
  The menu writes the global file; a project's own value still wins there.
- The "use `subagent_status`, `_steer`, `_stop` only when the user asks" rule lives in those
  tool descriptions, not in the section: an override or `off` cannot drop it. The `wait`
  rule lives in the `wait` parameter description only.
- `writeSubagentSettings` (like todo's) starts from `{}` only for a missing file (ENOENT). A
  malformed or unreadable file throws, and the menu notifies: wiping the user's other
  settings was the old behaviour.
- The active group title and the root title have no colour (terminal default), like child
  names; counts are `muted`.
- Delivery: `pi.sendMessage(customType "subagent", triggerTurn: true)` (steer while the
  parent streams). A stopped child gets `triggerTurn: false`: the model learns it, nothing
  wakes up. Nothing is sent after `session_shutdown`.
- `/compact` calls `abort()`, so a live turn emits `agent_settled` with `aborted`, like Escape.
  `session_before_compact` sets `compacting`; `agent_settled` waits 50 ms and calls `stopAll()`
  only if the flag is unset. `session_compact_failed` clears it. `session_compact` sends a
  hidden `subagent` message listing the running children (`compactNote`), because the summary
  drops the "started in background" results. An idle parent never emits `agent_settled`
  aborted, so its children are never stopped. Known limits: a `/compact` that fails before
  `session_before_compact` fires, during a live turn, still stops the children; the 50 ms
  wait is a timing assumption.
- Escape: `agent_settled` with `aborted` (and no `compacting`) stops every running child. No idle Escape:
  `onTerminalInput` sees keys before dialogs, so Escape that closes a dialog would stop them.
- Fork file: `forkFileText` writes a new header (`parentSession` = parent file) and the cut
  branch. New session id: a shared id would share pi-ai per-session state, and OpenAI's
  `prompt_cache_key` is the only loss.
- Session files: `<parent session file without .jsonl>/subagents/<id>.jsonl`, or
  `$TMPDIR/pi-subagents` for an in-memory parent. Never deleted.
- Model & thinking: `--provider` and `--model` from `resolveModel` (defaults to
  `ctx.model`, or an explicit `provider/id` / `id` from `modelRegistry.getAvailable()`;
  ids can contain `/`), `--thinking` from `resolveThinking` (defaults to
  `pi.getThinkingLevel()`).
- JSONL is split on `\n` only (`readline` also splits on U+2028/U+2029).

## Also in place

- Persistence across `/reload` and `--resume`: at depth 0, each launch appends a
  `customType: "subagents"` entry (`pi.appendEntry`) with `{ id, file, task, label,
  model, thinking }`; `session_start` restores them (`restoreRecords`) so `#id` stays
  monotonic and `resume` keeps working.
- Interrupted children: pi stops its children when it closes, so nobody tells the agent on
  `/resume`. At depth 0, each end writes `pi.appendEntry("subagents", { id, ended: status })`:
  in `deliverLater`'s handler (which skips after `closing`, so a close leaves no entry) and
  after the foreground `await child.done`; not in `launch`, because children adopted after
  `/reload` end in the new instance. At `session_start`, after the `/reload` adoption, a
  record with no end entry, no live child and a session file that does not end with an
  assistant message with `stopReason: "stop"` (that rule, and a missing file, spare sessions
  made before end entries existed) is interrupted: one `sendMessage` (`display: true`,
  `triggerTurn: false`; run in a real pi in rpc mode: the message and the end entry are
  written at `session_start`, once; the tui order was only read in the source) and an
  `interrupted` end entry, so it is said once.
  `subagent_status` reads the same entries (`priorReport`). Known gap: a child that ended
  during the `/reload` gap is adopted with its result undelivered (as before).
- Resume collision: a resume gets a new id but reuses the old `file`, so `launch` refuses when
  any running child uses that file (`liveOnFile`), by file and not by id. It names the running #id.
- Untrusted output: `statusReport` puts one label line (`UNTRUSTED_OUTPUT`, about 13 tokens)
  before a finished child's output, once, in the per-result text (tool result and result
  message), never in the system prompt. No output, no label. The label is a note, not a
  guarantee: a model can still follow an injected instruction.
- Partial work: before, a stopped child gave its last text but a failed one only the error
  (`outcome`). A failed one now adds `Last text before it failed:` and that text, with no cap
  (the normal report has none either).
- Terminal status: while background children run and the main agent is idle,
  `syncTerminalStatus` (queued after pi's `ProgramStatusReporter`) keeps OSC 7501 and OSC 9;4
  active, and clears them when all end. It also emits `pi.events.emit("subagents:status",
  { running, total })`.
- Static prompt text at `default`: the section without models (usage 280 + `MECHANICS` 870
  = about 1150 chars) plus the four tool descriptions (about 650 chars) is about 450 tokens
  (chars/4), plus the parameter descriptions and the model shortlist. `manual` is about 140
  chars shorter, `always` about 80 shorter, `often` the same as `default`.
- Not done: concurrency limit, timeout on runs, CLI flag passthrough, idle Escape.

## Files

- `index.ts` — tool, commands, events, delivery, persistent clickable widget, inspector launch.
- `fork.ts` — `forkBranch`, `forkFileText`, `dropForkDrift` (pure).
- `child.ts` — `startChild` (spawn, JSONL events), `apply` (including transient streaming deltas and active tool), `outcome`, `piInvocation`
  (copied from pi's `examples/extensions/subagent`).
- `inspector.ts` — `SubagentInspectorPanel` overlay and `sliceViewport` (read-only live viewer).
- `ui.ts` — `widgetRows`/`widgetLines` and colours (`Paint`), `finished` and colour parsing, settings writer, `statusReport`, `resultView` (tool results), `SubagentMessageCard`/`messageCardView` (clickable message cards).
- `prompts.ts` — `LEVELS`, `parseGuidelines`, `subagentsSection`, tool descriptions, child prompt, `/sa spawn` note.
- `test.ts` — `node:test`; children are `node -e` scripts that print JSONL like pi.
- `README.md` — usage, commands, and settings (single source).
- `package.json` — `pi` manifest and package metadata.

## Checks

- `npm run check -w subagents`. `index.ts` is checked by hand: a parent in `--mode json`
  (foreground, nested) or `--mode rpc` (background, `abort`) with a copy of the agent dir
  whose settings load this package (`PI_CODING_AGENT_DIR`, children inherit it).
- Not run in a live pi: the menu, the section in a real prompt, and live TUI mouse hit-testing for `SubagentMessageCard` and `SubagentInspectorPanel`. The `/sa settings` flow
  (cycling, editor, saving) runs in `test.ts` against fake `pi`, `ctx.ui` and keystrokes.
- Mutation survivors left: equivalent `??`/`||` swaps, the Bun branch of `piInvocation`
  (only differs inside Bun), and the SIGKILL fallback (5 s; marked `shortcut:`).
