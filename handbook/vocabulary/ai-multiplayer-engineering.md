---
id: LUDIC-V05
title: Vocabulary — AI, Multiplayer & Engineering Craft
category: vocabulary
license: CC-BY-4.0
stages: [3, 4, 5, 6, 8, 9]
summary: Decision-oriented concepts for NPC perception and behavior architectures, navigation/crowds, cooperative/competitive multiplayer, networking, and deterministic engineering practices.
---

# AI, Multiplayer & Engineering Craft (`LUDIC-V05`)

How non-player agents behave legibly, when multiplayer adds real value, and which technical foundations make mechanics reliable and testable (`LUDIC-M06`, `LUDIC-M09`, `LUDIC-M15`).

---

### VOC-052: NPC Perception, Suspicion, Investigation & Stealth Rules
- **Layer:** Rules & AI
- **Aliases:** sensory system, line of sight, field of vision, detection radius, noise propagation, alert state, suspicion meter, search state, last known position, patrol, waypoint, chase, pursue, retreat, stealth, concealment, environmental hiding
- **Sounds like:** "I want enemies to notice players only when they see or hear them", "I want a guard to get suspicious, check where the sound came from, then go back to patrol", "enemies feel omniscient and cheat"
- **Plain-English meaning:** Giving NPCs explicit, readable limits on what they perceive (sight cones, hearing radii, concealment rules) and intermediate states (**suspicion → investigate last known position → search → reset**) instead of instant telepathic detection.
- **Player outcome:** Stealth and evasion feel fair, tense, and clever because players can read, outsmart, and recover from enemy attention.
- **Fits best:** Stealth games, action-adventures, immersive sims, survival, and tactical encounters.
- **Avoid / counterproductive when:** Arcade shooters where enemies should engage immediately on sight without slow suspicion gauges, or when concealment rules (tall grass, shadows) aren't clearly signaled to the player (`SYM-35`).
- **Tradeoffs & risks:** Show state transitions visibly and audibly (posture, head turn, distinct alert sound) so players understand *why* a guard switched state without reading a diagram.
- **Related & alternatives:** `VOC-053` (FSM / BT / Utility / GOAP), `VOC-054` (Pathfinding & Steering), `SYM-35`.
- **Applies to:** `dimension: 2d, 3d` | `genres: stealth, action, adventure, survival, tactics` | `feelings: tense, clever, strategic` | `stages: 3, 4, 5, 6`
- **Epistemic tier:** Established craft.
- **How to evaluate:** Technical: test irrelevant cues, sight occlusion, interrupted investigation, timeout, and return to patrol (`ludic verify-play`). Human: verify players read suspicion shifts without tutorials.

### VOC-053: NPC Decision Architectures (Scripted, FSM, Behavior Tree, Utility AI, GOAP)
- **Layer:** Technical Implementation
- **Aliases:** NPC, scripted behavior, finite state machine (FSM), behavior tree (BT), utility AI, goal-oriented action planning (GOAP), state transition
- **Sounds like:** "I want an NPC to choose between several things to do", "should I use a state machine, behavior tree, or GOAP?"
- **Plain-English meaning:** Selecting the **simplest** control model that produces readable behavior: **scripted patterns** (fixed choreography), **FSM** (discrete states + transitions), **behavior tree** (hierarchical prioritized tasks), **utility AI** (scoring competing needs), or **GOAP** (multi-step precondition planning).
- **Player outcome:** Readable, believable opponents and companions whose actions make sense to the player.
- **Fits best:** Start with scripted or a small FSM in Stages 3–5; graduate to Behavior Trees or Utility AI only when state transitions explode or competing needs truly matter.
- **Avoid / counterproductive when:** Building GOAP or deep behavior trees for a 3-state patrol/chase/attack enemy—players judge *observed readability*, not architectural sophistication (`SYM-35`).
- **Tradeoffs & risks:** Complex planners are harder to debug and often look *less* readable to players unless every chosen intent is clearly telegraphed.
- **Related & alternatives:** `VOC-052` (Perception & Suspicion), `VOC-055` (Tactical Roles & Coordination), `VOC-056` (Schedules & Ecosystems).
- **Applies to:** `dimension: 2d, 3d` | `genres: action, stealth, rpg, strategy, simulation, adventure` | `feelings: tense, clever, strategic, curious` | `stages: 4, 5, 6, 8`
- **Epistemic tier:** Established craft (Robert Nystrom, *Game Programming Patterns*; game AI craft; note: complex AI architectures are optional tools, never defaults).
- **How to evaluate:** Technical: verify no contradictory/stuck states (e.g., dead while patrolling) and inspect state transitions via debug labels (`VOC-060`). Human: check whether players feel opponents act purposefully and fairly.

### VOC-054: Pathfinding, Navmesh & Local Avoidance (Steering / Flocking)
- **Layer:** Technical Implementation
- **Aliases:** navigation mesh (navmesh), A*, waypoint navigation, steering behavior, local avoidance, separation, flocking, crowd steering, RVO (reciprocal velocity obstacles)
- **Sounds like:** "I want characters to walk around obstacles", "a group of NPCs gets stuck in a clump or doorway", "enemies walk into walls"
- **Plain-English meaning:** Splitting navigation into two distinct layers: finding a global traversable route (**pathfinding / navmesh**) and adjusting short-range motion around moving neighbors and tight gaps (**steering / local avoidance / separation**).
- **Player outcome:** Characters and crowds move smoothly around rooms and teammates without wedging in doorways or stacking on one pixel.
- **Fits best:** Real-time strategy, action, stealth, RPGs, city/colony simulations, and 3D adventures.
- **Avoid / counterproductive when:** Simple 2D grid games where basic BFS/A* on tiles is cleaner and exact, or building custom RVO crowd solvers before verifying whether a simple separation force solves clumping.
- **Tradeoffs & risks:** Dynamic obstacles (doors, crates) require navmesh carving/updates or local steering; always visualize navmesh bounds and agent radii during debugging (`VOC-060`).
- **Related & alternatives:** `VOC-052` (Perception), `VOC-053` (NPC Architectures), `LUDIC-M15` (Red Blob Games), `SYM-35`.
- **Applies to:** `dimension: 2d, 3d` | `genres: strategy, action, rpg, stealth, simulation, adventure` | `feelings: strategic, tense, relaxed` | `stages: 4, 5, 8`
- **Epistemic tier:** Established craft (Amit Patel, *Red Blob Games*; Reynolds steering; RVO crowd literature).
- **How to evaluate:** Technical: stress-test bottlenecks (doorways, corners, 10 agents converging) with debug paths drawn (`ludic verify-play`). Human: confirm NPCs never block the player unfairly or jitter in place.

### VOC-055: Tactical Roles, Coordination, Spawning & Encounter Directors
- **Layer:** Rules & Encounter Design
- **Aliases:** cooperative AI, enemy coordination, flanking AI, spawn, respawn, despawn, encounter director, AI director, adaptive pacing
- **Sounds like:** "I want enemies to flank or support each other without cheating", "I want waves or encounters to pace tension dynamically"
- **Plain-English meaning:** Assigning foes complementary **tactical roles** (e.g., pressure vs. area denial), bounding shared information so **coordination** feels fair, and optionally using an **encounter director** to vary pacing based on game state.
- **Player outcome:** Multi-enemy encounters create fresh spatial puzzles and natural breathing room (`LUDIC-P06`) instead of chaotic dogpiles.
- **Fits best:** Action combat, shooters, survival/co-op horde games, and tactics.
- **Avoid / counterproductive when:** Omniscient squad telepathy lets enemies attack from off-screen simultaneously with zero audio/visual cue, or building a complex AI director before authored test encounters prove fun.
- **Tradeoffs & risks:** Simple "attack-token" limits (only 1–2 foes swing at once while others circle and bark) often feel far fairer and smarter than uncoordinated simultaneous rushes.
- **Related & alternatives:** `VOC-029` (Enemy Archetypes), `VOC-031` (Orthogonal Differentiation), `LUDIC-P06` (Emotional Rhythm).
- **Applies to:** `dimension: 2d, 3d` | `genres: action, shooter, tactics, survival, adventure` | `feelings: tense, strategic, powerful` | `stages: 5, 6, 8`
- **Epistemic tier:** Practitioner heuristic.
- **How to evaluate:** Technical: log simultaneous attack overlaps and spawn distances from the player camera. Human: check whether multi-foe fights feel tense and readable rather than chaotic.

### VOC-056: Schedules, Routines & Ecosystem Simulations
- **Layer:** Systems & World Simulation
- **Aliases:** time-of-day routine, NPC schedule, needs-driven agents, ecosystem simulation, ambient agency, emergent behavior
- **Sounds like:** "I want a village where residents follow daily routines", "I want animals to seek food, flee danger, or interact with each other", "the world feels dead"
- **Plain-English meaning:** Giving world agents simple, legible goals (origin, destination, obstacle, or 2–3 competing needs) so environments feel alive and reactive to player actions.
- **Player outcome:** Worlds invite observation, curiosity, and emergent play without requiring endless scripted cutscenes.
- **Fits best:** Simulation, cozy/life sims, RPGs, survival, sandbox, and immersive exploration games.
- **Avoid / counterproductive when:** Simulating off-screen details the player can never perceive or influence, tanking CPU frame budgets (`SYM-28`) while visible spaces stay static (`SYM-17`).
- **Tradeoffs & risks:** Abstract distant schedules coarsely and simulate richly only within player observation or gameplay relevance.
- **Related & alternatives:** `VOC-040` (Needs & Seasonality), `VOC-035` (Emergence), `SYM-17`.
- **Applies to:** `dimension: 2d, 3d` | `genres: simulation, cozy, rpg, survival, sandbox, adventure` | `feelings: curious, relaxed, delighted` | `stages: 5, 6, 8`
- **Epistemic tier:** Practitioner heuristic (`SYM-17`).
- **How to evaluate:** Technical: profile simulation tick cost (`ludic perf-check`) and verify routines don't deadlock on blocked paths. Human: watch whether players notice and use agent routines during play.

### VOC-057: Cooperative, Competitive, Asymmetric & Asynchronous Multiplayer
- **Layer:** Rules & Social Design
- **Aliases:** single-player, co-op, cooperative play, competitive play, symmetric roles, asymmetric roles, shared objective, individual objective, local multiplayer, shared screen, asynchronous multiplayer, matchmaking, lobby, communication tools
- **Sounds like:** "I want two friends to cooperate instead of doing separate chores", "I want players to take turns without being online together", "should my game have multiplayer?"
- **Plain-English meaning:** Designing shared rules where participants meaningfully affect each other—via complementary **asymmetric roles**, shared constraints, fair **competitive** tradeoffs, or persistent turn-based **asynchronous** play.
- **Player outcome:** Genuine social communication, teamwork, or rivalry that could not exist in single-player.
- **Fits best:** Games whose core fantasy is social—co-op puzzles/action, party games, competitive tactics/board games, and shared-screen play.
- **Avoid / counterproductive when:** Bolting online multiplayer onto a single-player game whose core loop hasn't even proven fun yet (`LUDIC-P03`)—many great games are strictly single-player, and local two-input prototypes test co-op value at 1% of the cost of networking.
- **Tradeoffs & risks:** Test whether two people *voluntarily talk and coordinate* in a tiny local prototype before touching lobbies, matchmaking, or servers; provide nonverbal pings/safety controls if online.
- **Related & alternatives:** `VOC-058` (Multiplayer Networking), `VOC-039` (Turn Structure), `VOC-031` (Asymmetric Roles).
- **Applies to:** `dimension: 2d, 3d` | `genres: party, strategy, tactics, action, puzzle, racing, board-game` | `feelings: connected, tense, strategic, delighted` | `stages: 1, 3, 4, 5, 8`
- **Epistemic tier:** Practitioner heuristic.
- **How to evaluate:** Technical: verify input separation, role swaps, and turn persistence cleanly. Human: observe two real players—do both have meaningful decisions and talk to each other, or does one sit idle?

### VOC-058: Multiplayer Networking (Authority, Prediction, Interpolation & Lag Compensation)
- **Layer:** Technical Implementation
- **Aliases:** network latency, jitter, server authority, client-side prediction, snapshot interpolation, reconciliation, lag compensation, interest management, delta compression, rubber-banding (network)
- **Sounds like:** "online player movement looks jumpy or teleports", "remote hits feel delayed", "how do online action games feel responsive despite ping?"
- **Plain-English meaning:** Handling variable network delay (**latency/jitter**) by designating authoritative truth (**server authority**), predicting local movement immediately (**client-side prediction** + **reconciliation**), smoothing remote players between updates (**snapshot interpolation**), and fairly resolving timed interactions (**lag compensation**).
- **Player outcome:** Online play feels smooth, responsive, and reasonably fair under real-world internet connections.
- **Fits best:** Real-time online multiplayer games (Stage 4+ once multiplayer value is proven locally).
- **Avoid / counterproductive when:** Single-player games, local couch co-op, or strictly turn-based asynchronous games (which need simple validated state sync, not real-time prediction/lag compensation).
- **Tradeoffs & risks:** Prediction trades occasional visible snap corrections for local responsiveness; interpolation trades slight visual delay for smoothness. Always test under simulated packet loss and 80–150 ms jitter (`SYM-36`).
- **Related & alternatives:** `VOC-057` (Multiplayer Design), `VOC-059` (Determinism & Fixed Timestep), `SYM-36`.
- **Applies to:** `dimension: 2d, 3d` | `genres: action, shooter, racing, party, strategy` | `feelings: precise, connected, tense` | `stages: 4, 5, 8, 9`
- **Epistemic tier:** Established craft (real-time multiplayer networking architecture; e.g., Valve Source networking & Glenn Fiedler networking craft—verify engine-specific transport/authority libraries).
- **How to evaluate:** Technical: test under artificial latency (100 ms) and 2–5% packet loss, checking state divergence and visual jitter (`SYM-36`). Human: test cross-network sessions for perceived hit fairness.

### VOC-059: Fixed Timestep, Delta Time, Data-Driven Tuning & Persistence
- **Layer:** Technical Implementation
- **Aliases:** game engine, scene, entity, game object, component, event, technical game loop, delta time, physics timestep, parameter, tuning variable, data-driven design, determinism, reproducibility, save state, serialization, persistence, feature flag
- **Sounds like:** "the game jumps differently at 30 fps vs 144 fps", "I want to tweak speeds without rewriting code", "I want the game to remember where I left off"
- **Plain-English meaning:** Decoupling gameplay simulation from variable display refresh rates (**fixed timestep** + interpolation), exposing key numbers externally (**data-driven tuning** like `ludic.tuning.json`), and cleanly serializing explicit **save state**.
- **Player outcome:** Consistent feel across every machine and monitor, rapid feel iteration, and trustworthy saves.
- **Fits best:** Every digital game from Stage 4 onward (`LUDIC-M06`).
- **Avoid / counterproductive when:** Over-engineering a custom ECS or generalized save-migration framework in Stage 4 before a single toy is fun—use your engine's built-in facilities first.
- **Tradeoffs & risks:** Distinguish the technical **game loop** (input → update → render) from the player's **gameplay loop** (`LUDIC-P02`, `LUDIC-P09`); specify explicitly what persists vs. resets on reload.
- **Related & alternatives:** `VOC-060` (Debug Visualization & Test Harnesses), `VOC-014` (Physics Timestep), `LUDIC-M06`, `SYM-06`, `SYM-28`.
- **Applies to:** `dimension: 2d, 3d` | `genres: all` | `feelings: precise, relaxed` | `stages: 4, 5, 8, 9`
- **Epistemic tier:** Established craft (Robert Nystrom, *Game Programming Patterns*; `LUDIC-M15`).
- **How to evaluate:** Technical: test identical inputs at 30 fps and 60+ fps (`ludic feel`, `ludic replay`), plus save/reload round-trip assertions. Human: verify reload restores exact expected progress cleanly.

### VOC-060: Debug Visualization, Test Harnesses, Grayboxing & Acceptance Criteria
- **Layer:** Technical Implementation & Process
- **Aliases:** graybox, blockout, test scene, test harness, debug overlay, telemetry, logging, profiling, acceptance criteria, regression, playtest, game feel tuning
- **Sounds like:** "how do I test one mechanic without playing through the whole game?", "I can't tell why collision failed", "how do I tell an AI when a mechanic is actually done?"
- **Plain-English meaning:** Building tiny isolated **test scenes** with plain **graybox** placeholders, visible **debug overlays** (hitboxes, paths, timers), and explicit observable **acceptance criteria** before investing in full levels or final art.
- **Player outcome:** Faster iteration, fewer silent regressions, and far better feel before production costs mount (`LUDIC-P03`, `LUDIC-P08`).
- **Fits best:** Every game from Stage 4 through Release (`LUDIC-M01`, `LUDIC-M09`, `LUDIC-M14`).
- **Avoid / counterproductive when:** Leaving debug overlays, dev tuning panels, or unconsented telemetry active inside a shipped release build (`ludic release-check`, `LUDIC-M08`, `LUDIC-M12`).
- **Tradeoffs & risks:** Automated harnesses verify *behavior* and catch *regressions* cleanly, yet never replace human playtests (`LUDIC-P13`); keep behavior tests and human evidence distinct.
- **Related & alternatives:** `VOC-059` (Data-Driven Tuning), `LUDIC-M01` (Ludic Lab), `LUDIC-M09` (Playability Proof), `SYM-29`, `SYM-30`.
- **Applies to:** `dimension: 2d, 3d` | `genres: all` | `feelings: precise` | `stages: 4, 5, 6, 7, 8, 9`
- **Epistemic tier:** Established craft (`LUDIC-H01`, `LUDIC-M09`, `LUDIC-M14`).
- **How to evaluate:** Technical: run isolated scenario checks (`ludic verify-play`, `ludic feel`, `ludic compare`, `ludic release-check`). Human: validate enjoyment independently in silent playtests (`LUDIC-P11`).
