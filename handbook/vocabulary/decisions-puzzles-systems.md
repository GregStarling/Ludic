---
id: LUDIC-V03
title: Vocabulary — Decisions, Puzzles & Systems
category: vocabulary
license: CC-BY-4.0
stages: [3, 4, 5, 6, 8]
summary: Decision-oriented concepts for orthogonal differentiation, feedback loops, risk/reward, randomness, PCG, emergence, puzzles, strategy, deckbuilding, logistics, and creative play.
---

# Decisions, Puzzles & Systems (`LUDIC-V03`)

How compact rules combine into meaningful choices, clever puzzles, strategic diversity, and systemic depth without feature sprawl (`LUDIC-P04`, `LUDIC-F05`).

---

### VOC-031: Orthogonal Differentiation (Situational Utility)
- **Layer:** Rules & Design Strategy
- **Aliases:** orthogonal unit differentiation (OUD), trade space, situational utility, horizontal choice, distinct roles
- **Sounds like:** "I want each weapon or upgrade to be useful in different situations instead of just bigger numbers", "players always pick the biggest generator upgrade", "choices feel like identical stat ladders"
- **Plain-English meaning:** Differentiating tools, units, cards, or upgrades by *what they do* and *when they shine* (reach, mobility, area, reliability, timing) rather than scaling one numeric stat upward.
- **Player outcome:** Every option opens a genuinely different approach, turning equipment or unit selection into real strategy.
- **Fits best:** Strategy, tactics, RPGs, roguelites, deckbuilders, action loadouts, and management games.
- **Avoid / counterproductive when:** A short arcade game intentionally uses simple linear power-ups for rapid escalation, or when "distinct" items actually have such narrow niches that one general option still wins everywhere.
- **Tradeoffs & risks:** Requires testing across contrasting scenarios (stable demand vs. spike demand, open space vs. tight corridors) to verify each option actually wins in its intended niche.
- **Related & alternatives:** `VOC-032` (Dominant Strategy), `VOC-042` (Horizontal Progression), `LUDIC-F05`, `SYM-20`.
- **Applies to:** `dimension: 2d, 3d` | `genres: strategy, tactics, rpg, action, deckbuilder, roguelite, management` | `feelings: strategic, clever` | `stages: 3, 5, 6`
- **Epistemic tier:** Practitioner heuristic (Harvey Smith, *Orthogonal Unit Differentiation*, GDC 2003; `LUDIC-F05`).
- **How to evaluate:** Technical: simulate contrasting scenarios (`ludic sim`) and verify no single option dominates >70% of setups. Human: ask players to explain *why* they chose option A here and option B elsewhere.

### VOC-032: Dominant & Degenerate Strategies (Balance & Depth vs. Complexity)
- **Layer:** Rules & Balance
- **Aliases:** repetitive loop, optimal boring play, degenerate loop, strategic diversity, skill floor, skill ceiling, balance
- **Sounds like:** "the player is always doing the same thing because it works", "one tactic beats everything", "how do I add depth without adding more rules?"
- **Plain-English meaning:** Identifying when one safe, low-effort tactic outperforms alternatives across situations (**dominant strategy**) or bypasses intended play (**degenerate strategy**)—and fixing it via counter-situations or removal rather than rule bloat.
- **Player outcome:** Keeps play varied, expressive, and engaging past the first few minutes (`LUDIC-F02`).
- **Fits best:** Strategy, tactics, action, RPGs, deckbuilders, puzzles, and competitive games.
- **Avoid / counterproductive when:** Confusing delightful emergent play (`LUDIC-P10`) with a degenerate exploit—or trying to equalize every single number symmetrically when asymmetric tradeoffs are more interesting.
- **Tradeoffs & risks:** Note that in formal game theory "dominant strategy" means outperforming alternatives regardless of opponents' moves; in everyday design it means any overwhelmingly preferable routine. Run a "banned-option" test (`SYM-20`) before nerfing blindly.
- **Related & alternatives:** `VOC-031` (Orthogonal Differentiation), `VOC-035` (Emergence), `LUDIC-P04`, `LUDIC-P10`, `SYM-20`.
- **Applies to:** `dimension: 2d, 3d` | `genres: strategy, tactics, action, rpg, deckbuilder, roguelite, puzzle` | `feelings: strategic, clever, precise` | `stages: 5, 6, 7`
- **Epistemic tier:** Established theory (game theory dominance) + practitioner heuristic (`LUDIC-F05`, `SYM-20`).
- **How to evaluate:** Technical: compare bot personas (`greedy`, `cautious`, `aggressive`) in `ludic sim` and run a banned-tactic test. Human: check whether players voluntarily vary tactics across sessions.

### VOC-033: Feedback Loops, Snowballing, Catch-Up & Push-Your-Luck
- **Layer:** Rules & Pacing
- **Aliases:** positive feedback loop, reinforcing loop, negative feedback loop, balancing loop, catch-up mechanic, rubber-banding, push-your-luck, risk/reward, readability of risk
- **Sounds like:** "a small early lead makes winning automatic", "I want players to decide whether to bank their gains or risk going further", "trailing players give up because they can't recover"
- **Plain-English meaning:** **Positive (reinforcing) loops** amplify an advantage so games reach decisive endings (risking **snowballing**); **negative (balancing) loops** resist runaway leads (e.g., upkeep or **catch-up mechanics**); **push-your-luck** asks players to weigh banking known gains against readable risk.
- **Player outcome:** Maintains dramatic tension from opening move to finale without feeling either hopeless or rigged.
- **Fits best:** Strategy, board/card games, racing, roguelites, extraction/survival, and multiplayer competitions.
- **Avoid / counterproductive when:** Hidden aggressive **rubber-banding** makes early skillful play feel pointless (players hate feeling cheated), or when push-your-luck hides the odds so failure feels arbitrary.
- **Tradeoffs & risks:** Positive and negative describe *direction* (amplifying vs. stabilizing), not "good vs. bad." Communicate risk clearly before the player commits.
- **Related & alternatives:** `VOC-040` (Expedition/Extraction), `VOC-044` (Resource Sinks), `VOC-034` (Input vs. Output Randomness).
- **Applies to:** `dimension: 2d, 3d` | `genres: strategy, tactics, racing, roguelite, deckbuilder, survival, party` | `feelings: tense, strategic, delighted` | `stages: 3, 5, 6`
- **Epistemic tier:** Established systems theory + practitioner heuristic.
- **How to evaluate:** Technical: track early-lead win conversion rates across simulated runs (`ludic sim`). Human: check whether trailing players stay engaged and whether risky commitments feel informed.

### VOC-034: Input vs. Output Randomness & Information Design
- **Layer:** Rules & Uncertainty
- **Aliases:** RNG, input randomness, output randomness, perfect information, imperfect information, fog of war, contingency, adaptation
- **Sounds like:** "I want each turn or run to feel fresh without feeling like a coin flip", "missing a 95% attack feels infuriating", "I want players to adapt when plans change"
- **Plain-English meaning:** **Input randomness** varies the situation *before* the player decides (drawn cards, enemy layout, offered upgrades), rewarding clever adaptation; **output randomness** rolls uncertainty *after* the player commits (miss chance, random crit), creating gambling tension.
- **Player outcome:** Input randomness preserves agency and replayability; transparent information lets players form smart plans and contingencies.
- **Fits best:** Tactics, strategy, roguelites, deckbuilders, RPGs, board games, and stealth/exploration (fog of war).
- **Avoid / counterproductive when:** Pure insight/logic puzzles where hidden randomness breaks deduction, or high-precision action games where random misses undermine execution skill.
- **Tradeoffs & risks:** Output randomness works best when bounded and recoverable (small variance across many events) rather than deciding an entire match on one unmitigated coin flip.
- **Related & alternatives:** `VOC-035` (Procedural Generation), `VOC-040` (Deckbuilding & Drafting), `VOC-033` (Risk/Reward).
- **Applies to:** `dimension: 2d, 3d` | `genres: strategy, tactics, deckbuilder, roguelite, rpg, simulation` | `feelings: strategic, tense, clever` | `stages: 3, 5, 6`
- **Epistemic tier:** Practitioner heuristic (widely used game-design distinction; Geoff Engelstein / Keith Burgun / strategy craft).
- **How to evaluate:** Technical: simulate variance bands across seeds (`ludic sim`). Human: observe whether players respond to surprises with exciting plans (*input*) or groan at unfair luck (*output*).

### VOC-035: Systemic Design, Emergence & Procedural Generation (PCG) Constraints
- **Layer:** Rules & Technical Implementation
- **Aliases:** emergent gameplay, mechanic interaction matrix, shared medium, procedural generation (PCG), seeded randomness, curated constraints, deterministic seed, solver validation
- **Sounds like:** "I want simple rules that create surprising combinations", "I want a different level or puzzle every time without making impossible garbage", "I want players to solve problems in creative ways"
- **Plain-English meaning:** Designing consistent, general rules that interact across a shared medium (**systemic design / emergence**) and generating scenarios through constrained, seeded rules validated for solvability (**PCG**).
- **Player outcome:** High replayability and memorable player-authored stories from a compact rule set (`LUDIC-P04`, `LUDIC-P10`).
- **Fits best:** Puzzles, roguelites, immersive sims, survival/sandbox, tactics, and systemic action-adventures.
- **Avoid / counterproductive when:** A tightly paced narrative or authored insight puzzle needs handcrafted beats—or jumping to a procedural generator before handcrafting 5 great examples to learn what makes a scenario interesting.
- **Tradeoffs & risks:** Unconstrained PCG produces repetitive "oatmeal" or impossible dead-ends; always pair with deterministic seeds, structural constraints, a solver or playability check (`ludic play-bots`), and a valid fallback.
- **Related & alternatives:** `VOC-036` (Insight & Open-Ended Puzzles), `VOC-041` (Sandbox), `LUDIC-P04`, `LUDIC-P10`, `LUDIC-F05`, `SYM-31`.
- **Applies to:** `dimension: 2d, 3d` | `genres: roguelite, puzzle, sandbox, strategy, adventure, survival` | `feelings: clever, delighted, curious, strategic` | `stages: 3, 5, 6`
- **Epistemic tier:** Practitioner heuristic (Derek Yu, *Spelunky*; `LUDIC-F05`, `LUDIC-M15`).
- **How to evaluate:** Technical: validate 100% solvability/reachability across seeded batches (`ludic sim` / `ludic play-bots`) and verify identical seed reproduction. Human: confirm generated scenarios feel genuinely distinct and interesting, not merely valid.

### VOC-036: Puzzle Structures (Insight, Spatial, Logic, Constraint, Open-Ended)
- **Layer:** Rules & Level Design
- **Aliases:** puzzle state, aha moment, insight puzzle, spatial puzzle, logic puzzle, constraint satisfaction, sequence puzzle, timing puzzle, physics puzzle, Sokoban-style pushing, multiple solutions, move budget
- **Sounds like:** "I want the player to feel clever when a puzzle clicks", "I want players to move or rotate things into place", "I want more than one valid way to solve the same problem"
- **Plain-English meaning:** Structuring a bounded problem space around clear rules and constraints so players either experience a sudden reframing breakthrough (**insight**), deduce valid arrangements (**logic/spatial**), or invent creative approaches (**open-ended**).
- **Player outcome:** Deep intellectual satisfaction ("aha!") rather than blind trial-and-error clicking.
- **Fits best:** Puzzle games, puzzle-platformers, adventure games, tactical challenges, and engineering/contraption games.
- **Avoid / counterproductive when:** Unreadable hidden rules turn insight into guessing (`SYM-31`), or timing constraints punish players in a game whose appeal is calm thought (make timing optional or assistive — `VOC-066`).
- **Tradeoffs & risks:** A working solver proves a puzzle *has* a solution, never that a human will enjoy discovering it; strip red herrings and introduce one rule at a time (`LUDIC-F05` Kishōtenketsu).
- **Related & alternatives:** `VOC-037` (Matching, Connectivity & Cascades), `VOC-038` (Undo & Hints), `VOC-006` (Grid & Snapping), `SYM-31`.
- **Applies to:** `dimension: 2d, 3d` | `genres: puzzle, adventure, tactics, platformer` | `feelings: clever, delighted, relaxed` | `stages: 3, 4, 5, 6`
- **Epistemic tier:** Practitioner heuristic (`LUDIC-F02` Koster; `LUDIC-F05`).
- **How to evaluate:** Technical: verify legal/illegal states, dead-end detection, and at least one verified solution. Human: watch first-time players silently (`LUDIC-P11`)—note where they infer a rule vs. guess randomly.

### VOC-037: Matching, Merging, Adjacency, Connectivity & Chain Reactions
- **Layer:** Rules & Feedback
- **Aliases:** match-3, merging, combining, pattern recognition, adjacency rules, connectivity, tile/grid, cascade, combo chain, set collection
- **Sounds like:** "I want to match or combine pieces", "I want one move to trigger a satisfying chain reaction", "I want pieces to transmit power when connected to neighbors"
- **Plain-English meaning:** Defining clear local neighbor or category rules so placing, rotating, or combining one piece propagates automatic **cascades** or network states across adjacent tiles.
- **Player outcome:** Simple, legible actions produce dramatic, gratifying payoffs and forward-planning depth.
- **Fits best:** Match/merge puzzles, circuit/pipe/island puzzles, tile-placement board games, and city/factory adjacency builders.
- **Avoid / counterproductive when:** Cascades resolve so fast or chaotically that players cannot tell *why* points happened, or random refills resolve the board without meaningful player planning.
- **Tradeoffs & risks:** Define exact resolution order, diagonal eligibility, and stop conditions deterministically; pace cascade animations crisply so each link reads clearly without stalling input.
- **Related & alternatives:** `VOC-006` (Grid Movement), `VOC-036` (Spatial Puzzles), `VOC-038` (Undo), `VOC-061` (Feedback Hierarchy).
- **Applies to:** `dimension: 2d, 3d` | `genres: puzzle, strategy, builder, deckbuilder, casual` | `feelings: clever, delighted, relaxed` | `stages: 3, 4, 5`
- **Epistemic tier:** Established craft.
- **How to evaluate:** Technical: test loops, ordering determinism, tie-breakers, and non-matching boundaries. Human: confirm players can predict at least one step ahead of a chain reaction.

### VOC-038: Undo, Rewind & Graduated Hint Systems
- **Layer:** Controls, Rules & Onboarding
- **Aliases:** reversible state, step undo, reset puzzle, time rewind, nudge hint, graduated hints
- **Sounds like:** "I want players to undo mistakes while experimenting", "I want optional help that nudges players without spoiling the whole puzzle"
- **Plain-English meaning:** Letting players safely step back through prior states (**undo/rewind**) and offering optional, tiered **hints** (nudge → rule reminder → concrete step) when stuck.
- **Player outcome:** Encourages fearless curiosity and prevents rage-quitting over accidental clicks or dead-end traps.
- **Fits best:** Puzzles, tactics, creative/builder tools, cozy games, and experimental strategy.
- **Avoid / counterproductive when:** Undo lets players reroll hidden random outcomes (`VOC-034`) unless intentionally capped, or irreversible stakes/tension are the entire point (e.g., permadeath survival or extraction).
- **Tradeoffs & risks:** Undo must restore *all* derived state cleanly (flow, timers, links, triggers); check puzzle clarity first (`SYM-31`) rather than using hints as a bandage for unfair puzzles.
- **Related & alternatives:** `VOC-036` (Puzzle Structures), `VOC-050` (Checkpoints & Fail Forward), `VOC-065` (Scaffolding).
- **Applies to:** `dimension: 2d, 3d` | `genres: puzzle, tactics, builder, cozy, sandbox` | `feelings: clever, relaxed, creative` | `stages: 4, 5, 8`
- **Epistemic tier:** Practitioner heuristic (`LUDIC-P05`, `LUDIC-F07`).
- **How to evaluate:** Technical: exercise multi-step undo/reset across every derived variable and verify state matches byte-for-byte. Human: observe whether players experiment more boldly and stay unstuck without spoilers.

### VOC-039: Turn Structure, Action Economy, Positioning, Cover & Zone of Control
- **Layer:** Rules & Tactics
- **Aliases:** real-time play, turn-based play, simultaneous turns, initiative, turn order, action points (AP), turn budget, opportunity cost, positioning, range, line of sight, cover, flanking, zone of control, area control, worker placement, hidden role, deduction
- **Sounds like:** "I want actions to cost a limited number of moves", "I want where units stand to matter deeply", "I want players to plan several steps ahead"
- **Plain-English meaning:** Structuring *when* entities act (turn-based, simultaneous, or real-time with pause), *how many* actions compete for a shared budget (**action economy**), and *how space* modifies vulnerability and control (**cover, flanking, zone of control**).
- **Player outcome:** Every tile moved or action point spent carries clear opportunity cost and spatial tension.
- **Fits best:** Tactics, strategy, 4X, board games, turn-based RPGs, and stealth/combat positioning games.
- **Avoid / counterproductive when:** Pure twitch action where complex AP arithmetic slows momentum, or adding flanking/cover rules without making threat ranges and sightlines clearly previewable before committing.
- **Tradeoffs & risks:** Extra actions in an action economy are disproportionately powerful (`VOC-032`); always preview threatened tiles, cover bonuses, and turn order clearly.
- **Related & alternatives:** `VOC-031` (Orthogonal Differentiation), `VOC-006` (Grid Movement), `VOC-034` (Information Design).
- **Applies to:** `dimension: 2d, 3d` | `genres: tactics, strategy, rpg, board-game` | `feelings: strategic, clever, tense` | `stages: 3, 4, 5, 6`
- **Epistemic tier:** Established craft (tabletop and tactical game design).
- **How to evaluate:** Technical: verify threat/cover/LOS previews match actual resolution identically. Human: check whether players weigh at least two plausible moves per turn instead of clicking automatically.

### VOC-040: Drafting, Deckbuilding, Production Chains & Survival/Extraction Loops
- **Layer:** Systems & Macro Loops
- **Aliases:** deck construction, hand, draw pile, discard pile, card synergy, resource allocation, production chain, throughput, bottleneck, supply and demand, inventory, carrying capacity, crafting, recipe, resource node, gathering, logistics, in-game automation, zoning, capacity, upkeep, needs system, seasonality, day-night cycle, survival loop, expedition, extraction loop
- **Sounds like:** "I want players to build a deck of cards during a run", "I want players to design a factory with bottlenecks", "I want players to venture out for supplies and decide when to turn back"
- **Plain-English meaning:** Macro-system structures built around constrained flows—probability flows (**deckbuilding/drafting**), material/logistics flows (**production chains & bottlenecks**), or risk/depletion flows (**survival & extraction**).
- **Player outcome:** Creates rich medium- and long-term planning (`LUDIC-P09`) where every acquisition, placement, or extra minute in the field reshapes future odds.
- **Fits best:** Deckbuilders, factory/management/city builders, survival, and extraction/expedition games.
- **Avoid / counterproductive when:** Bolt-on crafting or hunger bars added to a tight action/puzzle game where they create chores instead of choices (`LUDIC-P04`, `LUDIC-M03` removal test).
- **Tradeoffs & risks:** Start with the smallest 2–3 variable cycle that produces one real bottleneck or tradeoff; hide unnecessary micromanagement behind readable visuals or earned in-game automation.
- **Related & alternatives:** `VOC-033` (Push-Your-Luck & Feedback Loops), `VOC-044` (Sources, Sinks & Inflation), `VOC-031` (Synergy & OUD).
- **Applies to:** `dimension: 2d, 3d` | `genres: deckbuilder, roguelite, management, simulation, builder, survival, strategy` | `feelings: strategic, tense, clever, curious` | `stages: 3, 5, 6`
- **Epistemic tier:** Practitioner heuristic (`LUDIC-P09`).
- **How to evaluate:** Technical: simulate flow rates, deck reshuffles, or depletion curves across 50 runs (`ludic sim`). Human: verify players make voluntary strategic pivots rather than performing repetitive chores.

### VOC-041: Sandbox, Creative Tools & Construction Systems
- **Layer:** Player Actions & Design Structure
- **Aliases:** open objectives, player-authored goals, creative tool, building system, snap placement, placement preview, toy, cozy sandbox
- **Sounds like:** "I want players to make their own plans instead of following a quest arrow", "I want players to build, arrange, or paint things freely", "I want a cozy garden enjoyable without chores"
- **Plain-English meaning:** Providing expressive, reactive tools, clear placement feedback, and forgiving reversibility so players invent their own goals and enjoy experimentation for its own sake.
- **Player outcome:** Sparks curiosity, personal ownership, and relaxed or playful creativity without mandatory win/lose pressure.
- **Fits best:** Sandboxes, cozy builders, creative toys, simulation gardens, and open-ended physics games.
- **Avoid / counterproductive when:** Adding rigid timers, harsh fail states, or checklist grinds that crush self-directed play (`LUDIC-P07`)—or leaving players in an empty void with zero reactive feedback when they act.
- **Tradeoffs & risks:** Test the pure toy with zero scores or quests first (`LUDIC-P03`); add light optional goals or constraints only when players ask for direction.
- **Related & alternatives:** `VOC-006` (Snapping), `VOC-038` (Undo), `VOC-046` (Intrinsic Motivation), `LUDIC-P03`.
- **Applies to:** `dimension: 2d, 3d` | `genres: sandbox, cozy, builder, simulation` | `feelings: creative, relaxed, curious, delighted` | `stages: 2, 3, 4, 5`
- **Epistemic tier:** Practitioner heuristic (`LUDIC-P03`, `LUDIC-F03` SDT Autonomy).
- **How to evaluate:** Technical: verify placement validation, previews, undo, and state persistence cleanly. Human: watch whether testers voluntarily keep tinkering with no instructions or score counter.

### VOC-092: Crafting & Recipes
- **Layer:** Systems & Economy
- **Aliases:** crafting, craft, recipes, recipe book, forge, forging, smithing, workbench, materials, ingredients, salvage, upgrade materials
- **Sounds like:** "turn the junk I collect into gear", "combine ingredients into something new", "hunt a monster and build armor from its parts"
- **Plain-English meaning:** Players gather materials and combine them, following known or discovered recipes, into tools, gear, food or buildings, which gives collecting a purpose.
- **Player outcome:** Exploring and fighting feed a clear goal ("I need three more of those"), and making something yourself feels earned.
- **Fits best:** Survival, sandbox, RPGs, monster-hunting games, and cozy life sims.
- **Avoid / counterproductive when:** Crafting is a menu chore between the parts that are fun, or recipes are so many and so similar that players need a wiki.
- **Tradeoffs & risks:** Crafting gives every resource a use but adds inventory management (`VOC-044`). Discoverable recipes reward curiosity; listed recipes respect players' time. Too many tiers turn it into a grind (`VOC-046`).
- **Decisions to make:**
  - *How are recipes learned?* Listed from the start, found in the world, or discovered by experimenting.
  - *What does crafting make?* Gear, consumables, buildings, or upgrades to things you already have.
  - *Where can you craft?* Anywhere, at a station, or only at home.
  - *Where do materials come from?* Gathering, defeating specific enemies, or breaking down old items.
  - *How many tiers?* Each tier is a progression step (`VOC-042`).
- **Settings to tune:** materials per recipe, drop rates of rare materials (`VOC-045`), inventory and stack sizes, crafting time, and how many recipes are available at once.
- **Versions to try:**
  - *A. Station crafting:* recipes are listed; craft at a workbench with the right materials.
  - *B. Discovery crafting:* players place items in a grid or pot and learn recipes by trying.
  - *C. Trophy crafting:* gear is made from the parts of particular defeated creatures, so each hunt has a goal.
- **Common mistakes:** dozens of near-identical recipes; rare materials gated by pure luck with no protection (`VOC-045`); crafting menus that hide what you're missing; gear that is outdated before you can afford it.
- **Seen in:** *Minecraft* (items placed in a crafting grid make tools and blocks), *Monster Hunter* games (weapons and armor forged from parts of hunted monsters), *Don't Starve* (survival crafting from gathered materials).
- **Related & alternatives:** `VOC-040` (Production Chains & Survival Loops), `VOC-044` (Resource Economy), `VOC-045` (Loot & Rarity), `VOC-042` (Progression), `VOC-041` (Sandbox).
- **Applies to:** `dimension: 2d, 3d` | `genres: survival, sandbox, rpg, cozy, builder, adventure` | `feelings: creative, strategic, curious, relaxed` | `stages: 3, 5, 6, 8`
- **Epistemic tier:** Practitioner heuristic (a pattern across shipped survival and sandbox games; see *Seen in*).
- **How to evaluate:** Technical: simulate material income against recipe costs over a long session to find bottlenecks and gluts (`ludic sim`). Human: watch whether players know what they are collecting for, and whether they open the crafting menu by choice.

### VOC-093: Lockpicking, Hacking & Skill-Check Minigames
- **Layer:** Player Actions & Design Structure
- **Aliases:** lockpicking, lock picking, hacking, hacking minigame, skill check, minigame, safecracking, terminal hacking, quick-time puzzle
- **Sounds like:** "open locked chests with a little puzzle", "break into a computer by guessing a password", "a small timing game to crack a safe"
- **Plain-English meaning:** A short, self-contained game inside the game that stands for a skill such as opening a lock or breaking into a computer, so the player does it rather than only rolling a dice check.
- **Player outcome:** Locked things feel like small challenges the player beats themselves, and access feels earned.
- **Fits best:** RPGs, immersive sims, stealth games, and heist games.
- **Avoid / counterproductive when:** The minigame repeats hundreds of times without variation, interrupts tension badly, or has nothing to do with the rest of the game.
- **Tradeoffs & risks:** Player skill and character skill compete: decide whether stats help (wider sweet spot, more tries) or the minigame is pure player skill. Repetition is the main risk; keep it short and offer a way to skip (`VOC-066`).
- **Decisions to make:**
  - *What skill does it test?* Feel and timing, logic, or memory.
  - *Does the character's skill matter?* Wider windows, fewer stages, or an automatic success at high skill.
  - *What does failure cost?* A broken pick, noise that alerts guards (`VOC-052`), a lockout, or nothing.
  - *Is there another way in?* A key, force, or a different route.
  - *Does time keep moving?* Enemies acting during the minigame adds tension.
- **Settings to tune:** size of the sweet spot or allowed guesses per difficulty, number of stages, time limit if any, and cost per failure.
- **Versions to try:**
  - *A. Feel the sweet spot:* rotate a pick until it catches, then turn; too much force breaks the pick.
  - *B. Word puzzle:* choose a password from a list; each wrong guess tells you how many letters were right.
  - *C. Timing ring:* press as a moving marker passes through a target zone, with fewer tries on harder locks.
- **Common mistakes:** the same minigame hundreds of times with no change; no option to skip for players who dislike it; no connection to the fiction; failure costs so harsh that players reload.
- **Seen in:** *The Elder Scrolls V: Skyrim* (rotate the pick to find the sweet spot; turning in the wrong spot strains and breaks it), *Fallout 3* (terminal hacking: guess the password from a list of words; each wrong guess shows how many letters are in the right place, and too many wrong guesses lock the terminal).
- **Related & alternatives:** `VOC-036` (Puzzle Structures), `VOC-052` (Stealth Rules), `VOC-066` (Assist Modes), `VOC-030` (Timing Windows), `VOC-099` (Stealing).
- **Applies to:** `dimension: 2d, 3d` | `genres: rpg, stealth, adventure, puzzle` | `feelings: tense, clever, precise` | `stages: 3, 4, 5, 8`
- **Epistemic tier:** Practitioner heuristic (a pattern across shipped RPGs; see *Seen in*).
- **How to evaluate:** Technical: confirm every difficulty can be solved and that failure costs apply consistently. Human: count how many times a player does it in an hour and watch for the point where it stops being fun.

### VOC-094: Fishing & Catch Minigames
- **Layer:** Player Actions & Design Structure
- **Aliases:** fishing, fishing minigame, cast, reel, bite, hook, catch, angling, fish collection
- **Sounds like:** "cast a line and wait for a bite", "reel in a fish that fights back", "a relaxing side activity at the lake"
- **Plain-English meaning:** A small activity of casting, waiting for a bite, and reacting or wrestling to land the catch, often with a collection of different fish to find.
- **Player outcome:** A calm rhythm of waiting and a burst of excitement when something bites; collecting rare catches gives a long-term goal.
- **Fits best:** Cozy life sims, open-world RPGs, adventure games, and dedicated fishing games.
- **Avoid / counterproductive when:** It is mandatory and frustrating for players who came for something else, or the waiting is long with nothing to look at.
- **Tradeoffs & risks:** A simple react-to-the-bite version is relaxing and accessible; a struggle minigame adds skill but can turn the relaxing thing stressful. Rare fish tied to time, weather or place create reasons to explore.
- **Decisions to make:**
  - *How does the bite show?* Bobber dips, sound, vibration, or a prompt (`VOC-068`).
  - *What happens after the bite?* A single timed press, or a struggle minigame.
  - *What makes fish different?* Where, when and in which weather they appear, and how hard they fight.
  - *What do catches do?* Sell, cook, collect, or donate to a museum.
- **Settings to tune:** wait time before a bite, reaction window after the bite, struggle difficulty per fish, and how the player's gear or skill makes it easier.
- **Versions to try:**
  - *A. Wait and react:* cast, watch the bobber, press when it dips.
  - *B. Struggle bar:* keep a moving fish inside a bar that you push up and let fall; progress fills while it is inside.
  - *C. Tension line:* reel in while easing off when the line is close to snapping.
- **Common mistakes:** bites that only show by sound; long waits with no feedback; a struggle so hard that a relaxing game becomes stressful; no gear or skill progression to make it easier over time.
- **Seen in:** *Stardew Valley* (keep the fish inside a green bar until the progress meter fills; skill makes the bar bigger), *Animal Crossing* games (cast and press when the fish bites), *The Legend of Zelda: Ocarina of Time* (the fishing pond).
- **Related & alternatives:** `VOC-030` (Timing Windows), `VOC-066` (Assist Modes), `VOC-046` (Motivation & Collections), `VOC-095` (Farming), `VOC-093` (Skill-Check Minigames).
- **Applies to:** `dimension: 2d, 3d` | `genres: cozy, simulation, rpg, adventure, casual` | `feelings: relaxed, delighted, curious, precise` | `stages: 3, 4, 5`
- **Epistemic tier:** Practitioner heuristic (a pattern across shipped life sims; see *Seen in*).
- **How to evaluate:** Technical: confirm bite timing, cues and difficulty per fish match the design table. Human: watch whether players fish by choice when nothing requires it.
