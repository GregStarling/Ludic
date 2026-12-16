# Installation, Upgrade, and Removal

Ludic requires **Node.js >= 18** for the deterministic CLI (`bin/ludic.mjs`) and **zero external packages** (`npm install` is unnecessary). Markdown files in `handbook/` and `starter/` require no runtime at all.

## Install

Clone or download the Ludic repository once:
```bash
git clone https://github.com/GregStarling/Ludic.git
```

Install the `/ludic` skill or adapter into a game project (or user home directory):
```bash
# Antigravity (project-local .agents/skills/ludic)
node /path/to/Ludic/bin/ludic.mjs install --target antigravity --scope project --dir /path/to/game

# Claude Code, Codex, Cursor, Copilot, or all
node /path/to/Ludic/bin/ludic.mjs install --target all --scope project --dir /path/to/game

# User-global install (available across workspaces)
node /path/to/Ludic/bin/ludic.mjs install --target antigravity --scope user
```

**Safety guarantee:** When updating shared files (`AGENTS.md`, `CLAUDE.md`, `.github/copilot-instructions.md`), Ludic writes only inside `<!-- LUDIC:START -->` ... `<!-- LUDIC:END -->` markers and preserves all existing instructions.

## Upgrade

Pull the latest `Ludic` repository, then re-run `upgrade` (idempotent):
```bash
git -C /path/to/Ludic pull --ff-only
node /path/to/Ludic/bin/ludic.mjs upgrade --target antigravity --scope project --dir /path/to/game
```

## Uninstall

Cleanly removes Ludic's skill directory, Cursor rule, and marked instruction block without touching your game files or `ludic/` project documents:
```bash
node /path/to/Ludic/bin/ludic.mjs uninstall --target all --scope project --dir /path/to/game
```
