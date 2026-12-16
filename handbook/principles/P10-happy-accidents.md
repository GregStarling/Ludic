---
id: LUDIC-P10
title: Preserve Happy Accidents
category: principle
license: CC-BY-4.0
stages: [4, 5, 6]
summary: Classify unexpected behavior carefully before fixing it—bugs and physics quirks sometimes reveal the best mechanics.
---

# `LUDIC-P10` — Preserve Happy Accidents

## Principle
When play or implementation produces unexpected behavior, classify it before auto-fixing: **broken**, **confusing**, **detrimental**, **unexpectedly delightful**, or **strategically interesting**. Preserve promising discoveries as controlled experiments.

## Explanation
Some of game history's signature mechanics (rocket jumping, combo cancels, emergent AI chain reactions) began as unintended system interactions. AI coding assistants reflexively "patch edge cases" toward rigid specs, accidentally erasing genuine moments of delight or skill expression.

## Why It Matters
Treating every deviation from an initial spec as a bug kills emergent discovery.

## Practical Applications
1. Before "fixing" an unexpected quirk, run a quick 5-way triage:
   - *Broken:* Crashes, soft-locks, corrupts saves → fix immediately.
   - *Confusing / Detrimental:* Breaks player expectations unfairly → fix or clarify.
   - *Unexpectedly delightful / Strategically interesting:* Sparked laughter, surprise, or clever play → **branch or flag as a Ludic Lab experiment** (`LUDIC-M01`).
2. Document preserved quirks in [DECISIONS.md](../../starter/project/DECISIONS.md) so future refactoring does not accidentally delete them.

## Examples & Counterexamples
- **Example:** Two water ripples colliding unexpectedly launch a floating seed twice as high; instead of clamping the wave math, test turning constructive interference into a core puzzle verb.
- **Counterexample:** Silently clamping velocity or refactoring away an interesting physics bounce during an unrequested cleanup pass.

## Common Mistakes
- Keeping an erratic, unrepeatable bug and calling it "depth." If a happy accident stays, make it consistent, readable, and learnable.

## Diagnostic Questions
- Did that surprise behavior make the tester lean forward, experiment again, or invent a new strategy?

## Evaluation Techniques
- Watch for players intentionally trying to reproduce an unintended behavior during Stage 4–6 sessions.

## Relevant Stages & Exceptions
- **Stages:** Stage 4, Stage 5, Stage 6, and Ludic Audits.
- **Exceptions:** In deterministic competitive multiplayer or strict logic puzzles, unrepeatable randomness must be stabilized into deterministic rules before shipping.

## Further Reading
- Emergence (`LUDIC-F05`), Ludic Lab (`LUDIC-M01`).
