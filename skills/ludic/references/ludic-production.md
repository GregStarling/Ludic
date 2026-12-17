# Playbook: `ludic-production` (Stage 8 — Production)

**Use when:** Scaling a validated game into Stage 8 production (architecture, full content, final art/audio, persistence, accessibility, performance budgets).

**Read first:** run `ludic taste` and follow what it prints (`LUDIC-M11`).

## Procedure

1. Read `handbook/lifecycle/S08-production.md` (`LUDIC-S08`), `handbook/frameworks/accessibility-inclusive.md` (`LUDIC-F07`), and `handbook/principles/P08-fidelity-vs-feel.md` (`LUDIC-P08`).
2. **Protect validated fun:** Snapshot Stage 4–7 feel timings, input responsiveness, and core loop metrics before layering final animations, shaders, or cutscenes.
3. **Verify Stage 7 clearance first:** If Stage 7 human validation is missing or overridden, flag the risk clearly before committing to multi-week asset production. Entering Stage 8 needs a pass for every part of the bar for great (`ludic bar`, `LUDIC-M10`). If the user went on against it, remind them of the reason when you plan expensive work.
4. **Implement production essentials:**
   - Modular content pipelines & save/persistence reliability
   - Baseline accessibility (`LUDIC-F07`: remapping, redundant cues, readable text, motion options)
   - Frame-time, memory, loading and size limits in `ludic/BUDGET.json`, decided with the user for the weakest device they promise, and `ludic build --release --capture` after each larger change (`LUDIC-M08`)
   - Assets that follow the direction: read `handbook/methods/creative-direction.md` (`LUDIC-M07`), `ludic/STYLE.json` and the matching page (`ART.md`, `AUDIO.md`, `UI.md`) **before** asset work. Run `ludic style-check <file>` on each new asset (`unchecked` is not a pass: show the user what is listed, and add an exception only after a person has looked) and `ludic asset-record` when it is added. Only a person approves (`ludic asset-approve --observer NAME`); never approve in someone's name
5. **Guard scope:** Before Stage 8, list what the game will contain with `ludic content`, and agree on the `must` and `should` items with the user. Run `ludic scope-check` after each feature. When it reports something unlisted, ask the user whether the game needs it. Never add it to the list just to silence the report. Capture post-ship ideas with `ludic backlog`.
