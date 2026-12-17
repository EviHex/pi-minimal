# @pi-minimal/mcp-auto-auth

Pi's built-in MCP integration leaves expired OAuth servers in `needs-auth` until you open `/mcp` and sign in to each one manually. This extension checks `pi mcp list --json` in the background on interactive startup and runs `pi mcp login` sequentially for every server that needs OAuth—zero upfront context cost, while keeping `builtin:mcp` intact.

```text
mcp-auto-auth: signing in to 2 mcp server(s): sentry, linear
  [status] mcp auth 1/2: sentry
  [status] mcp auth 2/2: linear
mcp-auto-auth: signed in: sentry, linear (active on next turn)
```

- Runs only when `ctx.hasUI` is true (skipped in headless/sub-agent runs).
- Silent on startup if every enabled MCP server is already connected.
- Skips disabled servers and servers using `auth.provider` (`/login <provider>`).
- Run `/mcp-auth-all` anytime to re-trigger the sequential login flow.
- Tokens are written to `~/.pi/agent/mcp-auth.json`; `builtin:mcp` picks them up automatically on the next turn.

## Install

Not on npm yet. Clone the repository and install from source:

```bash
git clone https://github.com/EviHex/pi-minimal.git
pi install ./pi-minimal/mcp-auto-auth
```

## Settings

None. Works out of the box with no configuration (120-second timeout per server sign-in).
