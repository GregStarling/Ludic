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

### VOC-097: Infighting, Charm & Faction Manipulation
- **Layer:** NPC Behavior & Systems
- **Aliases:** infighting, monster infighting, charm, dominate, factions, faction hostility, aggro redirection
- **Sounds like:** "get two groups of enemies to attack each other", "turn a monster to my side for a while", "lure them into hitting their own allies"
- **Plain-English meaning:** Enemies can be provoked, tricked or magically turned into fighting each other or fighting for the player, so the player wins by setting up a fight rather than only taking part in one.
- **Player outcome:** Feeling cunning: the player watches a plan unfold as enemies tear into each other.
- **Fits best:** Shooters with varied enemies, stealth and immersive sims, open-world games with factions, and tactics games.
- **Avoid / counterproductive when:** Enemies are all one faction with no way to tell them apart, or turning them is so strong that fights stop mattering.
- **Tradeoffs & risks:** Accidental infighting (a stray shot provokes revenge) makes the world feel alive but can be unreliable; a deliberate charm ability is reliable but needs limits. Players need to see who is fighting whom (`VOC-063`).
- **Decisions to make:**
  - *How does it start?* Friendly fire provoking revenge, a charm or dominate ability, noise or bait, or rival factions meeting.
  - *How long does it last?* Until one side dies, on a timer, or permanently.
  - *Who can be turned?* Any enemy, weakened ones, or only lower ranks.
  - *How do you see it?* Colour, icons, or behavior that shows a turned enemy (`VOC-063`).
  - *Can it backfire?* Turned enemies that later betray the player add drama.
- **Settings to tune:** chance and conditions for revenge after friendly fire, how long an enemy holds a grudge, duration of charm effects, and which factions are hostile to which.
- **Versions to try:**
  - *A. Friendly-fire revenge:* an enemy hit by another enemy's attack turns on the attacker.
  - *B. Dominate the weak:* weakened enemies can be turned to fight for the player.
  - *C. Bait between factions:* lure one group into another group's territory and let them fight.
- **Common mistakes:** infighting that is invisible, so players don't notice their plan worked; charm with no limit that ends challenge; turned enemies with broken pathing (`VOC-054`); unclear rules for what starts a fight.
- **Seen in:** *Doom* (monster infighting: monsters hurt by another monster's attack often turn on it), *Middle-earth: Shadow of Mordor* (weakened orcs can be dominated mid-battle and fight for the player).
- **Related & alternatives:** `VOC-053` (NPC Decision Architectures), `VOC-055` (Tactical Roles), `VOC-091` (Possession & Mind Control), `VOC-035` (Systemic Interactions), `VOC-063` (Readability).
- **Applies to:** `dimension: 2d, 3d` | `genres: shooter, action, stealth, strategy, tactics, rpg` | `feelings: clever, strategic, powerful` | `stages: 3, 5, 6`
- **Epistemic tier:** Practitioner heuristic (a pattern across shipped games; see *Seen in*).
- **How to evaluate:** Technical: set up mixed groups in a test scene, provoke them in every way, and confirm grudges, factions and timers resolve without stuck AI. Human: watch whether players try to set enemies against each other without being told it is possible.

### VOC-098: Disguise & Social Stealth
- **Layer:** NPC Behavior & Rules
- **Aliases:** disguise, disguises, costume, uniform, social stealth, blending in, hiding in plain sight, suspicion, trespassing
- **Sounds like:** "dress as a waiter to get into the party", "walk past guards because I look like one of them", "some people can see through my costume"
- **Plain-English meaning:** The player changes how NPCs see them, usually by wearing the right clothes, so access depends on who you appear to be rather than whether you are seen at all.
- **Player outcome:** The thrill of walking through a crowded place in plain sight, and the tension of meeting the one person who might recognize you.
- **Fits best:** Stealth games, heist games, and immersive sims set in populated places.
- **Avoid / counterproductive when:** The world has few NPCs with distinct roles, or disguises make everyone ignore the player completely.
- **Tradeoffs & risks:** Perfect disguises remove tension; unpredictable suspicion feels unfair. The craft is in clear rules for who notices you and visible feedback as suspicion grows (`VOC-052`).
- **Decisions to make:**
  - *How do you get a disguise?* Take it from someone, find it, or buy it.
  - *Who can see through it?* Nobody, people in the same role, or certain watchful characters.
  - *What breaks it?* Suspicious actions, being in the wrong area, staying too close, or being seen changing.
  - *How does suspicion show?* Icons, meters, NPC lines, or body language (`VOC-063`).
- **Settings to tune:** how fast suspicion rises and falls, the distance at which watchful characters notice you, which areas each disguise allows, and how long an alert lasts.
- **Versions to try:**
  - *A. Role access:* each outfit opens the areas that role belongs in.
  - *B. Watchful few:* most people accept the disguise, but people in the same role or bosses' guards look closely.
  - *C. Suspicion meter:* strange behavior while disguised fills a meter that brings guards to check.
- **Common mistakes:** no feedback before being caught; disguises that work everywhere; not marking who can see through them; NPCs who react to the clothes but ignore obviously illegal actions.
- **Seen in:** *Hitman* (2016) (disguises give access; people in the same role and certain watchful characters, called enforcers, can see through them).
- **Related & alternatives:** `VOC-052` (Perception & Stealth Rules), `VOC-091` (Possession), `VOC-087` (Transformation), `VOC-063` (Readability), `VOC-099` (Stealing).
- **Applies to:** `dimension: 3d, 2d` | `genres: stealth, adventure, action, rpg` | `feelings: tense, clever, curious` | `stages: 3, 5, 6`
- **Epistemic tier:** Practitioner heuristic (one canonical game; see *Seen in*).
- **How to evaluate:** Technical: walk every disguise through every area and past every type of watcher, and check suspicion rules and alerts. Human: ask players who they were worried about and why; a clear answer means the rules read.

### VOC-099: Stealing & Pickpocketing
- **Layer:** Player Actions & NPC Behavior
- **Aliases:** stealing, steal, pickpocket, pickpocketing, theft, swipe, filch, thieving
- **Sounds like:** "take things off people without them noticing", "snatch a key from a guard's belt", "lift coins from someone's pocket while they walk"
- **Plain-English meaning:** The player takes items from characters or places that do not want to give them, with a risk of being noticed and consequences if caught.
- **Player outcome:** Risk and reward in small moments; getting away with it feels sly and satisfying.
- **Fits best:** Stealth games, RPGs, open-world games, and mischievous comedy games.
- **Avoid / counterproductive when:** There is nothing worth taking, or consequences are so harsh that players reload after every attempt.
- **Tradeoffs & risks:** Visible odds let players make choices; hidden odds feel random. Consequences such as fines, hostility or bounties make crime meaningful but need a way back.
- **Decisions to make:**
  - *How does stealing work?* Grab from behind, a menu with a success chance, a timing minigame (`VOC-093`), or a command in combat.
  - *What can be taken?* Anything carried, only marked items, or keys and purses.
  - *What raises the risk?* Being seen, item value, the owner's alertness (`VOC-052`).
  - *What happens when caught?* Alarm, fight, fine, bounty, or worse prices in shops (`VOC-044`).
- **Settings to tune:** success chance against item value and player skill, the time it takes, noise and visibility while stealing, and how long a crime is remembered.
- **Versions to try:**
  - *A. Sneak and lift:* approach unseen from behind and take what hangs from a belt.
  - *B. Shown odds:* a menu shows each item's chance of success; failure alerts the owner.
  - *C. Mischief:* steal objects in plain sight and run, with the owner giving chase.
- **Common mistakes:** stealing with no consequences, so everything is free; consequences with no way back; items worth nothing; no feedback on how close you were to being caught.
- **Seen in:** *Thief: The Dark Project* (purses and keys can be lifted from guards' belts), *The Elder Scrolls V: Skyrim* (heavier items are more likely to be noticed, and a failed attempt is reported as a crime with a bounty), *Untitled Goose Game* (the goose steals villagers' belongings).
- **Related & alternatives:** `VOC-052` (Perception & Stealth Rules), `VOC-093` (Skill-Check Minigames), `VOC-098` (Disguise), `VOC-044` (Resource Economy), `VOC-045` (Loot).
- **Applies to:** `dimension: 2d, 3d` | `genres: stealth, rpg, adventure, casual` | `feelings: tense, clever, delighted` | `stages: 3, 5, 6`
- **Epistemic tier:** Practitioner heuristic (a pattern across shipped games; see *Seen in*).
- **How to evaluate:** Technical: steal from every NPC type seen and unseen, and confirm alerts, consequences and their expiry. Human: watch whether players weigh the risk before stealing or steal everything without thought.
