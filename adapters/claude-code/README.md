# Claude Code Adapter

Claude Code supports project and user skills in `.claude/skills/<name>/SKILL.md`.

## Install

```bash
node /path/to/Ludic/bin/ludic.mjs install --target claude --scope project --dir /path/to/your-game
```

This copies `skills/ludic/` to `.claude/skills/ludic/` and appends a fenced `<!-- LUDIC:START -->` block to `CLAUDE.md` without altering existing instructions.

## MCP tools

Add `--mcp` to the install command to register Ludic's MCP server in this project and check that it answers. See [docs/INSTALL.md](../../docs/INSTALL.md#connect-the-mcp-tools).

## Invoke

- `/ludic`, `/ludic audit`, `/ludic status`, or natural language.
