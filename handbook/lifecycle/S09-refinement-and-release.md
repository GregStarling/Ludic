---
id: LUDIC-S09
title: Stage 9 — Refinement and Release
category: lifecycle
license: CC-BY-4.0
stages: [9]
summary: Polish feel, balance, onboarding, edge cases, and release readiness, then capture post-release learnings.
---

# Stage 9: Refinement and Release (`LUDIC-S09`)

## 1. Purpose
Verify that first-time players, edge cases, accessibility, performance, and operational release logistics are genuinely ready to ship.

## 2. Primary Question
**Is the experience ready to ship?**

## 3. Required Inputs
- Feature-complete Stage 8 build.

## 4. Handbook References
- [`LUDIC-P05`](../principles/P05-instructive-failure.md) — Failure clarity & retry polish
- [`LUDIC-P11`](../principles/P11-silent-playtesting.md) — Fresh onboarding observation
- [`LUDIC-F07`](../frameworks/accessibility-inclusive.md) — Accessibility verification
- [`LUDIC-M02`](../methods/ludic-scorecard.md) & [`LUDIC-M05`](../methods/retrospective.md)

## 5. Responsibilities (Human vs. AI)
- **Human:** Makes final ship/hold judgment, oversees store/platform packaging, and conducts fresh-eyes onboarding tests.
- **AI:** Runs release-readiness checklists, edge-case sweeps, regression audits, and prepares the post-release retrospective template.

## 6. Actionable Checklist
- `S09-C1` Final difficulty, balance, and edge-case checks passed.
- `S09-C2` First-time user onboarding validated with fresh human testers (**`human_only: true`**).
- `S09-C3` Accessibility, performance, and release blockers resolved.
- `S09-C4` Release readiness review and retrospective schedule prepared (omitted in `lightweight`).

## 7. Expected Artifacts
- Release Candidate build, [Release Readiness Review](../../starter/templates/release-readiness.md), and scheduled [Retrospective](../../starter/templates/retrospective.md).

## 8. Recommended Experiments
- Final onboarding A/B check if new players stumble on the first 60 seconds.

## 9. Allowed and Deferred Work
- **Allowed:** Bug fixes, feel/balance tuning, onboarding clarity, performance, crash/save resilience, release packaging.
- **Deferred:** New mechanics or speculative rewrites; defer to post-release updates in `ludic/BACKLOG.md`.

## 10. Common Failure Modes
- Shipping a game the developer can speedrun easily while brand-new players stall on Screen 1.
- Breaking save compatibility in late patches.

## 11. Advancement Criteria
Release readiness sign-off (`complete`) with zero P0 blockers and verified onboarding.

## 12. Evidence Requirements
- Fresh human onboarding validation (`human_playtest`), final Scorecard/Audit baseline, and technical pass results.

## 13. Available Next Actions
- Ship release candidate, run [Retrospective](../methods/retrospective.md), or `iterate` / `revisit` if P0 blockers emerge.
