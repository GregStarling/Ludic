---
id: LUDIC-V01
title: Vocabulary — Controls, Movement & Camera
category: vocabulary
license: CC-BY-4.0
stages: [3, 4, 5, 6, 8]
summary: Decision-oriented concepts for input handling, locomotion feel, traversal verbs, camera framing, physics contacts, and vehicle handling.
---

# Controls, Movement & Camera (`LUDIC-V01`)

How player intent turns into responsive motion, spatial perception, and physical interaction (`LUDIC-F01`, `LUDIC-F02`). For troubleshooting broken feel, see `LUDIC-M13` (`SYM-01`–`SYM-06`, `SYM-14`–`SYM-15`).

---

### VOC-001: Coyote Time (Jump Grace)
- **Layer:** Rules & Feel
- **Aliases:** jump grace, ledge forgiveness, late jump window, edge grace period
- **Sounds like:** "I just walked off the ledge and pressed jump, but it did nothing", "I swear I pressed jump at the edge", "make jumping forgiving without making the game easy"
- **Plain-English meaning:** A brief grace period after leaving a walkable surface during which a normal jump input is still accepted.
- **Player outcome:** Ledge jumps feel fair and responsive instead of failing by 1–2 frames of human timing variance.
- **Fits best:** 2D and 3D platformers, action-adventure, and traversal games with frequent ledge runs.
- **Avoid / counterproductive when:** Turn-based or grid games, strict physical balance puzzles where exact contact matters, or when tuned so long that players visibly jump out of mid-air and lose trust in edges.
- **Tradeoffs & risks:** Must cancel immediately once used so it never grants an unintended double jump; overly generous windows soften precision gaps.
- **Related & alternatives:** `VOC-002` (Input Buffering — for pressing jump *early* before landing), `VOC-003` (Variable Jump Height), `SYM-01`.
- **Applies to:** `dimension: 2d, 3d` | `genres: platformer, action, adventure` | `feelings: precise, powerful` | `stages: 3, 4, 5`
- **Epistemic tier:** Practitioner heuristic (Maddy Thorson, *Celeste & Forgiveness*; 80–120 ms is a common starting hypothesis, not a universal default).
- **How to evaluate:** Technical: verify normal jump, late jump inside window, expired jump outside window, and single-use reset (`ludic feel`). Human: observe whether ledge misses feel fair without making gaps trivial.

### VOC-002: Input Buffering (Jump Buffering)
- **Layer:** Rules & Feel
- **Aliases:** jump buffering, jump forgiveness, action queue, input queue, pre-landing jump
- **Sounds like:** "I pressed jump just before landing and it ignored me", "I pressed attack right before recovery ended and nothing happened", "eaten inputs"
- **Plain-English meaning:** Remembering a player's recent input for a short window and executing it automatically as soon as the action becomes legal.
- **Player outcome:** Fast rhythmic play feels snappy and reliable instead of dropping presses that arrived 2 frames early.
- **Fits best:** Platformers, action combat, fighting games, and rhythm-adjacent responsiveness.
- **Avoid / counterproductive when:** Deliberate turn-based or menu-heavy strategy where accidental queued clicks cause costly mistakes, or when buffer windows exceed ~150 ms and trigger stale unintended actions.
- **Tradeoffs & risks:** Buffers must expire cleanly and flush on state interrupts (damage, pause, menu open) so phantom actions never fire late.
- **Related & alternatives:** `VOC-001` (Coyote Time), `VOC-024` (Combo & Cancel Windows), `SYM-01`, `SYM-02`.
- **Applies to:** `dimension: 2d, 3d` | `genres: platformer, action, combat, rhythm` | `feelings: precise, powerful` | `stages: 3, 4, 5`
- **Epistemic tier:** Practitioner heuristic (Swink, *Game Feel*; Thorson, *Celeste & Forgiveness*).
- **How to evaluate:** Technical: press jump 3 frames before touchdown and confirm execution on landing frame (`ludic feel`). Human: check whether rapid sequences feel crisp without accidental extra moves.

### VOC-003: Variable Jump Height & Jump Arc Shaping
- **Layer:** Rules & Feel
- **Aliases:** jump cut, asymmetric gravity, fall multiplier, apex hang-time, jump arc, air control, floaty jump
- **Sounds like:** "a quick tap should make a small jump and holding should make a high one", "the jump feels too floaty", "I want jumping to feel more floaty, but not slow", "I want more control while in the air"
- **Plain-English meaning:** Shaping rise, apex, and descent separately—typically cutting upward velocity on early button release and increasing gravity during descent, paired with tuned mid-air horizontal control.
- **Player outcome:** Jumping feels crisp, expressive, and predictable across both short hops and full leaps.
- **Fits best:** Platformers, action-adventure, and side-scrolling or 3D jump challenges.
- **Avoid / counterproductive when:** Deliberate high-commitment jumps (e.g., classic fixed-arc action where committing to a jump is the central risk) or realistic low-gravity space sims where floatiness is the intended fantasy.
- **Tradeoffs & risks:** High fall gravity improves snappiness but shortens reaction time for landing hazards; high air control forgives mistakes but lowers jump commitment.
- **Related & alternatives:** `VOC-001` (Coyote Time), `VOC-004` (Acceleration & Momentum), `SYM-04`.
- **Applies to:** `dimension: 2d, 3d` | `genres: platformer, action, adventure` | `feelings: precise, powerful, delighted` | `stages: 3, 4, 5`
- **Epistemic tier:** Practitioner heuristic (Swink, *Game Feel*; `LUDIC-M13` `SYM-04`).
- **How to evaluate:** Technical: compare tap vs. hold height, rise time vs. fall time, and air time in `ludic feel` across variants. Human: test clearing both low ceilings and wide gaps without coaching.

### VOC-004: Acceleration, Deceleration, Momentum & Friction
- **Layer:** Rules & Feel
- **Aliases:** traction, drag, inertia, turnaround boost, stopping distance, turn rate, locomotion envelope, character weight, heavy movement
- **Sounds like:** "I want movement to start slowly and build speed", "I want the character to slide a little after releasing controls", "I want turning to feel instant, not like driving a boat", "I want the character to feel heavier without making the controls frustrating"
- **Plain-English meaning:** Governing how quickly velocity builds up, carries through direction changes, and settles to a stop across different surfaces or media.
- **Player outcome:** Communicates character weight, surface identity (ice vs. grass vs. mud), and precision of stops and turns.
- **Fits best:** Almost any continuous-movement game—action, platforming, top-down, driving, and traversal.
- **Avoid / counterproductive when:** Discrete grid/tile puzzles where continuous momentum undermines exact spatial reasoning, or when low friction causes unintended platform overshoots (`SYM-05`).
- **Tradeoffs & risks:** Instant acceleration/deceleration maximizes precision but can look stiff without lean/dust cues; heavy inertia creates weighty fantasy (`LUDIC-P07`) at the cost of nimble evasion.
- **Related & alternatives:** `VOC-003` (Jump Arc), `VOC-015` (Vehicle Handling), `VOC-062` (Follow-Through & Easing), `SYM-05`.
- **Applies to:** `dimension: 2d, 3d` | `genres: platformer, action, adventure, racing, simulation` | `feelings: precise, powerful, relaxed` | `stages: 3, 4, 5`
- **Epistemic tier:** Practitioner heuristic (Swink, *Game Feel*, ADSR motion envelope; `LUDIC-F02`).
- **How to evaluate:** Technical: measure `input_to_motion`, `stop_frames`, and `stop_distance` (`ludic feel`). Human: observe whether stops align with platform widths and match target weight.

### VOC-005: Input Mapping, Deadzone, Response Curve & Normalization
- **Layer:** Technical Implementation & Feel
- **Aliases:** input binding, stick deadzone, sensitivity curve, axial vs radial deadzone, input vector normalization, press hold release, toggle
- **Sounds like:** "I push the stick a little and the character barely moves or drifts on its own", "diagonal movement is faster than straight movement", "aiming feels twitchy on controller"
- **Plain-English meaning:** Translating raw keyboard, mouse, controller, or touch signals cleanly into game intent—filtering stick drift via radial deadzones, shaping analog sensitivity curves, and normalizing diagonal vectors so speed stays equal in all directions.
- **Player outcome:** Controls feel trustworthy, consistent across directions, and comfortable on every supported input device.
- **Fits best:** Every interactive game with analog sticks, diagonal movement, camera aiming, or multi-device support.
- **Avoid / counterproductive when:** Never skip basic normalization when equal omnidirectional speed is intended; avoid heavy response-curve smoothing on raw mouse aiming where 1:1 muscle memory is expected.
- **Tradeoffs & risks:** Oversized deadzones eat subtle stealth walks; raw unsmoothed thumbsticks feel twitchy; context-sensitive single buttons need clear priority rules when two targets overlap.
- **Related & alternatives:** `VOC-067` (Input Remapping & Hold/Toggle), `SYM-02`, `SYM-03`.
- **Applies to:** `dimension: 2d, 3d` | `genres: all` | `feelings: precise, relaxed` | `stages: 3, 4, 5, 8`
- **Epistemic tier:** Established craft (cross-platform input engineering; `LUDIC-F07`).
- **How to evaluate:** Technical: verify diagonal speed equals cardinal speed (`sqrt(dx^2 + dy^2) <= 1`), zero idle drift inside deadzone, and identical responsiveness across 30/60+ fps (`ludic feel`). Human: test on keyboard, gamepad, and touch if supported.

### VOC-006: Grid-Based vs. Continuous Movement & Snapping
- **Layer:** Rules & Presentation
- **Aliases:** tile-based movement, discrete movement, snap movement, snap points, click-to-move, point-and-click
- **Sounds like:** "I want movement on a fixed grid", "I want players to build structures that actually fit together", "I want to click where to move instead of holding keys"
- **Plain-English meaning:** Constraining motion or placement to discrete cells, slots, or valid snap points—versus free continuous space—paired with readable previews before committing.
- **Player outcome:** Removes fussy micro-alignment errors so player attention stays on spatial reasoning, tactics, or building.
- **Fits best:** Puzzles, tactics, turn-based RPGs, board games, builders, factory/management sims, and classic roguelikes.
- **Avoid / counterproductive when:** Kinesthetic action games whose joy is fluid analog steering, or when aggressive snapping fights deliberate freehand placement in creative sandboxes.
- **Tradeoffs & risks:** Grid rules simplify collision and solvability checks dramatically, but need smooth visual interpolation or clear preview feedback so transitions don't feel jarring.
- **Related & alternatives:** `VOC-036` (Spatial Puzzles), `VOC-039` (Positioning & Zone of Control), `VOC-041` (Construction Systems).
- **Applies to:** `dimension: 2d, 3d` | `genres: puzzle, strategy, tactics, simulation, builder, rpg` | `feelings: clever, strategic, creative, relaxed` | `stages: 3, 4, 5`
- **Epistemic tier:** Established craft.
- **How to evaluate:** Technical: verify legal/illegal cell occupancy, diagonal rules, and placement preview accuracy. Human: check whether players effortlessly predict where a piece or unit will land.

### VOC-007: Dash, Dodge Roll & Stamina Constraints
- **Layer:** Player Actions & Rules
- **Aliases:** burst movement, dodge, evade, sprint, stamina resource, ability charge
- **Sounds like:** "I want to launch in a direction then recover", "I want a quick dodge that can't be spammed forever", "I want a sprint with a tradeoff"
- **Plain-English meaning:** A brief burst of mobility or evasion governed by cooldown, charges, recovery, or a regenerating stamina pool so timing and commitment matter.
- **Player outcome:** Creates kinetic bursts of agency, spacing control, and tense offense-vs.-defense tradeoffs.
- **Fits best:** Action combat, precision platformers, top-down shooters, and high-tempo traversal games.
- **Avoid / counterproductive when:** Calm exploration or cozy games where stamina depletion turns walking into a chore (`LUDIC-P07`), or when a dash makes basic movement feel sluggish by contrast.
- **Tradeoffs & risks:** Too generous a dodge trivializes enemy patterns; punishing stamina lockouts cause frustration when players can't tell why an action didn't fire.
- **Related & alternatives:** `VOC-022` (Invulnerability Frames), `VOC-026` (Cooldowns vs. Charges vs. Stamina), `VOC-008` (Traversal & Parkour).
- **Applies to:** `dimension: 2d, 3d` | `genres: action, platformer, adventure, combat` | `feelings: powerful, tense, precise` | `stages: 3, 4, 5`
- **Epistemic tier:** Practitioner heuristic.
- **How to evaluate:** Technical: verify dash distance, direction lock/steering, reset rules, and stamina regeneration under rapid presses. Human: check whether dodging creates tense timing decisions rather than mindless spamming.

### VOC-008: Traversal Verbs (Double Jump, Wall Jump, Mantle, Grapple, Glide)
- **Layer:** Player Actions & Rules
- **Aliases:** multi-jump, air jump, ledge grab, wall slide, vault, climb, parkour, tethering, grappling, flight, swimming, procedural handholds
- **Sounds like:** "I want to jump again in the air", "I want the player to climb, vault, or swing through the environment", "I want obstacles to become playful movement opportunities"
- **Plain-English meaning:** Secondary mobility verbs that interact with walls, ledges, air, or anchor points to chain movement through space.
- **Player outcome:** Transforms static geometry from barriers into expressive playgrounds and unlocks exploration progression (`VOC-047`).
- **Fits best:** Platformers, action-adventure, exploration, metroidvanias, and movement-focused sandboxes.
- **Avoid / counterproductive when:** The base walk and single jump are not yet fun (`LUDIC-P03`), or when extra traversal abilities invalidate carefully designed spatial puzzles or sightlines.
- **Tradeoffs & risks:** Every traversal mode adds edge cases (surface eligibility, cancellation, camera clipping, moving platforms). Build and prove one verb deeply (`LUDIC-P04`) before stacking five.
- **Related & alternatives:** `VOC-001` (Coyote Time), `VOC-009` (Corner Correction & Moving Platforms), `VOC-047` (Ability Gating).
- **Applies to:** `dimension: 2d, 3d` | `genres: platformer, adventure, action, sandbox` | `feelings: powerful, curious, delighted, precise` | `stages: 3, 4, 5, 6`
- **Epistemic tier:** Practitioner heuristic.
- **How to evaluate:** Technical: verify reset conditions, eligible surfaces, cancel transitions, and no geometry clipping (`ludic verify-play`). Human: observe whether players spontaneously chain movement for fun even without a goal (`LUDIC-P03`).

### VOC-009: Corner Correction, Step Handling & Moving-Platform Momentum
- **Layer:** Technical Implementation & Feel
- **Aliases:** ledge nudge, head bonk correction, step height, step offset, moving-platform velocity transfer, ground snapping
- **Sounds like:** "the character catches on the edge of platforms", "my head barely clips a ceiling corner and kills my jump", "jumping off a moving platform feels weird"
- **Plain-English meaning:** Small geometric forgiveness adjustments that nudge a character past tiny corner snags or stairs and carry platform motion coherently across steps and jumps.
- **Player outcome:** Movement feels effortless and fair without inexplicable snags on tiny seams or awkward stalls on elevators.
- **Fits best:** 2D/3D platformers, third/first-person action, and any level with stairs, tight gaps, or moving platforms.
- **Avoid / counterproductive when:** Precision physics contraption games where exact rigid-body contact is the point, or when large step offsets let players skip intended barriers.
- **Tradeoffs & risks:** Poorly clamped corner nudges can teleport players into walls; test tight corridors and corners explicitly.
- **Related & alternatives:** `VOC-014` (Colliders & CCD), `VOC-001` (Coyote Time), `SYM-06`.
- **Applies to:** `dimension: 2d, 3d` | `genres: platformer, action, adventure` | `feelings: precise, powerful` | `stages: 4, 5, 8`
- **Epistemic tier:** Practitioner heuristic (Thorson, *Celeste & Forgiveness*).
- **How to evaluate:** Technical: test grazing corners, tile seams, stairs, and jumping/landing on moving platforms at 30 and 60 fps (`ludic verify-play`). Human: verify movement feels clean without visible snapping artifacts.

### VOC-010: Camera Perspective & Framing (First-Person, Third-Person, Top-Down, Side, Isometric)
- **Layer:** Presentation & Rules
- **Aliases:** fixed camera, follow camera, orthographic vs perspective, field of view (FOV), dynamic FOV, zoom, camera zoom, camera framing, split screen
- **Sounds like:** "how should the player see the game world?", "players can't judge jump depth", "I don't know if this should be top-down or side view", "the camera should make this chase feel more intense"
- **Plain-English meaning:** Selecting viewpoint, projection, and framing based on the spatial information players need for their next ten seconds of decisions.
- **Player outcome:** Makes distances, threats, affordances, and scale legible without fighting the camera.
- **Fits best:** Fundamental Stage 2–3 decision for every visual game.
- **Avoid / counterproductive when:** Choosing a camera purely for cinematic flair (e.g., dramatic 3D perspective for a precision grid puzzle where orthographic top-down reads cleanly) or distorting FOV so targets shrink or induce nausea.
- **Tradeoffs & risks:** First-person maximizes immersion and spatial focus but hides body awareness/surroundings; fixed/top-down maximizes tactical overview but reduces intimacy; isometric can obscure height without drop shadows or indicators.
- **Related & alternatives:** `VOC-011` (Look-Ahead, Deadzone & Damping), `VOC-012` (Camera Occlusion), `SYM-14`, `SYM-15`.
- **Applies to:** `dimension: 2d, 3d` | `genres: all` | `feelings: precise, curious, strategic, tense, relaxed` | `stages: 2, 3, 4`
- **Epistemic tier:** Established craft (`LUDIC-F01` Three Cs; Itay Keren; John Nesky).
- **How to evaluate:** Technical: capture key gameplay beats at target aspect ratios (`ludic compare`). Human: check whether first-time players accurately judge distance, scale, and incoming threats.

### VOC-011: Camera Look-Ahead, Deadzone & Smoothing (Damping)
- **Layer:** Presentation & Feel
- **Aliases:** camera lag, follow smoothing, platform snapping, camera offset, camera window, camera follow, rigid vs damped camera, look-ahead camera
- **Sounds like:** "I keep running into things I couldn't see ahead", "the camera moves too fast and makes me dizzy", "I want the camera to follow smoothly without feeling disconnected", "the camera should make this chase feel more intense"
- **Plain-English meaning:** Giving the player a small movement deadzone so micro-adjustments don't bob the view, shifting framing forward in the direction of travel or aim, and smoothing motion gently.
- **Player outcome:** Upcoming hazards and landmarks appear in time to react while keeping motion comfortable and grounded.
- **Fits best:** Side-scrollers, top-down action, racing, exploration, and 3D follow-camera games.
- **Avoid / counterproductive when:** Fixed-screen puzzles, static board games, or rapid reversal arenas where heavy look-ahead whips back and forth and causes motion sickness.
- **Tradeoffs & risks:** Excessive damping hides sudden reversals; aggressive look-ahead swings disorient players in tight spaces—always pair with reduced-motion options (`VOC-069`).
- **Related & alternatives:** `VOC-010` (Camera Perspective), `VOC-012` (Camera Collision), `VOC-069` (Reduced Motion), `SYM-15`.
- **Applies to:** `dimension: 2d, 3d` | `genres: platformer, action, adventure, racing` | `feelings: precise, curious, relaxed` | `stages: 4, 5, 8`
- **Epistemic tier:** Practitioner heuristic (Itay Keren, *Scroll Back*, GDC 2015; `LUDIC-M15`).
- **How to evaluate:** Technical: test reversals, jumps, corners, and hazard lead-time (`ludic compare`). Human: confirm players spot hazards early with zero eye strain or dizziness.

### VOC-012: Camera Collision & Occlusion Handling
- **Layer:** Presentation & Technical Implementation
- **Aliases:** spring arm, camera wall clipping, obstacle avoidance, occluder fade, dithered foreground fade
- **Sounds like:** "the camera moves into walls or hides my character", "trees block the view of my character"
- **Plain-English meaning:** Detecting geometry between the camera and the player and either pulling the camera forward smoothly or fading/dithering obstructing scenery.
- **Player outcome:** The player never loses sight of their character or active hazards in tight corners or forests.
- **Fits best:** 3D third-person games, isometric/top-down games with tall walls, roofs, or foliage.
- **Avoid / counterproductive when:** Unneeded in flat 2D side-scrollers without foreground occlusion or first-person views; avoid abrupt zoom snaps on tiny decorative props (filter thin props out of camera collision layers).
- **Tradeoffs & risks:** Pulling the camera tightly into a corner can abruptly change framing; fading foreground geometry preserves framing in isometric/top-down games cleanly.
- **Related & alternatives:** `VOC-011` (Camera Damping), `VOC-014` (Collision Layers), `SYM-15`.
- **Applies to:** `dimension: 2d, 3d` | `genres: action, adventure, rpg, stealth, tactics` | `feelings: precise, curious` | `stages: 4, 5, 8`
- **Epistemic tier:** Established craft (John Nesky, *50 Game Camera Mistakes*, GDC; `LUDIC-M15`).
- **How to evaluate:** Technical: back into corners, under low arches, and behind pillars and capture frames (`ludic compare`). Human: verify the character stays readable without sudden camera whips.

### VOC-013: Lock-On Targeting, Aim Assist & Raycasts
- **Layer:** Controls & Technical Implementation
- **Aliases:** target lock, soft lock, aim magnetism, bullet magnetism, reticle friction, raycast, line query
- **Sounds like:** "I want to lock onto an enemy and circle around them", "aiming with a controller feels impossible", "check what is directly in front of my aim"
- **Plain-English meaning:** Explicit rules that help players acquire or track targets (lock-on focus, gentle controller reticle friction, or line-of-sight queries).
- **Player outcome:** Keeps combat and interaction focused on positioning, timing, and tactics rather than fighting thumbstick micro-aim.
- **Fits best:** Third-person melee action (lock-on), gamepad/touch shooters (aim assist), and interaction prompts (raycasts).
- **Avoid / counterproductive when:** Competitive mouse precision shooters where hidden aim magnetism feels intrusive or unfair, or when auto-lock steals control from the target the player actually wanted.
- **Tradeoffs & risks:** Lock-on needs clean target switching, range drop-off, and instant manual release; make assist levels transparent and configurable (`VOC-066`).
- **Related & alternatives:** `VOC-027` (Projectile vs. Hitscan), `VOC-066` (Assist Modes), `SYM-03`.
- **Applies to:** `dimension: 2d, 3d` | `genres: action, combat, shooter, adventure` | `feelings: powerful, precise` | `stages: 3, 4, 5, 8`
- **Epistemic tier:** Practitioner heuristic.
- **How to evaluate:** Technical: test target acquisition, switching, occlusion drop-off, and mouse vs. gamepad parity. Human: observe whether aiming feels helpful without wresting agency away.

### VOC-014: Kinematic vs. Rigid-Body Physics, Colliders, Triggers & CCD
- **Layer:** Technical Implementation
- **Aliases:** character controller, rigid body, kinematic movement, collider, collision shape, collision layer, collision mask, trigger volume, overlap volume, force, impulse, physics joint, constraint, buoyancy, restitution, bounce, continuous collision detection (CCD), swept collision
- **Sounds like:** "I want grabbing and throwing objects to feel physical", "fast objects pass through walls", "items should be picked up without blocking movement", "should my character use physics or scripted movement?"
- **Plain-English meaning:** Choosing between predictable script-driven (**kinematic**) movement and force-driven (**rigid-body**) simulation, pairing each with clean collision shapes, layer filters, non-solid trigger volumes, and continuous collision checks for fast movers.
- **Player outcome:** Predictable hero controls combined with believable physical reactions where physics actually adds fun.
- **Fits best:** Action, platformers (usually kinematic hero + selective physics props), physics puzzles, vehicles, and interactive toys.
- **Avoid / counterproductive when:** Using full rigid-body physics for a snappy platformer character (often causes awkward bounces and edge snags) or running expensive CCD/mesh colliders on every static prop.
- **Tradeoffs & risks:** Visual shapes often need simpler, slightly forgiving colliders; separate collision layers prevent pickups or particles from blocking movement; test physics at fixed timesteps (`VOC-059`).
- **Related & alternatives:** `VOC-009` (Corner Correction), `VOC-059` (Fixed Timestep), `SYM-06`, `SYM-08`. Proven libraries by platform: `LUDIC-M20`.
- **Applies to:** `dimension: 2d, 3d` | `genres: platformer, action, puzzle, simulation, racing, sandbox` | `feelings: precise, powerful, delighted` | `stages: 4, 5, 8`
- **Epistemic tier:** Established craft (e.g., Godot *Physics introduction*, Unity/Unreal character controller docs).
- **How to evaluate:** Technical: visualize collider wireframes, test high-speed impacts and layer filtering at 30 and 60 fps (`ludic verify-play`). Human: verify physical contacts match visual expectations.

### VOC-015: Arcade vs. Simulation Vehicle Handling, Traction, Slip & Drift
- **Layer:** Rules & Feel
- **Aliases:** grip, slip angle, drifting, speed-sensitive steering, braking, racing line, boost meter, tire compression, suspension travel, lap, split time
- **Sounds like:** "I want a car to slip sideways through corners like a toy, not a realistic simulator", "faster speeds should make turning riskier", "I want a boost that rewards taking corners well"
- **Plain-English meaning:** Choosing a point on the spectrum from expressive, forgiving arcade handling to multi-spring physical tire/suspension simulation, centered on readable grip, slip, drift recovery, and cornering tradeoffs.
- **Player outcome:** Driving feels controllable, expressive, and learnable, where speed vs. cornering line becomes an engaging decision.
- **Fits best:** Racing, kart/arcade driving, vehicle traversal, and stunt/delivery games.
- **Avoid / counterproductive when:** Adding a 120 Hz tire-and-suspension simulation when a 4-parameter arcade curve delivers the intended toy feel faster and more predictably (treat high-rate spring sims as specialized vehicle-sim examples, not defaults).
- **Tradeoffs & risks:** Realistic tire physics can punish keyboard/gamepad players without steering assists; arcade drift needs clear entry, counter-steer, and recovery cues so players never spin out mysteriously.
- **Related & alternatives:** `VOC-004` (Momentum & Friction), `VOC-011` (Camera Look-Ahead), `VOC-033` (Risk/Reward). Proven vehicle libraries by platform: `LUDIC-M20`.
- **Applies to:** `dimension: 2d, 3d` | `genres: racing, action, simulation, sandbox` | `feelings: powerful, precise, tense, delighted` | `stages: 3, 4, 5`
- **Epistemic tier:** Practitioner heuristic (separate tire/suspension spring frequency examples are project-specific anecdotes, not universal requirements).
- **How to evaluate:** Technical: test broad corner, tight corner, recovery, and keyboard vs. gamepad curves on the same test track (`ludic compare`). Human: ask players which handling profile feels controllable and joyful, not which looks most realistic.

### VOC-083: Stomp, Pogo & Bounce Attacks
- **Layer:** Player Actions & Feel
- **Aliases:** stomp, head stomp, goomba stomp, pogo, pogo jump, pogo bounce, down-strike, downward thrust, nail-bounce, shovel drop, bounce attack
- **Sounds like:** "jump on top of enemies to squash them", "hit downward in the air and spring back up", "use enemies as stepping stones across a pit"
- **Plain-English meaning:** Landing on, or striking downward into, an enemy or hazard defeats or damages it and launches the player back upward, so attacking and moving become the same action.
- **Player outcome:** Enemies and spikes stop being only obstacles and become springboards; bouncing from one to the next feels skillful and lets levels ask for midair routes.
- **Fits best:** 2D and 3D platformers, action platformers, and metroidvanias.
- **Avoid / counterproductive when:** The camera hides what is below the player, enemies are too tall or round to land on reliably, or the game is about grounded, deliberate combat.
- **Tradeoffs & risks:** A generous bounce makes long bounce runs easy and joyful but can trivialize pits; a strict one adds mastery but punishes near misses. Decide early whether hazards can be bounced on, because level design depends on it.
- **Decisions to make:**
  - *How is it triggered?* Simply landing on top (stomp), or a dedicated down-attack in midair (pogo).
  - *What can you bounce on?* Enemies only, also hazards like spikes, also projectiles or special objects. Mark bounceable things visibly (`VOC-063`).
  - *How high is the bounce, and can the player add to it?* Holding jump for a higher bounce gives control; a fixed bounce is easier to design around.
  - *What happens to the target?* Defeated, damaged, stunned, or unharmed (used purely as a platform).
  - *What can't be bounced on?* Spiked or armored enemies teach the player to read before landing.
- **Settings to tune:** bounce height (fixed and held), how far below the player a down-strike reaches, the width of the landing check compared with the enemy's sprite, a brief invulnerability on contact (`VOC-022`), and whether bouncing restores air moves such as a dash or double jump.
- **Versions to try:**
  - *A. Classic stomp:* landing on an enemy's head defeats it and gives a small bounce; holding jump bounces higher.
  - *B. Pogo strike:* a dedicated downward attack bounces off enemies and spikes alike, opening routes over hazard floors.
  - *C. Bounce that refreshes:* every bounce restores the dash or double jump, so skilled players can stay airborne for long chains.
- **Common mistakes:** a landing check narrower than the sprite, so stomps that look right fail; touching an enemy's side hurting the player when the player was clearly coming down on it; no way to tell which surfaces are bounceable; a bounce too low to clear the next gap.
- **Seen in:** *Super Mario Bros.* (stomping on enemies), *Hollow Knight* (a downward nail strike bounces off enemies, spikes and some objects, called the pogo), *Shovel Knight* (the Shovel Drop, after the downward thrust in *Zelda II* and *DuckTales*).
- **Related & alternatives:** `VOC-003` (Jump Arc), `VOC-008` (Traversal Verbs), `VOC-022` (i-Frames), `VOC-018` (Hitboxes), `VOC-063` (Readability).
- **Applies to:** `dimension: 2d, 3d` | `genres: platformer, action, adventure` | `feelings: precise, powerful, delighted` | `stages: 3, 4, 5`
- **Epistemic tier:** Practitioner heuristic (a pattern across shipped platformers; see *Seen in*).
- **How to evaluate:** Technical: test landing on enemy edges, centers and corners at several fall speeds, and confirm that side contact and top contact resolve as designed. Human: watch whether players start chaining bounces on their own and whether failed stomps feel fair.

### VOC-084: Gravity Manipulation (Flip, Shift & Local Gravity)
- **Layer:** Rules & Feel
- **Aliases:** gravity flip, gravity reversal, gravity shift, gravity switch, wall walking, ceiling walking, planetoid gravity, gravity fields, zero gravity
- **Sounds like:** "fall upward onto the ceiling", "walk up walls when I turn the world", "each little planet pulls you toward it"
- **Plain-English meaning:** Letting the player change which way is "down", for themselves, for objects, or for the whole level, so the same space can be crossed in new directions.
- **Player outcome:** Familiar rooms become fresh puzzles; the player feels clever when a reorientation reveals the way forward.
- **Fits best:** Puzzle platformers, action platformers, and 3D exploration games.
- **Avoid / counterproductive when:** The camera or controls cannot keep up with the new orientation, players lose track of up and down, or motion sensitivity is not considered (`VOC-069`).
- **Tradeoffs & risks:** Flipping instead of jumping is elegant but replaces a familiar verb, so teach it early. Free gravity in 3D is spectacular but hard to read; fixed directions are easier to design levels for.
- **Decisions to make:**
  - *Who is affected?* Only the player, chosen objects, or the whole world.
  - *How many directions?* Two (flip up and down), four (walls too), or any direction.
  - *When can it be used?* Only while standing on a surface, also in midair, or only at switches in the level.
  - *What does the camera do?* Rotate with the player, stay fixed, or rotate smoothly with a delay (`VOC-010`, `VOC-011`).
  - *Does it replace jumping or sit alongside it?*
- **Settings to tune:** time to reach full falling speed after a flip, camera rotation speed, whether momentum carries through a flip, how many flips are allowed in midair, and a short delay before the next flip.
- **Versions to try:**
  - *A. Flip instead of jump:* the player cannot jump and reverses gravity while standing on a surface.
  - *B. Wall turns:* stepping onto marked surfaces turns the world so walls become floors.
  - *C. Planetoids:* small bodies each pull the player toward their centre, so running around them is natural.
- **Common mistakes:** a camera that flips instantly and disorients; no clear cue for which way is currently down; flips that can be spammed to hover indefinitely; levels that only work one way because flipping was added late.
- **Seen in:** *VVVVVV* (no jump; the player flips gravity while standing on a surface), *Super Mario Galaxy* (small planets with their own gravity), *Gravity Rush* (the player shifts the direction of gravity).
- **Related & alternatives:** `VOC-003` (Jump Arc), `VOC-008` (Traversal Verbs), `VOC-010` (Camera Perspective), `VOC-069` (Reduced Motion), `VOC-036` (Puzzle Structures).
- **Applies to:** `dimension: 2d, 3d` | `genres: platformer, puzzle, action, adventure` | `feelings: clever, curious, delighted, precise` | `stages: 3, 4, 5`
- **Epistemic tier:** Practitioner heuristic (a pattern across shipped platformers; see *Seen in*).
- **How to evaluate:** Technical: test flips at every surface type, at speed, in midair and next to hazards, and confirm the collision shape follows the new orientation. Human: ask players which way is down right after a flip; watch for hesitation and motion discomfort.

### VOC-085: Mounts & Riding (Horses, Creatures & Rideable Companions)
- **Layer:** Player Actions & Systems
- **Aliases:** mount, mounts, riding, horse, horseback, steed, mounted combat, mount bonding, calling a mount, saddle
- **Sounds like:** "gallop across the open world", "whistle and my horse comes running", "fight from the back of a creature"
- **Plain-English meaning:** Giving the player a creature or vehicle-like companion they climb onto to travel faster, cross terrain, or fight differently, often with its own personality and needs.
- **Player outcome:** Big spaces become pleasant to cross, and a mount the player has cared for becomes a companion they remember.
- **Fits best:** Open-world adventure, RPGs, westerns, and exploration games with large maps.
- **Avoid / counterproductive when:** The world is small or dense enough that a mount is slower than walking, or fast travel already makes it pointless.
- **Tradeoffs & risks:** Realistic mounts (stamina, fear, momentum) build attachment but can frustrate; arcade mounts are convenient but forgettable. Mounted movement needs its own camera and control tuning (`VOC-004`, `VOC-015`).
- **Decisions to make:**
  - *How does the player get one?* Given, bought, or caught and tamed (`VOC-096`).
  - *How does it come back?* Whistle within range, appear anywhere, or must be walked to.
  - *How much does it have its own mind?* Follows roads by itself, avoids cliffs, gets scared, or obeys exactly.
  - *What does riding change?* Only speed, or also combat, reach, and which places can be entered.
  - *Can it be lost or hurt?* Permanent loss gives weight and risk of real frustration.
- **Settings to tune:** walk, trot and gallop speeds, turn radius at each speed, acceleration and stopping distance, stamina drain and recovery, call range, and how close to an edge it will refuse to go.
- **Versions to try:**
  - *A. Faithful steed:* comes when called, follows roads on its own, and grows braver as the player cares for it.
  - *B. Fast taxi:* instant to summon, no stamina, purely for speed.
  - *C. Creature mounts:* each rideable creature unlocks a different movement, such as swimming, climbing or gliding.
- **Common mistakes:** mounts that get stuck on small rocks; turning so wide that riding through towns is a chore; summoning that fails silently; mounted combat that reuses on-foot controls without adjusting reach and camera.
- **Seen in:** *Shadow of the Colossus* (the horse Agro), *Red Dead Redemption 2* (a bond with the horse grows through brushing, feeding and riding and unlocks new moves), *The Legend of Zelda: Breath of the Wild* (mount a wild horse, calm it as it bucks, then register it at a stable to keep it).
- **Related & alternatives:** `VOC-004` (Momentum), `VOC-015` (Vehicle Handling), `VOC-096` (Taming), `VOC-047` (Level Topology), `VOC-054` (Pathfinding).
- **Applies to:** `dimension: 3d, 2d` | `genres: adventure, rpg, action, simulation` | `feelings: connected, powerful, relaxed, curious` | `stages: 3, 5, 8`
- **Epistemic tier:** Practitioner heuristic (a pattern across shipped open-world games; see *Seen in*).
- **How to evaluate:** Technical: ride every terrain type and slope, call the mount from awkward places, and check pathing near cliffs and water. Human: ask testers whether they would rather ride or walk between two places, and why.

### VOC-086: Portals & Linked Spaces
- **Layer:** Rules & Level Design
- **Aliases:** portal, portals, portal gun, wormhole, linked doorways, teleporter pair, see-through portal, non-Euclidean space
- **Sounds like:** "go in one hole and come out of another one across the room", "keep my speed when I pop out at the far end", "look through a doorway into another place"
- **Plain-English meaning:** Two connected openings where whatever enters one leaves the other, often keeping speed and direction, so space can be folded and momentum redirected.
- **Player outcome:** "Thinking with portals": the player solves problems by rearranging space itself, and the aha moments are memorable.
- **Fits best:** First-person puzzle games, puzzle platformers, and arena games built around movement.
- **Avoid / counterproductive when:** The engine cannot render or simulate objects passing through cleanly, or levels are not built around it (then portals become a shortcut that breaks everything).
- **Tradeoffs & risks:** Player-placed portals give enormous freedom and require tight control over which surfaces accept them; fixed portals are easy to design and easy to forget. Rendering through portals and objects half-way through are technically demanding.
- **Decisions to make:**
  - *Who places them?* The player, the level designer, or both.
  - *Where can they go?* Any surface or only marked ones; this is the main design lever.
  - *What keeps its speed?* Player, objects, projectiles, light; whether momentum is kept is the heart of the mechanic.
  - *Can you see through them?*
  - *How many at once?* One pair, several pairs, or colour-coded sets.
- **Settings to tune:** which surfaces accept portals, minimum portal spacing, exit speed (kept, capped or boosted), a short delay before re-entering, and how the camera turns on exit.
- **Versions to try:**
  - *A. Player-placed pair:* two portals shot onto marked surfaces; speed is kept on exit.
  - *B. Fixed doorways:* the level designer places linked doors, used for surprise and shortcuts.
  - *C. Portal momentum:* the puzzle is to fall far enough to fling out of the second portal across a gap.
- **Common mistakes:** surfaces that accept portals but look the same as ones that don't; getting stuck half-way through; losing orientation on exit; momentum rules that feel inconsistent.
- **Seen in:** *Portal* and *Portal 2* (a portal gun places linked openings that keep the player's speed).
- **Related & alternatives:** `VOC-036` (Puzzle Structures), `VOC-047` (Level Topology & Shortcuts), `VOC-014` (Physics & Colliders), `VOC-004` (Momentum), `VOC-063` (Readability).
- **Applies to:** `dimension: 3d, 2d` | `genres: puzzle, platformer, action, shooter` | `feelings: clever, curious, delighted` | `stages: 3, 4, 5`
- **Epistemic tier:** Practitioner heuristic (one canonical example; see *Seen in*).
- **How to evaluate:** Technical: send the player, objects and projectiles through at many speeds and angles, and check rendering and collision half-way through. Human: watch whether players form a plan before placing portals, or only try things at random.

### VOC-087: Transformation & Shapeshifting
- **Layer:** Player Actions & Level Design
- **Aliases:** shapeshift, shapeshifting, transformation, transform, morph, morph ball, animal form, alternate form, disguise as object, mimic
- **Sounds like:** "become small enough to roll through a tunnel", "change into a creature with different abilities", "hide by looking like a piece of furniture"
- **Plain-English meaning:** Letting the player switch to a different body with different movement, size or abilities, so the same world opens differently in each form.
- **Player outcome:** Each form feels like a new way of seeing the level; switching at the right moment becomes a puzzle and a pleasure.
- **Fits best:** Metroidvanias, adventure games, immersive sims, and puzzle platformers.
- **Avoid / counterproductive when:** Forms are only cosmetic, or one form is better at everything so the others are never used (`VOC-032`).
- **Tradeoffs & risks:** Every form multiplies animation, collision and level-design work. Two or three forms with sharply different strengths beat many similar ones (`VOC-031`).
- **Decisions to make:**
  - *What does each form change?* Size, movement, senses, combat, what enemies think you are.
  - *How do you switch?* Anywhere instantly, at set points, or with a cost or delay.
  - *What can't a form do?* Limits are what make each form matter.
  - *How are forms gained?* All at once, or one by one as keys to new areas (`VOC-047`).
- **Settings to tune:** switch time, size and collision shape of each form, speed and jump of each form, and any cost or cooldown on switching (`VOC-026`).
- **Versions to try:**
  - *A. Small form:* a compact form that fits through low tunnels but cannot attack.
  - *B. Animal form:* a different body with stronger senses or movement, used to explore.
  - *C. Object mimic:* turn into a nearby object to hide or slip through a gap.
- **Common mistakes:** switching inside a space too small for the new form; forms that differ only in looks; unclear which form a gap or door needs; slow switching that interrupts play.
- **Seen in:** *Metroid* (the Morph Ball rolls through narrow tunnels), *The Legend of Zelda: Twilight Princess* (Link's wolf form), *Prey* (2017; Mimic Matter turns the player into small objects to squeeze through gaps).
- **Related & alternatives:** `VOC-008` (Traversal Verbs), `VOC-031` (Orthogonal Differentiation), `VOC-047` (Ability Gating), `VOC-091` (Possession), `VOC-098` (Disguise).
- **Applies to:** `dimension: 2d, 3d` | `genres: adventure, platformer, action, puzzle` | `feelings: curious, clever, delighted, powerful` | `stages: 3, 4, 5, 6`
- **Epistemic tier:** Practitioner heuristic (a pattern across shipped games; see *Seen in*).
- **How to evaluate:** Technical: switch forms in tight spaces, mid-jump, and during attacks, and confirm the collision shape changes safely. Human: watch whether players switch forms on their own to solve problems, or only when told.
