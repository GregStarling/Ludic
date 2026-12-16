---
id: LUDIC-S06
title: Stage 6 — Depth and Mastery
category: lifecycle
license: CC-BY-4.0
stages: [6]
summary: Stress-test interacting mechanics, expose dominant strategies, verify meaningful progression, and classify emergent play.
---

# Stage 6: Depth and Mastery (`LUDIC-S06`)

## 1. Purpose
Verify that the game sustains interest beyond initial novelty—through interacting rules, strategic tradeoffs, skill growth, and genuine mastery rather than grind.

## 2. Primary Question
**Does the experience remain interesting?**

## 3. Required Inputs
- Playable Stage 5 core loop and weakest-moment log.

## 4. Handbook References
- [`LUDIC-P04`](../principles/P04-mechanic-interactions.md) — Maximize interactions
- [`LUDIC-P06`](../principles/P06-emotional-rhythm.md) — Emotional rhythm
- [`LUDIC-P09`](../principles/P09-overlapping-loops.md) — Overlapping loops
- [`LUDIC-P10`](../principles/P10-happy-accidents.md) — Preserve happy accidents
- [`LUDIC-F05`](../frameworks/emergence-and-level-design.md) — OUD, emergence, Kishōtenketsu

## 5. Responsibilities (Human vs. AI)
- **Human:** Judges whether strategies feel genuinely varied and rewarding across multiple rounds.
- **AI:** Builds combinatorial test scenarios, checks for dominant/degenerate strategies, runs mechanic-removal analyses, and classifies emergent quirks.

## 6. Actionable Checklist
- `S06-C1` Mechanic interactions and strategic diversity stress-tested.
- `S06-C2` Dominant strategies or degenerate loops audited and mitigated (omitted in `lightweight`).
- `S06-C3` Skill progression changes player decisions meaningfully.
- `S06-C4` Unexpected behaviors / happy accidents classified (optional).

## 7. Expected Artifacts
- Updated Interaction Matrix in `ludic/DESIGN.md`, balance/diversity experiment records in `ludic/EXPERIMENTS.md`.

## 8. Recommended Experiments
- "Banned-option stress test": disable the player's favorite tactic and verify whether viable, enjoyable alternatives exist.

## 9. Allowed and Deferred Work
- **Allowed:** Rule tuning, enemy/puzzle variety, orthogonal elements, difficulty curves, level/encounter structure.
- **Deferred:** Final cosmetic polish, storefront marketing assets, speculative live-ops.

## 10. Common Failure Modes
- One dominant tactic trivializes every encounter.
- Vertical stat inflation pretending to be strategic depth.

## 11. Advancement Criteria
Required criteria complete; strategic diversity and non-trivial mastery demonstrated.

## 12. Evidence Requirements
- Combinatorial/balance experiment records + observed multi-session play evidence.

## 13. Available Next Actions
- `advance` (to Stage 7), `iterate`, `revisit` (Stage 3–5), `experiment`, `pivot`, `pause`, or `abandon`.
