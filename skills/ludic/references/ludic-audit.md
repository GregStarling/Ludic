# Playbook: `ludic-audit` (Existing Game Review & Gap Analysis)

**Read first:** run `ludic taste` and follow what it prints (`LUDIC-M11`).

## Contents

- [Read-Only Default & Non-Adoption Guarantee](#read-only-default--non-adoption-guarantee)
- [Audit Execution Steps](#audit-execution-steps)
- [Mode Selection](#mode-selection)
- [Actually Playing the Game](#actually-playing-the-game)
- [From Audit to Authorized Implementation](#from-audit-to-authorized-implementation)

## Read-Only Default & Non-Adoption Guarantee

`/ludic audit` and `/ludic gaps` are **strictly read-only** with respect to the game codebase, saves, and project state. **Do NOT** edit gameplay files, modify save files, initialize `ludic/`, or run `ludic adopt` unless the user explicitly asks to adopt or implement fixes (`/ludic adopt` or `/ludic improve`). Writing a standalone audit report file when requested is permitted.

## Audit Execution Steps

1. Read `handbook/methods/ludic-audit.md` (`LUDIC-M04`) and `handbook/methods/ludic-scorecard.md` (`LUDIC-M02`).
2. **Discover the project:** Inspect repo layout, engine, frameworks, platforms, input methods, docs, and run scripts (optionally run read-only `ludic probe --dir <target>` first). Separate **documented** intent from **inferred** intent. Handle missing or conflicting docs gracefully without an exhausting intake questionnaire.
3. **Launch and play if feasible** (see below). For a visual world review, compare the actual route with its visual promise (`handbook/methods/scene-direction.md`, `LUDIC-M21`). Inspect the turn, reverse, closest detail and recovery at speed. Use `ludic prompt "<complaint>" --scene world --mode audit` for a read-only brief.
4. **Evaluate against diagnostic areas, cross-system seams, world interactivity & Ten-Second Audit (`LUDIC-P02`, `LUDIC-M04`):** Record findings using all required fields from `starter/templates/audit-finding.md` and validate JSON via `ludic audit-validate`. Explicitly inspect cross-system seams (movement/camera/geometry/animation, combat/telegraphs/recovery, layout/visibility/objectives, economy/dominant strategies, story/agency), world interactivity & false affordances (`SYM-39` — with deliberate restraint), and narrative/world-state coherence only for narrative-driven genres (`starter/templates/narrative-state-ledger.md`). For Area 14 (*Missing opportunities*) or focused topics, run `ludic vocab --explore --genre <genre> --dimension <2d|3d> --stage <N>` and run the **Removal Test** (`LUDIC-M03`, `LUDIC-P04`) before proposing new mechanics.
5. **Score honestly & separate quality layers (`LUDIC-M02`):** Compute `ludic scorecard FILE --no-save` (an audit changes no project records) separating automated functional/technical checks, design coherence (`ai_design` vs. `designer_judgment`), and independent human playtest evidence (`human_playtest`), marking unplayed/untested dimensions `untested` (not `0`), and surfacing any P0 critical-weakness overrides.
6. **Honor protected creative intent, intentional restraint & reject feature-count bias:** Check `ludic intent` if present and surface tradeoffs instead of flattening intentional departures. A sound, tight game may deserve minimal changes and strong `Preserve` findings. Never manufacture criticism, and never penalize a game for omitting mechanics, interactivity, or rendering tech that do not fit its genre, dimension (`2d` vs. `3d`), aesthetic, platform, or maturity (`LUDIC-P08`, `LUDIC-V00`).

## Mode Selection

- **Quick (`/ludic audit quick`):** Overall assessment, max 5 findings (only where supported), max 3 improvements, 1 biggest unanswered design question, 1 recommended next action.
- **Comprehensive (`/ludic audit` or `full`):** All 9 deliverables from `LUDIC-M04` (`starter/templates/audit-report.md`).
- **Focused (`/ludic audit <topic>`):** Deep dive on `mechanics`, `feel`, `balance`, `progression`, `onboarding`, `visuals`, `accessibility`, or `performance`. For `performance`, rely on measured numbers: `ludic build --release --capture` and `ludic perf-check` in a copy of an adopted game, or the frame reports in its play files. Without either, say that the speed is unmeasured.
- **Comparative (`/ludic audit compare`):** Contrast against genre references or earlier builds while protecting distinct identity.
- **Regression (`/ludic audit regression`):** Run `ludic audit-diff <baseline.json> <current.json>` to report resolved, persisting, regressed, new findings, and preserved strengths.

## Actually Playing the Game

- Whenever runtime/tools allow, launch the game with isolated test data/saves, navigate menus, test onboarding, exercise primary and secondary verbs, complete full loops, fail and retry, and inspect responsiveness across supported inputs/sizes.
- **If direct play is unavailable** in the environment: inspect code, tests, docs, recordings, and telemetry; state clearly what was observed vs. inferred from source vs. unavailable. **Never describe source reading as a play session.**

## From Audit to Authorized Implementation

Only when the user explicitly authorizes `/ludic improve` or selects specific findings:
1. Establish baseline & strengths to preserve, and save a checkpoint of the running game (`ludic checkpoint --label "..."`).
2. Pick one coherent high-value change with acceptance criteria.
3. Implement, launch/exercise where feasible, and compare against baseline before moving to the next change. If it is worse, restore the checkpoint, or record with the user why the change stays.
