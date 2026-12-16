---
id: LUDIC-P05
title: Make Failure Instructive
category: principle
license: CC-BY-4.0
stages: [3, 5, 7]
summary: Ensure players understand what failed, why it happened, what to change, and can retry with minimal friction.
---

# `LUDIC-P05` — Make Failure Instructive

## Principle
Design failure states so players can immediately tell **what happened**, **why it happened**, **what they could try differently**, and **why another attempt is worth making**, with minimal retry friction.

## Explanation
Players rarely quit because a game is hard; they quit when failure feels arbitrary, opaque, or punishingly slow to retry. Instructive failure turns a loss into a crisp learning beat (`LUDIC-F02` Skill Atoms).

## Why It Matters
Unclear failure creates learned helplessness and kills voluntary replay in Stage 5 and Stage 7.

## Practical Applications
1. Measure **time-to-retry** from failure moment back to active control. Cut unskippable animations and multi-click dialogs between attempts.
2. Pair every failure trigger with a clear causal cue (hit flash, directional indicator, final-state freeze, or concise cause summary).
3. Ensure recoverability where intended: separate small tactical mistakes from instant game-over states unless instant lethality is core to the genre.

## Examples & Counterexamples
- **Example:** In a precision platformer, instant respawn (<0.4s) right at the room entrance with a clear death spark at the exact spike hitbox lets the player adjust immediately.
- **Counterexample:** Dying from an off-screen projectile, sitting through a 4-second fade, rewatching an unskippable dialog box, and walking 30 seconds back to the fight.

## Common Mistakes
- Explaining failure with a post-mortem text wall instead of readable in-world telegraphs *before* impact.
- Hiding critical RNG rolls so players blame bugs instead of risk management.

## Diagnostic Questions
- After a failure, can a quiet observer state why the player lost without looking at the source code?
- How many seconds and button presses stand between failure and the next meaningful decision?

## Evaluation Techniques
- Silent playtest observation (`LUDIC-P11`): watch whether players change tactics on attempt #2 or repeat the exact same mistake blindly.

## Relevant Stages & Exceptions
- **Stages:** Stage 3, Stage 5 (Core Loop), Stage 7 (Validation), and Audits.
- **Exceptions:** Permadeath roguelikes and high-stakes extraction games intentionally make *run loss* heavy—compensate with crystal-clear causality, fast run-start friction, and immediate post-mortem clarity.

## Further Reading
- Cognitive Load & Competence (`LUDIC-F03`), Ten-Second Audit (`LUDIC-M04`).
