---
id: LUDIC-S08
title: Stage 8 — Production
category: lifecycle
license: CC-BY-4.0
stages: [8]
summary: Scale validated gameplay into full content, art, audio, persistence, accessibility, performance budgets, and regression protection.
---

# Stage 8: Production (`LUDIC-S08`)

## 1. Purpose
Deliver the full intended scope—content, art, animation, sound, music, persistence, and accessibility—without breaking the validated core feel and clarity.

## 2. Primary Question
**Can we deliver the complete intended experience?**

## 3. Required Inputs
- Stage 7 independent validation clearance and prioritized backlog (`ludic/BACKLOG.md`).

## 4. Handbook References
- [`LUDIC-P07`](../principles/P07-design-for-a-feeling.md) — Art & audio reinforce intended emotion
- [`LUDIC-P08`](../principles/P08-fidelity-vs-feel.md) — Protect game feel during asset integration
- [`LUDIC-F07`](../frameworks/accessibility-inclusive.md) — Accessibility baselines (GAG, XAGs, APX)
- [`LUDIC-M04`](../methods/ludic-audit.md) — Regression checks against baseline

## 5. Responsibilities (Human vs. AI)
- **Human:** Owns creative direction, scope discipline, art/audio polish, and production tradeoffs.
- **AI:** Implements modular production systems, saves/persistence, accessibility options, performance budgets, and automated regression checks protecting feel parameters.

## 6. Actionable Checklist
- `S08-C1` Production architecture, persistence, and performance budgets established (omitted in `lightweight`).
- `S08-C2` Core content, art, and audio reinforce intended emotional experience.
- `S08-C3` Baseline accessibility features implemented and verified.
- `S08-C4` Automated and regression checks protect validated core feel.

## 7. Expected Artifacts
- Feature-complete build, verified save/persistence layer, accessibility options, and regression suite.

## 8. Recommended Experiments
- Compare gameplay feel timings before and after final animation/audio hooks to confirm animations did not introduce input delay.

## 9. Allowed and Deferred Work
- **Allowed:** Production content, final art/audio, menus, saves, accessibility, performance optimization, justified analytics.
- **Deferred:** Unproven scope creep; save post-launch wishes in `ludic/BACKLOG.md`.

## 10. Common Failure Modes
- Final character animations adding sluggish startup frames that ruin Stage 4 responsiveness.
- Scope explosion adding unvalidated mechanics late in production.

## 11. Advancement Criteria
Feature-complete build meeting performance, accessibility, and regression baselines.

## 12. Evidence Requirements
- Automated checks (`automated_technical`), asset/feel regression comparison, and accessibility verification.

## 13. Available Next Actions
- `advance` (to Stage 9), `iterate`, `revisit`, `experiment`, `pause`, or `abandon`.
