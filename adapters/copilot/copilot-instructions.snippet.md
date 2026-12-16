## Ludic Game Design Methodology (GitHub Copilot Adapter)

When asked to design, prototype, playtest, or audit a game using Ludic (e.g., `"Run Ludic: audit this game"`, `"Run Ludic: status"`, `"why isn't my game fun"`):

1. Consult `.agents/skills/ludic/SKILL.md` and load **only** the relevant playbook under `references/` plus the linked `handbook/` section.
2. Use `ludic/STATE.json` (or `node <ludic-repo>/bin/ludic.mjs`) for stage status, `human_only` gates, and Scorecard math.
3. Keep standalone audits strictly read-only—do not modify game source, save files, or initialize `ludic/` unless explicitly asked to adopt or improve the game.
