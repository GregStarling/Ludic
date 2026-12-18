---
id: LUDIC-P12
title: Diagnose Before Prescribing
category: principle
license: CC-BY-4.0
stages: [5, 6, 7]
summary: Weigh competing explanations—core design, balance, controls, camera, UI, pacing, performance, or concept—before adding features.
---

# `LUDIC-P12` — Diagnose Before Prescribing

## Principle
When play feels dull, frustrating, or confusing, investigate competing causes across **core design, balance, progression, controls, camera, feedback, interface, performance, pacing, audience mismatch, and concept viability** before adding features.

## Explanation
Players are great at spotting symptoms (*"Level 3 felt annoying"*) and notoriously unreliable at prescribing cures (*"Add a minimap and double-jump!"*). Adding features onto an un-diagnosed root cause turns a simple problem into bloated complexity.

## Why It Matters
Often the best fix is **removal, retuning, camera framing, or better feedback**—a fraction of the cost of a new system.

## Practical Applications
1. List at least **three competing hypotheses** for every major playtest problem or audit finding.
2. Check controls, camera visibility, feedback latency, and frame pacing *before* blaming core rules.
3. Ask: *"Could removing or simplifying an element fix this more cleanly than adding one?"*

## Examples & Counterexamples
- **Example:** Testers complain combat is "too hard." Inspection reveals the enemy attack wind-up shares the same color as background torches and lasts 150ms—fixing visual telegraph contrast solves it without nerfing damage or adding healing potions.
- **Counterexample:** Immediately adding an easy-mode shield and tutorial popup whenever a playtester misses a jump.

## Common Mistakes
- Treating the first plausible explanation as proven without testing it.

## Diagnostic Questions
- What else could explain this exact player behavior?
- What is the smallest test that distinguishes Cause A from Cause B?

## Evaluation Techniques
- Differential hypotheses in [Ludic Lab](../methods/ludic-lab.md) and root-cause analysis in [Ludic Audit](../methods/ludic-audit.md).

## Relevant Stages & Exceptions
- **Stages:** Stage 5, Stage 6, Stage 7, and all Ludic Audits.
- **Exceptions:** Hard crashes, soft-locks, or severe input lag should be fixed immediately without over-theorizing.

## Further Reading
- [Diagnostic Field Guide](../methods/diagnostic-field-guide.md) (`LUDIC-M13`), [Ludic Audit](../methods/ludic-audit.md) (`LUDIC-M04`), [Ludic Critic](../methods/ludic-critic.md) (`LUDIC-M03`).
