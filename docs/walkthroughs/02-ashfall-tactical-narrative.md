# Walkthrough 2: *Ashfall Protocol* (Complex Tactical & Narrative Game)

> **Fictional Project Notice:** *Ashfall Protocol* is a fictional project with **simulated evidence** demonstrating how Ludic handles complex systems, narrative exceptions, human playtest contradictions, stage revisits, and standalone audits.

## Profile
- **Genre / Platform:** Turn-based squad tactics + branching radio narrative / PC
- **Scale:** `full`
- **Core Tension:** Every tactical turn burns finite convoy fuel and strains squad trust; surviving cheaply now risks narrative betrayal later.

## How Ludic Adapts to Complex Tactical + Narrative Games

1. **Adapting "Toy Before Game" (`LUDIC-P03` Exception):**
   - Purely stripping objectives turns a tactical game into clicking empty tiles. Following `LUDIC-P03`'s exception clause, Stage 4 builds **one minimal 5-turn skirmish scenario** with real risk/reward stakes while still deferring campaign maps, base-building menus, and unlock trees.
2. **Interaction Matrix & Orthogonal Units (`LUDIC-P04`, `LUDIC-F05`):**
   - `DESIGN.md` maps Smoke, Signal Flare, Thermal Armor, and Morale across one matrix. When an AI proposal suggests a "+15% Accuracy" rifle upgrade, `ludic-depth` flags it as non-orthogonal stat bloat and replaces it with an **Echo Decoy** that interacts with Flare sightlines and Morale.
3. **Custom Genre Weighting (`LUDIC-M02`):**
   - Uses custom weights balancing `meaningful_decisions` (`25%`), `emotional_pacing` (`15%`), `core_interaction` (`15%`), `clarity` (`15%`), `mastery` (`10%`), `emergent_depth` (`10%`), `failure_quality` (`5%`), `distinctiveness` (`5%`), `game_feel` (`0%` inapplicable), `replayability` (`0%` deferred/inapplicable for single-campaign scope).

## Simulated Stage 7 Contradiction & Stage Revisit

- **AI Design Assessment *(Simulated)*:** Scores `meaningful_decisions: 8.5` and `clarity: 8.0` based on clean rule tables and deterministic combat math.
- **Silent Human Playtest `PT-003` *(Simulated, observer: "Devon", 5 testers)*:** Four of five testers miss that Flare radius reveals hidden ambush triggers and assume enemy hits are unfair RNG (`clarity: 3.5`, `failure_quality: 3.0`). Two quit after Turn 4.
- **Ludic Response:**
  1. `ludic scorecard` detects a **>= 3-point human-vs-AI contradiction** on `clarity` (`8.0` AI vs. `3.5` human) and automatically triggers `override_triggered = true` → **`REVISE_OR_HOLD`**.
  2. The team leaves `S07-C2` and `S07-C4` open. They could cite `PT-003`, but a person has to confirm what happened in it, and what happened is that players did not understand the game. Production stays closed as well, because the player comparison of [the bar for great](../../handbook/methods/great-game-bar.md) (`LUDIC-M10`) has no pass.
  3. Team runs `ludic revisit --stage 3 --reason "Human playtests show threat-line visibility and failure causality fail in Stage 3 Three Cs."`
  4. Root-cause diagnosis (`LUDIC-P12`): not a balance bug—a **camera/UI telegraphing gap**. Adding diegetic sightline previews in Stage 3/5 resolves confusion on the next silent playtest without touching damage tables.

## Contrasting Standalone Audit Scenario (`/ludic audit`) *(Simulated)*
If *Ashfall Protocol* had been built *outside* Ludic and handed to `/ludic audit`:
- `/ludic audit` inspects code, docs, and plays the skirmish build read-only (leaving `save.json` and repo files untouched).
- It maps the polished 3D UI vs. Turn-4 abandonment back to **Stage 5 (Core Loop / Clarity)** rather than Stage 8, recommends **removing** an unused crafting tab (`Excessive`, `P1`), and proposes an experiment before touching campaign content.
