# Antigravity Adapter

Antigravity discovers workspace and user skills natively via `skills/<name>/SKILL.md`.

## Install

```bash
# Project-level (recommended for sharing with a team)
node /path/to/Ludic/bin/ludic.mjs install --target antigravity --scope project --dir /path/to/your-game

# User-level (available across all workspaces)
node /path/to/Ludic/bin/ludic.mjs install --target antigravity --scope user
```

## MCP tools

Add `--mcp` to the install command to register Ludic's MCP server in this project and check that it answers. See [docs/INSTALL.md](../../docs/INSTALL.md#connect-the-mcp-tools).

## Invoke

- Slash command: `/ludic`, `/ludic new`, `/ludic audit`, `/ludic status`, `/ludic critique`
- Natural language: *"Find the fun in this prototype"*, *"Audit my game against the Ludic Handbook"*
