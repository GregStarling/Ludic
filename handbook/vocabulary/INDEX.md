---
id: LUDIC-V00
title: Game Design & Craft Vocabulary Guide
category: vocabulary
license: CC-BY-4.0
stages: [1, 2, 3, 4, 5, 6, 7, 8, 9]
summary: Accessible, decision-oriented vocabulary atlas helping novices and AI agents translate plain-English intent into craft concepts, discover possibilities, and avoid feature-count traps.
---

# Game Design & Craft Vocabulary Guide (`LUDIC-V00`)

> **You do not need to know the textbook name of a mechanic to design a great game.**

Start with what a player does, perceives, or feels in the next ten seconds (`LUDIC-P02`). Use this vocabulary atlas—or run `ludic vocab "<plain-English description>"`—to find the right words, weigh tradeoffs, discover adjacent possibilities you did not know to ask about, and check when a technique would actually **hurt** your game.

**A menu of possibilities, never a checklist:** Many of the best games deliberately omit 90% of the concepts listed here. Absent does not mean deficient (`LUDIC-M04`). Quality comes from coherent decisions and player experience, never from mechanic or shader counts (`LUDIC-P08`).

---

## 1. Four Layers of Game Vocabulary

Keep what the player **experiences** separate from the technical method used to build it (`LUDIC-F01`, `LUDIC-P08`):

| Layer | What it describes | Examples |
| :--- | :--- | :--- |
| **1. Player Actions (Verbs)** | What the player does moment to moment | Jump, rotate, push, drag, aim, trade, persuade, hide |
| **2. Rules & Decisions** | Constraints, tradeoffs, and state changes that make actions matter | Limited stamina, action points, resource scarcity, adjacency, risk/reward |
| **3. Presentation & Feedback** | Cues communicating affordances, anticipation, and consequences | Telegraph, hit stop, audio cue, silhouette contrast, camera framing |
| **4. Technical Implementation** | Engineering or rendering methods that realize the above | Input buffer, finite state machine, raycast, navmesh, baked lightmaps, LOD |

A creator can specify Layers 1–3 completely without locking Layer 4. Ask your AI agent to inspect existing engine capabilities first and propose the simplest implementation that satisfies the player-facing behavior.

---

## 2. Activity vs. Decision

Moving a slider, tapping a tile, or walking down a hall is an **activity**. When the player chooses among options with distinct consequences, it also becomes a **decision**:

- **Activity:** Drag a cloud over a dry plant to water it.
- **Decision:** Water one of three plants when cloud water is limited and overwatering harms saturated leaves.
- **Strategy:** Plan watering across changing weather or seasons.
- **Mastery:** Read plant signals early and allocate limited rain with calm precision.

Not every game needs strategic pressure. Toys (`LUDIC-P03`), cozy sandboxes, and expressive spaces can succeed through tactile pleasure, curiosity, or atmosphere alone. Ask whether a new rule serves your intended feeling (`LUDIC-P07`).

---

## 3. Outcomes Before Techniques

Every named technique is a **hypothesis**, not a guarantee. State the intended player experience before naming an implementation:

| Less useful request | Stronger outcome-first request |
| :--- | :--- |
| "Add coyote time, motion matching, and particles." | "Players miss ledge jumps when they press a moment too late. Investigate why misses happen and test making edge timing fair without lowering the platforming challenge." |
| "Make combat better." | "I want players to read an attack coming, choose between blocking or evading, and feel rewarded for timing." |
| "Add a complex crafting system." | "I want two or three meaningful tradeoffs when spending scarce materials. Propose the smallest rule set that creates those choices." |
| "Add global illumination and ray tracing." | "Interiors look flat and objects look detached from the floor on our target hardware. Compare the cheapest lighting or grounding fix first." |

---

## 4. Choose the Feeling First (Possibility Map)

Genres are rough shorthand; target feelings point much more directly to candidate mechanics (`LUDIC-P07`). Use `ludic vocab --feeling <word>` to explore tailored options:

| Intended feeling | Questions that uncover possibilities | Candidate concepts to explore |
| :--- | :--- | :--- |
| **Powerful** | How visibly does the player alter the world? Are impacts legible? | `VOC-017` (Hit Stop & Impact), `VOC-023` (Knockback/Stagger), `VOC-025` (Charge Attack), `VOC-061` (Juice) |
| **Precise / Skillful** | Does input translate cleanly into action? Can skill keep growing? | `VOC-001` (Coyote Time), `VOC-002` (Input Buffering), `VOC-021` (Parry), `VOC-030` (Rhythm Calibration), `VOC-042` (Skill Progression) |
| **Relaxed / Cozy** | Can the player set their own pace? Are mistakes low-cost or reversible? | `VOC-038` (Undo/Rewind), `VOC-041` (Sandbox/Creative Tools), `VOC-046` (Intrinsic Motivation), `VOC-066` (Assist Modes) |
| **Clever** | Can the player discover a surprising rule relationship? | `VOC-036` (Insight & Spatial Puzzles), `VOC-035` (Emergence & Systemic Design), `VOC-037` (Cascades & Connectivity) |
| **Curious** | What invites investigation without an intrusive arrow? | `VOC-048` (Landmarks & Signposting), `VOC-049` (Environmental Storytelling), `VOC-047` (Shortcuts & Interconnected Topology) |
| **Tense** | What clear risk can the player perceive, weigh, and manage? | `VOC-033` (Push-Your-Luck & Risk Readability), `VOC-019` (Telegraphs), `VOC-040` (Survival & Extraction), `VOC-052` (Perception & Suspicion) |
| **Strategic** | Do different plans win in different situations? | `VOC-031` (Orthogonal Differentiation), `VOC-034` (Input vs. Output Randomness), `VOC-039` (Action Economy & Positioning), `VOC-044` (Resource Sinks) |
| **Creative** | What can players build, arrange, or express with simple rules? | `VOC-041` (Sandbox & Construction), `VOC-037` (Snap Placement & Adjacency), `VOC-038` (Undo/Rewind) |
| **Connected** | How do players read, help, or shape relationships with others? | `VOC-057` (Cooperative & Asymmetric Roles), `VOC-051` (Reactive Dialogue & Relationships), `VOC-050` (State Flags & Consequences) |
| **Delighted** | What surprise reveals a new possibility rather than just a bigger number? | `VOC-035` (Emergence), `VOC-037` (Chain Reactions), `VOC-062` (Squash, Stretch & Secondary Motion), `LUDIC-P10` |

---

## 5. Recipe Menu: Invent Mechanics From Three Verbs

Before adding a feature list, combine **one small verb set**, **one object set**, and **one constraint** (`LUDIC-P04`):

| Verbs | Objects | Constraint that turns activity into decision |
| :--- | :--- | :--- |
| Move, jump, dash, grapple | Platforms, walls, hazards | Limited air charges, momentum conservation, fragile surfaces |
| Grab, push, pull, throw | Crates, switches, tools, creatures | Weight, reach, friction, attachment points |
| Aim, strike, guard, dodge | Opponents, shields, weak points | Startup/recovery commitment, timing window, stamina |
| Rotate, slide, connect, split | Tiles, pipes, circuits, mirrors | Adjacency, directionality, move budget |
| Draft, play, merge, cycle | Cards, runes, tokens | Hand size, draw-pile probability, synergy cost |
| Place, route, balance, upgrade | Machines, roads, crops, rooms | Bottlenecks, upkeep, space, seasonal supply |
| Listen, hide, distract, evade | Patrols, shadows, noise sources | Line of sight, rising suspicion, movement speed vs. noise |
| Observe, ask, promise, reveal | NPCs, clues, factions | Memory flags, competing loyalties, delayed consequences |

*Example:* Keep three verbs—**push, rotate, connect**—and test one constraint at a time (e.g., locked rotation after connecting, or signal propagation cost). Each constraint yields a different game without adding new buttons.

---

## 6. Common Genre Shorthand (What Labels Leave Unspecified)

Genre names help start a conversation, but they never define playable rules. Always unpack the hidden choices:

| Shorthand | What it suggests | What still must be specified |
| :--- | :--- | :--- |
| **Platformer** | Navigating space via jumps/traversal | Jump arc, air control, forgiveness, camera framing, failure cost |
| **Puzzle** | Reasoning over rules and constraints | Manipulation verbs, solution multiplicity, undo, hint pacing |
| **Action / Action-Adventure** | Real-time movement, encounters, exploration | Moment-to-moment verbs, telegraphing, healing/recovery, gating |
| **RPG / Action RPG / Tactical RPG** | Character/party roles, choices, advancement | Real-time vs. turn-based timing, horizontal vs. vertical growth, build tradeoffs |
| **Strategy / Tactics / 4X / RTS** | Planning with limited units, positions, or resources | Turn structure, information visibility, action economy, victory pacing |
| **Tower Defense / Auto-Battler** | Preparing placements or teams for automated waves/bouts | Positioning rules, economy scaling, counterplay, synergy readability |
| **Deckbuilder / Roguelike / Roguelite** | Run-based play with drafting, resets, or variation | What resets vs. persists, input randomness, build diversity, run length |
| **Survival / Extraction** | Gathering under scarcity with stakes on loss | Which needs create choices vs. chores, retreat trigger, loss severity |
| **Management / Simulation / Builder** | Operating interdependent flows or constructing spaces | Core bottleneck, feedback clarity, abstraction level, automation unlocks |
| **Racing / Rhythm / Stealth** | Handling, beat synchronization, or detection avoidance | Arcade vs. sim feel, latency calibration, perception/alert clarity |
| **Cozy / Sandbox / Interactive Narrative** | Low-pressure play, self-directed tools, or reactive story | Emotional pacing, reversibility, state consequences, non-goals |

---

## 7. Browse the Vocabulary Domains

Read only the module(s) relevant to your game, or query across all modules via `ludic vocab` / MCP `ludic_vocab`:

| ID | Domain Module | Focus |
| :--- | :--- | :--- |
| `LUDIC-V01` | [Controls, Movement & Camera](controls-movement-camera.md) | Input forgiveness, locomotion feel, traversal, camera framing, physics & vehicle handling, stomp & pogo, gravity, mounts, portals, transformation |
| `LUDIC-V02` | [Actions, Combat & Timing](actions-combat-timing.md) | Attack phases, telegraphs, hitboxes, parries, i-frames, cooldowns, encounter patterns, rhythm, disarm, grab & throw, bullet time, auto-attack, possession |
| `LUDIC-V03` | [Decisions, Puzzles & Systems](decisions-puzzles-systems.md) | Orthogonal differentiation, feedback loops, randomness, PCG, emergence, puzzles, tactics, deckbuilding, logistics, crafting, lockpicking & hacking, fishing |
| `LUDIC-V04` | [Progression, Economy, Levels & Narrative](progression-economy-levels.md) | Skill/horizontal/vertical growth, sinks/inflation, topology, signposting, checkpoints, branching narrative, farming, taming & creature collection |
| `LUDIC-V05` | [AI, Multiplayer & Engineering Craft](ai-multiplayer-engineering.md) | Perception/suspicion, FSM/BT/Utility/GOAP, pathfinding, co-op, netcode, fixed timesteps, serialization, test harnesses, infighting & charm, disguise, stealing |
| `LUDIC-V06` | [Feel, Readability, Audio & Accessibility](feel-readability-accessibility.md) | Juice, hit stop, motion principles, affordances, HUD/diegetic UI, onboarding, assist modes, spatial & adaptive audio |
| `LUDIC-V07` | [Visual Craft, Rendering & Performance](visual-rendering-performance.md) | Problem-oriented clusters covering lighting, GI, shadows/AO, reflections, PBR materials, LOD/culling, atmosphere, water, foliage, camera/AA, animation/VFX, and frame budgets |

**Spell entries.** Newer entries (`VOC-082` onward) add five sections for a creator who knows what they want but not the craft words: *Decisions to make* (the questions to settle first), *Settings to tune*, *Versions to try*, *Common mistakes*, and *Seen in* (shipped games that use it; the less familiar claims were checked against reviews and guides, while the best-known examples were not). `ludic vocab` prints them, and `ludic prompt` turns the decisions into questions the agent asks before building.

**Troubleshooting something that already feels broken?** Use the [Diagnostic Field Guide](../methods/diagnostic-field-guide.md) (`LUDIC-M13`) or run `ludic diagnose "<symptom>"`.

---

## 8. Epistemic Standards & Source Notes

Consistent with [`LUDIC-H02`](../SOURCES.md), every entry states its epistemic footing—distinguishing **established craft/research**, **practitioner heuristics**, and **engine-specific or experimental techniques**. Tuning numbers (e.g., 80–120 ms windows) are starting hypotheses for local experiments (`LUDIC-M01`), never universal prescriptions. Check actual engine/platform support before committing to any technical method.
