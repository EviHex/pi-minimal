# @pi-minimal/mcp-auto-auth

Pi's built-in MCP integration leaves expired OAuth servers in `needs-auth` until you open `/mcp` and sign in to each one manually. This extension checks `pi mcp list --json` in the background on interactive TUI startup and runs `pi mcp login` sequentially for every server that needs OAuth—zero upfront context cost, while keeping `builtin:mcp` intact.

```text
mcp-auto-auth: signing in to 2 mcp server(s): sentry, linear
mcp-auto-auth: signed in: sentry, linear (active on next turn)
```

While signing in, the footer status bar shows progress (`mcp auth 1/2: sentry`).

- Runs only in TUI mode (`ctx.mode === "tui"`) on initial startup (skipped in headless, RPC, and sub-agent runs, and on `/new` or `/resume`).
- Silent on startup if every enabled MCP server is already connected.
- Skips disabled servers and servers using `auth.provider` (`/login <provider>`).
- Run `/mcp-auth-all` anytime to re-trigger the sequential login flow.
- Tokens are written to `~/.pi/agent/mcp-auth.json`; `builtin:mcp` picks them up automatically on the next turn.
- Respects session project trust: when the project is not trusted in the current session, only global MCP servers are checked. Note that `pi mcp list` probes every enabled server in a short-lived child process, and only sees project-level `.pi/mcp.json` servers when project trust has been persisted (not "trust for this session only").

Requires pi `>= 1.7.0`.

## Install

Not on npm yet. Clone the repository and install from source:

```bash
git clone https://github.com/EviHex/pi-minimal.git
pi install ./pi-minimal/mcp-auto-auth
```

## Settings

None. Works out of the box with no configuration (30-second probe timeout, 120-second timeout per server sign-in).
