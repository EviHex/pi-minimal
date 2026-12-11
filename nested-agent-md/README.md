# @pi-minimal/nested-agent-md

Keep per-folder `AGENTS.md` and `CLAUDE.md` rules across a monorepo without bloating your
system prompt. Pi loads instruction files for your working directory and its parents at
startup; this extension lazily delivers the ones **below** it the first time the agent
reads, edits, or writes a file in that folder.

Nothing is added to the system prompt, so folders the agent never touches cost zero tokens
and your prompt cache stays intact.

```text
project/                <- cwd
├── AGENTS.md           loaded by pi at startup
└── src/
    ├── AGENTS.md       delivered on first read/edit/write inside src/
    └── api/
        ├── CLAUDE.md   delivered next for src/api/ (deepest file listed last, so it wins)
        └── users.ts
```

It also works for files **outside** your working directory, walking up to that file's git
repository root (the directory containing `.git`). The repo root's instruction file is
included too, since pi did not load it at startup. Files outside any git repo are skipped.

```text
~/notes/                <- cwd
~/work/app/             <- a git repository
├── AGENTS.md           delivered on first access inside ~/work/app/
└── lib/
    ├── AGENTS.md       delivered for lib/
    └── db.ts
```

## Install

```sh
pi install npm:@pi-minimal/nested-agent-md
```

## Settings

None. Works out of the box with no configuration.

To change the watched tools (`read`, `edit`, `write`) or the per-file size limit (32,000
characters), fork the package and edit the constants at the top of `index.ts`.

## How it works

- **Same file precedence as pi:** Looks for `AGENTS.override.md`, `AGENTS.md`,
  `AGENTS.MD`, `CLAUDE.md`, `CLAUDE.MD` (first match per directory).
- **Delivered once per context:** Instructions are appended to the tool result, parents
  first. `/resume` and `/reload` remember what is already in the conversation; if `/tree`
  moves to a branch without a file or compaction drops it, it is delivered again on the
  next access.
- **Works with `codemode`:** Nested `read`/`edit`/`write` calls inside a codemode script
  are tracked too, and their rules are attached to the outer codemode result (even if the
  script errors partway through).
- **Non-blocking:** `edit` and `write` are never blocked — rules arrive with the tool
  result right after the call.
- **No duplicates:** Reading an instruction file directly marks it as seen without
  appending a second copy. Paths with `@` prefixes or `~/` work just like pi's tools.
- **Safe boundaries:** Skips `node_modules` (so third-party packages cannot inject rules),
  skips pi's agent directory (`~/.pi/agent`) when inside cwd, and ignores symlinks that
  escape the project or point to a file pi already loaded.
- **Large or unreadable files:** Files over 32,000 characters are truncated with a note
  telling the agent to read the rest. If a file cannot be read (e.g. permissions), both
  you and the agent are notified. Paths are shown relative to cwd inside the project, and
  as resolved absolute paths outside it.

## Limits

- Outside the working directory, only files inside a git repository are covered.
- Only `read`, `edit`, and `write` (including nested codemode calls) trigger loading.
  Shell commands, `ls`/`find`/`grep`, and MCP tools are not watched.
- A partial read (`offset`/`limit`) of an instruction file counts as seen.
- `pi --no-context-files` is not detected: nested files still load.
- Unreadable files are reported once; fix the file and run `/reload` to try again.
