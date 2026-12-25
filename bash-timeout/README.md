# @pi-minimal/bash-timeout

Pi's built-in `bash` and `powershell` tools have no default timeout, so a command waiting on a TTY, an editor, or a hung child can stall a session forever. This extension applies a 60-second default and a 1800-second ceiling via pure hooks—zero upfront context cost, and the model can always pass `timeout` explicitly for longer jobs.

```text
> bash("sleep 120")
Command timed out after 60 seconds
Hint: this command had no explicit timeout, so it defaulted to 60s. For long jobs pass `timeout` (seconds) explicitly.
```

Works with any underlying shell (`zsh`, `bash`, etc.) because it intercepts pi's built-in `bash` and `powershell` tool calls by tool name.

## Install

Not on npm yet. Clone the repository and install from source:

```bash
git clone https://github.com/EviHex/pi-minimal.git
pi install ./pi-minimal/bash-timeout
```

## Settings

Configured under `"pi-minimal"."bash-timeout"` in `settings.json`:

```json
{
  "pi-minimal": {
    "bash-timeout": {
      "defaultTimeout": 60,
      "maxTimeout": 1800
    }
  }
}
```

| Key | Type | Default | Meaning | Reload needed |
| --- | --- | --- | --- | --- |
| `defaultTimeout` | `number` | `60` | Timeout in seconds applied when the model omits `timeout` or passes a non-positive/invalid value. Clamped to `maxTimeout`. | `/reload` (or new session) |
| `maxTimeout` | `number` | `1800` | Hard ceiling in seconds even when the model requests a larger `timeout`. | `/reload` (or new session) |
