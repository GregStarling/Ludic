---
id: LUDIC-P03
title: Build a Toy Before Building a Game
category: principle
license: CC-BY-4.0
stages: [3, 4]
summary: Strip away scores, goals, and rewards first to test whether the raw interaction itself is satisfying.
---

# `LUDIC-P03` — Build a Toy Before Building a Game

## Principle
Where appropriate, remove objectives, scoring, progression, achievements, and rewards. Observe whether manipulating the core interaction in a small sandbox remains enjoyable on its own.

## Explanation
Goals and rewards are powerful framing tools, which is precisely why they are dangerous early on: a shiny score counter or unlock bar can trick both creator and tester into tolerating stiff movement or dull controls. Building a toy first isolates the fundamental feel and physical/systemic satisfaction.

## Why It Matters
Fixing a weak core toy in Stage 4 takes hours; discovering the core verb is boring in Stage 8 costs months.

## Practical Applications
1. Build a single flat test room or minimal board with zero win/loss state and zero XP/score UI.
2. Spend 2–3 minutes just moving, pushing, aiming, dragging, or triggering the core verb.
3. Expose tuning constants live so you can compare 2–3 physical or timing feels side-by-side (`LUDIC-M01`).

## Examples & Counterexamples
- **Example:** Before designing 20 puzzle levels for a grappling-hook game, build one box room with pillars and swinging targets; tune rope elasticity and release momentum until swinging feels playful with no timer.
- **Counterexample:** Building a menu, currency shop, and 10 levels before testing whether jumping feels responsive.

## Common Mistakes
- Assuming a toy must be "physics-based" (a card-combination sandbox or dialogue-interruption toy can still be tested without meta-progression).
- Leaving achievements or loot popups enabled during Stage 4 evaluation.

## Diagnostic Questions
- If every number, timer, and reward disappeared tomorrow, would anyone touch this for 60 seconds?

## Evaluation Techniques
- Observe a tester placed in the toy sandbox with zero instructions beyond basic controls; time how long they keep experimenting voluntarily (`LUDIC-P11`).

## Relevant Stages & Exceptions
- **Stages:** Stage 3 (specify the toy), Stage 4 (Interactive Toy).
- **Exceptions:** Purely deductive puzzles, turn-based tactical games, or branching narrative games depend on **goal tension or dramatic stakes** for their enjoyment. Adapt the test: use **one minimal scenario with stakes**, while still stripping away *meta-progression, currencies, achievements, and elaborate UI*.

## Further Reading
- Stage 4 Guide (`LUDIC-S04`), Steve Swink's *Game Feel* (`LUDIC-F02`).
