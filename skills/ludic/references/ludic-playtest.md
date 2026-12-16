# Playbook: `ludic-playtest` (Stage 7 & Observation)

**Use when:** Planning human playtests, logging observations (`/ludic playtest`), handling contradictions between AI scores and human testers, or checking `human_only` validation gates.

## Procedure

1. Read `handbook/principles/P11-silent-playtesting.md` (`LUDIC-P11`), `handbook/principles/P13-separate-creation-from-play.md` (`LUDIC-P13`), and `handbook/lifecycle/S07-independent-validation.md` (`LUDIC-S07`).
2. **Before the test:** Create a pre-registered Playtest Plan (`starter/templates/playtest-plan.md`) naming target hypotheses and representative testers.
3. **During observation:** Coach **minimally**. Log first actions, >3s hesitations, misunderstandings, unexpected attempts, emotional reactions, voluntary replay, and abandonment (`starter/templates/playtest-observation.md`).
4. **Never fake human evidence:** Only update `human_only` criteria (`S04-C4`, `S05-C4`, `S07-C2`, `S07-C4`, `S09-C2`) via `ludic criterion` using `evidence_type=human_playtest` or `behavioral_observed` with real `observer`, `date`, and `summary` (or `ludic playtest-ingest <bundle.json>` for `source: "human"` bundles).
5. **When human feedback contradicts AI scores:** Record `ludic playtest --contradicts-ai`, mark the contradiction in the Scorecard, treat human observation as authoritative, diagnose root causes (`LUDIC-P12`), and recommend `iterate` or `revisit` rather than advancing.
