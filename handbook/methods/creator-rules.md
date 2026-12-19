---
id: LUDIC-M23
title: The Creator's Rules
category: method
license: CC-BY-4.0
stages: [3, 4, 5, 6, 8, 9]
summary: Keep each rule the creator states about how their game must behave in their exact words, tie it to an automated check against the game's own rules code, and never weaken it unless the creator changes it.
---

# The Creator's Rules (`LUDIC-M23`)

While they play, creators say exactly how their game must behave. One said of his street racer: "you hit a car going 80 while you're going 120, you slow to 80 with some slight wiggle", and "you hit a light pole square, you get stopped in your tracks". Sentences like these are the most precise design document a game will ever get. Turned into tests against the game's rules code, they were the best checks of the whole project.

They are easy to lose. A sentence said in a chat is gone at the next session, and an agent that later changes the physics has no way to know it just broke something the creator asked for. This method keeps those sentences, and checks them every time.

## What a Rule Is

A rule is one sentence the creator said about how this game must behave, in their words. It is about this game, not about the creator's taste across all games (`LUDIC-M11`). "Leaning the screen into turns makes me sea sick" is taste. "A square hit on a pole stops you dead" is a rule.

- **Their exact words.** Never tidy, summarise or merge them. "Some slight wiggle" is part of the rule, and the check decides what it means in numbers.
- **One rule per entry.** When they say three things in one breath, record three rules, so each can pass or fail on its own.
- **Only the creator's words.** An agent may write down what the creator said, but a rule counts only after the creator confirms the words are theirs. An agent's own idea of how the game should behave is a proposal, not a rule.

## Every Rule Gets a Check

Each rule is tied to an automated test against the game's own rules code: the `rules.mjs` or `sim.mjs` that runs the same in Node and in the browser (`LUDIC-M06`). The test sets up the situation in the creator's sentence and checks the outcome:

- "120 into 80 ends at 80": start the player at 120 behind a car at 80, step until they touch, and check the player ends near 80.
- "A square pole hit stops you dead": drive straight into a pole and check the speed is zero, then check you can steer away.
- "The edge drags like rumble strips, worse the longer you're on it": check the speed lost after 2 seconds on the edge is larger than after 0.2 seconds.

Name the test after the rule, so a failure reads like the creator's sentence. Where the words leave a number open ("slight wiggle"), choose a tolerance, say it in the test, and show it to the creator.

A rule with no check yet is **unchecked**. That is honest, not a failure, but write the check before the next change to the code it covers.

## Rules Are Never Weakened Silently

A rule changes only when the creator changes it.

- **A failing check means the game broke the rule.** Fix the game. Never loosen the test, skip it, rename it so it no longer runs, or delete it to make the run pass.
- **A check that finds no test fails.** A renamed or removed test is reported as missing, never as passed.
- **When a rule seems wrong**, for example two rules contradict each other or the physics library cannot do both, tell the creator, show both, and let them choose. Then record their new words. The old words stay in the rule's history.
- **Changing the words or removing a rule needs the creator.** Linking a better check is the agent's work, and every link is kept in the rule's history.

## Where Rules Live and When They Run

Rules live with the game in `ludic/RULES.json`, one entry per rule, with its words, who confirmed them, and its check. Because they are about this game, they are shared with its code, unlike the private taste file.

`ludic rules-check` runs every linked check and reports each rule as passing, failing, missing or unchecked. `ludic check` runs them too when the file exists, so a broken creator rule fails the same command that CI runs. Run them after every change to the game's rules or physics, and before every blind round (`LUDIC-M01`): versions that break the creator's rules are not worth their time.

## Related

- [`LUDIC-M11`](taste.md) — Taste: what the creator likes across games, kept privately
- [`LUDIC-M20`](proven-tools.md) — Proven tools: the library handles the how, the creator's rules the what
- [`LUDIC-M06`](ludic-workbench.md) — Rules code that runs the same in Node and the browser, bots and tests
- [`LUDIC-M09`](playing-the-game.md) — What a test can show, and what only play can
