---
id: LUDIC-M04
title: Ludic Audit — Existing Game Review and Gap Analysis
category: method
license: CC-BY-4.0
stages: [1, 2, 3, 4, 5, 6, 7, 8, 9]
summary: Read-only evaluation methodology for any existing game across 5 modes, 14 diagnostic areas, Ten-Second Audits, and prioritized roadmaps.
---

# Ludic Audit (`LUDIC-M04`)

Ludic Audit reviews any existing game—built with or without Ludic, documented or undocumented—and delivers prioritized, actionable, evidence-based findings **without modifying game code, saves, or forcing Ludic adoption**.

## Five Audit Modes

| Mode | Scope & Output |
| :--- | :--- |
| **Quick** (`/ludic audit quick`) | Overall assessment, up to 5 highest-impact findings (only where supported), up to 3 top improvements, biggest unanswered design question, and recommended next action. |
| **Comprehensive** (default `/ludic audit` / `full`) | Full repository inspection, live play observation where feasible, Ten-Second Audit, 14-area gap analysis, Ludic Scorecard, removal recommendations, roadmap, and validation plan. |
| **Focused** (`/ludic audit <topic>`) | Deep dive on one requested area (mechanics, feel, balance, progression, onboarding, visuals, accessibility, performance, camera, audio, pacing). |
| **Comparative** (`/ludic audit compare`) | Compare against genre references, handbook principles, or prior versions while preserving the game's distinct identity. |
| **Regression** (`/ludic audit regression`) | Diff against a prior audit JSON via `ludic audit-diff`: resolved, persisting, regressed severity, new findings, and preserved strengths. |

## Observing Real Play (and Handling Unplayable Environments)

1. Whenever the environment can build and launch the game, **actually play it**: navigate menus, test onboarding, perform primary/secondary actions, complete full loops, fail and retry, test edge inputs, and watch responsiveness.
2. Use isolated test data/profiles so user saves remain untouched.
3. **If direct play is unavailable** (missing runtime, headless environment, proprietary build): inspect code, docs, recordings, telemetry, and state explicitly what was *observed*, *inferred from code*, or *unavailable*. **Never present source inspection as a play session.**

## The 14 Diagnostic Areas (Mapped to the 10 Scorecard Dimensions)

1. Concept & identity → *Distinctiveness*
2. Core gameplay → *Core interaction, Meaningful decisions*
3. Game feel → *Game feel*
4. Character, camera, & controls → *Game feel, Clarity*
5. Depth & emergence → *Emergent depth, Mastery*
6. Learning & mastery → *Clarity, Mastery*
7. Difficulty & balance → *Failure quality, Meaningful decisions*
8. Emotional experience → *Emotional pacing*
9. Progression & replayability → *Replayability*
10. Visual design & communication → *Clarity, Distinctiveness*
11. Audio design → *Game feel, Emotional pacing*
12. Accessibility & usability → *Clarity (plus cross-cutting access barriers)*
13. Technical experience → *Game feel (latency/pacing), Failure quality (stability)*
14. Missing opportunities → *Distinctiveness, Emergent depth, Core interaction*

*Note:* An absent feature may be deliberate simplicity—distinguish **intentional restraint** and **inapplicable techniques** from **missing capability**. Never score a game down for omitting mechanics or rendering technologies that do not serve its genre, dimension (2D vs. 3D), aesthetic, platform, or maturity (e.g., never penalize a 2D puzzle or cozy game for lacking 3D global illumination, combat, or multiplayer). When checking Area 14 (*Missing opportunities*), filter candidate possibilities by the game's actual context (`ludic vocab --explore --genre <g> --dimension <2d|3d>`) and run the **Removal Test** (`LUDIC-M03`, `LUDIC-P04`) before proposing new mechanics.

## The Ten-Second Audit

For 2–3 representative play segments, record:
- Player action & likely focus *(mark thought/feeling inferences as hypotheses unless human-reported)*
- Available choices & perceived information
- Consequence feedback & anticipation
- Dead air, friction, confusion, or unnecessary waiting

## Finding Classifications, Priorities & Required Fields

- **Classifications (9):** `Missing`, `Underdeveloped`, `Misaligned`, `Excessive`, `Broken`, `Inconsistent`, `Unvalidated`, `Opportunity`, `Preserve`.
- **Priorities (5):** `P0` (Critical — prevents meaningful play), `P1` (High impact), `P2` (Meaningful improvement), `P3` (Refinement), `Experimental` (uncertain upside; test before committing).
- Every substantive finding follows [audit-finding.md](../../starter/templates/audit-finding.md) and validates against `starter/schema/audit.schema.json`.

## From Audit to Implementation

1. Default strictly to **read-only**. Only write an audit report if requested; never edit gameplay or initialize `ludic/` automatically.
2. When the developer authorizes fixes: establish baseline → pick one coherent high-value change with acceptance criteria → implement → launch/exercise → compare against baseline and verify preserved strengths.
