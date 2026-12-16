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

---

## Contested Claims & Evidence Gaps

- **Typologies vs. Empirical Behavior:** Player taxonomies (Bartle, Octalysis) are useful brainstorming prompts, **not** reliable predictors of individual player retention or design fitness.
- **Flow as a Universal Goal:** Flow assumes smooth challenge-skill matching, which actively harms horror (powerlessness), narrative grief, or deliberate friction games.
- **Telemetry Without Context:** Quantitative retention or drop-off metrics detect *where* players leave, not *why*—always pair telemetry with direct observation (`LUDIC-P11`).
- **AI Playtesting Gap:** Current AI agents can inspect code, run deterministic harnesses, and verify UI state, **not** experience human boredom, delight, or tactile controller fatigue (`LUDIC-P13`).
