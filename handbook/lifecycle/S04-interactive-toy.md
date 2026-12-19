---
id: LUDIC-S04
title: Stage 4 — Interactive Toy
category: lifecycle
license: CC-BY-4.0
stages: [4]
summary: Build the smallest interactive prototype with cheap assets, expose tuning parameters, and test enjoyment without rewards.
---

# Stage 4: Interactive Toy (`LUDIC-S04`)

## 1. Purpose
Test whether manipulating the core interaction feels satisfying before investing in objectives, progression, menus, or final art.

## 2. Primary Question
**Is the fundamental interaction enjoyable?**

## 3. Required Inputs
- Stage 3 Mechanics Specification and smallest viable toy definition.
- The written bar for great ([`LUDIC-M10`](../methods/great-game-bar.md)). Stage 4 stays closed without it.

## 4. Handbook References
- [`LUDIC-P03`](../principles/P03-toy-before-game.md) — Build a toy before building a game (plus exceptions for deductive/narrative games)
- [`LUDIC-P08`](../principles/P08-fidelity-vs-feel.md) — Separate graphical fidelity from game feel
- [`LUDIC-P10`](../principles/P10-happy-accidents.md) — Preserve happy accidents
- [`LUDIC-P13`](../principles/P13-separate-creation-from-play.md) — Separate creation from play
- [`LUDIC-M01`](../methods/ludic-lab.md) — Side-by-side parameter variants
- [`LUDIC-M23`](../methods/creator-rules.md) — Record each rule the creator states while playing, and turn it into a test

## 5. Responsibilities (Human vs. AI)
- **Human:** Plays the toy hands-on, judges kinesthetic/sensory satisfaction, and classifies surprising behaviors.
- **AI:** Builds minimal greybox prototype fast, exposes live tuning parameters, implements variant toggles in Ludic Lab, and **refuses** to mark human enjoyment complete without human observation.

## 6. Actionable Checklist
- `S04-C1` Minimal interactive prototype runs cleanly.
- `S04-C2` Key feel and physics/timing parameters exposed for tuning.
- `S04-C3` Interaction models compared in Ludic Lab (optional / omitted in `lightweight`).
- `S04-C4` Core interaction evaluated enjoyable without extrinsic rewards (**`human_only: true`**).

## 7. Expected Artifacts
- Working minimal prototype in the user's project.
- Variant comparison record in `ludic/EXPERIMENTS.md` and initial observations in `ludic/PLAYTESTS.md`.

## 8. Recommended Experiments
- Compare 2–3 control curves, input latencies, or interaction physics variants using `ludic experiment` before locking parameters.
- For a world whose appeal depends on place, test a [short route in the actual game camera](../methods/scene-direction.md#make-one-short-route-worth-revisiting). Bring the important sightline, sound, light and surface up to the requested quality there. Keep collision and timing easy to change.

## 9. Allowed and Deferred Work
- **Allowed:** Core input/response, camera prototype, essential sound/visual feedback, tuning UI/config.
- **Deferred (strictly unless central to the hypothesis):** Authentication, leaderboards, achievements, monetization, elaborate menus, cosmetics, final artwork, social features, extra modes, speculative infrastructure. (Save ideas in `ludic/BACKLOG.md`.)

## 10. Common Failure Modes
- Adding a score counter or polish shader to disguise boring interaction.
- Mistaking "it compiles and moves cleanly" for "it feels great."
- Deleting an unexpectedly fun physics quirk without testing it.

## 11. Advancement Criteria
Prototype runs, tuning parameters exist, and `S04-C4` has `human_playtest` or `behavioral_observed` evidence.

## 12. Evidence Requirements
- Technical run check (`automated_technical`) + hands-on human feel evaluation (`human_playtest` / `behavioral_observed`).
- `S04-C4` cites a saved playtest such as `PT-001`, and a person confirms it in a terminal window.

## 13. Available Next Actions
- `advance` (to Stage 5), `iterate`, `revisit` (Stage 2 or 3), `experiment`, `pivot`, `pause`, or `abandon`.
