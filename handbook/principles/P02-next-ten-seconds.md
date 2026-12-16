---
id: LUDIC-P02
title: Design the Next Ten Seconds
category: principle
license: CC-BY-4.0
stages: [3, 4, 5, 8]
summary: Scrutinize what the player repeatedly perceives, decides, inputs, and feels across every ten-second slice of play.
---

# `LUDIC-P02` — Design the Next Ten Seconds

## Principle
Describe what players repeatedly do over ten-second slices: what they want to achieve, what actions they can take, who or what they control, how they communicate intent, what the camera/UI lets them perceive, and how feedback explains consequences.

## Explanation
Players do not play your architecture diagram or your 10-hour roadmap—they experience the next ten seconds, repeated hundreds of times. If the ten-second loop is muddy, slow, or unresponsive, no meta-progression can rescue it.

## Why It Matters
Ten-second inspection immediately exposes dead air, awkward controls, unreadable camera angles, and delayed feedback.

## Practical Applications
1. Map the **Intent → Perception → Action → Consequence → Recovery** cycle in [DESIGN.md](../../starter/project/DESIGN.md).
2. Adapt all six dimensions (objective, mechanics, character, controls, camera, feedback) to your genre—a tactics game's "ten seconds" may be reading threat ranges, committing a flank, and watching the counter-move resolve.
3. Explicitly protect room for **contemplation, exploration, anticipation, and recovery** when pacing demands stillness.

## Examples & Counterexamples
- **Example:** In a touch-based water puzzle, a ten-second slice is: spot floating lantern goal → drag finger to send colliding wave → watch ripples refract off stones → adjust timing on the bounce.
- **Counterexample:** Ten seconds spent holding W across an empty corridor while watching a stamina bar regenerate with zero decisions or sensory change.

## Common Mistakes
- Treating "next ten seconds" as "non-stop frantic action," ruining horror, strategy, or cozy reflection.
- Designing controls on paper without checking what the camera actually hides during play.

## Diagnostic Questions
- Can an observer describe the player's goal, available choices, and consequence feedback in a random ten-second clip?
- Where is the player waiting without anticipating anything?

## Evaluation Techniques
- Run the **Ten-Second Audit** ([`LUDIC-M04`](../methods/ludic-audit.md)) on three representative gameplay segments.

## Relevant Stages & Exceptions
- **Stages:** Stage 3 (Mechanics), Stage 4 (Toy), Stage 5 (Core Loop), and all Ludic Audits.
- **Exceptions:** Long-form strategy or visual novels may inspect a 30–60 second *decision beat* alongside the 10-second input response.

## Further Reading
- MDA & Three Cs (`LUDIC-F01`), Daniel Cook's Skill Atoms (`LUDIC-F02`).
