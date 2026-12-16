# Codex Adapter

Codex discovers skills in `.codex/skills/<name>/SKILL.md` and project instructions in `AGENTS.md`.

## Install

```bash
node /path/to/Ludic/bin/ludic.mjs install --target codex --scope project --dir /path/to/your-game
```

## Invoke

- Explicit skill syntax: `$ludic` (e.g., `$ludic audit` or `$ludic new`)
- Natural language fallback: `"Run Ludic: review this game's core loop"`
