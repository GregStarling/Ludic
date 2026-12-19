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
- The content list (`ludic/CONTENT.md`): everything the game will contain, each item marked `must`, `should` or `cut`.

## 4. Handbook References
- [`LUDIC-P07`](../principles/P07-design-for-a-feeling.md) — Art & audio reinforce intended emotion
- [`LUDIC-P08`](../principles/P08-fidelity-vs-feel.md) — Protect game feel during asset integration
- [`LUDIC-F07`](../frameworks/accessibility-inclusive.md) — Accessibility baselines (GAG, XAGs, APX)
- [`LUDIC-M04`](../methods/ludic-audit.md) — Regression checks against baseline
- [`LUDIC-M23`](../methods/creator-rules.md) — The creator's rules stay checked in `ludic check` and CI
- [`LUDIC-M07`](../methods/creative-direction.md) — Art, audio and interface direction, and asset records
- [`LUDIC-M08`](../methods/build-and-release.md) — Performance budgets, builds and store preparation
- [`LUDIC-M14`](../methods/asset-production.md) — Engine-agnostic asset handoffs and graybox swap validation
- [`LUDIC-M16`](../methods/vertical-slice.md) — Vertical slice quality floor before content multiplication
- [`LUDIC-M18`](../methods/generation-cost-controls.md) — `$0`-default AI generation cost controls and caching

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
- **Allowed:** Store accounts, paperwork and store pages, because some stores take weeks (`ludic store-ready`). Production content, final art/audio, menus, saves, accessibility, performance optimization, justified analytics.
- **Deferred:** Unproven scope creep; save post-launch wishes in `ludic/BACKLOG.md`.

### The content list
- Entering Stage 8 freezes the list. After that, adding an item, or moving one to another tier, needs a reason, which is saved as a decision.
- Give each item the files and folders that belong to it. `ludic scope-check` then reports new files that no item covers, items that were cut but are still in the game, and how much work is left.
- It compares file names. A feature that somebody writes into an existing file is reported only when it looks like a login, payments, a leaderboard or similar, and no item on the list names it. A person still has to look at what each change adds.
- Folders that a tool fills, such as `build/` or Unity's `Library/` at the top of the project, are not looked into. The result names them.
- Stage 9 stays closed until every `must` item is done. Cut an item that the game can live without.

## 10. Common Failure Modes
- Going back to an earlier stage and then treating old test results as if they still described the game.
- Final character animations adding sluggish startup frames that ruin Stage 4 responsiveness.
- Scope explosion adding unvalidated mechanics late in production.

## 11. Advancement Criteria
Feature-complete build meeting performance, accessibility, and regression baselines, with every `must` item on the content list done.

The release will ask for the [bar for great](../methods/great-game-bar.md) again. After going back to Stage 7 or earlier, its tests have to be repeated with the changed game, so plan time for them.

## 12. Evidence Requirements
- Automated checks (`automated_technical`), asset/feel regression comparison, and accessibility verification.
- `S08-C2` needs finished direction files, a passing `style` result, and the name and reason of a person who looked at the assets together in the game ([`LUDIC-M07`](../methods/creative-direction.md)).
- `S08-C1`, `S08-C3` and `S08-C4` each cite a passing result that `ludic run-check` wrote (`performance`, `accessibility`, `regression`). For `performance`, Ludic compares a measured release build with `ludic/BUDGET.json` itself ([`LUDIC-M08`](../methods/build-and-release.md#performance-budgets)). A budget that nobody decided does not pass. A written claim is not enough. A saved result catches mistakes and later edits, not someone who edits the project records on purpose, so run the same commands in CI before a release.
- A result shows that a command ran and passed. It does not show that the command tested the right thing, so a person reviews what it covers.

## 13. Available Next Actions
- `advance` (to Stage 9), `iterate`, `revisit`, `experiment`, `pause`, or `abandon`.
