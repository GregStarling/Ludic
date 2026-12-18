---
id: LUDIC-V02
title: Vocabulary — Actions, Combat & Timing
category: vocabulary
license: CC-BY-4.0
stages: [3, 4, 5, 6, 8]
summary: Decision-oriented concepts for action phases, telegraphs, hitboxes, defense/parry windows, status effects, encounter patterns, and rhythm synchronization.
---

# Actions, Combat & Timing (`LUDIC-V02`)

How time-sensitive actions create readable commitment, counterplay, weight, and mastery (`LUDIC-P05`, `LUDIC-M13` `SYM-10`, `SYM-12`–`SYM-13`). Note: none of these concepts are required for non-combat, cozy, or turn-based puzzle games.

---

### VOC-016: Moveset & Action Phases (Startup, Active, Recovery)
- **Layer:** Rules & Feel
- **Aliases:** attack wind-up, startup frames, active frames, effective window, recovery frames, end lag, commitment, stances, loadout
- **Sounds like:** "I want heavy attacks to be powerful but leave me exposed", "I want light and heavy moves to feel meaningfully different", "actions feel spammy with zero commitment"
- **Plain-English meaning:** Dividing an action into three distinct intervals—preparation (**startup**), effect (**active**), and cooldown vulnerability (**recovery**)—so each move carries a clear timing tradeoff.
- **Player outcome:** Choosing between a fast, safe poke and a slow, high-impact strike becomes a genuine tactical decision.
- **Fits best:** Real-time melee/action combat, boss encounters, fighting games, and kinetic timing challenges.
- **Avoid / counterproductive when:** Cozy, low-pressure, or instant-response arcade toys where long recovery locks feel sluggish (`SYM-10`) rather than deliberate.
- **Tradeoffs & risks:** Recovery frames create weight and risk, yet excessive startup or un-cancelable end lag makes controls feel broken unless telegraphed clearly.
- **Related & alternatives:** `VOC-019` (Telegraph), `VOC-024` (Combo & Cancel Windows), `VOC-031` (Orthogonal Differentiation), `SYM-10`.
- **Applies to:** `dimension: 2d, 3d` | `genres: action, combat, adventure` | `feelings: powerful, tense, precise, strategic` | `stages: 3, 4, 5`
- **Epistemic tier:** Practitioner heuristic (Sakurai; fighting/action combat craft; `LUDIC-M15`).
- **How to evaluate:** Technical: visualize active window and measure startup/recovery durations (`ludic feel`). Human: ask whether players can articulate *when* to use a heavy move instead of always spamming the fast one.

### VOC-017: Hit Stop, Hit Reaction & Impact Feedback
- **Layer:** Presentation & Feel
- **Aliases:** freeze frames, impact pause, responsive hit-stop, hit flash, impact effect, directional sparks, audio transient
- **Sounds like:** "hits feel like they pass right through enemies", "every successful hit should feel satisfying", "combat feels mushy and pillowy"
- **Plain-English meaning:** Brief micro-pauses, target flinch/flash, directional recoil, and crisp sound layered onto confirmed contact so impact carries unmistakable weight.
- **Player outcome:** Players feel the difference between a graze, a solid strike, a blocked hit, and a decisive blow without reading damage numbers.
- **Fits best:** Melee combat, action platformers, arcade shooters, sports/arcade collision games.
- **Avoid / counterproductive when:** Fast competitive multiplayer (global pauses disrupt other players—pause only the striking/struck entities locally), calm puzzles, or when excessive freeze/flash triggers motion sensitivity (`VOC-069`).
- **Tradeoffs & risks:** Verify hit registration *before* adding feedback; too much hit stop breaks flow in swarm combat, and screen shake must always be toggleable (`LUDIC-F07`).
- **Related & alternatives:** `VOC-023` (Knockback & Stagger), `VOC-061` (Juice & Feedback Hierarchy), `SYM-12`.
- **Applies to:** `dimension: 2d, 3d` | `genres: action, combat, platformer, arcade` | `feelings: powerful, delighted` | `stages: 4, 5, 8`
- **Epistemic tier:** Practitioner heuristic (Nijman, *The Art of Screenshake*; Sakurai; `LUDIC-M15`).
- **How to evaluate:** Technical: verify hit reaction triggers strictly once per confirmed hit and differs cleanly for hit/block/miss. Human: test with damage numbers hidden and music muted—can players feel impact clarity?

### VOC-018: Hitbox, Hurtbox & Hit Registration
- **Layer:** Technical Implementation & Rules
- **Aliases:** hit detection, attack volume, damage region, collision check, active collision
- **Sounds like:** "the sword looks like it hits but no damage registers", "I got hit by air two feet away from the enemy"
- **Plain-English meaning:** Separating the region that *delivers* an effect (**hitbox**) from the region that *receives* it (**hurtbox**) and aligning both cleanly with visible motion and player expectations.
- **Player outcome:** Contacts feel fair and trustworthy—player attacks connect reliably while near-misses feel thrilling rather than cheap.
- **Fits best:** Action combat, shooters, bullet-hells, platform hazards, and sports games.
- **Avoid / counterproductive when:** Abstract turn-based or menu-resolved games where spatial overlap is not part of the rules.
- **Tradeoffs & risks:** Many action games deliberately make player hurtboxes slightly *smaller* than the silhouette and player weapon hitboxes slightly *generous* to favor perceived fairness; document and visualize both during testing.
- **Related & alternatives:** `VOC-014` (Colliders & Layers), `VOC-016` (Active Frames), `SYM-12`, `SYM-13`.
- **Applies to:** `dimension: 2d, 3d` | `genres: action, combat, platformer, shooter` | `feelings: precise, powerful` | `stages: 4, 5, 8`
- **Epistemic tier:** Established craft.
- **How to evaluate:** Technical: draw hitbox/hurtbox debug overlays (`VOC-060`) frame-by-frame across attacks and dodges (`ludic compare`). Human: check whether players ever say *"that didn't touch me!"*.

### VOC-019: Attack Telegraph & Anticipation Cues
- **Layer:** Presentation & Rules
- **Aliases:** wind-up cue, wind-up window, warning sign, warning cue, anticipation, hazard indicator, area warning, boss telegraph
- **Sounds like:** "I want players to see an enemy attack coming", "I want the boss to give the player a chance to recognize that something bad is about to happen", "enemies feel cheap and unavoidable", "I couldn't tell why I got hit"
- **Plain-English meaning:** Communicating an upcoming threat's timing, direction, and reach in advance through clear silhouette posture, motion, sound, or ground markings.
- **Player outcome:** Failure feels fair and learnable (`LUDIC-P05`) because players can recognize the cue and plan a response.
- **Fits best:** Action combat, stealth, hazards, boss encounters, and timing puzzles.
- **Avoid / counterproductive when:** Unannounced jump-scare horror beats (where surprise is deliberate, not a combat skill test) or cluttered screens where overlapping warning markers drown each other out.
- **Tradeoffs & risks:** Too short (`<200 ms`) feels impossible to read; too long without follow-up pressure makes encounters feel slow. Pair visual silhouettes with distinct audio cues for accessibility (`VOC-068`).
- **Related & alternatives:** `VOC-029` (Counterplay & Attack Patterns), `VOC-062` (Anticipation), `SYM-13`.
- **Applies to:** `dimension: 2d, 3d` | `genres: action, combat, platformer, adventure, stealth` | `feelings: tense, precise, strategic` | `stages: 3, 4, 5, 6`
- **Epistemic tier:** Practitioner heuristic (human visual reaction bounds + combat design craft; `SYM-13`).
- **How to evaluate:** Technical: step backward 15–25 frames before recorded hits (`ludic moments` / `ludic compare`) to inspect cue readability. Human: watch silent playtests—do hit players blame their own timing or the game?

### VOC-020: Health (HP), Damage Types, Armor & Weak Points
- **Layer:** Rules & Presentation
- **Aliases:** hit points, resistance, weakness, critical hit, headshot, elemental multiplier, exposed state
- **Sounds like:** "I want some attacks to work better on armored enemies", "I want players to aim for a vulnerable spot instead of mashing"
- **Plain-English meaning:** Tracking survivability and modifying impact based on clear conditions—such as striking an exposed weak point or matching a counter-type—rather than flat damage bars.
- **Player outcome:** Rewards observation, positioning, and tool choice over mindless repetition.
- **Fits best:** Action-adventure, RPGs, shooters, tactics, and boss design.
- **Avoid / counterproductive when:** Adding 12 overlapping elemental resistance tables that force spreadsheet memorization without changing tactics, or adding HP bars to games better served by one-hit tension or non-violent state changes.
- **Tradeoffs & risks:** Random critical hits add excitement at the cost of tactical predictability; condition-based criticals (flanking, weak points, staggered targets) reward skill expression (`VOC-034`).
- **Related & alternatives:** `VOC-028` (Damage Sponge vs. TTK), `VOC-031` (Orthogonal Differentiation), `VOC-034` (Input vs. Output Randomness).
- **Applies to:** `dimension: 2d, 3d` | `genres: action, combat, rpg, strategy, tactics, shooter` | `feelings: clever, strategic, powerful` | `stages: 3, 5, 6`
- **Epistemic tier:** Practitioner heuristic.
- **How to evaluate:** Technical: verify damage modifiers and weak-point triggers fire cleanly and communicate distinctly. Human: check whether players intuitively discover and exploit weak points without a chart.

### VOC-021: Block, Guard & Parry Timing Windows
- **Layer:** Player Actions & Rules
- **Aliases:** shield, perfect block, deflect, just-guard, timing window, counter-window
- **Sounds like:** "I want the timing of a block to matter", "holding shield should protect me but timing it right should reward me"
- **Plain-English meaning:** Offering defensive mitigation where an ordinary hold protects at a cost (stamina, chip damage, pushback), while pressing inside a tighter **parry window** flips momentum into a counter opportunity.
- **Player outcome:** Transforms defense from passive waiting into high-tension, skill-expressive play.
- **Fits best:** Melee combat, boss fights, dueling games, and rhythm-action hybrids.
- **Avoid / counterproductive when:** Slow strategic games, games where camera/telegraphs cannot reliably show impact timing, or when strict parrying is mandatory with no alternative defensive option or assist setting (`VOC-066`).
- **Tradeoffs & risks:** Tight parry windows feel exhilarating when telegraphs are crystal clear, and infuriating when animations mislead; distinguish early, on-time, and late outcomes clearly.
- **Related & alternatives:** `VOC-019` (Telegraph), `VOC-022` (i-Frames), `VOC-066` (Timing Assistance).
- **Applies to:** `dimension: 2d, 3d` | `genres: action, combat, adventure` | `feelings: precise, tense, powerful` | `stages: 3, 4, 5, 6`
- **Epistemic tier:** Practitioner heuristic.
- **How to evaluate:** Technical: test early, on-time, late, and held guard inputs against identical attacks. Human: check whether players feel they can learn the window within a few attempts.

### VOC-022: Invulnerability Frames (i-Frames)
- **Layer:** Rules & Technical Implementation
- **Aliases:** immunity frames, post-hit invulnerability, dodge immunity, mercy invulnerability
- **Sounds like:** "I want a dodge to actually pass through an attack safely", "I got hit once and died instantly because the enemy touched me every frame"
- **Plain-English meaning:** A brief temporary window during an evasion move—or immediately after taking damage—in which incoming hits cannot apply again.
- **Player outcome:** Prevents unfair multi-frame instant melts on contact and makes timed dodges feel decisive.
- **Fits best:** Action combat, platformers, bullet-hells, and top-down brawlers.
- **Avoid / counterproductive when:** Cover/stealth shooters where passing through bullets breaks realism, or when dodge i-frames are so long that rolling replaces positioning altogether.
- **Tradeoffs & risks:** Always signal post-hit immunity visibly (blink/tint) so players understand why they are briefly safe—and when vulnerability returns.
- **Related & alternatives:** `VOC-007` (Dash & Dodge), `VOC-021` (Parry), `SYM-13`.
- **Applies to:** `dimension: 2d, 3d` | `genres: action, combat, platformer, arcade` | `feelings: precise, tense` | `stages: 4, 5`
- **Epistemic tier:** Established craft.
- **How to evaluate:** Technical: verify contact inside i-frames causes zero damage and expires reliably on schedule. Human: check whether dodging feels readable and avoids cheap double-hits.

### VOC-023: Knockback, Stagger, Hit Stun & Poise
- **Layer:** Rules & Feel
- **Aliases:** impulse, recoil, interrupt, stagger resistance, super armor, crowd control
- **Sounds like:** "enemies should react differently to a heavy hit", "small hits shouldn't interrupt a giant boss mid-swing", "hitting enemies should push them into hazards"
- **Plain-English meaning:** Controlling how impacts displace a target (**knockback**), briefly halt their actions (**stagger / hit stun**), or resist interruption (**poise**).
- **Player outcome:** Makes spacing, heavy vs. light attacks, and environmental hazards interact richly (`LUDIC-P04`).
- **Fits best:** Melee combat, brawlers, tactical knockback puzzles, and action platformers.
- **Avoid / counterproductive when:** Unbounded hit stun lets either side stunlock the other helplessly, or unpredictable knockback flings targets through walls or out of reachable spaces.
- **Tradeoffs & risks:** High poise makes heavy foes intimidating but requires unmistakable visual feedback so players know their hit landed without staggering.
- **Related & alternatives:** `VOC-017` (Hit Stop), `VOC-016` (Action Phases), `VOC-035` (Emergence — pushing enemies into hazards).
- **Applies to:** `dimension: 2d, 3d` | `genres: action, combat, tactics, platformer` | `feelings: powerful, strategic, delighted` | `stages: 3, 4, 5, 6`
- **Epistemic tier:** Practitioner heuristic.
- **How to evaluate:** Technical: test knockback against walls/ledges and confirm no infinite stunlock loops. Human: verify heavy vs. light reactions read clearly without reading text.

### VOC-024: Combos & Animation Canceling
- **Layer:** Player Actions & Rules
- **Aliases:** combo window, cancel window, dodge cancel, animation cancel, chain attacks, recovery cancel
- **Sounds like:** "I want attacks to chain into other attacks", "I want to cancel a slow swing into a dodge when danger appears", "animations lock me in place too long"
- **Plain-English meaning:** Defining explicit windows where one action can flow smoothly into the next move or break out of recovery into defense/movement.
- **Player outcome:** Creates fluid expression, responsiveness, and a learnable skill ceiling (`LUDIC-F02`).
- **Fits best:** Action combat, fighting games, stylish platformers, and high-skill movement games.
- **Avoid / counterproductive when:** Heavy deliberate combat where committing fully to a swing is the core risk, or when unrestricted canceling lets players bypass intended attack costs or break animations.
- **Tradeoffs & risks:** Whitelist exact legal transitions (e.g., late-recovery → dodge) rather than allowing arbitrary cancels everywhere.
- **Related & alternatives:** `VOC-002` (Input Buffering), `VOC-016` (Action Phases), `SYM-10`.
- **Applies to:** `dimension: 2d, 3d` | `genres: action, combat, platformer` | `feelings: powerful, precise, delighted` | `stages: 4, 5, 6`
- **Epistemic tier:** Practitioner heuristic (`LUDIC-M13` `SYM-10`).
- **How to evaluate:** Technical: test allowed vs. disallowed transitions across startup, active, and recovery frames. Human: verify controls feel responsive without erasing the commitment of heavy attacks.

### VOC-025: Charge Attack (Hold-and-Release)
- **Layer:** Player Actions & Rules
- **Aliases:** hold-and-release, charge tiers, wind-up skill, overcharge
- **Sounds like:** "I want players to charge up a stronger move by holding the button", "holding longer should risk getting interrupted for a bigger payoff"
- **Plain-English meaning:** An action whose power, reach, or effect scales with hold duration, trading immediate speed or vulnerability for a stronger release.
- **Player outcome:** Adds natural risk/reward pacing and tactile anticipation using an existing button (`LUDIC-P04`).
- **Fits best:** Action combat, sports/aiming, platformers, and archery/magic systems.
- **Avoid / counterproductive when:** Players with motor fatigue cannot comfortably hold buttons without a toggle/accessibility alternative (`VOC-067`), or when uncharged taps become completely useless.
- **Tradeoffs & risks:** Communicate charge tiers clearly via sound, pitch, and silhouette glow (not just a corner bar), and define clearly whether moving or taking a hit interrupts the charge.
- **Related & alternatives:** `VOC-016` (Commitment), `VOC-033` (Risk/Reward), `VOC-067` (Hold/Toggle Alternative).
- **Applies to:** `dimension: 2d, 3d` | `genres: action, combat, platformer, sports` | `feelings: powerful, tense` | `stages: 3, 4, 5`
- **Epistemic tier:** Practitioner heuristic.
- **How to evaluate:** Technical: verify tap, partial hold, full charge, cancel, and interruption states cleanly. Human: check whether players choose both quick taps and charged releases across different moments.

### VOC-026: Cooldowns, Charges & Resource Costs
- **Layer:** Rules
- **Aliases:** ability cooldown, limited uses, ammo, mana, energy, stamina cost, recharge
- **Sounds like:** "I want an ability to be strong but not endlessly spammable", "players can't tell when their skill is ready again"
- **Plain-English meaning:** Limiting how often a powerful action can be used—via elapsed time (**cooldown**), discrete replenishing counts (**charges**), or a shared pool (**stamina/mana/ammo**).
- **Player outcome:** Prevents spamming a dominant move and creates pacing and opportunity-cost choices.
- **Fits best:** Action, tactics, RPGs, strategy, and deck/ability games.
- **Avoid / counterproductive when:** Waiting on timers creates "dead air" with nothing interesting to do (`LUDIC-P02`), or when cooldowns replace genuine positional/tactical tradeoffs.
- **Tradeoffs & risks:** Cooldowns pace time; shared pools force competing choices between abilities; charges allow burst timing. Always pair readiness with clear non-color/audio feedback (`VOC-068`).
- **Related & alternatives:** `VOC-032` (Dominant Strategy), `VOC-039` (Action Economy), `VOC-068` (Redundant Cues).
- **Applies to:** `dimension: 2d, 3d` | `genres: action, combat, strategy, tactics, rpg` | `feelings: strategic, tense` | `stages: 3, 5, 6`
- **Epistemic tier:** Established craft.
- **How to evaluate:** Technical: clarify timer start (on cast, completion, or interrupt) and pause/reset behavior. Human: observe whether players spend time making decisions rather than staring at timers.

### VOC-027: Projectiles, Hitscan, Area of Effect (AoE) & Status Effects
- **Layer:** Rules & Technical Implementation
- **Aliases:** ranged attack, travel time, ballistic arc, instant ray shot, splash damage, damage over time (DoT), healing over time (HoT), debuff, buff, slow debuff, burn
- **Sounds like:** "should shots travel through the air or hit instantly?", "I want an ability that affects an area", "I want hits to slow or poison targets over time"
- **Plain-English meaning:** Choosing whether ranged actions resolve instantaneously (**hitscan**) or travel through space (**projectile**), whether they affect zones (**AoE**), and whether they leave persistent rule-altering conditions (**status effects**).
- **Player outcome:** Projectiles enable dodging and leading targets; hitscan rewards crisp aim; AoE and statuses reshape positioning and combos (`LUDIC-P04`).
- **Fits best:** Action, shooters, tactics, RPGs, strategy, and tower defense.
- **Avoid / counterproductive when:** Stacking ten opaque status icons that require hovering tooltips during real-time combat, or un-telegraphed instant AoEs that give players zero counterplay.
- **Tradeoffs & risks:** Always define status stacking, refresh, duration, and removal rules explicitly, and communicate active effects visibly on the affected entity.
- **Related & alternatives:** `VOC-013` (Raycasts & Aiming), `VOC-019` (Telegraphs), `VOC-035` (Systemic Interactions).
- **Applies to:** `dimension: 2d, 3d` | `genres: action, shooter, tactics, strategy, rpg, tower-defense` | `feelings: strategic, powerful, tense` | `stages: 3, 4, 5, 6`
- **Epistemic tier:** Established craft.
- **How to evaluate:** Technical: verify projectile collision/CCD, AoE boundaries, and status expiration/stacking edge cases. Human: check whether players read active zones and statuses at a glance.

### VOC-028: Time-to-Defeat (TTK) & Avoiding Damage Sponges
- **Layer:** Rules & Balance
- **Aliases:** time to kill, damage sponge, bullet sponge, health scaling, encounter pacing
- **Sounds like:** "the enemy was too easy so I doubled its health, now it's just boring", "fights drag on forever"
- **Plain-English meaning:** Balancing how long an encounter takes to resolve against how many *fresh decisions* occur during that time, avoiding inflated HP bars that merely repeat the same action.
- **Player outcome:** Encounters stay brisk, tense, and memorable instead of becoming repetitive clicking chores.
- **Fits best:** Action, shooters, RPGs, tactics, and boss/wave design.
- **Avoid / counterproductive when:** Scaling difficulty purely by multiplying enemy health and damage without changing patterns, positioning, or tools (`SYM-20`).
- **Tradeoffs & risks:** Short TTK raises lethality and stakes; longer TTK allows tactical setups and combos—only as long as enemy behavior keeps evolving across the fight.
- **Related & alternatives:** `VOC-029` (Attack Patterns & Boss Phases), `VOC-031` (Orthogonal Differentiation), `SYM-20`.
- **Applies to:** `dimension: 2d, 3d` | `genres: action, combat, shooter, rpg, tactics` | `feelings: tense, powerful, strategic` | `stages: 5, 6`
- **Epistemic tier:** Practitioner heuristic (`LUDIC-F05` OUD).
- **How to evaluate:** Technical: log encounter duration and player verb variety (`ludic sim` / `ludic play`). Human: test lower HP + distinct behavior vs. higher HP and watch where boredom sets in.

### VOC-029: Counterplay, Attack Patterns, Enemy Archetypes & Phase Transitions
- **Layer:** Rules & Level/Encounter Design
- **Aliases:** boss encounter, boss phases, readable behavior, encounter archetype, pattern variation, punish window
- **Sounds like:** "I want enemies to make the player nervous, not just have more health", "I want a boss fight that changes how you have to play", "I want learnable enemy patterns"
- **Plain-English meaning:** Giving opponents recognizable behavioral roles and readable sequences with fair ways to respond (**counterplay**), and evolving the *rules* or *decisions* across phases rather than inflating stats.
- **Player outcome:** Players feel clever and triumphant as they decode an opponent's rhythm and turn defense into offense.
- **Fits best:** Action, adventure, tactics, RPGs, roguelites, and boss-focused games.
- **Avoid / counterproductive when:** Non-combat genres, or when boss phases simply reset the health bar with faster unavoidable moves and no new player choices.
- **Tradeoffs & risks:** Distinct archetypes shine most when combined in pairs (e.g., one pressures distance while another blocks frontal strikes — `LUDIC-F05` OUD); keep cues legible when multiple foes act together.
- **Related & alternatives:** `VOC-019` (Telegraphs), `VOC-031` (Orthogonal Differentiation), `VOC-055` (Tactical Roles), `SYM-13`.
- **Applies to:** `dimension: 2d, 3d` | `genres: action, combat, adventure, rpg, tactics` | `feelings: clever, tense, powerful, strategic` | `stages: 5, 6`
- **Epistemic tier:** Practitioner heuristic (`LUDIC-F05`; `LUDIC-M15`).
- **How to evaluate:** Technical: verify every enemy move has a deterministic counter/escape window (`ludic play-bots`). Human: observe whether players learn and adapt across 2–3 attempts without external guides.

### VOC-030: Rhythm Mechanics, Beat Maps, Timing Windows & Calibration
- **Layer:** Rules & Technical Implementation
- **Aliases:** judgment window, rhythm synchronization, audio-visual offset, latency calibration, beat timeline
- **Sounds like:** "I want players to tap in time with music", "the game misses taps that felt right on beat", "how do I judge early vs late inputs?"
- **Plain-English meaning:** Evaluating player inputs against a shared audio playback timeline with explicit early/on-time/late tolerances and user-adjustable device latency calibration.
- **Player outcome:** Musical timing feels tight, fair, and learnable across speakers, Bluetooth headphones, and different displays.
- **Fits best:** Rhythm games, musical action hybrids, and timed minigames.
- **Avoid / counterproductive when:** Uncalibrated audio/display delay makes strict windows unfair, or when timing feedback relies strictly on audio or color alone (`VOC-068`).
- **Tradeoffs & risks:** Never drive rhythm windows off frame-count timers that drift from the audio clock; diagnose playback sync and latency before tightening or loosening judgments (`SYM-37`).
- **Related & alternatives:** `VOC-002` (Input Buffering), `VOC-066` (Timing Assistance), `VOC-068` (Redundant Cues), `SYM-37`.
- **Applies to:** `dimension: 2d, 3d` | `genres: rhythm, action, arcade` | `feelings: precise, delighted` | `stages: 3, 4, 5, 8`
- **Epistemic tier:** Established craft (audio-clock synchronization & perceptual latency engineering).
- **How to evaluate:** Technical: record raw input offsets vs. audio clock across pause/resume and device outputs (`ludic feel`). Human: test calibration flow and verify players can tell whether they were early or late.

### VOC-082: Disarm (Weapon Knock-Away, Snatch & Steal)
- **Layer:** Player Actions & Rules
- **Aliases:** disarm, disarming, disarm counter, weapon knock-away, weapon snatch, weapon steal, weapon drop, knock the weapon away, Expelliarmus
- **Sounds like:** "knock the gun out of their hand", "make enemies drop their weapons", "take the enemy's sword and use it against them", "I want a spell that makes them drop what they're holding"
- **Plain-English meaning:** An action that separates an opponent from their weapon—knocking it to the floor, sending it flying, pulling it into the player's hands, or breaking it—so the fight changes shape instead of only losing health.
- **Player outcome:** A moment of reversal: the threat in front of you suddenly changes, and you may now hold the very thing that was dangerous a second ago.
- **Fits best:** Melee and close-range action, stealth, brawlers, magic duels, and shooters where weapons are physical objects in the world.
- **Avoid / counterproductive when:** Disarmed enemies keep fighting exactly as before (it is just damage with extra steps), weapons are abstract stats rather than visible objects, or the game cannot show clearly that the weapon left the hand.
- **Tradeoffs & risks:** The payoff is the *aftermath*: what the target does next and who reaches the weapon first. Cheap, spammable disarms flatten every fight into "disarm, then win"; random disarm chances on ordinary hits cannot be planned around. Disarming the *player* is memorable but takes control away, so keep recovery quick and rare.
- **Decisions to make:**
  - *Where does the weapon go?* Drops at their feet (they can grab it back: tension), flies a few metres (a race), lands in the player's hands (power fantasy), or breaks (clean, no looting).
  - *What does the target do next?* Fights unarmed, dives for the weapon, runs, surrenders, or calls for help. This is where disarm earns its place; give each disarmed state a visibly different behavior.
  - *How is it triggered?* A counter inside an enemy attack (skill), a dedicated move or spell (simple, needs a cost), hitting the hand or weapon (aim), or a stealth approach (planning). Prefer reliable triggers over a percentage chance.
  - *Who can be disarmed?* Everyone, only armed grunts, never bosses (then show it: a different silhouette or an armored grip), and whether the player can be disarmed too.
  - *What limits it?* A timing window, a cooldown or resource (`VOC-026`), a risk when it misses, or only working from certain angles.
  - *How does the player know it worked?* The weapon visibly leaves the hand with a distinct sound, a short hit stop (`VOC-017`), and a disarmed pose that reads at a glance (`VOC-063`).
- **Settings to tune:** disarm window (start near your parry window and tune by testing), fling distance and arc of the dropped weapon, how long a disarmed enemy waits before going for it, pickup radius, disarm cooldown or cost, and how long the player stays disarmed if enemies can do it too.
- **Versions to try:**
  - *A. Parry-disarm:* a perfectly timed block knocks the weapon to the floor; the enemy dives for it after a short delay. Rewards skill and creates a scramble.
  - *B. Snatch:* a dedicated move or spell pulls the weapon straight into the player's hands, on a cooldown. A clean power fantasy.
  - *C. Knock-away:* a heavy hit to the arm sends the weapon flying; whoever reaches it first keeps it, enemies included. Chaotic and emergent (`VOC-035`).
- **Common mistakes:** no change in enemy behavior after the disarm; random disarm chances; dropped weapons falling through floors or into unreachable spots (`VOC-014`); bosses that are silently immune; disarm animations long enough to stunlock (`VOC-023`).
- **Seen in:** *Superhot* (a punch or a thrown object makes an armed enemy drop their gun, which you can catch in mid-air), *Batman: Arkham City* (the Disarm and Destroy takedown strips a thug's weapon and breaks it), *Assassin's Creed II* (an unarmed counter takes the attacker's weapon), *Hotline Miami* (knocked-down enemies drop their weapons, which you can pick up), *Hogwarts Legacy* (the Expelliarmus spell removes an enemy's weapon, but not a boss's).
- **Related & alternatives:** `VOC-021` (Block & Parry Windows), `VOC-023` (Knockback & Stagger), `VOC-016` (Action Phases), `VOC-017` (Hit Stop), `VOC-014` (Physics & Pickups), `VOC-035` (Systemic Interactions), `VOC-052` (Stealth Rules).
- **Applies to:** `dimension: 2d, 3d` | `genres: action, combat, adventure, stealth, shooter, brawler` | `feelings: powerful, clever, tense` | `stages: 3, 4, 5, 6`
- **Epistemic tier:** Practitioner heuristic (a pattern across shipped action games; see *Seen in*).
- **How to evaluate:** Technical: check that dropped weapons stay reachable and never clip through floors, that every disarmed enemy resolves to a working behavior (no stuck AI), and that disarms cannot chain into a stunlock. Human: watch whether players notice the weapon leave the hand and use the moment without being told.

### VOC-088: Grab & Throw (Enemies and Objects as Projectiles)
- **Layer:** Player Actions & Systems
- **Aliases:** grab, grab and throw, pick up and throw, carry, toss, hurl, grapple throw, gravity gun, inhale and spit
- **Sounds like:** "pick up a bad guy and hurl him at the others", "lift a crate and throw it", "fling stuff around the room"
- **Plain-English meaning:** The player seizes an enemy or object and launches it, turning things in the world, including opponents, into weapons.
- **Player outcome:** Every room becomes an arsenal; using one enemy to knock down others feels clever and powerful.
- **Fits best:** Action platformers, brawlers, physics sandboxes, and immersive sims.
- **Avoid / counterproductive when:** Physics is unreliable enough that throws go wild, or there is nothing interesting to hit.
- **Tradeoffs & risks:** Throwing makes fights systemic (`VOC-035`) but can trivialize them if anything can be thrown at any time. Carried things block the view in 3D and need a clear hold position.
- **Decisions to make:**
  - *What can be grabbed?* Small enemies only, stunned enemies only, marked objects, or everything.
  - *How is it aimed?* Straight ahead, along the stick, with an arc preview, or with auto-aim at the nearest enemy (`VOC-013`).
  - *What does a thrown thing do?* Damage what it hits, knock it down, break, explode, or bounce.
  - *What does carrying cost?* Slower movement, no jumping, or no other attacks.
  - *Can enemies grab the player?*
- **Settings to tune:** grab range and angle, throw speed and arc, damage on impact, how long a grabbed enemy can be held before escaping, and movement speed while carrying.
- **Versions to try:**
  - *A. Pick-up-and-throw:* lift enemies or items overhead and throw them straight ahead.
  - *B. Physics gun:* pull any loose object to a point in front of you and launch it.
  - *C. Swallow and spit:* take in an enemy and fire it back out as a projectile.
- **Common mistakes:** throws that travel through walls (`VOC-014`); no indication of what can be grabbed (`VOC-063`); holding something while being hit with no rule for what happens; throws that are always stronger than attacks, so nothing else gets used.
- **Seen in:** *Super Mario Bros. 2* (pick up enemies and vegetables and throw them), *Half-Life 2* (the Gravity Gun pulls and launches objects), *Kirby* games (inhale an enemy and spit it out).
- **Related & alternatives:** `VOC-014` (Physics & Colliders), `VOC-027` (Projectiles), `VOC-035` (Systemic Interactions), `VOC-023` (Knockback), `VOC-082` (Disarm).
- **Applies to:** `dimension: 2d, 3d` | `genres: action, platformer, brawler, sandbox, shooter` | `feelings: powerful, clever, delighted` | `stages: 3, 4, 5, 6`
- **Epistemic tier:** Practitioner heuristic (a pattern across shipped action games; see *Seen in*).
- **How to evaluate:** Technical: throw every grabbable thing at walls, floors, enemies and the player at different speeds, and check for tunnelling and stuck states. Human: watch whether players use the environment and enemies as weapons without being told.

### VOC-089: Time Dilation (Slow Motion & Bullet Time)
- **Layer:** Rules & Feel
- **Aliases:** slow motion, slow-mo, bullet time, time dilation, focus mode, reflex time, time slow, time stop
- **Sounds like:** "make everything go slow so I can aim", "a power that freezes the world for a second", "time only moves when I move"
- **Plain-English meaning:** Slowing (or stopping) the world while the player keeps acting at near-normal speed, so a dangerous moment becomes a moment of control.
- **Player outcome:** The player feels superhuman and cinematic; chaotic fights become readable and stylish.
- **Fits best:** Shooters, action games, and stylish combat.
- **Avoid / counterproductive when:** Multiplayer (you cannot slow everyone's time), or when slow motion is always available and the game becomes easy.
- **Tradeoffs & risks:** A meter keeps slow motion special; unlimited slow motion changes the genre into a puzzle. Slowing audio and effects sells the moment, but slowing input or aiming makes it feel sluggish.
- **Decisions to make:**
  - *How is it triggered?* A button with a meter, automatically at key moments, or tied to the player's own movement.
  - *What slows?* Enemies and projectiles only, or also the player's movement while aim stays fast.
  - *What limits it?* A draining meter that refills, kills that refill it, or a cooldown (`VOC-026`).
  - *How is it shown and heard?* Colour shift, motion blur, low-pitched audio (`VOC-069`).
- **Settings to tune:** the slow-down factor (for example a quarter or a half), meter size, drain and refill rates, how fast time eases in and out, and whether the player's own speed is also reduced.
- **Versions to try:**
  - *A. Meter bullet time:* a button slows the world while aim stays fast; a meter drains and slowly refills.
  - *B. Time follows you:* the world moves only when the player moves.
  - *C. Automatic slow-mo:* a brief slow down on near misses or final hits only.
- **Common mistakes:** physics and animation that break at low time scales (`VOC-059`); slowing the player's aim along with the world; no clear cue when it ends; audio that stays at normal speed and breaks the effect.
- **Seen in:** *Max Payne* (bullet time), *F.E.A.R.* (reflex time on a meter that refills when unused and can be enlarged), *Superhot* (time moves only when the player moves).
- **Related & alternatives:** `VOC-017` (Hit Stop), `VOC-026` (Cooldowns & Resources), `VOC-059` (Fixed Timestep), `VOC-066` (Assist Modes), `VOC-069` (Reduced Motion).
- **Applies to:** `dimension: 3d, 2d` | `genres: shooter, action, combat` | `feelings: powerful, precise, tense` | `stages: 3, 4, 5`
- **Epistemic tier:** Practitioner heuristic (a pattern across shipped action games; see *Seen in*).
- **How to evaluate:** Technical: run physics, animation, audio and timers at several time scales and confirm they stay consistent. Human: watch whether players save slow motion for the right moments or use it constantly.

### VOC-090: Auto-Attack & One-Input Action
- **Layer:** Player Actions & Design Structure
- **Aliases:** auto-attack, auto-fire, automatic weapons, auto-aim, movement-only combat, survivors-like, bullet heaven
- **Sounds like:** "the player only moves and the weapons shoot by themselves", "dodge through hordes while my guns keep blasting without me pressing anything", "pick upgrades and watch the screen fill with attacks"
- **Plain-English meaning:** Attacks happen on their own on a timer or when enemies come close; the player's skill is in where they move and which upgrades they choose.
- **Player outcome:** Huge spectacle with almost no input; the decisions move to positioning and building a combination of weapons.
- **Fits best:** Survivors-like roguelites, mobile action games, and casual arena games.
- **Avoid / counterproductive when:** The fun should come from aiming or timing attacks, or the build choices are too thin to carry the game.
- **Tradeoffs & risks:** Taking aiming away lowers the skill floor and moves all depth into builds and movement (`VOC-031`, `VOC-032`). Without strong build synergies, runs feel the same (`VOC-043`).
- **Decisions to make:**
  - *What triggers attacks?* A timer, nearest enemy in range, or direction of movement.
  - *Who aims?* Automatic targeting, facing direction, or an optional manual aim.
  - *What does the player decide?* Movement, upgrade picks, and perhaps when to use one active ability.
  - *How do weapons combine?* Synergies and evolutions are where depth lives.
- **Settings to tune:** attack intervals, target selection (nearest, strongest, random), enemy count and spawn rate over time (`VOC-055`), upgrade choices offered per level, and screen-clutter limits (`VOC-064`).
- **Versions to try:**
  - *A. Pure auto:* movement only; weapons fire on their own.
  - *B. Auto with one active:* weapons fire on their own plus one button for a dash or bomb.
  - *C. Optional manual aim:* automatic by default with manual aim for players who want it.
- **Common mistakes:** so many effects that the player loses sight of their character; upgrades that are only bigger numbers; no meaningful choice between upgrade options; difficulty that only adds more health to enemies (`VOC-028`).
- **Seen in:** *Vampire Survivors* (weapons attack automatically; the player moves and chooses upgrades), *Brotato* (weapons fire automatically by default, with an optional manual aim).
- **Related & alternatives:** `VOC-043` (Run-Based Play), `VOC-042` (Progression), `VOC-031` (Orthogonal Differentiation), `VOC-055` (Encounter Directors), `VOC-064` (HUD & Clutter).
- **Applies to:** `dimension: 2d, 3d` | `genres: roguelite, action, arcade, casual` | `feelings: powerful, delighted, strategic` | `stages: 2, 3, 4, 5`
- **Epistemic tier:** Practitioner heuristic (a pattern across shipped survivors-like games; see *Seen in*).
- **How to evaluate:** Technical: simulate long runs with bots to check spawn pacing, performance with many effects (`VOC-081`), and dominant builds (`ludic sim`). Human: ask players which upgrade choice was hardest, and whether runs felt different.

### VOC-091: Possession, Mind Control & Capture
- **Layer:** Player Actions & Systems
- **Aliases:** possession, possess, mind control, body swap, capture, hijack, puppet, take over
- **Sounds like:** "jump into an enemy and control it", "take over a guard to get past a door", "use another creature's abilities for a while"
- **Plain-English meaning:** The player temporarily takes control of another character or creature, using its body, abilities and access instead of their own.
- **Player outcome:** Every enemy becomes a possible tool or disguise; the player feels clever when the right host solves a problem.
- **Fits best:** Puzzle platformers, stealth games, and adventure games with varied creatures.
- **Avoid / counterproductive when:** Hosts are too similar to matter, or possession is so strong that ordinary play is never needed.
- **Tradeoffs & risks:** Every possessable creature needs controls, animation and level support; the payoff is variety. Leaving the player's own body vulnerable while possessing adds tension.
- **Decisions to make:**
  - *Who can be possessed?* Any enemy, certain types, or only weakened ones.
  - *What happens to your own body?* It stays behind and can be attacked, or disappears.
  - *How long does it last?* Until you leave, until the host dies, or on a timer.
  - *What does each host give?* Movement, weapons, access (keys, uniforms), or a disguise (`VOC-098`).
  - *What stops you?* Range, line of sight, special blockers in the level.
- **Settings to tune:** possession range, how long entering and leaving takes, duration limit, and how fast control returns when the host dies.
- **Versions to try:**
  - *A. Chant from cover:* possess a nearby enemy while your body stays defenceless behind.
  - *B. Capture and use:* throw something at a creature to take it over and use its abilities.
  - *C. Short hijack:* take over an enemy for a few seconds to open a door or attack its friends (`VOC-097`).
- **Common mistakes:** possessed creatures that control worse than they should; unclear which creatures can be possessed (`VOC-063`); losing the player's body with no way back; hosts that make the player's own abilities pointless.
- **Seen in:** *Oddworld: Abe's Oddysee* (Abe chants to possess Sligs while his own body stays defenceless; chant suppressors stop him), *Super Mario Odyssey* (Cappy captures enemies and objects so Mario can use their abilities).
- **Related & alternatives:** `VOC-087` (Transformation), `VOC-097` (Infighting & Charm), `VOC-098` (Disguise), `VOC-052` (Stealth Rules), `VOC-036` (Puzzle Structures).
- **Applies to:** `dimension: 2d, 3d` | `genres: puzzle, platformer, stealth, adventure, action` | `feelings: clever, curious, powerful, delighted` | `stages: 3, 4, 5, 6`
- **Epistemic tier:** Practitioner heuristic (a pattern across shipped games; see *Seen in*).
- **How to evaluate:** Technical: possess every host type in tight spaces, mid-air and in combat, and confirm control returns correctly when a host dies. Human: watch whether players think of possession on their own when stuck.
