---
id: LUDIC-M02
title: Ludic Scorecard — Evidence-Based Rubric
category: method
license: CC-BY-4.0
stages: [4, 5, 6, 7, 8, 9]
summary: Ten-dimension scoring rubric with observable anchors, genre weighting, evidence tracks, and critical-weakness overrides.
---

# Ludic Scorecard (`LUDIC-M02`)

The Ludic Scorecard evaluates a game across ten dimensions using **observable behavioral anchors** (0–10), **separate evidence tracks**, and **critical-weakness overrides** so high scores on secondary polish never mask broken core play.

Deterministic calculation is implemented in [`src/scorecard.mjs`](../../src/scorecard.mjs) and invoked via `ludic scorecard <file.json>`.

## General-Purpose Weights & Anchors

| Dimension | Default Weight | Measures | Poor (0–3) | Adequate (4–6) | Exceptional (7–10) |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Core interaction** | 20% | Intrinsic satisfaction of the primary verb | Repetitive, tedious, or unpleasant without rewards | Functional; holds attention briefly | Satisfying even stripped of goals/rewards; invites voluntary repetition |
| **Meaningful decisions** | 15% | Real tradeoffs vs. obvious/trivial choices | One dominant action or blind guessing | Occasional tradeoffs; some filler choices | Rich, tense tradeoffs where context shifts optimal play |
| **Mastery** | 15% | Skill growth and pattern depth over time | Solved in minutes or pure stat grind | Noticeable improvement over 1–2 sessions | High skill ceiling with clean, learnable mental models |
| **Game feel** | 10% | Responsiveness, weight, timing, feedback | Laggy, floaty, stiff, or silent | Responsive enough not to block play | Tactile, crisp, legible physical/sensory resonance |
| **Clarity** | 10% | Readability of state, intent, and affordances | Players constantly ask what happened or what's clickable | Understandable after brief trial-and-error | Immediately legible without wall-of-text tutorials |
| **Replayability** | 10% | Desire to replay or vary approach | One-and-done fatigue after first loop | Replayable for a few sessions | Compelling voluntary replay driven by variety/mastery |
| **Emergent depth** | 5% | Interacting rules creating unscripted situations | Siloed mechanics with zero interplay | A few deliberate combos | Simple rules generate surprising, learnable interactions |
| **Emotional pacing** | 5% | Contrast of tension, curiosity, relief, and peaks | Monotonous flatline or exhausting pressure | Noticeable highs and lows | Memorable rhythm building cleanly to peak moments |
| **Failure quality** | 5% | Causal clarity, fairness, and retry speed | Opaque failure and punishing retry friction | Clear loss state; tolerable restart | Immediately instructive loss with near-zero retry friction |
| **Distinctiveness** | 5% | Memorable identity vs. generic clone | Indistinguishable from template/genre norms | Clear twist on familiar pattern | Unmistakable voice, premise, or mechanical identity |

## Evaluation Methods & Targeted Interventions

- **Low Core interaction / Game feel:** Strip rewards (`LUDIC-P03`), tune curves in `Ludic Lab` (`LUDIC-M01`), invest in input buffer, hitstop, and sound (`LUDIC-P08`).
- **Low Meaningful decisions / Mastery / Emergent depth:** Run a Mechanic Interaction Matrix and Mechanic Removal Test (`LUDIC-P04`), replace stat clones with Orthogonal Unit Differentiation (`LUDIC-F05`).
- **Low Clarity / Failure quality:** Run silent playtests (`LUDIC-P11`) and the Ten-Second Audit (`LUDIC-M04`); cut extraneous cognitive load (`LUDIC-F03`) and reduce retry friction (`LUDIC-P05`).
- **Low Emotional pacing / Distinctiveness:** Revisit Stage 2 Peak Experience (`LUDIC-P01`) and Design for a Feeling (`LUDIC-P07`).

## Genre-Specific Weighting & Exclusions

Weights must always sum to `100`. Presets in `src/scorecard.mjs` (`general`, `action`, `strategy`, `puzzle`, `narrative`, `simulation`, `cozy`) reallocate weights—for example, `narrative` shifts weight to `emotional_pacing` (25%) and `meaningful_decisions` (20%) while marking `mastery` and `emergent_depth` `inapplicable` (weight 0), and `cozy` marks `failure_quality` `inapplicable` (weight 0).

## Evidence Rules & Overrides

1. **Untested vs. Inapplicable:** Never score an untested dimension as `0`; mark `status: "untested"` (excluded from denominator, tracked in `coverage_pct`) or `status: "inapplicable"` (justified exclusion).
2. **Five Evidence Tracks & Separated Quality Layers:** Tag every scored dimension with `ai_design`, `designer_judgment`, `automated_technical`, `human_playtest`, or `behavioral_observed`, plus separate `evidence_quality` and `confidence` (`low` | `medium` | `high`). Never blur **functional correctness & technical readiness** (`automated_technical`), **design coherence** (`ai_design` vs. `designer_judgment`), and **player enjoyment** (`human_playtest` / `behavioral_observed`). Passing automated tests, quantitative proxies, or an AI evaluator's preference never proves a game is fun; final creative authority remains with the creator.
3. **Critical Weakness Override:** Even if weighted average >= 7.5, the Scorecard forces `REVISE_OR_HOLD` if `core_interaction < 4`, any `P0` critical weakness is logged, or `human_playtest` contradicts `ai_design` by >= 3 points.
4. **Human Share:** `human_share_pct` shows how much of the scored weight rests on `human_playtest` or `behavioral_observed`. Below 50%, the scorecard withholds `STRONG_CANDIDATE` and says `PROCEED_TO_HUMAN_VALIDATION`, however high the score is. In a project, such a dimension counts only when its `evidence_ref` names a saved playtest of that project, such as `PT-001`. That playtest must be confirmed. Play data read in with `ludic playtest-ingest` is, because the testers confirmed in the game that a person played. A note written with `ludic playtest` is not, until a person who watched confirms it in a terminal with `ludic playtest-confirm PT-001`. This holds for older notes too. The result names each cited note that nobody confirmed.
5. **Not the Bar:** A score is an opinion about the game. It never passes a part of [the bar for great](great-game-bar.md) (`LUDIC-M10`), which counts what players did.
