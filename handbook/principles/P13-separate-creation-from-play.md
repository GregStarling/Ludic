---
id: LUDIC-P13
title: Separate Creation from Play
category: principle
license: CC-BY-4.0
stages: [4, 7, 9]
summary: Never mistake the creator's or AI's excitement about building a system for evidence that independent players enjoy playing it.
---

# `LUDIC-P13` — Separate Creation from Play

## Principle
Treat a creator's enthusiasm (and an AI agent's positive design critique) as **weak hypothesis evidence**, never as proof that independent players will understand or enjoy the game.

## Explanation
Building with AI creates a potent illusion: rapid progress, clean code, and fluent praise from the assistant trigger creator dopamine that masks shallow, confusing, or repetitive gameplay. Meanwhile, the creator already knows every hidden rule, shortcut, and intent—making them blind to first-time player friction.

## Why It Matters
Games fail when teams ship their own familiarity and enthusiasm instead of testing against uninitiated players.

## Practical Applications
1. Enforce **separate evidence tracks** in `STATE.json` and [Ludic Scorecard](../methods/ludic-scorecard.md): AI design assessments and automated checks never satisfy `human_only` enjoyment gates.
2. When human playtesters contradict an AI assessment, treat **human behavioral evidence as authoritative** and investigate why the AI model missed it.
3. Run [Ludic Critic](../methods/ludic-critic.md) with fresh context whenever confirmation bias creeps in.

## Examples & Counterexamples
- **Example:** AI scores a puzzle game 8.5/10 based on clean rule symmetry; two silent playtesters quit in 4 minutes because the board affordances look identical. Ludic records the contradiction, blocks Stage 7 advancement, and triggers a clarity redesign.
- **Counterexample:** Marking "Game is fun" complete because unit tests pass and the developer had fun tuning shader parameters.

## Common Mistakes
- Relying exclusively on AI simulated play or "self-play" bots to judge emotional pacing or aesthetic delight.

## Diagnostic Questions
- What evidence here comes from someone who *did not* help build or prompt this build?

## Evaluation Techniques
- Independent human playtests (`LUDIC-P11`), Ludic Scorecard evidence-track separation (`LUDIC-M02`), Ludic Critic (`LUDIC-M03`).

## Relevant Stages & Exceptions
- **Stages:** Stage 4, Stage 5, Stage 7, Stage 9, and all Audits.
- **Exceptions:** Purely personal art pieces or private jam experiments made solely for the creator's own enjoyment may document an explicit user override in `STATE.json`—while still keeping unvalidated human evidence explicitly labeled `awaiting_human` or `waived`.

## Further Reading
- Guiding Philosophy (`LUDIC-H01`), Ludic Scorecard (`LUDIC-M02`).
