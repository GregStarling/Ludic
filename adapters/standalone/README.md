# Using Ludic Without an AI Agent (Standalone Human Workflow)

Ludic requires **zero AI tools** to be useful. Every framework, principle, stage checklist, rubric, and template stands on its own in plain Markdown.

## 1. Learn Game Design Craft
Start at [`handbook/INDEX.md`](../../handbook/INDEX.md). Read [`PHILOSOPHY.md`](../../handbook/PHILOSOPHY.md), browse [`handbook/vocabulary/INDEX.md`](../../handbook/vocabulary/INDEX.md) (`LUDIC-V00`–`V07`) to translate ideas into craft terms and discover possibilities, or pick principles (`LUDIC-P01`–`P13`) and frameworks (`LUDIC-F01`–`F07`) matching your current design problem.

## 2. Create a New Game
Copy [`starter/project/`](../../starter/project/) into a `ludic/` folder inside your game repository (or run `node /path/to/Ludic/bin/ludic.mjs init --dir /path/to/game`).
Work through Stages 1–9 using the stage guides in `handbook/lifecycle/` and templates in `starter/templates/`.

## 3. Audit an Existing Game
Follow [`handbook/methods/ludic-audit.md`](../../handbook/methods/ludic-audit.md) alongside [`starter/templates/audit-report.md`](../../starter/templates/audit-report.md) and score manually or via `node bin/ludic.mjs scorecard <file.json>`.
