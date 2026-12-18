---
id: LUDIC-S00
title: Nine-Stage Development Lifecycle Overview
category: lifecycle
license: CC-BY-4.0
stages: [1, 2, 3, 4, 5, 6, 7, 8, 9]
summary: Non-linear, hypothesis-first lifecycle with scaling options, scope guardrails, and decision gates.
---

# Nine-Stage Development Lifecycle (`LUDIC-S00`)

Ludic structures game development into nine stages—not as a rigid waterfall, but as a sequence of **increasing commitment** gated by **evidence**. You may jump backward at any time, run branching experiments, scale down for jams or small prototypes, or adopt an existing game directly at its demonstrated maturity.

| Stage | Name | Primary Question | Core Artifact |
| :--- | :--- | :--- | :--- |
| `1` | [Discovery](S01-discovery.md) | Is this idea worth exploring? | Concept Brief |
| `2` | [Experience design](S02-experience-design.md) | What should the player feel? | Experience Brief / `VISION.md` |
| `3` | [Mechanics design](S03-mechanics-design.md) | What does the player actually do? | Mechanics Spec / `DESIGN.md` |
| `4` | [Interactive toy](S04-interactive-toy.md) | Is the fundamental interaction enjoyable? | Minimal Toy Prototype |
| `5` | [Core gameplay loop](S05-core-gameplay-loop.md) | Does the interaction produce an enjoyable game? | Playable Core Loop |
| `6` | [Depth and mastery](S06-depth-and-mastery.md) | Does the experience remain interesting? | Depth & Balance Evidence |
| `7` | [Independent validation](S07-independent-validation.md) | Do intended players actually enjoy it? | Validation Report |
| `8` | [Production](S08-production.md) | Can we deliver the complete intended experience? | Production Build |
| `9` | [Refinement and release](S09-refinement-and-release.md) | Is the experience ready to ship? | Release Candidate |

## Scaling the Process (`lightweight` | `standard` | `full`)

- **Lightweight:** For 48-hour game jams, solo sketches, or single-mechanic experiments. Reduces mandatory stage checklist items to essentials (`S01`–`S09` lightweight criteria) while preserving `human_only` evidence honesty.
- **Standard (default):** Balanced rigor for indie projects and commercial prototypes.
- **Full:** Complete artifacts, interaction matrices, emotional pacing plans, and regression baselines for larger teams or multi-month production.

## Non-Linear Transitions & Decision Gates

At any meaningful checkpoint, Ludic offers seven explicit options:
1. **Advance:** Required criteria have verified evidence (or user records an explicit override).
2. **Iterate:** Stay in the active stage to address gaps or refine feel.
3. **Revisit:** Return to an earlier stage with a documented reason (e.g., Stage 7 playtests expose weak Stage 3 mechanics).
4. **Experiment:** Branch a controlled variant in [Ludic Lab](../methods/ludic-lab.md).
5. **Pivot:** Reframe the core concept, audience, or genre while keeping prior learnings.
6. **Pause:** Freeze state cleanly via `HANDOFF.md` for future resumption.
7. **Abandon:** Close the project honestly after documenting lessons in a [Retrospective](../methods/retrospective.md).

Three steps also need [the bar for great](../methods/great-game-bar.md) (`LUDIC-M10`): entering Stage 5 (graduating from Toy to Core Loop) needs it in writing, and entering Stage 8 and completing the release need a pass from players. An override of the other criteria does not cover it. Before scaling Stage 8 content, also verify one representative [vertical slice](../methods/vertical-slice.md) (`LUDIC-M16`) and respect [`LUDIC-M18`](../methods/generation-cost-controls.md) (`$0` default generation cap).

In Ludic Studio (The Playtable), the nine stages map onto four living phases—**Spark → Toy** (Stages 1–4), **Toy → Loop** (Stages 5–6), **Prove** (Stage 7), and **Ship** (Stages 8–9)—and starter project documents materialize progressively as the game earns each phase.

Criteria of a stage that has not been reached cannot be completed or left out. Criteria marked `human_only` need a saved playtest with real people and a person who confirms them.

## Importing Existing Games

Use `/ludic adopt` (or `ludic adopt --stage N`) to place an existing project at its **demonstrated maturity**—a visually polished game with an unvalidated core loop enters at Stage 4 or 5, not Stage 8. Never overwrite existing project docs during adoption.
