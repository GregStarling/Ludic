---
id: LUDIC-P08
title: Separate Graphical Fidelity from Game Feel
category: principle
license: CC-BY-4.0
stages: [4, 5, 8]
summary: Use inexpensive greybox visuals early while investing heavily in responsiveness, weight, timing, audio, and readability.
---

# `LUDIC-P08` — Separate Graphical Fidelity from Game Feel

## Principle
Use inexpensive visual prototypes (rectangles, circles, clean contrast) while investing early in input responsiveness, motion, acceleration, momentum, timing, collision behavior, audio feedback, weight, haptics, and state readability.

## Explanation
High-detail art takes time to produce and creates emotional sunk cost, making teams reluctant to alter movement speeds, hitboxes, or camera angles. Conversely, cheap geometric prototypes make feel flaws impossible to hide and cheap to iterate—yet still need crisp **essential aesthetic feedback** (hit flashes, sound cues, readable state).

## Why It Matters
Games with great feel and primitive visuals regularly out-play visually stunning games with sluggish controls.

## Practical Applications
1. Keep Stage 4–5 prototypes in clean geometric silhouettes with high contrast. When the attraction is exploring a beautiful place, [test one memorable view in motion](../methods/scene-direction.md) early. Limit the area while preserving the intended quality of the experience.
2. Expose acceleration, deceleration, input buffering, coyote time, hitstop, and camera damping in a live tuning config.
3. Add cheap placeholder audio cues (sine blips, thuds, clicks) early—timing without sound often misleads feel judgments.

## Examples & Counterexamples
- **Example:** Testing three acceleration/deceleration curves on a 2D capsule in a grey grid until turning feels crisp before commissioning character sprites.
- **Counterexample:** Spending two weeks generating 4K parallax backgrounds and particle shaders while the player character snaps instantly to max velocity with zero deceleration or collision feedback.

## Common Mistakes
- Assuming "inexpensive visuals" means "zero feedback" (no hit flashes, no sound, no telegraphing). Readability and tactile cues are feel, not ornamental fidelity.

## Diagnostic Questions
- If we replace every sprite with flat colored shapes today, does the game still feel responsive and readable?

## Evaluation Techniques
- Frame-time and input-latency checks plus side-by-side parameter variant comparison (`LUDIC-M01`).

## Relevant Stages & Exceptions
- **Stages:** Stage 4 (Toy), Stage 5 (Loop), Stage 8 (Production — protect feel during art integration), and Audits.
- **Exceptions:** Games whose **central riskiest hypothesis** is an atmospheric or visual perception mechanic (e.g., light/shadow stealth or optical-illusion puzzles) should prototype that specific visual cue early using minimal representative assets.

## Further Reading
- Steve Swink, *Game Feel* (`LUDIC-F02`), [Asset Production Pipeline](../methods/asset-production.md) (`LUDIC-M14`), [Evidence-Based Visual Comparison](../methods/visual-comparison.md) (`LUDIC-M17`).
