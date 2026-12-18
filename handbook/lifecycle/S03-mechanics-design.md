---
id: LUDIC-S03
title: Stage 3 — Mechanics Design
category: lifecycle
license: CC-BY-4.0
stages: [3]
summary: Specify primary/secondary verbs, the next ten seconds, Three Cs, interaction matrices, and the smallest toy experiment.
---

# Stage 3: Mechanics Design (`LUDIC-S03`)

## 1. Purpose
Translate experiential goals into concrete, minimal, interacting rules and design the smallest testable interactive experiment.

## 2. Primary Question
**What does the player actually do?**

## 3. Required Inputs
- Stage 2 Experience Brief, pillars, and non-goals.

## 4. Handbook References
- [`LUDIC-P02`](../principles/P02-next-ten-seconds.md) — Design the next ten seconds
- [`LUDIC-P03`](../principles/P03-toy-before-game.md) — Build a toy before a game
- [`LUDIC-P04`](../principles/P04-mechanic-interactions.md) — Maximize mechanic interactions
- [`LUDIC-P05`](../principles/P05-instructive-failure.md) — Make failure instructive
- [`LUDIC-P09`](../principles/P09-overlapping-loops.md) — Overlapping gameplay loops
- [`LUDIC-F01`](../frameworks/mda-and-three-cs.md) & [`LUDIC-F05`](../frameworks/emergence-and-level-design.md)
- [`LUDIC-V00`](../vocabulary/INDEX.md) — Game Design & Craft Vocabulary Guide (four vocabulary layers, activity vs. decision, feeling-first discovery, outcomes before techniques)

## 5. Responsibilities (Human vs. AI)
- **Human:** Chooses core verbs, intended feelings, control feel targets, and genre-specific tradeoffs—using plain English without needing textbook terms first (`LUDIC-V00`).
- **AI:** Translates plain-English intent into craft vocabulary, drafts testable Mechanic Cards separating player-facing behavior from technical implementation options, catches isolated mechanics, checks Three Cs, and scopes the smallest viable Stage 4 toy.

## 6. Actionable Checklist
- `S03-C1` Next-ten-seconds loop and primary/secondary verbs specified.
- `S03-C2` Controls, camera, character, and feedback defined for the genre.
- `S03-C3` Mechanic interaction matrix and meaningful tradeoffs mapped (omitted in `lightweight`).
- `S03-C4` Smallest viable toy experiment specified.

## 7. Expected Artifacts
- Mechanics Specification ([template](../../starter/templates/mechanics-spec.md)), Interaction Matrix ([template](../../starter/templates/interaction-matrix.md)), and Gameplay Loop ([template](../../starter/templates/gameplay-loop.md)) in `ludic/DESIGN.md`.

## 8. Recommended Experiments
- Paper or spreadsheet simulation of core rule tradeoffs before writing interactive code.

## 9. Allowed and Deferred Work
- **Allowed:** Rules, verb definitions, Three Cs specification, toy scoping.
- **Deferred:** Content volume, extra modes, speculative multi-system engine abstractions, monetization, accounts.

## 10. Common Failure Modes
- Bloated verb lists with empty interaction-matrix cells.
- Designing mechanics that ignore camera constraints or input friction.
- Jumping straight to technical implementations (e.g., "add raycasts and GOAP") or magic tuning numbers before agreeing on player-visible behavior, edge cases, and testable acceptance criteria (`LUDIC-V00`).

## 11. Advancement Criteria
Required Stage 3 criteria complete; Stage 4 toy hypothesis clearly defined.

Entering Stage 4 also needs a written [bar for great](../methods/great-game-bar.md) (`LUDIC-M10`). `ludic bar` shows how to write it.

## 12. Evidence Requirements
- Reviewed `ludic/DESIGN.md` with explicit toy experiment spec (`document` / `ai_design` review).

## 13. Available Next Actions
- `advance` (to Stage 4), `iterate`, `revisit` (Stage 1 or 2), `experiment`, `pivot`, `pause`, or `abandon`.
