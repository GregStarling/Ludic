---
id: LUDIC-H00
title: Ludic Handbook Index
category: overview
license: CC-BY-4.0
stages: [1, 2, 3, 4, 5, 6, 7, 8, 9]
summary: Navigable entry point and progressive-disclosure index for the Ludic Handbook.
---

# Ludic Handbook

> **The craft of making games worth playing.**  
> **Guiding philosophy:** *Find the Fun.*

The Ludic Handbook is a free, standalone, version-controlled game design reference licensed under [CC BY 4.0](../LICENSE-CC-BY-4.0). It serves both **human designers** (reading directly or via [ludic.design](https://ludic.design)) and **AI coding agents** (retrieving only the focused guidance needed for the current decision).

## Three Ways to Use This Handbook

1. **Learn (standalone):** Read [Philosophy](PHILOSOPHY.md), [Foundational Frameworks](#foundational-frameworks), and the [Design Principles](#design-principles) in any order—no AI agent required.
2. **Create (new game):** Follow the [9-Stage Lifecycle](lifecycle/OVERVIEW.md) using [Ludic Starter](../starter/project/VISION.md) or `/ludic new`.
3. **Audit (existing game):** Apply [Ludic Audit](methods/ludic-audit.md) and the [Ludic Scorecard](methods/ludic-scorecard.md) directly—or via `/ludic audit`—without modifying game files or adopting Ludic.

---

## Core Guidance

| ID | Document | Summary |
| :--- | :--- | :--- |
| `LUDIC-H01` | [PHILOSOPHY.md](PHILOSOPHY.md) | Riskiest-assumption testing, creation vs. play, anti-patterns |
| `LUDIC-H02` | [SOURCES.md](SOURCES.md) | Verified primary citations, evidence tiers, contested claims |
| `LUDIC-H03` | [SITE_ARCHITECTURE.md](SITE_ARCHITECTURE.md) | Content contract and information architecture for ludic.design |

## Foundational Frameworks

| ID | Document | Focus |
| :--- | :--- | :--- |
| `LUDIC-F01` | [MDA & Three Cs](frameworks/mda-and-three-cs.md) | Mechanics-Dynamics-Aesthetics, Character/Camera/Controls |
| `LUDIC-F02` | [Fun, Lenses, Feel & Chemistry](frameworks/fun-lenses-feel-chemistry.md) | Koster, Schell, Swink, and Daniel Cook's skill atoms |
| `LUDIC-F03` | [Player Psychology](frameworks/player-psychology.md) | Flow (and its limits), SDT, Cognitive Load, intrinsic vs. extrinsic motivation |
| `LUDIC-F04` | [Taxonomies & Motivation Limits](frameworks/taxonomies-and-motivation.md) | Bartle's taxonomy and Octalysis evaluated critically |
| `LUDIC-F05` | [Emergence & Level Design](frameworks/emergence-and-level-design.md) | Emergence, Orthogonal Unit Differentiation, meaningful choice, Kishotenketsu |
| `LUDIC-F06` | [Playtesting & Empiricism](frameworks/playtesting-and-empiricism.md) | Valve empirical playtesting, GMTK design analysis, GDC craft |
| `LUDIC-F07` | [Accessibility & Inclusive Design](frameworks/accessibility-inclusive.md) | Game Accessibility Guidelines, XAGs, AbleGamers APX |

## Design Principles (`LUDIC-P01`–`LUDIC-P13`)

| ID | Principle | Primary Stages |
| :--- | :--- | :--- |
| `LUDIC-P01` | [Design the peak experience first](principles/P01-peak-experience.md) | 1, 2, 7 |
| `LUDIC-P02` | [Design the next ten seconds](principles/P02-next-ten-seconds.md) | 3, 4, 5, Audit |
| `LUDIC-P03` | [Build a toy before building a game](principles/P03-toy-before-game.md) | 3, 4 |
| `LUDIC-P04` | [Maximize interactions among a small set of mechanics](principles/P04-mechanic-interactions.md) | 3, 6, Audit |
| `LUDIC-P05` | [Make failure instructive](principles/P05-instructive-failure.md) | 3, 5, 7, Audit |
| `LUDIC-P06` | [Engineer emotional rhythm](principles/P06-emotional-rhythm.md) | 2, 5, 6, 8 |
| `LUDIC-P07` | [Design for a feeling](principles/P07-design-for-a-feeling.md) | 2, 4, 8 |
| `LUDIC-P08` | [Separate graphical fidelity from game feel](principles/P08-fidelity-vs-feel.md) | 4, 5, 8, Audit |
| `LUDIC-P09` | [Design overlapping gameplay loops](principles/P09-overlapping-loops.md) | 3, 5, 6, 9 |
| `LUDIC-P10` | [Preserve happy accidents](principles/P10-happy-accidents.md) | 4, 5, 6, Audit |
| `LUDIC-P11` | [Observe players with minimal intervention](principles/P11-silent-playtesting.md) | 4, 5, 7, 9 |
| `LUDIC-P12` | [Diagnose before prescribing](principles/P12-diagnose-before-prescribing.md) | 5, 6, 7, Audit |
| `LUDIC-P13` | [Separate creation from play](principles/P13-separate-creation-from-play.md) | 4, 7, 9, Audit |

## Nine-Stage Development Lifecycle (`LUDIC-S00`–`LUDIC-S09`)

| ID | Stage | Primary Question |
| :--- | :--- | :--- |
| `LUDIC-S00` | [Lifecycle Overview](lifecycle/OVERVIEW.md) | Non-linear transitions, scaling down, scope, decision gates |
| `LUDIC-S01` | [Stage 1: Discovery](lifecycle/S01-discovery.md) | Is this idea worth exploring? |
| `LUDIC-S02` | [Stage 2: Experience design](lifecycle/S02-experience-design.md) | What should the player feel? |
| `LUDIC-S03` | [Stage 3: Mechanics design](lifecycle/S03-mechanics-design.md) | What does the player actually do? |
| `LUDIC-S04` | [Stage 4: Interactive toy](lifecycle/S04-interactive-toy.md) | Is the fundamental interaction enjoyable? |
| `LUDIC-S05` | [Stage 5: Core gameplay loop](lifecycle/S05-core-gameplay-loop.md) | Does the interaction produce an enjoyable game? |
| `LUDIC-S06` | [Stage 6: Depth and mastery](lifecycle/S06-depth-and-mastery.md) | Does the experience remain interesting? |
| `LUDIC-S07` | [Stage 7: Independent validation](lifecycle/S07-independent-validation.md) | Do intended players actually enjoy it? |
| `LUDIC-S08` | [Stage 8: Production](lifecycle/S08-production.md) | Can we deliver the complete intended experience? |
| `LUDIC-S09` | [Stage 9: Refinement and release](lifecycle/S09-refinement-and-release.md) | Is the experience ready to ship? |

## Core Methods (`LUDIC-M01`–`LUDIC-M23`)

| ID | Method | Purpose |
| :--- | :--- | :--- |
| `LUDIC-M01` | [Ludic Lab](methods/ludic-lab.md) | Hypothesis-driven experiments, variants, cheap invalidation |
| `LUDIC-M02` | [Ludic Scorecard](methods/ludic-scorecard.md) | 10-dimension rubric, behavioral anchors, evidence tracks, overrides |
| `LUDIC-M03` | [Ludic Critic](methods/ludic-critic.md) | Independent bias-checking review |
| `LUDIC-M04` | [Ludic Audit](methods/ludic-audit.md) | Existing game review, 5 modes, 14 areas, prioritization |
| `LUDIC-M05` | [Retrospective & Handbook Evolution](methods/retrospective.md) | Post-project learning without premature over-generalization |
| `LUDIC-M06` | [Ludic Workbench](methods/ludic-workbench.md) | Live tuning, runtime bridges, bot simulation, probes, Studio & MCP |
| `LUDIC-M07` | [Creative Direction & Asset Records](methods/creative-direction.md) | Art, audio & interface direction, style checks, asset origin, licenses & approval |
| `LUDIC-M08` | [Drive, Measure, Build & Release](methods/build-and-release.md) | Drive files, frame times & errors, builds, release mode, budgets & store lists |
| `LUDIC-M09` | [Play, Watch & Measure the Real Game](methods/playing-the-game.md) | What counts as observed play, proof of playability, recordings, bots, feel in numbers |
| `LUDIC-M10` | [The Bar for Great](methods/great-game-bar.md) | What players must do for the game to count as great, written before building, tested before production and release |
| `LUDIC-M11` | [Taste & Options](methods/taste.md) | The owner's taste in their own words, a prediction test, and rejecting weak versions first |
| `LUDIC-M12` | [Play Data & Testers' Privacy](methods/play-data.md) | What replay, retry and vote numbers mean, the consent note, deleting data, the privacy declaration |
| `LUDIC-M13` | [Diagnostic Field Guide](methods/diagnostic-field-guide.md) | Symptom-based troubleshooting linking plain-English complaints to craft terms, root causes, and cheap experiments |
| `LUDIC-M14` | [Asset Production Pipeline](methods/asset-production.md) | Engine- and model-agnostic progression from concept and graybox to verified multi-format assets |
| `LUDIC-M15` | [Reference-Driven Development](methods/reference-driven-development.md) | Learning from established developer talks, postmortems, and open-source implementations |
| `LUDIC-M16` | [Quality Benchmarks & Vertical Slices](methods/vertical-slice.md) | Verifying one representative slice across playability, feel, presentation, and performance before scaling |
| `LUDIC-M17` | [Evidence-Based Visual Comparison](methods/visual-comparison.md) | Matched before/after captures, five-view checks, frame-by-frame analysis, and independent evaluation axes |
| `LUDIC-M18` | [AI Generation Cost Controls](methods/generation-cost-controls.md) | `$0` default caps, human terminal authorization, pre-flight estimates, caching, and fidelity staging |
| `LUDIC-M19` | [Motion Sketching & Authored Cinematics](methods/motion-sketching.md) | Low-cost previsualization, seeing-vs.-playing evidence rules, tool selection, and optional authored-sequence workflows |
| `LUDIC-M20` | [Proven Tools](methods/proven-tools.md) | Start from an open-source library, chosen by where people will play; never a license that stops the creator selling the game |
| `LUDIC-M21` | [Directing a 3D scene](methods/scene-direction.md) | Help a creator choose the look, build one memorable playable route, compare views and revise within a budget |
| `LUDIC-M22` | [Visual targets and scene prompt recipes](methods/scene-targets.md) | Choose a reference property, an original action and a test for a world, shot or asset |
| `LUDIC-M23` | [The Creator's Rules](methods/creator-rules.md) | The creator's sentences about how their game must behave, in their words, each tied to an automated check and never weakened silently |

## Proven Tools Catalog (`LUDIC-T01`–`LUDIC-T06`)

Catalog pages for `LUDIC-M20`. The rules and the defaults tables stay in the hub; these pages hold the checked entries (`TOOL-009` onward).

| ID | Page | Covers |
| :--- | :--- | :--- |
| `LUDIC-T01` | [Movement, Combat and Enemy AI](tools/movement-combat-ai.md) | Character controllers, platformer feel, melee, guns and projectiles, pathfinding, behaviour trees |
| `LUDIC-T02` | [Animation, Cameras, Input and Audio](tools/animation-camera-input-audio.md) | Skeletal animation, IK, tweening, cameras, keyboard, gamepad and touch, sound and music |
| `LUDIC-T03` | [Rendering, Effects and 2D Art](tools/rendering-effects.md) | 2D and 3D in the browser, native frameworks, particles, pixel-art tools |
| `LUDIC-T04` | [Tilemaps, Level Editing and Procedural Generation](tools/levels-procgen.md) | Level editors, seeded random numbers, noise, dungeons |
| `LUDIC-T05` | [Dialogue, Inventory, Saving and UI](tools/story-data-ui.md) | Dialogue and story, inventories, save and load, menus, debug panels, ECS |
| `LUDIC-T06` | [Multiplayer, Steam and Shipping](tools/multiplayer-shipping.md) | Online play, rollback, Steam features, desktop wrappers for web games |

## Game Design & Craft Vocabulary (`LUDIC-V00`–`LUDIC-V07`)

Retrievable on demand via `ludic vocab` or MCP `ludic_vocab` (a menu of possibilities and tradeoffs—never a feature checklist).

| ID | Module | Focus |
| :--- | :--- | :--- |
| `LUDIC-V00` | [Vocabulary Guide](vocabulary/INDEX.md) | Four vocabulary layers, activity vs. decision, feeling-first possibility map, recipe menu, genre shorthand |
| `LUDIC-V01` | [Controls, Movement & Camera](vocabulary/controls-movement-camera.md) | Input forgiveness, jump arcs, locomotion, traversal, camera framing/occlusion, physics & vehicle handling |
| `LUDIC-V02` | [Actions, Combat & Timing](vocabulary/actions-combat-timing.md) | Action phases, hit stop, hitboxes, telegraphs, parry/i-frames, cooldowns, encounter patterns, rhythm |
| `LUDIC-V03` | [Decisions, Puzzles & Systems](vocabulary/decisions-puzzles-systems.md) | Orthogonal differentiation, feedback loops, randomness, PCG, emergence, puzzles, tactics, deckbuilding, sandbox |
| `LUDIC-V04` | [Progression, Economy, Levels & Narrative](vocabulary/progression-economy-levels.md) | Skill/horizontal/vertical growth, sinks/inflation, topology, signposting, checkpoints, reactive narrative |
| `LUDIC-V05` | [AI, Multiplayer & Engineering Craft](vocabulary/ai-multiplayer-engineering.md) | Perception/suspicion, FSM/BT/Utility/GOAP, pathfinding, co-op, netcode, fixed timesteps, test harnesses |
| `LUDIC-V06` | [Feel, Readability, Audio & Accessibility](vocabulary/feel-readability-accessibility.md) | Juice, motion principles, affordances, HUD/diegetic UI, onboarding, assist modes, spatial & adaptive audio |
| `LUDIC-V07` | [Visual Craft, Rendering & Performance](vocabulary/visual-rendering-performance.md) | Lighting, GI, shadows/AO, reflections, PBR materials, LOD/culling, atmosphere/water/foliage, AA, animation/VFX, budgets |
