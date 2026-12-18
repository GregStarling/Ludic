---
id: LUDIC-V04
title: Vocabulary — Progression, Economy, Levels & Narrative
category: vocabulary
license: CC-BY-4.0
stages: [2, 3, 5, 6, 8, 9]
summary: Decision-oriented concepts for skill/horizontal/vertical growth, economies and inflation, level topology, wayfinding, checkpoints, and interactive narrative.
---

# Progression, Economy, Levels & Narrative (`LUDIC-V04`)

How games sustain interest across minutes and sessions through meaningful growth, navigable spaces, and reactive storytelling (`LUDIC-P05`, `LUDIC-P06`, `LUDIC-P09`, `LUDIC-F03`).

---

### VOC-042: Skill, Horizontal & Vertical Progression
- **Layer:** Rules & Macro Structure
- **Aliases:** skill progression, mastery, skill expression, horizontal progression, vertical progression, XP, leveling, skill tree, talent tree, upgrade, build, loadout, respec, milestone
- **Sounds like:** "I want players to get better at the game, not just make numbers bigger", "I want upgrades that open new playstyles instead of one best build", "I want unlocks without boring grind"
- **Plain-English meaning:** Distinguishing **skill progression** (player mastery), **horizontal progression** (new distinct tools/options that broaden choices), and **vertical progression** (higher stats/power).
- **Player outcome:** Growth stays exciting because new capabilities change *how* you play rather than making earlier challenges meaningless or forcing grind.
- **Fits best:** RPGs, roguelites, action-adventures, metroidvanias, deckbuilders, and strategy campaigns.
- **Avoid / counterproductive when:** Using vertical XP bars or daily unlock drip to mask a weak core ten-second loop (`LUDIC-P03`, `LUDIC-M03` Question 4), or locking respecs permanently so players fear experimenting.
- **Tradeoffs & risks:** Vertical power creep can trivialize early mechanics unless challenge evolves alongside it; horizontal unlocks keep starter tools viable (`VOC-031`) when each serves a real niche.
- **Related & alternatives:** `VOC-031` (Orthogonal Differentiation), `VOC-043` (Meta-Progression & Runs), `VOC-046` (Intrinsic vs. Extrinsic Motivation), `SYM-33`.
- **Applies to:** `dimension: 2d, 3d` | `genres: rpg, roguelite, action, adventure, strategy, deckbuilder` | `feelings: powerful, strategic, clever` | `stages: 5, 6`
- **Epistemic tier:** Practitioner heuristic (`LUDIC-F02` Koster/Cook; `LUDIC-F03` SDT Competence).
- **How to evaluate:** Technical: verify unlocked abilities do not obsolete starter verbs or break earlier encounters. Human: test whether players enjoy the baseline loop even with progression disabled (`LUDIC-P03`).

### VOC-043: Run-Based Play, Meta-Progression & Partial Loss
- **Layer:** Rules & Session Structure
- **Aliases:** run, roguelike, roguelite, permadeath, run reset, persistent unlocks, meta-progression, replayability
- **Sounds like:** "I want players to lose progress when they fail, but not everything", "I want each run to unlock new starting options without making future runs trivially easy"
- **Plain-English meaning:** Structuring play into repeatable bounded **runs** with defined resets, optionally paired with cross-run **meta-progression** (new variety/shortcuts vs. permanent stat boosts).
- **Player outcome:** High stakes during each attempt paired with fresh variety and earned long-term discovery.
- **Fits best:** Roguelikes, roguelites, arcade score-chasers, deckbuilders, and extraction loops.
- **Avoid / counterproductive when:** Linear narrative adventures or cozy games where forced run resets feel punishing, or when stat-based meta-progression forces players to fail 10 unwinnable runs just to grind raw health (`SYM-33`).
- **Tradeoffs & risks:** Variety-focused meta-progression (new tools, routes, starting loadouts) preserves skill mastery better than raw power creep; be explicit about what resets vs. persists.
- **Related & alternatives:** `VOC-042` (Horizontal Progression), `VOC-050` (Checkpoints & Retry Friction), `VOC-035` (PCG).
- **Applies to:** `dimension: 2d, 3d` | `genres: roguelite, deckbuilder, arcade, survival, action` | `feelings: tense, strategic, delighted` | `stages: 3, 5, 6`
- **Epistemic tier:** Practitioner heuristic.
- **How to evaluate:** Technical: verify clean state reset between runs with zero leaked buffs or currencies. Human: observe whether players voluntarily start another run immediately after a loss.

### VOC-044: Resource Economy, Sources (Faucets), Sinks & Inflation
- **Layer:** Systems & Balance
- **Aliases:** currency, resource scarcity, source, faucet, sink, economy inflation, resource oversupply, exchange, conversion, upkeep
- **Sounds like:** "players have so much money that nothing matters", "I want the player to choose between spending now and saving", "prices stop feeling meaningful mid-game"
- **Plain-English meaning:** Balancing where currencies or materials enter play (**sources/faucets**) against where they leave (**sinks**) so scarcity stays consequential across the game's arc.
- **Player outcome:** Spending, saving, trading, and prioritizing remain tense, meaningful choices instead of meaningless counters.
- **Fits best:** Strategy, management, RPGs, roguelites, builders, survival, and deckbuilders.
- **Avoid / counterproductive when:** Adding multiple currencies to a game that doesn't need an economy (creates bookkeeping without choices), or introducing punishing upkeep taxes that feel like chores in a relaxed game.
- **Tradeoffs & risks:** Watch for repeatable conversion loops that print infinite value; test mid- and late-game balances, not just the first five minutes (`SYM-32`).
- **Related & alternatives:** `VOC-033` (Feedback Loops), `VOC-040` (Resource Allocation & Production), `SYM-32`.
- **Applies to:** `dimension: 2d, 3d` | `genres: strategy, management, rpg, roguelite, survival, builder` | `feelings: strategic, tense` | `stages: 5, 6`
- **Epistemic tier:** Established systems craft (game economy modeling).
- **How to evaluate:** Technical: log net currency balance per minute/stage across simulated runs (`ludic sim`) to spot runaway surpluses or deadlocks. Human: check whether players hesitate meaningfully before major purchases.

### VOC-045: Loot Tables, Rarity & Duplicate Protection
- **Layer:** Rules & Rewards
- **Aliases:** drop table, item rarity, deterministic rewards, bad-luck protection, pity timer, reward pool
- **Sounds like:** "the player keeps getting items they don't want", "I want rare discoveries to feel exciting without being required to win"
- **Plain-English meaning:** Controlling how rewards are selected from pools—using **duplicate protection**, curated choices, or deterministic milestones so variation creates excitement rather than repetitive frustration.
- **Player outcome:** Rewards feel surprising and usable without forcing players to gamble repeatedly for essentials.
- **Fits best:** Roguelites, RPGs, deckbuilders, and exploration/collection games.
- **Avoid / counterproductive when:** Gating core progression behind low-probability random drops, or using rare loot to substitute for enjoyable base verbs (`VOC-046`).
- **Tradeoffs & risks:** Offering "choose 1 of 3" (drafting) plus duplicate protection almost always delivers higher player agency than blind single random drops.
- **Related & alternatives:** `VOC-034` (Input Randomness), `VOC-040` (Drafting), `VOC-046` (Intrinsic vs. Extrinsic Motivation).
- **Applies to:** `dimension: 2d, 3d` | `genres: roguelite, rpg, deckbuilder, adventure` | `feelings: delighted, curious, strategic` | `stages: 5, 6`
- **Epistemic tier:** Practitioner heuristic.
- **How to evaluate:** Technical: audit drop distributions across 1,000 draws for unwanted duplicates or unobtainable items. Human: verify ordinary items support fun, winning runs without rare drops.

### VOC-046: Intrinsic vs. Extrinsic Motivation, Grind & Score Design
- **Layer:** Player Psychology & Rules
- **Aliases:** reward loop, grind, pacing gate, time gate, score, high score, leaderboard, unlock condition, closure
- **Sounds like:** "I want a reason to keep playing without endless grinding", "players rush rewards and ignore the actual game", "does my score encourage fun play?"
- **Plain-English meaning:** Distinguishing **intrinsic motivation** (the action, curiosity, mastery, or expression is rewarding on its own) from **extrinsic motivation** (external points, badges, timers, or prizes) and designing scores/milestones to reinforce—never replace—intrinsic joy.
- **Player outcome:** Players feel energized and proud after playing rather than drained by obligation or checklists.
- **Fits best:** Every genre—critical lens for Stage 1–9 design and audits (`LUDIC-F03`, `LUDIC-M03`).
- **Avoid / counterproductive when:** Adding artificial time gates, bloated checklists, or achievement spam to disguise a repetitive loop (`SYM-33`), or adding competitive leaderboards to serene/cozy experiences where comparison harms the mood.
- **Tradeoffs & risks:** Score formulas powerfully steer behavior—if points reward slow safe farming, players will farm tediously even if the game is more fun played boldly.
- **Related & alternatives:** `VOC-042` (Skill Progression), `LUDIC-F03` (SDT), `LUDIC-P03` (Toy Test), `SYM-33`.
- **Applies to:** `dimension: 2d, 3d` | `genres: all` | `feelings: relaxed, delighted, clever, powerful, curious` | `stages: 1, 2, 4, 5, 6, 7`
- **Epistemic tier:** Established research (Ryan, Rigby, & Przybylski 2006, Self-Determination Theory; `LUDIC-F03`).
- **How to evaluate:** Technical: inspect whether score/reward rules align with intended risky/expressive verbs. Human: run the **removal test** (`LUDIC-P03`, `LUDIC-M03`)—strip scores/rewards and observe whether players still enjoy acting.

### VOC-047: Level Topology, Hub-and-Spoke, Shortcuts & Ability Gating
- **Layer:** Level Design & World Structure
- **Aliases:** level layout, critical path, optional content, side objective, soft gate, hard gate, ability gating, backtracking, interconnected level design, loops, open world, biome, arena, encounter space, wave, objective type
- **Sounds like:** "I want areas visible now that can't be reached until later", "I want routes that loop back to the start", "I want one main hub leading to different areas", "should I make an open world?"
- **Plain-English meaning:** Organizing how spaces connect—linear, branching, **hub-and-spoke**, or **interconnected loops** with earned **shortcuts** and understandable **soft/hard gates**—so navigation itself creates pacing, curiosity, and mastery.
- **Player outcome:** Returning to earlier spaces feels rewarding (new abilities transform old rooms) and unlocking a shortcut delivers relief and spatial pride.
- **Fits best:** Action-adventures, metroidvanias, platformers, RPGs, exploration, and stealth levels.
- **Avoid / counterproductive when:** Building a sprawling empty open world when 3 tight interconnected rooms would deliver 10x better pacing, or forcing tedious empty **backtracking** where nothing changed along the return route.
- **Tradeoffs & risks:** Foreshadow locked paths cleanly (`VOC-048`) so players recognize *why* they cannot pass yet and feel excited to return; match arena sightlines and cover to your core verbs.
- **Related & alternatives:** `VOC-048` (Landmarks & Signposting), `VOC-008` (Traversal Verbs), `VOC-049` (Environmental Storytelling).
- **Applies to:** `dimension: 2d, 3d` | `genres: adventure, platformer, rpg, stealth, action, puzzle` | `feelings: curious, clever, powerful` | `stages: 3, 5, 6, 8`
- **Epistemic tier:** Practitioner heuristic (`LUDIC-F05`, `LUDIC-P06`).
- **How to evaluate:** Technical: map reachability graph for soft-locks and dead-ends (`ludic play-bots`). Human: observe whether players build an accurate mental map and feel excited—not annoyed—when revisiting spaces.

### VOC-048: Landmarks, Signposting, Wayfinding & Leading Lines
- **Layer:** Level Design & Presentation
- **Aliases:** weenie, sightline, wayfinding, leading lines, value hierarchy, environmental cue, point of interest (POI), breadcrumbs
- **Sounds like:** "I want players to know where to go without a giant arrow", "players keep missing the exit", "I want people to wander curiously without getting hopelessly lost"
- **Plain-English meaning:** Guiding player attention naturally through distinctive silhouettes (**landmarks**), geometry flow (**leading lines**), lighting/value contrast, and visible **points of interest**.
- **Player outcome:** Players feel observant and self-directed—discovering routes naturally instead of staring at a minimap or wandering aimlessly.
- **Fits best:** Exploration, adventure, platformers, stealth, puzzles, RPGs, and 3D worlds.
- **Avoid / counterproductive when:** Cluttering decision points with competing decorative lights or relying on heavy paint/arrows before checking basic arrival framing and contrast (`SYM-16`).
- **Tradeoffs & risks:** Graybox landmarks and arrival sightlines early (`LUDIC-M14`); add optional minimaps or navigation assists (`VOC-066`) only if real playtesters still struggle after layout fixes.
- **Related & alternatives:** `VOC-047` (Level Topology), `VOC-049` (Environmental Storytelling), `VOC-063` (Visual Hierarchy), `SYM-16`.
- **Applies to:** `dimension: 2d, 3d` | `genres: adventure, platformer, rpg, stealth, puzzle, cozy, sandbox` | `feelings: curious, relaxed, clever` | `stages: 4, 5, 8`
- **Epistemic tier:** Practitioner heuristic (`LUDIC-M13` `SYM-16`, `SYM-18`).
- **How to evaluate:** Technical: inspect grayscale 160 px thumbnail of arrival views (`ludic compare`). Human: run a silent exploration test (`LUDIC-P11`)—log wrong turns, hesitations, and unprompted discoveries.

### VOC-049: Environmental Storytelling, Secrets & Exploration Rewards
- **Layer:** Level Design & Narrative
- **Aliases:** environmental clue, diegetic storytelling, optional discovery, hidden content, exploration reward, safe zone
- **Sounds like:** "I want a story the player discovers in the world without cutscenes", "I want to reward curious players who look off the main path"
- **Plain-English meaning:** Communicating history, character, or clues through spatial arrangements, props, and world state—rewarding curiosity with secrets, shortcuts, lore, or new vistas.
- **Player outcome:** The world feels inhabited and meaningful, and wandering off the critical path feels earned.
- **Fits best:** Adventure, exploration, RPGs, puzzle-adventures, cozy games, and atmospheric platformers.
- **Avoid / counterproductive when:** Hiding *mandatory* puzzle clues inside tiny decorative clutter that looks identical to background art, or dumping text logs everywhere instead of showing through space.
- **Tradeoffs & risks:** Separate optional atmospheric storytelling from required gameplay signifiers (`VOC-063`); ensure secrets have subtle fair clues rather than pixel-hunting walls randomly.
- **Related & alternatives:** `VOC-048` (Landmarks), `VOC-051` (Interactive Narrative), `SYM-17`.
- **Applies to:** `dimension: 2d, 3d` | `genres: adventure, rpg, puzzle, cozy, platformer, stealth` | `feelings: curious, delighted, connected` | `stages: 5, 6, 8`
- **Epistemic tier:** Practitioner heuristic.
- **How to evaluate:** Technical: verify optional secrets don't break critical-path progression or collision. Human: ask players after playtesting what they noticed about the world without prompting them.

### VOC-050: Checkpoints, Respawn, Retry Friction & Fail Forward
- **Layer:** Rules & Pacing
- **Aliases:** checkpointing, respawn point, recovery, death-to-play latency, fail forward, safe zone, save state
- **Sounds like:** "players quit after failing", "retrying takes too long", "what if failing changed the situation instead of restarting?"
- **Plain-English meaning:** Controlling how quickly and where play resumes after a setback (**retry friction**), or letting setbacks reshape the story/situation without a hard restart (**fail forward**).
- **Player outcome:** Players stay in a bold, learning mindset (`LUDIC-P05`) rather than dreading tedious menus or empty hallways.
- **Fits best:** Platformers, action, stealth, puzzles, RPGs, and narrative games (fail forward).
- **Avoid / counterproductive when:** Instant zero-cost retries weaken deliberate survival/horror tension (`LUDIC-P07`)—tune stakes intentionally to the target feeling—or when checkpoints accidentally save right inside an inescapable trap.
- **Tradeoffs & risks:** Distinguish fast retry from easy difficulty: hard precision platformers stay beloved largely because retrying takes <0.5 seconds (`SYM-21`).
- **Related & alternatives:** `VOC-043` (Run Resets), `VOC-038` (Undo), `LUDIC-P05`, `SYM-21`.
- **Applies to:** `dimension: 2d, 3d` | `genres: platformer, action, stealth, narrative, rpg, puzzle` | `feelings: tense, precise, relaxed` | `stages: 4, 5, 7, 8`
- **Epistemic tier:** Practitioner heuristic (`LUDIC-P05`, `LUDIC-M13` `SYM-21`).
- **How to evaluate:** Technical: measure `retry_time` (`ludic feel`) and verify checkpoint state resets hazards/timers cleanly (`ludic verify-play`). Human: count voluntary retries after failure in silent playtests.

### VOC-051: Interactive Narrative, State Flags, Convergence & Reactive Relationships
- **Layer:** Narrative & Systems
- **Aliases:** linear narrative, branching narrative, dialogue tree, state flag, conditional dialogue, reactive dialogue, relationship system, reputation system, moral choice, delayed consequences, emergent narrative, exposition, narrative agency, foldback, closure, ending
- **Sounds like:** "I want conversations to remember what the player promised", "I want choices to matter without writing 100 completely separate games", "choices feel hollow and cosmetic"
- **Plain-English meaning:** Tracking meaningful player choices with **state flags** or **relationship states** that alter future dialogue, access, or outcomes—using **convergence (foldback)** to keep scope sustainable while honoring consequences.
- **Player outcome:** Characters feel responsive and alive, and narrative decisions carry genuine emotional weight.
- **Fits best:** Narrative games, RPGs, interactive fiction, adventure, and character-driven strategy/sims.
- **Avoid / counterproductive when:** Exponentially branching plots that explode writing scope by scene 3, binary "saint vs. cartoon villain" moral choices, or misleading dialogue labels that make the character say something opposite to what the player intended (`SYM-34`).
- **Tradeoffs & risks:** Test one small 2-scene state table (e.g., accept/decline/keep/break a promise) before building a massive dialogue framework; deliver exposition when needed rather than in opening walls of text.
- **Related & alternatives:** `VOC-049` (Environmental Storytelling), `VOC-050` (Fail Forward), `SYM-34`.
- **Applies to:** `dimension: 2d, 3d` | `genres: narrative, rpg, adventure, simulation, cozy` | `feelings: connected, curious, tense, clever` | `stages: 2, 3, 5, 6, 8`
- **Epistemic tier:** Practitioner heuristic (interactive narrative craft; foldback/state-driven narrative design).
- **How to evaluate:** Technical: exercise every flag branch plus save/reload persistence (optionally track canonical facts, character knowledge boundaries, and voice examples in `starter/templates/narrative-state-ledger.md` for narrative-driven projects). Human: ask players whether choices matched their intent and whether later reactions made them care (`SYM-34`).
