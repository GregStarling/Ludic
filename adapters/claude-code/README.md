# Claude Code Adapter

Claude Code supports project and user skills in `.claude/skills/<name>/SKILL.md`.

## Install

```bash
node /path/to/Ludic/bin/ludic.mjs install --target claude --scope project --dir /path/to/your-game
```

This copies `skills/ludic/` to `.claude/skills/ludic/` and appends a fenced `<!-- LUDIC:START -->` block to `CLAUDE.md` without altering existing instructions.

## Invoke

- `/ludic`, `/ludic audit`, `/ludic status`, or natural language.
