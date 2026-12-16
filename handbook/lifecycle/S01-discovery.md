---
id: LUDIC-S01
title: Stage 1 — Discovery
category: lifecycle
license: CC-BY-4.0
stages: [1]
summary: Clarify concept, audience, constraints, comparable games, and the cheapest test for the riskiest assumption.
---

# Stage 1: Discovery (`LUDIC-S01`)

## 1. Purpose
Establish whether a game idea is coherent, distinct, feasible within constraints, and worth prototyping before writing production code.

## 2. Primary Question
**Is this idea worth exploring?**

## 3. Required Inputs
- Initial prompt, pitch, theme, constraint, or existing prototype seed from the creator.

## 4. Handbook References
- [`LUDIC-H01`](../PHILOSOPHY.md) — Riskiest-assumption directive
- [`LUDIC-P01`](../principles/P01-peak-experience.md) — Peak experience first
- [`LUDIC-F03`](../frameworks/player-psychology.md) — Player motivation (SDT)
- [`LUDIC-M01`](../methods/ludic-lab.md) — Cheap validation experiments

## 5. Responsibilities (Human vs. AI)
- **Human:** Owns creative spark, target audience intent, personal constraints (time, team, engine), and final go/no-go choice.
- **AI:** Challenges vague premises, maps comparable games and failure risks, identifies the riskiest assumption, and drafts a concise Concept Brief.

## 6. Actionable Checklist
- `S01-C1` Concept brief defines core hook and intended audience.
- `S01-C2` Comparable games and distinguishing identity mapped (omitted in `lightweight` scale).
- `S01-C3` Riskiest assumption and cheapest validation method named.
- `S01-C4` Constraints (scope, platform, timeline) and explicit non-goals agreed by creator.

## 7. Expected Artifacts
- Completed Concept Brief ([template](../../starter/templates/concept-brief.md)) integrated into `ludic/VISION.md`.
- Initial `ludic/STATE.json` with `handoff.riskiest_assumption` populated.

## 8. Recommended Experiments
- 15-minute paper sketch, static mockup, or one-paragraph pitch reaction check before coding.

## 9. Allowed and Deferred Work
- **Allowed:** Concept framing, reference analysis, technical feasibility spikes on risky engine constraints.
- **Deferred:** Production code, engine boilerplate, account systems, asset packs, menus, monetization.

## 10. Common Failure Modes
- Describing genre labels ("roguelike deckbuilder metroidvania") instead of what makes this game distinct.
- Falling in love with worldbuilding before identifying a single compelling player verb.
- Jumping straight into full codebase scaffolding on turn one.

## 11. Advancement Criteria
All required Stage 1 criteria marked `complete` (or explicitly `waived` by user) with clear rationale.

## 12. Evidence Requirements
- Creator-confirmed `VISION.md` / Concept Brief (`document` evidence).

## 13. Available Next Actions
- `advance` (to Stage 2), `iterate`, `experiment`, `pivot`, `pause`, or `abandon`.
