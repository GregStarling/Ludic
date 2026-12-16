---
id: LUDIC-P04
title: Maximize Interactions Among a Small Set of Mechanics
category: principle
license: CC-BY-4.0
stages: [3, 6]
summary: Prefer a compact set of orthogonal verbs and rules that combine into rich situations over disconnected feature sprawl.
---

# `LUDIC-P04` — Maximize Interactions Among a Small Set of Mechanics

## Principle
Look for simple, consistent rules that interact across systems to produce many meaningful situations instead of bolting on isolated one-off mechanics.

## Explanation
Adding a new mechanic increases code surface, tutorial burden, and UI clutter linearly, while **interactions between existing mechanics** grow strategic richness combinatorially. Five verbs that touch each other create far more depth than fifteen isolated mini-games.

## Why It Matters
Feature accumulation is the #1 driver of late-stage scope collapse and muddy player mental models.

## Practical Applications
1. Build a **Verb × Noun / Mechanic Interaction Matrix** ([template](../../starter/templates/interaction-matrix.md)). Fill every cell—empty cells highlight isolated mechanics.
2. Run **Mechanic Removal Tests**: ask *"If we delete mechanic X, which interactions collapse?"* If the answer is "only X disappears," X is a candidate for cutting.
3. Apply **Orthogonal Unit Differentiation** (`LUDIC-F05`) so each element adds a distinct capability rather than a numeric clone.

## Examples & Counterexamples
- **Example:** Water conducts electricity, extinguishes fire, freezes into walkable ice, and refracts sound—one element multiplying four systems.
- **Counterexample:** Adding a dedicated "lockpicking mini-game" and a "fishing mini-game" that share zero rules or consequences with the main stealth loop.

## Common Mistakes
- Forcing interactions that feel arbitrary or unpredictable just to fill a matrix cell.
- Confusing combinatorial *bookkeeping* with meaningful *strategic diversity*.

## Diagnostic Questions
- Which mechanics in `DESIGN.md` never interact with any other mechanic?
- Can an existing verb solve a problem we are about to build a brand-new button for?

## Evaluation Techniques
- Combinatorial exploration, emergent behavior logging (`LUDIC-P10`), and strategic diversity review in Stage 6.

## Relevant Stages & Exceptions
- **Stages:** Stage 3 (Design), Stage 6 (Depth & Mastery), and Ludic Audits.
- **Exceptions:** Anthology or WarioWare-style microgame collections intentionally trade systemic depth for rapid novelty; apply interaction density *within* each microgame's constraints instead.

## Further Reading
- Emergence & Orthogonal Differentiation (`LUDIC-F05`), Ludic Critic (`LUDIC-M03`).
