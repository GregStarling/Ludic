# Playbook: `ludic-playtest` (Stage 7 & Observation)

**Use when:** Planning human playtests, logging observations (`/ludic playtest`), handling contradictions between AI scores and human testers, or checking `human_only` validation gates.

**Read first:** run `ludic taste` and follow what it prints (`LUDIC-M11`).

## Procedure

1. Read `handbook/principles/P11-silent-playtesting.md` (`LUDIC-P11`), `handbook/principles/P13-separate-creation-from-play.md` (`LUDIC-P13`), and `handbook/lifecycle/S07-independent-validation.md` (`LUDIC-S07`).
2. **Before the test:** Create a pre-registered Playtest Plan (`starter/templates/playtest-plan.md`) naming target hypotheses and representative testers. If testers get a build, run `ludic build-stamp` right before making it.
3. **During observation:** Coach **minimally**. Log first actions, >3s hesitations, misunderstandings, unexpected attempts, emotional reactions, voluntary replay, and abandonment (`starter/templates/playtest-observation.md`).
4. **Never fake human evidence:** Only update `human_only` criteria (`S04-C4`, `S05-C4`, `S07-C2`, `S07-C4`, `S09-C2`) via `ludic criterion` using `evidence_type=human_playtest` or `behavioral_observed` with real `observer`, `date`, and `summary`, plus a `ref` to the recorded session such as `PT-001` from `ludic playtest` (or `ludic playtest-ingest <bundle.json>` for `source: "human"` bundles). Never answer the game's "Who is playing?" prompt yourself, and never edit a bundle's source or tester. Completing one asks a person to confirm in a terminal window: give them the command and say what it claims. Never answer for them or build a way around the question. A note from `ludic playtest` counts in a scorecard only after the person who watched runs `ludic playtest-confirm PT-ID` (`LUDIC-M02`, Human Share).
5. **Turn playtests into scoped, bounded agent tasks (`LUDIC-M01`):** Log reproducible context (`--scene`, `--inputs`, `--state`, `--expected`) and keep `--observation`, `--diagnosis`, `--preference`, and `--proposed-change` separate in `ludic playtest`. Run `ludic playtest-task <PT-ID>` to produce a concrete, intent-checked, bounded task for implementation, then have the creator play again to confirm whether it actually feels better.
6. **When human feedback contradicts AI scores:** Record `ludic playtest --contradicts-ai`, mark the contradiction in the Scorecard, treat human observation as authoritative, diagnose root causes (`LUDIC-P12`), and recommend `iterate` or `revisit` rather than advancing.
7. **Test the bar for great before Stage 8:** Read `handbook/methods/great-game-bar.md` (`LUDIC-M10`). `ludic bar` names the next step. Start the tests with `ludic bar-test` **before** anyone plays, keep to the order it assigns, and save each answer in the player's words. The user records each result with `ludic bar-result`. Report "change", "stop" and "inconclusive" as what they are, and never suggest an easier bar to turn one into a pass.
