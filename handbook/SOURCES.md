---
id: LUDIC-H02
title: Sources, Evidence Tiers, and Contested Claims
category: sources
license: CC-BY-4.0
stages: [1, 2, 3, 4, 5, 6, 7, 8, 9]
summary: Attributable primary references, epistemic labels, and known evidence gaps behind the Ludic Handbook.
---

# Sources and Epistemic Standards

Ludic never invents citations and never treats a catchy practitioner slogan as settled science. Every claim in the handbook falls into one of four explicit tiers:

1. **Established Research:** Peer-reviewed empirical or theoretical scholarship with documented methodology and boundaries.
2. **Practitioner Heuristic:** Battle-tested rules of thumb documented by experienced game designers and studios (GDC talks, books, postmortems).
3. **Individual Opinion:** Persuasive design critique or essay reflecting one practitioner's lens.
4. **Ludic Synthesis:** Ludic's own operationalization combining sources into checklists, rubrics, and workflows.

---

## Primary Sources Used in Ludic

| Source | Category | Reference & Link | Core Contribution & Limits |
| :--- | :--- | :--- | :--- |
| **Movez and featured creators (Dec 2026)** | Practitioner accounts / Ludic synthesis | [3D studio prompting course](https://x.com/0xMovez/status/2133949526553567667) and the [individual studies](methods/scene-targets.md) | Location briefs, iterative rendering, replay, asset handoffs and twelve assignments (`LUDIC-M21`, `LUDIC-M22`). The proposed interactions and tests are Ludic's. Still frames cannot establish playability, production method, frame rate, costs or rights to reuse the originals. |
| **Hunicke, LeBlanc, & Zubek (2004)** | Established Research / Formal Framework | *MDA: A Formal Approach to Game Design and Game Research*, AAAI Workshop ([AAAI Paper](https://aaai.org/papers/ws04-04-001-mda-a-formal-approach-to-game-design-and-game-research/)) | Separates designer-built **Mechanics**, emergent **Dynamics**, and player-felt **Aesthetics**. Limit: can under-emphasize narrative context or physical controller feel. |
| **Ryan, Rigby, & Przybylski (2006)** | Established Research | *The Motivational Pull of Video Games: A Self-Determination Theory Approach*, *Motivation and Emotion* 30(4), 344–360 ([DOI: 10.1007/s11031-006-9051-8](https://doi.org/10.1007/s11031-006-9051-8)) | Empirical evidence linking game enjoyment and well-being to **Competence, Autonomy, and Relatedness** (SDT). |
| **Csikszentmihalyi (1990)** | Established Research | *Flow: The Psychology of Optimal Experience*, Harper & Row | Challenge-skill balance, clear goals, immediate feedback. Limit: **Contested for games** when applied universally—horror, tragedy, comedic slapstick, and reflective games intentionally disrupt flow (`LUDIC-F03`). |
| **Sweller (1988)** | Established Research | *Cognitive Load During Problem Solving: Effects on Learning*, *Cognitive Science* 12(2), 257–285 | Distinguishes intrinsic, extraneous, and germane cognitive load—crucial for UI, onboarding, and mechanic layering. |
| **Bartle (1996)** | Practitioner Taxonomy (Heuristic) | *Hearts, Clubs, Diamonds, Spades: Players Who Suit MUDs* ([mud.co.uk](https://mud.co.uk/richard/hcds.htm)) | Four-quadrant model (Achievers, Explorers, Socializers, Killers) observed in text-based MUDs. **Contested:** Not empirically factor-analyzed across modern genres; players shift roles contextually (`LUDIC-F04`). |
| **Yu-kai Chou** | Practitioner Heuristic / Individual Opinion | *Actionable Gamification: Beyond Points, Badges, and Leaderboards* (Octalysis framework) | Maps 8 motivational drives ("white hat" vs. "black hat"). **Contested:** Gamification-centric; heavy extrinsic framing can undermine intrinsic play if misapplied (`LUDIC-F04`). |
| **Raph Koster (2013)** | Practitioner Heuristic | *A Theory of Fun for Game Design* (2nd ed., ISBN 978-1449363215) | Frames fun as pattern recognition and mastery; once a system is fully solved, boredom sets in. Limit: less predictive for social/performative or purely expressive play. |
| **Jesse Schell (2019)** | Practitioner Heuristic | *The Art of Game Design: A Book of Lenses* (3rd ed., ISBN 978-1138632059) | Multi-perspective design questioning ("lenses"), experience-first framing, and iterative prototyping. |
| **Steve Swink (2008)** | Practitioner Heuristic | *Game Feel: A Game Designer's Guide to Virtual Sensation* (ISBN 978-0123743282) | Real-time control, simulated space, polish, attack-decay-sustain-release input envelopes, and kinesthetic responsiveness. |
| **Daniel Cook (2007)** | Practitioner Heuristic | *The Chemistry of Game Design*, Game Developer / Lost Garden ([gamedeveloper.com](https://www.gamedeveloper.com/design/the-chemistry-of-game-design)) | **Skill Atoms** (stimulus → action → simulation → feedback) and **Skill Chains** modeling player learning loops. |
| **Harvey Smith (2003)** | Practitioner Heuristic | *Orthogonal Unit Differentiation*, GDC 2003 | Units, abilities, and enemies should differ in functional role/behavior rather than mere stat scaling (`LUDIC-F05`). |
| **Koichi Hayashida / Nintendo EAD (2012)** | Practitioner Heuristic | *Thinking in 3D: The Development of Super Mario 3D Land* (GDC 2012) & Christian Nutt interview | Four-step **Kishōtenketsu** level structure: safe introduction (*Ki*), development (*Shō*), twist (*Ten*), resolution (*Ketsu*). |
| **Mike Ambinder / Valve (2009, 2011)** | Practitioner Empiricism | *Valve's Approach to Playtesting: The Application of Empiricism* (GDC 2009); *Biofeedback in Gameplay* (GDC 2011) | Treating designs as testable hypotheses, silent observation, telemetry + qualitative observation together. |
| **Mark Brown (Game Maker's Toolkit)** | Individual Opinion / Design Criticism | *Game Maker's Toolkit* video essays | Accessible synthesis of Nintendo design, combat design, accessibility, and systemic interactions. Treated as illustrative craft analysis, not empirical proof. |
| **Game Accessibility Guidelines** | Practitioner Standard | Community guidelines ([gameaccessibilityguidelines.com](https://gameaccessibilityguidelines.com/)) | Basic / Intermediate / Advanced inclusive design across motor, cognitive, vision, hearing, and speech. |
| **Microsoft Xbox Accessibility Guidelines (XAGs)** | Practitioner Standard | Xbox developer documentation | Concrete testable guidelines for text legibility, contrast, remapping, haptics, and cognitive clarity. |
| **AbleGamers APX** | Practitioner Methodology | *Accessible Player Experiences* ([accessible.games](https://accessible.games/)) | Focuses on removing systemic **access** and **challenge** barriers via design patterns rather than disability checklists alone. |
| **Robert Nystrom (2014)** | Practitioner Heuristic | *Game Programming Patterns* ([gameprogrammingpatterns.com](https://gameprogrammingpatterns.com/)) | Decoupled loop, command, state, and object-pooling patterns that enable deterministic replay and hitch-free pacing (`LUDIC-M15`). |
| **Itay Keren (2015)** | Practitioner Heuristic | *Scroll Back: The Theory and Practice of Cameras in Side-Scrollers* (GDC 2015) | Camera deadzones, platform snapping, and look-ahead framing (`LUDIC-M13`, `LUDIC-M15`). |
| **Jan Willem Nijman (2013)** | Practitioner Heuristic | *The Art of Screenshake* (Vlambeer talk) | Hitstop, knockback, and impact feedback curves—balanced against motion accessibility (`LUDIC-F07`, `LUDIC-M15`). |
| **Derek Yu (2016)** | Practitioner Heuristic | *Spelunky* (Boss Fight Books) | Critical-path procedural generation paired with playability guarantees (`LUDIC-M15`). |
| **Amit Patel** | Established Craft / Interactive | *Red Blob Games* ([redblobgames.com](https://www.redblobgames.com/)) | Interactive visual derivations of pathfinding, grids, and spatial visibility (`LUDIC-M15`). |
| **Epic Games** | Official Engine Documentation | *Retargeting Bipeds with IK Rig in Unreal Engine* | Practical biped skeleton mapping and contact validation (`LUDIC-M14`, `LUDIC-M15`). |
| **PJ Accetturo (2026)** | Practitioner Synthesis / Individual Opinion | *GAME.md* ([GitHub Gist](https://gist.github.com/theatlas-hub/3b0c9acff4ae13ce65025151faa184ae)) | Research contribution informing Ludic's two-take divergence tests, symptom table, matched comparison rules, and `$0`-default generation cost controls (`LUDIC-M09`, `LUDIC-M13`–`LUDIC-M18`). Limit: 3D/Unreal/fal focus; unverified clip bookmarks treated as inspiration only. |
| **`kevintngo/space-hoops`, `lovisdotio/low-sun`, `gokayfem/shader-skills`, `flowith-ai/OpenShanshui`, `petergpt/cpp-3d-styles` (2026)** | Open-Source Case Studies | Public GitHub repositories indexed in [`LUDIC-M15`](methods/reference-driven-development.md#ai-assisted--open-source-case-studies) | Concrete patterns for script-sliced asset sheets, modular GLSL shaders, near/far geometry separation, and visual-to-code study. Verify playability and frame budgets independently. |
| **Ian Schreiber** | Practitioner / Educational Course | *Game Design Concepts* ([doctor-g.github.io/game-design-concepts](https://doctor-g.github.io/game-design-concepts/)) | Accessible design fundamentals, rules, iteration, and balance taught independently of code or engines (`LUDIC-V00`, `LUDIC-V03`). |
| **Maddy Thorson** | Practitioner Heuristic | *Celeste & Forgiveness* ([maddymakesgames.com](https://maddymakesgames.com/articles/celeste_and_forgiveness/index.html)) | Concrete platforming input forgiveness patterns including coyote time, jump buffering, and corner correction (`LUDIC-V01`, `LUDIC-M15`). Values are game-specific examples, not universal defaults. |
| **Godot Engine Documentation** | Official Engine Documentation | *Physics introduction* (v4.5, [docs.godotengine.org](https://docs.godotengine.org/en/4.5/tutorials/physics/physics_introduction.html)) | Concrete engine reference for physics body types, colliders, and collision layers/masks (`LUDIC-V01`). Always verify against the active project's own engine and version. |
| **Ziwen & Community Discussion (Dec 2026)** | Practitioner Vocabulary Seed / Social Discussion | Game development vocabulary post ([x.com/ziwenxu_](https://x.com/ziwenxu_/status/2132028116604178724)) & 173-comment thread | Seed catalog of 345 rendering, lighting, materials, animation, VFX, feel, audio, world-building, and performance terms plus practitioner warnings against checklist implementation (`LUDIC-V07`). **Epistemic boundary:** individual claims, proprietary/engine-specific methods (`Lumen`, `Nanite`, `Niagara`, `DLSS`), and unverified anecdotes require engine-specific verification and never override player experience (`LUDIC-P08`). |
| **Chase AI (`cth9191/cpp-motion-guide`, 2026)** | Open-Source Reference / Practitioner Workflow (MIT License) | *C++ Motion Guide* ([GitHub](https://github.com/cth9191/cpp-motion-guide)) — `WORKFLOW.md`, `docs/DIRECTING.md`, `BENCHMARK.md` | Demonstrates inexpensive animated greybox previsualization, separating structure/timing blocking from appearance references, shot-level revision, and role-assigned production handoffs (`LUDIC-M19`, `LUDIC-M15`). **Epistemic boundary:** video-production focus rather than interactive gameplay; its published benchmark compared an already-built custom Windows renderer against off-the-shelf Three.js/HyperFrames and Blender EEVEE on one machine without testing an equally customized Three.js starter. Treated as an optional external resource, not a dependency or universal speed claim. |

---

## Contested Claims & Evidence Gaps

- **Typologies vs. Empirical Behavior:** Player taxonomies (Bartle, Octalysis) are useful brainstorming prompts, **not** reliable predictors of individual player retention or design fitness.
- **Flow as a Universal Goal:** Flow assumes smooth challenge-skill matching, which actively harms horror (powerlessness), narrative grief, or deliberate friction games.
- **Telemetry Without Context:** Quantitative retention or drop-off metrics detect *where* players leave, not *why*—always pair telemetry with direct observation (`LUDIC-P11`).
- **AI Playtesting Gap:** Current AI agents can inspect code, run deterministic harnesses, and verify UI state, **not** experience human boredom, delight, or tactile controller fatigue (`LUDIC-P13`).
