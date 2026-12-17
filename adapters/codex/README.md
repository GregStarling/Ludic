# Codex Adapter

Codex discovers skills in `.codex/skills/<name>/SKILL.md` and project instructions in `AGENTS.md`.

## Install

```bash
node /path/to/Ludic/bin/ludic.mjs install --target codex --scope project --dir /path/to/your-game
```

## MCP tools

Add `--mcp` to the install command to register Ludic's MCP server in this project and check that it answers. See [docs/INSTALL.md](../../docs/INSTALL.md#connect-the-mcp-tools).

## Invoke

- Explicit skill syntax: `$ludic` (e.g., `$ludic audit` or `$ludic new`)
- Natural language fallback: `"Run Ludic: review this game's core loop"`
