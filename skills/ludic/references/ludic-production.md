# Playbook: `ludic-production` (Stage 8 — Production)

**Use when:** Scaling a validated game into Stage 8 production (architecture, full content, final art/audio, persistence, accessibility, performance budgets).

**Read first:** run `ludic taste` and follow what it prints (`LUDIC-M11`).

## Procedure

1. Read `handbook/lifecycle/S08-production.md` (`LUDIC-S08`), `handbook/frameworks/accessibility-inclusive.md` (`LUDIC-F07`), `handbook/principles/P08-fidelity-vs-feel.md` (`LUDIC-P08`), `handbook/methods/asset-production.md` (`LUDIC-M14`), and `handbook/methods/vertical-slice.md` (`LUDIC-M16`).
2. **Verify one living exemplar before multiplying content (`LUDIC-M16`):** Prove one representative block/room/encounter across playability (`ludic verify-play`), feel (`ludic feel --save`), presentation (`ludic style-check`), and target-device performance (`ludic perf-check`), and record its invariants, meaningful variation axes, and rejected alternatives via `ludic slice` before scaling `ludic/CONTENT.md` (`ludic content --variation ...`) or batch generation. Validate every derivative individually.
3. **Protect validated fun during asset swaps (`LUDIC-M14`):** Keep collision, unit scale, pivots, and event triggers in code/graybox. Snapshot Stage 4–7 feel timings before layering final animations, shaders, or cutscenes, and re-run `ludic verify-play` + `ludic compare` after each swap.
4. **Enforce `$0` default AI generation cost controls (`LUDIC-M18`):** Never submit paid external generation without a human-approved cap (`ludic spend-cap`). Estimate and check cache reuse first with `ludic spend-plan`. For optional authored cutscenes, narrative beats, tutorial clips, or trailers (only when they genuinely serve the game), follow `handbook/methods/motion-sketching.md` (`LUDIC-M19`) and `starter/templates/sequence-brief.md`.
5. **Verify Stage 7 clearance first:** If Stage 7 human validation is missing or overridden, flag the risk clearly before committing to multi-week asset production. Entering Stage 8 needs a pass for every part of the bar for great (`ludic bar`, `LUDIC-M10`). If the user went on against it, remind them of the reason when you plan expensive work.
6. **Implement production essentials:**
   - Modular content pipelines & save/persistence reliability
   - Baseline accessibility (`LUDIC-F07`: remapping, redundant cues, readable text, motion options)
   - Frame-time, memory, loading and size limits in `ludic/BUDGET.json`, decided with the user for the weakest device they promise, and `ludic build --release --capture` after each larger change (`LUDIC-M08`)
   - Assets that follow the direction: read `handbook/methods/creative-direction.md` (`LUDIC-M07`), `ludic/STYLE.json` and the matching page (`ART.md`, `AUDIO.md`, `UI.md`) **before** asset work. Run `ludic style-check <file>` on each new asset (`unchecked` is not a pass: show the user what is listed, and add an exception only after a person has looked) and `ludic asset-record` when it is added. Only a person approves (`ludic asset-approve --observer NAME`); never approve in someone's name
7. **Guard scope:** Before Stage 8, list what the game will contain with `ludic content`, and agree on the `must` and `should` items with the user. Run `ludic scope-check` after each feature. When it reports something unlisted, ask the user whether the game needs it. Never add it to the list just to silence the report. Capture post-ship ideas with `ludic backlog`.
