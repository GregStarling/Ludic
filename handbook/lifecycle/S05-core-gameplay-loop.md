---
id: LUDIC-S05
title: Stage 5 — Core Gameplay Loop
category: lifecycle
license: CC-BY-4.0
stages: [5]
summary: Add objectives, constraints, instructive failure, and fast retry to prove the toy creates a repeatable game.
---

# Stage 5: Core Gameplay Loop (`LUDIC-S05`)

## 1. Purpose
Wrap the validated interactive toy in clear goals, constraints, win/fail conditions, and low-friction retry so a full round of play works cleanly.

## 2. Primary Question
**Does the interaction produce an enjoyable game?**

## 3. Required Inputs
- Validated Stage 4 toy and tuning baseline.

## 4. Handbook References
- [`LUDIC-P02`](../principles/P02-next-ten-seconds.md) — Next ten seconds
- [`LUDIC-P05`](../principles/P05-instructive-failure.md) — Instructive failure & retry friction
- [`LUDIC-P06`](../principles/P06-emotional-rhythm.md) — Emotional rhythm
- [`LUDIC-P09`](../principles/P09-overlapping-loops.md) — Overlapping loops
- [`LUDIC-P12`](../principles/P12-diagnose-before-prescribing.md) — Diagnose before prescribing
- [`LUDIC-M08`](../methods/build-and-release.md) — First build and drive file
- [`LUDIC-M23`](../methods/creator-rules.md) — The creator's rules, each checked by a test after every change

## 5. Responsibilities (Human vs. AI)
- **Human:** Evaluates whether goals heighten or smother the toy's joy, and whether testers replay voluntarily.
- **AI:** Implements round loop, win/loss feedback, instant restart, and conducts a Ten-Second Audit to expose the weakest moment.

## 6. Actionable Checklist
- `S05-C1` Complete playable loop with clear start, challenge, win/fail, and retry.
- `S05-C2` Instructive failure clarity and low retry friction verified.
- `S05-C3` Weakest ten-second segment identified and logged (omitted in `lightweight`).
- `S05-C4` Human player completes loop and shows voluntary replay (**`human_only: true`**).

## 7. Expected Artifacts
- Playable end-to-end core loop, Ten-Second Audit notes, and playtest notes in `ludic/PLAYTESTS.md`.

## 8. Recommended Experiments
- Compare two objective/constraint framings (e.g., move-limit vs. hazard-pressure) on the same toy mechanics.

## 9. Allowed and Deferred Work
- **Allowed:** A first `ludic build` with a drive file that plays one round, so that every later stage has a build that is known to start. Objective framing, win/lose triggers, fast restart, placeholder HUD for essential state, sound cues for success/failure.
- **Deferred:** Meta-progression economies, full level roster, storefront integration.

## 10. Common Failure Modes
- Slow death/restart screens killing "one more try" momentum.
- Ambiguous loss states where players ask *"Wait, why did I lose?"*

## 11. Advancement Criteria
All required criteria satisfied including `S05-C4` voluntary replay evidence.

## 12. Evidence Requirements
- Loop completion verification + observed human voluntary replay (`human_playtest`).

## 13. Available Next Actions
- `advance` (to Stage 6), `iterate`, `revisit` (Stage 3 or 4), `experiment`, `pivot`, `pause`, or `abandon`.
