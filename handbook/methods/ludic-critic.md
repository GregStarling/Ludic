---
id: LUDIC-M03
title: Ludic Critic — Independent Review
category: method
license: CC-BY-4.0
stages: [1, 2, 3, 4, 5, 6, 7, 8, 9]
summary: Adversarial, confirmation-bias-resistant review protocol asking eight hard questions before advancing or shipping.
---

# Ludic Critic (`LUDIC-M03`)

Creators—and AI agents that helped write the code—develop strong confirmation bias. **Ludic Critic** counters that bias by running an independent evaluation (ideally in a fresh context or subagent supplied only with intended experience, current build/code, constraints, and observed evidence—not enthusiastic chat history).

## The Eight Mandatory Critic Questions

1. **What is the weakest part of this experience? Why might a player quit?**
2. **Which assumptions lack support? What else could explain the observations?**
3. **What should we remove? Where are we confusing complexity with depth?**
4. **Where might rewards compensate for weak gameplay?**
5. **Where could the creator's (or AI's) enthusiasm bias the assessment?**
6. **Which implementation choices conflict with the intended emotion?**
7. **What is the cheapest experiment that could invalidate the current direction?**
8. **Is this game worth continuing to develop?**

## Standards for Honest Criticism

- **Protect genuine strengths & creative intent:** Never invent complaints just to sound rigorous, and check `ludic intent` before recommending changes that flatten deliberate friction or intentional departures. If a core loop is genuinely tight and playtesters replay voluntarily, defend it from unnecessary churn.
- **Inspect cross-system seams:** Watch for features that work alone yet fail together (e.g. camera vs. geometry, animation vs. responsiveness, progression vs. dominant strategies).
- **Name removals explicitly:** Recommend cutting systems, modes, or UI when removal sharpens the game.
- **Recommend pivot or abandonment when warranted:** Stopping a weak direction early is a success of the methodology, not a failure.

## The Bored-Stranger Playable Critic (Studio & CLI)

In addition to qualitative text reviews, Ludic Studio (**Judge → Playable Critic**) can run a read-only automated critique combining four live signals into a **Visual Cut List**:

1. **Bot Playability & Triviality Stress:** Checks runtime errors, dead time, whether idle/noop inputs accidentally win, and whether the core verb responds to input.
2. **Creative Intent & Promise Alignment:** Compares stated `player_experience`, `anti_feelings`, and `not_this_game` boundaries (`LUDIC-M07`) against observed static probes and tuning values.
3. **Complexity-Without-Depth Cut Candidates:** Inspects the Mechanic Interaction Matrix (`LUDIC-P04`) for isolated verbs with zero cross-interactions, overgrown tuning files, and oversized or unused assets.
4. **Honest Proof Separation:** Every finding stays explicitly tagged as **Machine Proof**; the critic reminds the creator which questions still require real human players (`LUDIC-P11`, `LUDIC-M10`).

Record outputs using [design-critique.md](../../starter/templates/design-critique.md).
