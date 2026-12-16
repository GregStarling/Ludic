---
id: LUDIC-S07
title: Stage 7 — Independent Validation
category: lifecycle
license: CC-BY-4.0
stages: [7]
summary: Pre-register hypotheses, run silent human playtests, conduct Ludic Critic review, and decide whether to proceed, revise, pivot, or abandon.
---

# Stage 7: Independent Validation (`LUDIC-S07`)

## 1. Purpose
Test the game honestly against representative uninitiated players before committing to full production scope.

## 2. Primary Question
**Do intended players actually enjoy it?**

## 3. Required Inputs
- Representative build with Stage 5–6 gameplay loop and depth.

## 4. Handbook References
- [`LUDIC-P11`](../principles/P11-silent-playtesting.md) — Observe with minimal intervention
- [`LUDIC-P12`](../principles/P12-diagnose-before-prescribing.md) — Diagnose before prescribing
- [`LUDIC-P13`](../principles/P13-separate-creation-from-play.md) — Separate creation from play
- [`LUDIC-M02`](../methods/ludic-scorecard.md) — Ludic Scorecard
- [`LUDIC-M03`](../methods/ludic-critic.md) — Ludic Critic
- [`LUDIC-F06`](../frameworks/playtesting-and-empiricism.md) — Empirical playtesting

## 5. Responsibilities (Human vs. AI)
- **Human:** Recruits representative testers, conducts silent observations, records honest outcomes (even when painful).
- **AI:** Drafts pre-registered playtest plans, synthesizes behavioral patterns, executes independent [Ludic Critic](../methods/ludic-critic.md) review, computes Scorecard with evidence tracks, and surfaces contradictions.

## 6. Actionable Checklist
- `S07-C1` Pre-registered playtest plan and hypotheses recorded.
- `S07-C2` Minimally guided human playtests observed and documented (**`human_only: true`**).
- `S07-C3` Independent Ludic Critic review completed (omitted in `lightweight`).
- `S07-C4` Ludic Scorecard evaluated with human evidence track (**`human_only: true`**).

## 7. Expected Artifacts
- Validation Report in `ludic/PLAYTESTS.md`, Critic memo, and evaluated Scorecard stored in `ludic/STATE.json`.

## 8. Recommended Experiments
- "Blind 10-minute session": hand the build to a target player with zero verbal onboarding and log every hesitation >3 seconds.

## 9. Allowed and Deferred Work
- **Allowed:** Playtest builds, lightweight telemetry if helpful, targeted fixes to validate root causes.
- **Deferred:** Full content production, marketing trailers, localization, store packaging.

## 10. Common Failure Modes
- Coaching testers during play and counting their politeness as validation.
- Ignoring human playtest frustration because AI or automated metrics scored the design highly.

## 11. Advancement Criteria
All required criteria verified with **genuine human evidence** and no unresolved P0 Scorecard critical weaknesses.

## 12. Evidence Requirements
- `human_playtest` / `behavioral_observed` records + Critic & Scorecard output.

## 13. Available Next Actions
- `advance` (to Stage 8), `iterate`, `revisit` (often Stage 3–6), `experiment`, `pivot`, `pause`, or `abandon`.
