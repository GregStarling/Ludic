---
id: LUDIC-M13
title: Game Development Diagnostic Field Guide
category: method
license: CC-BY-4.0
stages: [3, 4, 5, 6, 7, 8, 9]
summary: Symptom-based troubleshooting guide mapping plain-English observations to craft vocabulary, competing root causes, cheap experiments, remedies, tradeoffs, and verification.
---

# Game Development Diagnostic Field Guide (`LUDIC-M13`)

When a game feels wrong, novices rarely know the textbook name for the problem. They say *"the jump feels floaty,"* *"the town looks like a miniature,"* or *"I keep pressing the button and nothing happens."* Guessing a cure from a vague complaint—or buying higher-detail art before isolating the cause—wastes days and buries the real bug (`LUDIC-P12`).

Use this guide to move from a raw symptom to a testable hypothesis:

1. **Name the observable symptom** (or search directly with `ludic diagnose "<what feels wrong>"`).
2. **Learn the craft term** so you can read references (`LUDIC-M15`) and communicate precisely.
3. **Weigh at least two competing causes** before editing code or commissioning assets.
4. **Run the cheapest `$0` experiment** using existing shapes, `ludic play`, `ludic feel`, or `ludic compare` (`LUDIC-M17`).
5. **Verify the change** technically, then confirm with human play (`LUDIC-P11`, `LUDIC-M09`)—numbers prove something changed, not that it became fun.

---

## Controls & Input

### SYM-01: "I pressed the button and nothing happened"
- **Also sounds like:** eaten inputs, dropped jump, unresponsive controls, sticky button, input didn't register, laggy controls
- **Craft vocabulary:** Input buffering (queuing a press slightly before an action becomes legal), coyote time (allowing a jump briefly after walking off a ledge), input latency (delay from press to screen response), deadzone.
- **Competing root causes:** Input is ignored during the last few frames of landing/recovery; the player stepped off a ledge 1–2 frames before pressing jump; polling happens only on key-down without checking release/repeat; high display/frame latency (`p95_ms` spikes).
- **Diagnostic questions:** Did the press happen 1–3 frames *before* landing or *after* leaving an edge? Does the same press work in a still room?
- **Cheapest experiment ($0):** Log input timestamps against player state (`grounded`, `busy`) for 10 jumps, or run `ludic feel` to measure `input_to_motion` and `jump_to_motion`. Test a 100 ms input buffer and 80 ms coyote window on variant B.
- **Remedies & tradeoffs:** Add 80–120 ms input buffering and coyote time; trigger primary actions on press rather than release. *Tradeoff:* Overly generous buffers can trigger unwanted double-actions or make precision timing feel sloppy.
- **How to verify:** Run `ludic feel` before and after to confirm `jump_to_motion` is <= 2 frames on a grounded press, and test buffered landing jumps via `ludic play` and human play.

### SYM-02: "The controls keep doing things I didn't ask for"
- **Also sounds like:** accidental actions, double trigger, sticky key, runaway repeat, proximity hijack, auto-camera took over
- **Craft vocabulary:** Key-repeat filtering (ignoring OS auto-repeat events), debounce, state lock, input ownership (player keeps control unless an explicit cinematic mode is entered).
- **Competing root causes:** Key-held `keydown` repeats fire an action every frame; proximity triggers auto-activate without explicit confirmation; analog stick deadzone is too small (stick drift); button cancel/release is not honored.
- **Diagnostic questions:** If you hold the interact key for one second, does the action fire once or repeatedly? Can you walk past an interactable without losing camera or movement control?
- **Cheapest experiment ($0):** Run the "walk past" divergence check (`ludic verify-play`, `LUDIC-M09`): walk straight past the trigger without pressing interact, and hold the action key across a transition.
- **Remedies & tradeoffs:** Track rising-edge transitions (`pressed && !wasPressed`), require explicit input rather than proximity auto-hijack, and add pointer/button release cancellation. *Tradeoff:* Some rapid-fire verbs intentionally support hold-to-repeat—make that explicit per verb.
- **How to verify:** Confirm one press emits one event and walking past leaves player control untouched (`ludic verify-play`), then test with a second player using their own hands.

### SYM-03: "Aiming or turning feels twitchy or sluggish"
- **Also sounds like:** mouse feels weird, camera spins too fast, aim overshoots, controller feels muddy, acceleration curve off
- **Craft vocabulary:** Aim smoothing/filtering, acceleration ramp, sensitivity curve, axial vs. radial deadzone, frame-rate independence (`dt` scaling).
- **Competing root causes:** Camera rotation is multiplied by raw frame delta inconsistently or doubled on high-Hz screens; non-linear acceleration makes muscle memory unpredictable; radial deadzone is missing or oversized.
- **Diagnostic questions:** Does a slow swipe vs. a fast swipe cover the same angle for the same mouse distance? Does it change at 30 fps vs. 60 fps?
- **Cheapest experiment ($0):** Compare raw linear 1:1 rotation (Variant A) against lightly damped rotation (Variant B) at both 30 fps and 60 fps on the same target switch.
- **Remedies & tradeoffs:** Normalize turn speed cleanly, separate sensitivity slider from acceleration, and offer toggleable smoothing. *Tradeoff:* Zero smoothing gives crisp mouse precision but can feel twitchy on thumbsticks without a gentle response curve.
- **How to verify:** Compare target acquisition time and overshoot in a side-by-side test (`ludic compare`) and confirm with human players on both mouse and controller.

---

## Movement & Physics

### SYM-04: "The jump feels floaty"
- **Also sounds like:** moon gravity, too light, sluggish fall, hang time too long, imprecise landing, Mario vs. moon
- **Craft vocabulary:** Asymmetric gravity (higher gravity while falling than rising), variable jump height (cutting upward velocity on button release), apex hang-time, terminal velocity.
- **Competing root causes:** Equal low gravity on ascent and descent; no upward velocity cut when releasing the jump button early; horizontal air speed is too slow relative to jump arc; missing apex ease.
- **Diagnostic questions:** Does tapping vs. holding jump change height? Does falling feel slower than rising?
- **Cheapest experiment ($0):** Expose `gravityUp`, `gravityDown`, and `jumpCutMultiplier` in `ludic.tuning.json` (`LUDIC-M06`). Compare symmetric gravity (A) vs. 1.8x fall gravity + release cut (B) with `ludic compare`.
- **Remedies & tradeoffs:** Increase fall gravity (1.5x–2.2x rise gravity), clamp peak fall speed, and cut upward velocity on early release. *Tradeoff:* Very fast fall speeds shorten reaction windows for mid-air hazards and demand sharper landing cues.
- **How to verify:** Run `ludic feel` to check `jump_apex`, `jump_height`, and `jump_air_time`, then let a human playtest platforming gaps without coaching.

### SYM-05: "The character slides like they're on ice"
- **Also sounds like:** slippery movement, zero traction, overshoots platforms, takes forever to stop, ice physics
- **Craft vocabulary:** Ground friction / deceleration, turnaround boost, acceleration/deceleration asymmetry, stopping distance.
- **Competing root causes:** Low deceleration shared between air and ground; momentum persists too long after input stops; turning around fights existing velocity without extra turnaround acceleration.
- **Diagnostic questions:** How many pixels or centimeters does the character travel after releasing movement? Is stopping distance longer than a typical platform landing zone?
- **Cheapest experiment ($0):** Measure `stop_frames` and `stop_distance` with `ludic feel`. Test doubling ground deceleration and adding 2x turnaround acceleration on Variant B while keeping air drift separate.
- **Remedies & tradeoffs:** Separate ground deceleration from air deceleration and boost acceleration when input opposes current velocity. *Tradeoff:* Instant zero-frame stops eliminate slide entirely but can look robotic without dust/lean feedback (`SYM-07`).
- **How to verify:** Check `ludic feel` stopping distance against platform widths, and verify precision landings with human testers.

### SYM-06: "Objects or characters pass through walls or get stuck on corners"
- **Also sounds like:** tunneling, clipping through door, invisible wall, snags on tile seams, hitches on flat floor
- **Craft vocabulary:** Swept collision / Continuous Collision Detection (CCD), ghost vertices (snagging on internal seams between adjacent tiles), capsule vs. box collider, step offset.
- **Competing root causes:** Fast-moving object steps farther than wall thickness in one frame (discrete overlap misses); box collider catches sharp 90-degree tile seams; visual mesh moved without moving/updating collision shape; frame-rate drop increases `dt` step.
- **Diagnostic questions:** Does clipping happen only at high speed or low FPS? Does the visual door/bridge open while an invisible box still blocks the path?
- **Cheapest experiment ($0):** Run the scene at 30 fps vs. 60 fps (`LUDIC-M09`), draw collider wireframes over the art, and test walking through both ways (`ludic verify-play`).
- **Remedies & tradeoffs:** Use fixed timesteps (`1/60` s), swept/sub-stepped collision for fast objects or swinging panels, capsule colliders for characters, and composite/merged floor colliders. *Tradeoff:* CCD and finer sub-steps cost CPU—apply selectively to fast projectiles, doors, and player controllers.
- **How to verify:** Run `ludic verify-play` through gaps and edges at high speed, and verify zero tunneling or ghost-edge snags.

---

## Game Feel & Weight

### SYM-07: "Everything feels weightless and hollow"
- **Also sounds like:** paper physics, zero impact, moves like a ghost, floats above ground, lacks heft
- **Craft vocabulary:** Anticipation, follow-through, hitstop (brief impact freeze), secondary motion (cloth/cape/antenna lag), contact lock, ADSR motion envelope (`LUDIC-F02`).
- **Competing root causes:** Linear instant start/stop motion with no ease or squash/stretch; feet or wheels never plant during contact; cloth/props move synchronously with the body instead of lagging; zero camera, audio, or dust response on landing/contact.
- **Diagnostic questions:** Pause frame-by-frame right before, at, and after contact—does anything visibly compress, settle, or lag behind?
- **Cheapest experiment ($0):** Capture a 5-second action and inspect the frame before, at, and after contact (`LUDIC-M17`). Add a 40 ms landing squash/dust cue and slight follow-through lag on Variant B, then run `ludic compare`.
- **Remedies & tradeoffs:** Lock planted contacts cleanly, add brief anticipation/recovery frames (without adding input delay!), delay secondary attachments slightly, and pair contact events with crisp sound and particles. *Tradeoff:* Excessive startup anticipation hurts control snappiness (`SYM-10`).
- **How to verify:** Check `ludic feel` so `input_to_motion` stays unchanged while `jump_freeze`/recovery read clearly in frame-by-frame inspection (`ludic compare`).

### SYM-08: "The boat, vehicle, or object appears to float detached from the surface"
- **Also sounds like:** hovering above water, disconnected shadow, decoupled rocking, surface mismatch
- **Craft vocabulary:** Support-plane fitting, broad-wave vs. detail-ripple separation, contact shadow / ambient occlusion, phase lag.
- **Competing root causes:** Object uses an independent sine timer instead of sampling the actual broad surface/wave height beneath its footprint; tiny high-frequency surface ripples drive whole-body pitch/roll; missing contact shadow under the hull or feet.
- **Diagnostic questions:** If you flatten fine surface ripples, does the object still rock naturally with the large motion? If you flatten large waves, does it settle?
- **Cheapest experiment ($0):** Sample the actual broad terrain/wave height at 3–5 footprint points (front/back/left/right) instead of an independent timer, and measure vertical waterline/ground gap across a fixed route (`LUDIC-M17`).
- **Remedies & tradeoffs:** Drive heave/pitch/roll from a plane fit to broad underlying surface samples (with small tuned phase lag where physically appropriate), while keeping fine ripples in shading only. *Tradeoff:* Sampling complex wave fields every frame has CPU cost—start with a minimal footprint grid.
- **How to verify:** Capture side-by-side bank and close-up contact views (`ludic compare`), and inspect turns and stops with ripples toggled off/on.

---

## Animation & Character Motion

### SYM-09: "The hero's feet skate across the ground"
- **Also sounds like:** foot sliding, ice-skating walk cycle, moonwalking, speed doesn't match legs
- **Craft vocabulary:** Stride-to-speed matching, root motion vs. velocity-driven locomotion, locomotion blendspace, foot locking / IK.
- **Competing root causes:** Movement speed in code does not match the distance covered by one full walk/run animation cycle; animation playback rate is fixed while speed varies; blend between idle, walk, and run happens across mismatched phases.
- **Diagnostic questions:** How far does one complete stride in the animation move vs. how far the character actually travels in that duration? Does it break mainly on starts, stops, or sharp turns?
- **Cheapest experiment ($0):** Test the movement loop on a plain mannequin/capsule with a grid floor first (`LUDIC-M14`), measure one stride duration and distance, and scale playback rate by `actualSpeed / cycleSpeed`.
- **Remedies & tradeoffs:** Match authored stride speed to controller velocity (or scale animation speed within a tight 0.8x–1.25x band), add dedicated start/stop/turn transitions, and check foot contact frames. *Tradeoff:* Pure root motion fixes foot-skate but can make controls feel unresponsive unless paired with crisp turn/cancel rules.
- **How to verify:** Inspect start, stop, reversal, and stairs from side and 3/4 views at slow and normal speed (`ludic compare`).

### SYM-10: "Adding detailed animations made the game feel sluggish"
- **Also sounds like:** animation lock, input feels slower after art pass, stuck in swing animation, unresponsive after polish
- **Craft vocabulary:** Startup frames vs. active frames vs. recovery frames, animation canceling, input-driven vs. animation-driven state.
- **Competing root causes:** Gameplay logic waits for an animation intro/wind-up frame before moving or spawning a hitbox; recovery animation locks movement even after the action finished; blend times are too long (`>150 ms`).
- **Diagnostic questions:** Did `input_to_motion` or attack startup increase after swapping in the new rig/sprites? Can the player cancel late recovery frames into a dodge or move?
- **Cheapest experiment ($0):** Swap back to the graybox/mannequin or run `ludic feel` against your saved baseline (`ludic feel --save` from Stage 4–5).
- **Remedies & tradeoffs:** Drive gameplay immediately on input (or keep startup strictly within design budget), animate *over* the responsive state, and allow recovery-frame canceling. *Tradeoff:* Instant movement with slow wind-up animation can look disconnected unless the first 2 frames snap cleanly into an action pose.
- **How to verify:** `ludic feel` passes within 5% of saved Stage 4–5 baseline, and `ludic verify-play` passes identically on both graybox and animated character (`LUDIC-M14`).

### SYM-11: "The character looks fine standing still, then breaks when turning or grabbing things"
- **Also sounds like:** twisted shoulders, hand misses door handle, outfit clips, face changes between views
- **Craft vocabulary:** Rig retargeting, IK hand/foot contact, socket/attachment alignment, character turnaround sheet, asymmetric landmark.
- **Competing root causes:** Skeleton proportions or bone roll axes differ between donor rig and character mesh; attachment socket wasn't tested from both sides; AI-generated side/back views drifted from the front sheet (`LUDIC-M14`).
- **Diagnostic questions:** Where do shoulders, hips, hands, and feet sit on a plain mannequin doing the exact same turn, step-up, and handle-grip?
- **Cheapest experiment ($0):** Put the plain donor rig and dressed character side by side at identical scale performing a 180° turn, a step-up, and a reach/grip; inspect from both sides before adjusting clothing.
- **Remedies & tradeoffs:** Fix bone mapping, proportions, and grip/release frame timing on the neutral rig first; lock one approved front/side/back sheet with an asymmetric landmark before generating more angles. *Tradeoff:* Full-body IK solves contact drift but adds tuning complexity—use simple socket alignment unless interaction demands IK.
- **How to verify:** Inspect pre-contact, contact, and release frames from both sides (`ludic compare`), and test interrupting the reach mid-approach (`ludic verify-play`).

---

## Combat & Impact

### SYM-12: "Combat feels mushy, pillowy, or impactless"
- **Also sounds like:** hitting air, wet noodle hits, no feedback on hit, can't tell if attack landed
- **Craft vocabulary:** Hitstop (impact freeze frames), knockback/impulse, hit-flash, directional sparks/particles, audio transient, hurtbox/hitbox alignment.
- **Competing root causes:** Damage numbers change without physical reaction (zero knockback, zero hitstop, zero hit-flash); hitbox doesn't match the visible swing arc; hit sound has soft attack transient or is drowned out by music.
- **Diagnostic questions:** If you turn off damage numbers and health bars, can you tell at a glance whether a strike connected, grazed, or missed?
- **Cheapest experiment ($0):** Mute music and remove damage numbers; add a 3-frame hitstop + 1-frame white hit-flash + crisp transient click on Variant B and compare with `ludic compare`.
- **Remedies & tradeoffs:** Add 30–70 ms hitstop on heavy hits, distinct hit-flash/knockback per hit weight, and tight hitbox-to-visual arc alignment. *Tradeoff:* Too much hitstop breaks rhythm in fast crowd combat or multiplayer—reserve heavy hitstop for decisive strikes.
- **How to verify:** Confirm hit confirms read clearly with audio muted and numbers hidden, then playtest with human players.

### SYM-13: "Enemies feel unfair, cheap, or impossible to read"
- **Also sounds like:** unavoidable damage, instant hits, cheap deaths, frustrating combat, couldn't tell why I got hit
- **Craft vocabulary:** Attack telegraph (wind-up silhouette + sound cue), recovery window (punish window), i-frames (invulnerability frames), readable spacing, instructive failure (`LUDIC-P05`).
- **Competing root causes:** Enemy wind-up is shorter than human visual reaction time (`<200 ms`) or blends into background colors; attack has no distinct audio/silhouette cue; player has no clear recovery/counter window; collision hitbox is larger than the visual weapon.
- **Diagnostic questions:** Did the player die because they made the wrong choice, or because they couldn't see the attack coming 300 ms before impact?
- **Cheapest experiment ($0):** Record a death (`ludic_moments` / `ludic play`) and step backward 15–25 frames before the hit—is the threat unmistakably readable in silhouette and audio?
- **Remedies & tradeoffs:** Add distinct 250–450 ms visual + audio wind-ups in high-contrast silhouette, tighten hurtboxes slightly inside visual shapes, and guarantee punish windows after big swings. *Tradeoff:* Long telegraphs can make combat too easy unless paired with varied timings or flanking pressure.
- **How to verify:** Silent playtest (`LUDIC-P11`): watch uninitiated players for 5 minutes—when they get hit, do they blame themselves (*"I dodged early"*) or the game (*"What hit me?!"*)?

---

## Camera & Scale

### SYM-14: "The town, room, or world looks like a miniature model"
- **Also sounds like:** toy-scale world, giant player, tiny buildings, wrong proportions, dollhouse effect
- **Craft vocabulary:** Camera eye height, field of view (FOV), door/human scale anchor, depth-of-field / tilt-shift blur, ground speed perception.
- **Competing root causes:** Camera is placed too high or uses wide tilt-shift blur; doorways and steps aren't built to a consistent human metric (`~2.0–2.2 m` door height); ground speed doesn't match apparent scale; inconsistent world units across assets (`1 cm` vs. `1 m`).
- **Diagnostic questions:** Put a 1.75 m human shape next to a 2.1 m doorway in the normal player camera—does the eye height sit near 1.6 m, or does the camera hover like a drone?
- **Cheapest experiment ($0):** Place a single human-scale reference stick and standard doorway in the frame, disable depth-of-field blur, match camera height and FOV to a real photo reference, and compare with `ludic compare`.
- **Remedies & tradeoffs:** Standardize one unit system across every model (`ludic check-model`), anchor props to doorways/stairs/humans, set realistic eye height and FOV (`55°–75°`), and turn off miniature-causing blur. *Tradeoff:* Wider FOV increases speed sensation but distorts edges and shrinks distant targets.
- **How to verify:** Capture player-height, reverse, and high views (`LUDIC-M17`) with a human reference next to thresholds.

### SYM-15: "The camera hides the player, clips walls, or makes players nauseous"
- **Also sounds like:** camera stuck behind wall, dizzying camera, motion sickness, lost sight of character, jerky camera
- **Craft vocabulary:** Spring-arm / camera collision occlusion, look-ahead framing, camera damping / deadzone, head-bob, FOV stability.
- **Competing root causes:** Camera snaps through or behind solid walls without pulling in or fading occluders; camera tracks every tiny micro-jump/bob rigidly (no vertical deadzone); sudden FOV/angle snaps during combat or tight corridors.
- **Diagnostic questions:** Take the least flattering route—back into a corner, walk under an arch, or jump repeatedly in place—does the camera lose the player or whip violently?
- **Cheapest experiment ($0):** Capture the worst-case corner/arch view (`LUDIC-M17`) and compare rigid tracking (A) vs. a vertical platform-snap deadzone + spring-arm pull-in (B).
- **Remedies & tradeoffs:** Add spring-arm collision pull-in (or foreground fade), vertical camera deadzones for jumping, gentle look-ahead in travel direction, and an accessibility toggle to disable screen shake/head-bob (`LUDIC-F07`). *Tradeoff:* Over-damped cameras lag behind sudden reversals and hide incoming hazards.
- **How to verify:** Test tight corners, 180° turns, and rapid direction reversals via `ludic compare` and human comfort checks.

---

## Level & Environmental Design

### SYM-16: "Players keep missing the exit, path, or main objective"
- **Also sounds like:** players get lost, nobody sees the door, unclear where to go, aimless wandering
- **Craft vocabulary:** Sightline, landmarking, leading lines, luminance/value contrast, framing, affordance (`LUDIC-F05`).
- **Competing root causes:** Exit blends into background brightness/value; visual clutter or competing bright lights pull the eye elsewhere; arrival direction faces away from the next landmark; affordance looks decorative rather than traversable.
- **Diagnostic questions:** Squint at a thumbnail-sized screenshot from the player's arrival position—does the exit stand out within 2 seconds?
- **Cheapest experiment ($0):** Shrink the arrival screenshot to 160 px thumbnail and grayscale (`ludic compare` viewer): remove one competing sign/light and place a single contrasting light/shape at the exit, then test silently with a fresh player.
- **Remedies & tradeoffs:** Raise value contrast at thresholds, orient initial arrival camera toward a clear landmark, and strip competing decorative noise near decision points. *Tradeoff:* Heavy yellow-paint/arrow signposting breaks immersion—prefer natural lighting, geometry framing, and color-value contrast first.
- **How to verify:** Silent blind playtest (`LUDIC-P11`): time how long an unguided player takes to spot and choose the intended route.

### SYM-17: "The street or level feels copied, sterile, or empty"
- **Also sounds like:** copy-paste buildings, dead world, soulless map, repeated textures, nothing going on
- **Craft vocabulary:** Silhouette rhythm, modular kitbashing with seeded variation, environmental storytelling, ambient agency (actors with origin, destination, and obstacle), parallax depth.
- **Competing root causes:** Identical roof heights, repeated wear/damage decals, and aligned texture seams across blocks; zero moving or purposeful life; trees/cliffs are flat billboards even up close.
- **Diagnostic questions:** If you look along the street, can you spot three identical repeated patterns within one glance? If you watch an NPC or scene element for 15 seconds, where did it come from and where is it going?
- **Cheapest experiment ($0):** Keep one small hand-built hero block (`LUDIC-M16`); vary 3 roofline/facade heights, rotate/offset repeated props, and give one actor an origin, destination, and obstacle—compare before/after with `ludic compare`.
- **Remedies & tradeoffs:** Vary a small kit of trims/materials per address using deterministic seeds, reserve full 3D geometry for near interactables while keeping distant silhouettes layered cheaply, and exclude doors/stairs/sightlines from random clutter. *Tradeoff:* Excessive unique hero assets bloat memory and build budgets—maximize variation via modular trims, color shifts, and rotation first.
- **How to verify:** Capture ground, reverse, and sideways-motion views (`LUDIC-M17`); verify landmarks stay distinct so players can still navigate back.

### SYM-18: "The building or scene looks accurate up close, then falls apart at play distance"
- **Also sounds like:** messy silhouette, micro-detail overload, unreadable from street, noisy from afar
- **Craft vocabulary:** Primary/secondary/tertiary shape hierarchy, thumbnail readability, negative space, level-of-detail (LOD) / speed-scaled detail.
- **Competing root causes:** Small props and surface decals were authored before blocking out the largest 5 silhouettes and negative spaces; detail scale wasn't tested at actual movement speed (driving vs. walking).
- **Diagnostic questions:** At normal movement speed and thumbnail size, do the largest 5 shapes match your target structure, or does surface noise turn into gray mud?
- **Cheapest experiment ($0):** Freeze small props; view the reference and current player-camera frame side by side at thumbnail size (`ludic compare`), mark the 3 largest area differences, and fix the biggest silhouette/negative-space error first.
- **Remedies & tradeoffs:** Block and lock primary silhouettes, lane widths, and negative space before adding surface trim; scale signposts and landmarks for traversal speed (big bold silhouettes for vehicles, finer detail inside walking interaction reach). *Tradeoff:* Simplifying surface noise can look plain in ultra-close static renders—judge strictly from the player camera.
- **How to verify:** Re-capture thumbnail and play-speed views (`ludic compare`) from arrival distance.

---

## Pacing, Difficulty & Onboarding

### SYM-19: "Players quit in the first 60 seconds or keep asking 'What do I do?'"
- **Also sounds like:** confusing start, tutorial wall of text, overwhelmed immediately, bounces off opening
- **Craft vocabulary:** Extraneous cognitive load (`LUDIC-F03`), Kishōtenketsu safe introduction (`LUDIC-F05`), active affordance, time-to-first-meaningful-action.
- **Competing root causes:** Opening dumps a paragraph of rules or 5 mechanics at once instead of letting the player test one safe verb; controls aren't signaled in context; first obstacle kills the player before they understand the rule.
- **Diagnostic questions:** How many seconds elapse from launching the game to the player making their first meaningful choice? Can they figure out the primary verb with zero text?
- **Cheapest experiment ($0):** Delete or hide all tutorial text popups in Variant B and build a 15-second safe room where the player must use one verb once to pass (`LUDIC-P02`, `LUDIC-P05`). Watch one fresh player silently.
- **Remedies & tradeoffs:** Introduce one mechanic in a zero-penalty space (*Ki*), then combine/twist it (*Shō*/*Ten*); teach through cause-and-effect rather than modal text walls. *Tradeoff:* Pure wordless onboarding takes careful level staging—for complex strategy/UI games, pair contextual tooltips with safe practice.
- **How to verify:** Silent 5-minute onboarding test (`LUDIC-P11`) logging every hesitation >3 seconds (`LUDIC-S07`).

### SYM-20: "The game gets boring after 3 minutes or one tactic beats everything"
- **Also sounds like:** repetitive loop, dominant strategy, optimal boring play, shallow depth, grindy
- **Craft vocabulary:** Dominant strategy / degenerate loop, orthogonal differentiation (`LUDIC-F05`), mechanic interaction matrix (`LUDIC-P04`), emotional pacing (`LUDIC-P06`).
- **Competing root causes:** One safe, low-risk action solves every encounter; enemies/obstacles only scale HP/speed instead of changing player decisions; zero tension-and-release rhythm (flat intensity); mechanics exist in silos without interacting.
- **Diagnostic questions:** If you ban the player's favorite button or tactic for one level, is the game still fun and winnable—or does it expose that nothing else works?
- **Cheapest experiment ($0):** Run a "banned-option" test or headless simulation (`ludic sim`, `LUDIC-S06`) disabling the strongest tactic, and check the Interaction Matrix for unused pairs.
- **Remedies & tradeoffs:** Introduce an obstacle/enemy that specifically counters the dominant tactic (forcing the secondary verb to shine), add risk-reward timing, and alternate intense bursts with brief breathing rooms. *Tradeoff:* Countering dominant tactics too harshly can feel punitive unless clearly telegraphed.
- **How to verify:** Measure strategy diversity via `ludic sim` / playtest logs and verify voluntary multi-round human replay (`LUDIC-S06`, `LUDIC-M10`).

### SYM-21: "Failure feels punishing or tedious to retry"
- **Also sounds like:** rage quit, slow respawn, annoying death screen, tedious run-back, unclear loss
- **Craft vocabulary:** Retry friction (`LUDIC-P05`), instructive failure, checkpoint proximity, death-to-play latency.
- **Competing root causes:** Long unskippable death/fade/menu animations (>2 seconds) kill "one more try" momentum; failure sends the player far back before the interesting challenge; game doesn't clearly show *why* the player lost.
- **Diagnostic questions:** How many seconds and button presses sit between dying and taking control again (`retry_time`)? Can a player state in one sentence why they failed?
- **Cheapest experiment ($0):** Measure `retry_time` with `ludic feel`; test an instant <500 ms respawn right before the challenge with a 0.3 s highlight of what killed the player.
- **Remedies & tradeoffs:** Cut retry latency under 1 second, place checkpoints at skill gates (not tedious hallways), and freeze/highlight the lethal cause briefly. *Tradeoff:* Instant frictionless retry lowers tension in horror or high-stakes survival—tune retry speed to the target emotion (`LUDIC-P07`).
- **How to verify:** Check `ludic feel` `retry_time` and count voluntary retries after failures in silent human playtests (`LUDIC-S05`).

---

## Visual Readability & Materials

### SYM-22: "The scene is messy—I can't tell hazards, characters, and background apart"
- **Also sounds like:** visual clutter, figure-ground failure, noisy background, can't see bullets/player, muddy palette
- **Craft vocabulary:** Figure-ground separation, value contrast, silhouette readability, color budget (60-30-10 rule), visual hierarchy.
- **Competing root causes:** Background and foreground share similar luminance/brightness and saturation; decorative particles or textures compete with interactive silhouettes; important statuses rely on color alone (failing colorblind players).
- **Diagnostic questions:** Convert a busy combat/action screenshot to grayscale and shrink it to thumbnail size—can you still point to the player, enemies, and hazards instantly?
- **Cheapest experiment ($0):** Run `ludic style-check` on current assets (`ludic/STYLE.json`), view a screenshot in grayscale + thumbnail mode (`ludic compare`), and desaturate/darken background layers by 25% in Variant B.
- **Remedies & tradeoffs:** Push background values into a tighter, lower-contrast band while reserving peak contrast, saturation, and distinct shapes for player, threats, and interactables; pair color cues with shape/icon/motion cues (`LUDIC-F07`). *Tradeoff:* Desaturated backgrounds can look less punchy in isolated environment renders—judge in active gameplay.
- **How to verify:** `ludic style-check` passes contrast rules (`contrast_pairs` / `min_contrast`) and human players spot threats immediately without hints.

### SYM-23: "Wet stone looks like plastic, or materials look flat and pasted on"
- **Also sounds like:** plastic shader, uniform shine, pasted-on photo texture, obvious tiling grid, baked lighting clashes
- **Craft vocabulary:** PBR roughness map, specular/reflection context, baked-in shadows (albedo contamination), texel density, tiling seam.
- **Competing root causes:** Single uniform roughness value across the entire surface; photo/AI albedo has directional shadows baked in that clash with scene lights; missing environment reflection source (empty reflection probe/sky); visible repeating grid at medium distance.
- **Diagnostic questions:** Sweep one moving point light across a flat swatch—do reflections break cleanly between dry and wet patches, or does the whole floor shine like vinyl? Does a dark smudge rotate with the light or stay painted?
- **Cheapest experiment ($0):** Put a dry patch and wet patch side by side under a single moving light (`LUDIC-M17`); neutralize baked shadows in albedo and vary roughness noise.
- **Remedies & tradeoffs:** Strip directional shadows from albedo, author varied roughness/metalness maps, add local reflection probes, and break tiling with macro noise/vertex blending. *Tradeoff:* Complex multi-layer shaders cost GPU fragment time—verify against `ludic/BUDGET.json` on target hardware.
- **How to verify:** Inspect moving-light captures (`ludic compare`) and check `p95_ms` frame times after material changes.

### SYM-24: "Pixel art looks blurry, uneven, or inconsistent"
- **Also sounds like:** mixels, blurry pixels, sub-pixel shimmer, inconsistent pixel sizes, fuzzy sprites
- **Craft vocabulary:** Texel-to-pixel ratio, mixels (mixed pixel sizes on screen), nearest-neighbor filtering, pixel-grid snapping, integer `pixel_scale`.
- **Competing root causes:** Bilinear texture filtering enabled instead of nearest-neighbor; different sprites exported at different pixel scales (`pixel_scale` mismatch) or rotated/scaled freely; camera moves at fractional coordinates without pixel snapping.
- **Diagnostic questions:** Are every character, tile, and UI icon built on the same pixel grid? Do pixels shimmer when the camera pans slowly?
- **Cheapest experiment ($0):** Run `ludic style-check` with `pixel_scale` set in `ludic/STYLE.json` to detect uneven/sub-grid pixels, and toggle nearest-neighbor filtering + camera rounding.
- **Remedies & tradeoffs:** Enforce one integer `pixel_scale` across sprites/UI, use nearest-neighbor sampling without mipmap blur, and snap camera/sprites to the pixel grid (or render to a low-res integer render target). *Tradeoff:* Strict pixel snapping at low resolutions can make slow movement look stepped unless upscaled cleanly at 1080p+.
- **How to verify:** `ludic style-check` passes `pixel_scale` across all sprites, and slow diagonal camera pans show zero shimmer in `ludic compare`.

### SYM-39: "Interiors look flat or objects seem to float detached from the floor"
- **Also sounds like:** artificial lighting, pitch-black shadows, objects floating, no grounding, disconnected props, flat room
- **Craft vocabulary:** Contact shadows, ambient occlusion (baked AO / SSAO / GTAO), global illumination (baked lightmaps + light probes / IBL), motivated lighting, drop/blob shadow (`VOC-072`, `VOC-073`, `VOC-074`).
- **Competing root causes:** Missing contact shadow or blob shadow beneath objects/characters; zero indirect bounce or sky-light fill leaving shadowed faces pitch black; shadow-map bias set too high causing detached shadows (*peter-panning*); uniform unmotivated ambient light flattening form.
- **Diagnostic questions:** Put one prop on a plain floor under your normal camera—is there a subtle darkening right where it touches the ground? Are shadowed walls readable or crushed black?
- **Cheapest experiment ($0):** Test adding a simple grounded contact/blob shadow or baked AO + one low-intensity sky/fill light (`VOC-073`, `VOC-074`) on Variant B before reaching for dynamic global illumination or ray tracing.
- **Remedies & tradeoffs:** Start with motivated key lighting + subtle sky/IBL fill + contact/blob shadow (or baked lightmaps + light probes on mobile/web). *Tradeoff:* Dynamic GI (`SSGI`/`DDGI`/`Lumen`) and ray-traced AO cost heavy GPU time and are inappropriate for 2D, stylized, or modest hardware.
- **How to verify:** Compare identical camera angles in `ludic compare` and verify `p95_ms` stays inside `ludic/BUDGET.json` on the weakest target device (`ludic perf-check`).

### SYM-40: "Distant geometry pops in suddenly or terrain textures repeat visibly"
- **Also sounds like:** LOD pop-in, texture tiling grid, repeated ground pattern, sudden tree swap, billboard snap
- **Craft vocabulary:** Level of detail (LOD / HLOD), dithered LOD transition, impostors, anti-tiling / stochastic texturing, triplanar mapping, macro noise / vertex blending (`VOC-076`, `VOC-077`, `VOC-078`).
- **Competing root causes:** LOD distance thresholds are too close to the player camera without hysteresis or cross-fade/dithering; single small tileable ground texture lacks macro color/roughness variation or vertex-blended layers; steep cliff faces stretch planar UVs without triplanar projection.
- **Diagnostic questions:** At what camera distance does the pop occur, and does the silhouette jump abruptly? From medium height, can you trace an obvious repeating checkerboard grid across the terrain?
- **Cheapest experiment ($0):** Push the LOD0→LOD1 distance slightly back (or enable dithered LOD cross-fade) and blend one macro roughness/tint layer over the terrain in Variant B; compare on a straight approach run (`ludic compare`).
- **Remedies & tradeoffs:** Tune LOD thresholds with hysteresis/dithered fades, break tiling with macro noise, decals, or 2-layer vertex/height blending, and reserve triplanar shaders for steep cliffs. *Tradeoff:* Higher LOD distances and multi-layer blending increase vertex/fragment cost—verify against `ludic/BUDGET.json`.
- **How to verify:** Capture a smooth forward approach pan (`ludic compare`) checking for visible jumps, and confirm frame pacing via `ludic perf-check`.

---

## Audio & Spatial Presence

### SYM-25: "Every sound exists, yet the scene feels dead or artificial"
- **Also sounds like:** flat audio, repetitive sound effect, robotic foley, audio disconnects from visuals
- **Craft vocabulary:** Audio perspective / spatial attenuation, pitch/volume micro-variation, acoustic space (reverb/occlusion), silence/headroom, loudness normalization (LUFS).
- **Competing root causes:** Every footstep/click plays the exact same sample at identical pitch and volume; sounds lack distance attenuation or indoor/outdoor acoustic shift; constant loud background music masks spatial foley; audio triggers slightly off the visual contact frame.
- **Diagnostic questions:** Mute the music and walk from outdoors into an enclosed room—do you hear the space change? Does a repeated action trigger 3–4 slight variations or one machine-gun sample?
- **Cheapest experiment ($0):** Mute music temporarily; align one key contact sound (e.g., door latch click or footstep) to the exact visual contact frame and add ±5% pitch variation. Measure loudness with `ludic style-check`.
- **Remedies & tradeoffs:** Trim leading silence from SFX so impact lands on frame 0 of the event, randomize pitch/gain across 3+ variations, attenuate by distance, and use silence/ducking intentionally (`LUDIC-M07`). *Tradeoff:* Heavy real-time convolution reverb can spike mobile CPU—use lightweight zone EQ/simple reverb sends.
- **How to verify:** Inspect exported gameplay audio waveform/timing (`LUDIC-M09`), verify `ludic style-check` loudness/peak limits, and confirm with human listening pass (also verify the game stays readable with audio muted, `LUDIC-F07`).

### SYM-26: "Sounds keep firing twice, cutting off, or playing when muted/blocked"
- **Also sounds like:** machine-gun sound bug, double click, audio spam, sound plays on silent reset
- **Craft vocabulary:** Edge-triggered audio event, voice stealing / cooldown, state-transition gating.
- **Competing root causes:** Sound is triggered inside an update loop while a condition stays true (`while closed`) rather than once on state transition (`onEnterClosed`); `reset()` fires closing events; overlapping voices saturate and clip.
- **Diagnostic questions:** If you hold the button or block a closing door with the player body, how many times does the latch sound play?
- **Cheapest experiment ($0):** Record a close, blocked close, and reset (`ludic verify-play` / `ludic play`), and count emitted audio events—expect strictly 1 on completed close and 0 on blocked/reset.
- **Remedies & tradeoffs:** Emit SFX strictly from explicit state-transition events with a minimum retrigger cooldown, separate approach/scrape from completion click, and clamp max simultaneous voices. *Tradeoff:* Tight cooldowns can swallow rapid intentional combos if set higher than shortest input interval.
- **How to verify:** Verify exact event counts in `ludic play` event logs and listen through the full exported clip (`LUDIC-M09`).

---

## UI & Feedback

### SYM-27: "Players don't notice important HUD info or can't read text in motion"
- **Also sounds like:** tiny text, ignored health bar, unreadable prompts, UI blends in, cluttered HUD
- **Craft vocabulary:** Peripheral vision vs. focal point, diegetic/in-world feedback, WCAG contrast ratio, type scale (`min_text_px`), cognitive load.
- **Competing root causes:** Critical status sits tiny in a corner far from the player's eyes during intense action; text size is below comfortable reading threshold (`<14–16 px` at 1080p); text sits directly over noisy game art without a scrim/panel; status relies on color alone.
- **Diagnostic questions:** Watch a player's eyes—or look at where the action happens—how far must they look away to notice low health, ammo, or a prompt?
- **Cheapest experiment ($0):** Run `ludic style-check` to catch `min_text_px` and `min_contrast` violations (`LUDIC-M07`), and test moving one critical cue near the action (diegetic flash/meter) in Variant B.
- **Remedies & tradeoffs:** Enforce readable `min_text_px` and >=4.5:1 contrast (`ludic/STYLE.json`), add semi-opaque backing scrims behind dynamic text, and move urgent feedback onto the character/world where eyes already rest. *Tradeoff:* Diegetic-only UI can become ambiguous without clear iconography—pair world cues with legible HUD confirmation.
- **How to verify:** `ludic style-check` passes text/contrast rules, and unguided players react to low-resource states during live playtests (`LUDIC-S07`).

---

## Performance & Stutter

### SYM-28: "The average FPS looks fine, yet movement hitches or stutters"
- **Also sounds like:** micro-stutter, frame hitch, freeze on first effect, lag spike on turn, choppy camera
- **Craft vocabulary:** Frame pacing (`p95_ms`, `p99_ms`, `worst_ms`), shader compilation hitch, GC (garbage collection) spike, asset upload spike, fixed-timestep accumulator mismatch (`dt` aliasing).
- **Competing root causes:** Unwarmed shader or first-time particle/audio decode stalls one frame for 80–200 ms; per-frame object allocations trigger GC pauses; physics runs at variable rate without interpolation against render rate; high draw calls or unbatched collision updates.
- **Diagnostic questions:** Does the hitch happen once (first explosion/turn = shader/asset load) or rhythmically every few seconds (GC / physics-render mismatch)?
- **Cheapest experiment ($0):** Run `ludic build --release --capture` and `ludic perf-check` (`LUDIC-M08`) over an active gameplay route (not an empty room!) to see `p95_ms`, `p99_ms`, and `worst_ms` + exact step. Disable one suspect group (particles, shadows, collision) at a time on the exact same route.
- **Remedies & tradeoffs:** Pre-warm shaders/particles/audio on load, pool temporary objects instead of allocating per frame, interpolate visuals between fixed physics steps, and trim over-budget meshes/textures (`ludic check-model`). *Tradeoff:* Aggressive pre-warming raises initial load time (`load_ms`)—measure both against `ludic/BUDGET.json`.
- **How to verify:** Re-run `ludic build --release --capture` and `ludic perf-check --baseline <prior>` on the target weakest device (`LUDIC-M08`).

---

## Build & Portability

### SYM-29: "It works on my machine, then breaks in a clean build or for testers"
- **Also sounds like:** missing textures on tester PC, works in editor only, broken exported build, blank screen outside dev server
- **Craft vocabulary:** Cold launch, case-sensitive filesystem paths, relative vs. hardcoded local paths, editor-only asset references, dev-flag leakage.
- **Competing root causes:** Asset paths differ only by letter case (works on macOS/Windows, fails on Linux/Web); build references `localhost:PORT` or absolute disk paths; editor auto-loads unbundled assets; missing relative files or unapproved plugins; WebGL context/audio blocked without user gesture.
- **Diagnostic questions:** Does the exported folder launch from a completely separate directory with no dev server running and network disabled (for offline games)?
- **Cheapest experiment ($0):** Run `ludic build --release` and `ludic release-check <folder>` (`LUDIC-M08`) to catch hardcoded localhost addresses, missing stamps, and unpromoted tuning variants; launch the output from a clean temp folder.
- **Remedies & tradeoffs:** Use strictly project-relative lowercase paths, bundle all runtime dependencies inside the build output, gate dev/tuning menus behind `isRelease`, and run `ludic build` early starting in Stage 5 (`LUDIC-M08`). *Tradeoff:* Full release packaging takes a few minutes—run smoke builds per milestone rather than waiting for release week.
- **How to verify:** `ludic release-check` passes, cold launch succeeds outside the editor/dev environment, and `ludic verify-play` passes on the built artifact.

### SYM-30: "It looks amazing in screenshots or clips, but isn't actually playable"
- **Also sounds like:** pretty tech demo, scripted facade, only works on one camera path, fake trailer game, nothing to do after 5 seconds
- **Craft vocabulary:** Proof of playability (`LUDIC-M09`), input divergence, state-driven interaction vs. scripted sequence, recovery loop.
- **Competing root causes:** Clicking starts a scripted camera tour or canned animation instead of handing control to the player; different player inputs lead to the exact same predetermined outcome; failure soft-locks the scene or requires reloading the page; decorative art was built before the core verb (`LUDIC-P03`).
- **Diagnostic questions:** From the exact same starting spot, what visibly and mechanically changes if the player walks past, turns 180°, or deliberately fails and tries again?
- **Cheapest experiment ($0):** Run `ludic verify-play` (`LUDIC-M09`) testing reproducible start, intended path, walk-past/refusal path, and failure recovery—all through ordinary controls.
- **Remedies & tradeoffs:** Strip away automatic camera tours and canned sequences; build one honest graybox verb with two meaningful choices, a real miss state, and instant reset before adding any more art (`LUDIC-P03`, `LUDIC-P08`). *Tradeoff:* Stepping back from polished visuals to graybox feels humbling, yet saves weeks of wasted production.
- **How to verify:** `ludic verify-play` passes divergence and recovery checks, and an unguided human plays, fails, recovers, and understands the controls (`LUDIC-M09`, `LUDIC-P11`).

---

## Puzzles, Strategy & Economies

### SYM-31: "Puzzles feel like blind guessing or players cannot solve them without help"
- **Also sounds like:** unfair puzzle, opaque rules, trial and error, stuck on puzzle, unsolvable generated level, no aha moment
- **Craft vocabulary:** Insight puzzle, constraint readability, affordance/signifier, undo/rewind, graduated hint, solver validation, Kishōtenketsu scaffolding (`VOC-035`, `VOC-036`, `VOC-038`).
- **Competing root causes:** A required rule or state interaction was never demonstrated safely before being tested (`SYM-19`); legal vs. illegal connections lack clear visual signifiers; generated puzzle has no valid solution; extraneous red-herring pieces overload working memory (`LUDIC-F03`).
- **Diagnostic questions:** Can a first-time player explain *why* their last move failed or succeeded? Have you verified that every generated or authored state actually has a clean solution?
- **Cheapest experiment ($0):** Run a solver or hand-verify solvability first, then strip one non-essential piece and add immediate connection/legality preview feedback in Variant B before adding a hint button.
- **Remedies & tradeoffs:** Teach one rule per tiny introductory room, preview valid interactions immediately, add multi-step undo (`VOC-038`), and validate procedural puzzles with a deterministic solver + fallback (`VOC-035`). *Tradeoff:* Heavy automatic hints rob the "aha" breakthrough—fix rule legibility first, then offer graduated optional nudges.
- **How to verify:** Verify deterministic solvability and undo state restoration, then silently observe a fresh tester (`LUDIC-P11`) noting where they deduce vs. guess.

### SYM-32: "Players have so much money or resources that prices stop mattering"
- **Also sounds like:** economy inflation, meaningless gold, resource oversupply, buy everything, broken shop, infinite money loop
- **Craft vocabulary:** Resource economy, sources (faucets) vs. sinks, scarcity, opportunity cost, exchange conversion, upkeep (`VOC-044`, `VOC-033`).
- **Competing root causes:** Recurring income (faucets) grows exponentially while meaningful spending options (sinks) run dry; a repeatable buy/craft/sell conversion prints infinite currency; upgrades are purely additive with no opportunity cost or competing needs.
- **Diagnostic questions:** At minute 10 or mid-game, does the player still have to choose between two appealing purchases—or can they afford everything in the shop at once?
- **Cheapest experiment ($0):** Log net currency earned vs. spent per stage across 20 runs (`ludic sim`), then test adding one meaningful recurring or situational sink (or tightening one faucet) in Variant B.
- **Remedies & tradeoffs:** Audit every faucet and sink, block infinite conversion loops, and offer competing situational sinks (consumables, rerolls, build pivots, optional risk wagers). *Tradeoff:* Harsh mandatory upkeep taxes feel like chores in relaxed games—prefer appealing voluntary tradeoffs over punitive drains.
- **How to verify:** Confirm net resource trajectories stay bounded across simulated mid/late runs (`ludic sim`), and check whether human players pause to weigh purchases.

### SYM-33: "Progression feels like a boring grind or players rush rewards and ignore the game"
- **Also sounds like:** repetitive farming, chore loop, extrinsic trap, forced grinding, checklist fatigue, meta-progression wall
- **Craft vocabulary:** Intrinsic vs. extrinsic motivation, horizontal vs. vertical progression, grind, skill progression, toy removal test (`VOC-042`, `VOC-046`, `LUDIC-P03`).
- **Competing root causes:** Core 10-second interaction is weak without progress bars; enemies/levels scale vertically so players must farm stats before skill can win; rewards pay out faster for safe repetitive behavior than for engaging play.
- **Diagnostic questions:** If you temporarily hide XP, gold, achievements, and daily quests, do testers still enjoy playing for two minutes?
- **Cheapest experiment ($0):** Run the **removal test** (`LUDIC-P03`, `LUDIC-M03`): strip rewards in a safe test build and watch what players voluntarily repeat—or replace one "+10% damage" upgrade with a distinct horizontal tool (`VOC-031`).
- **Remedies & tradeoffs:** Fix the core verb first (`LUDIC-P02`), favor horizontal unlocks that open new decisions over raw stat gates, and align scoring/rewards with expressive play. *Tradeoff:* Removing familiar XP bars can surprise RPG players—keep clear milestones tied to mastery or discovery rather than repetition.
- **How to verify:** Compare voluntary engagement with rewards deemphasized, and verify new unlocks expand viable playstyles without obsoleting starter tools.

### SYM-34: "Story choices feel hollow, misleading, or forgotten later"
- **Also sounds like:** fake branching, dialogue mismatch, character didn't say what I meant, cosmetic choices, forgotten promise
- **Craft vocabulary:** Narrative agency, state flags, conditional/reactive dialogue, delayed consequences, convergence/foldback (`VOC-051`).
- **Competing root causes:** Choice labels summarize tone poorly so the spoken line surprises the player; choices immediately merge back with zero tracked state flag or reactive acknowledgment; consequences happen so late players forgot the choice.
- **Diagnostic questions:** Pick two different dialogue options in the same scene—what visibly, mechanically, or relationally differs within the next few minutes and in a later scene?
- **Cheapest experiment ($0):** Build a 2-scene state table tracking one concrete promise/flag (`accepted`, `declined`, `kept`, `broken`) with one unmistakable reaction per state before expanding your dialogue system.
- **Remedies & tradeoffs:** Match prompt wording faithfully to intent, use state flags + convergence (foldback) so branches stay maintainable while characters genuinely remember past choices, and reflect consequences through world/NPC behavior rather than only a single line. *Tradeoff:* Full divergent plot trees explode scope—deep reactive state within a converged spine usually feels richer.
- **How to verify:** Exercise every branch path plus save/reload persistence, track canonical facts/knowledge boundaries in [`starter/templates/narrative-state-ledger.md`](../../starter/templates/narrative-state-ledger.md) if the game is narrative-driven, and ask testers whether choices felt honest and consequential.

---

## Enemies, NPCs & Multiplayer

### SYM-35: "Enemies feel omniscient, or NPCs clump together and get stuck"
- **Also sounds like:** AI cheats, guards magically know where I am, enemies stuck in doorway, crowded NPCs, dumb pathfinding
- **Craft vocabulary:** Perception system (line of sight / noise radius), suspicion & investigation state, last known position, finite state machine (FSM), navmesh, local avoidance / separation (`VOC-052`, `VOC-053`, `VOC-054`).
- **Competing root causes:** Agents read the player's true coordinates directly instead of bounded sight/sound perception and last-known position; pathfinding ignores dynamic obstacles or lacks local separation/avoidance so agents wedge in doorways; overly complex AI hides unreadable transitions.
- **Diagnostic questions:** If you break line of sight behind a wall and move quietly, does the enemy search where it last saw you or walk straight to your new hiding spot? Draw agent paths in a doorway—do they fight for the same point?
- **Cheapest experiment ($0):** Draw perception cones, last-known-position markers, and navmesh paths in a single test room; test a simple 4-state FSM (`patrol → suspect → investigate → return`) plus basic local separation force (`VOC-052`, `VOC-054`).
- **Remedies & tradeoffs:** Restrict NPCs to explicit sensory inputs and last-known positions, signal state shifts audibly/visibly, and separate global route finding (navmesh/A*) from local crowd separation. *Tradeoff:* Strict perception can look briefly oblivious if hearing/peripheral vision are too narrow—tune and telegraph detection clearly.
- **How to verify:** Test broken sightlines, distractions, interrupted searches, and 10 agents passing a doorway (`ludic verify-play`), then confirm human players can read and outsmart patrols fairly.

### SYM-36: "Online player movement looks jumpy, or remote hits feel unfair"
- **Also sounds like:** network jitter, rubber-banding, teleporting players, laggy hits, shot behind cover, multiplayer desync
- **Craft vocabulary:** Network latency & jitter, server authority, client-side prediction, reconciliation, snapshot interpolation, lag compensation (`VOC-058`).
- **Competing root causes:** Remote entities snap directly to raw arriving packets without snapshot interpolation; local input waits a full round-trip before moving (missing client-side prediction); client and server disagree on physics timestep or collision causing constant reconciliation snaps; uncompensated delay makes hit registration diverge from what the player saw.
- **Diagnostic questions:** Does jitter happen only on remote players (interpolation) or on your own character (prediction/reconciliation mismatch)? Does it reproduce at 0 ms local loopback or only under 100 ms artificial latency?
- **Cheapest experiment ($0):** Add deterministic network emulation (e.g., 100 ms delay + 20 ms jitter + 2% loss) on a two-client local test before tuning gameplay, and log server vs. predicted client state deltas.
- **Remedies & tradeoffs:** Use fixed timesteps across client/server, interpolate remote snapshots smoothly, predict local inputs with gentle error smoothing, and explicitly choose lag-compensation tradeoffs for the genre. *Tradeoff:* Deeper interpolation buffers smooth remote motion at the cost of extra visual delay; never add networking before proving multiplayer value locally (`VOC-057`).
- **How to verify:** Test under simulated latency/jitter/loss and confirm smooth remote motion, bounded reconciliation corrections, and agreed hit rules.

---

## Accessibility & Timing

### SYM-37: "Rhythm or timed inputs miss even when the player swears they hit on beat"
- **Also sounds like:** off-beat timing, audio sync drift, rhythm misses, Bluetooth delay, early/late unclear
- **Craft vocabulary:** Audio-clock synchronization, beat map, timing window, input/display latency, latency calibration, redundant cues (`VOC-030`, `VOC-068`).
- **Competing root causes:** Note evaluation tracks `dt`/frame counts that drift from actual audio playback time; uncalibrated speaker/Bluetooth/display latency shifts perceived beats by 50–200 ms; feedback only says "Miss" without showing whether the player was early or late.
- **Diagnostic questions:** Log raw `inputTime - beatAudioTime` in milliseconds over 20 taps—are misses clustered consistently early/late (calibration/sync offset) or scattered wildly (timing window/clarity)?
- **Cheapest experiment ($0):** Print millisecond early/late offsets on a 10-beat test strip anchored directly to the audio engine's playback clock, and add a simple offset calibration slider before changing difficulty.
- **Remedies & tradeoffs:** Anchor beats to the actual audio clock, expose audio/visual offset calibration, display clear early/late feedback (without relying on color or audio alone), and offer adjustable timing windows (`VOC-066`). *Tradeoff:* Wide assist windows lower competitive score precision—keep default and assist modes clearly labeled.
- **How to verify:** Test just inside/outside windows, pause/resume sync, and wired vs. wireless audio; confirm testers can tell early from late and adjust smoothly.

### SYM-38: "Players can't distinguish colors, miss audio-only warnings, or struggle with holds and timing"
- **Also sounds like:** colorblind unreadable, hard to play muted, hand fatigue from holding button, too fast to react, dizzying effects
- **Craft vocabulary:** Redundant cues (shape/pattern/label + color), captions/visual audio cues, input remapping, hold/toggle alternative, assist mode, reduced motion (`VOC-066`, `VOC-067`, `VOC-068`, `VOC-069`, `LUDIC-F07`).
- **Competing root causes:** Teams, puzzle pieces, or readiness rely solely on hue (e.g., red vs. green); hazards telegraph only by sound; actions require continuous button holds or rapid mashing; high-speed timing has no optional speed/window assist; camera shake/flashes have no comfort toggle.
- **Diagnostic questions:** Play one full round in grayscale with audio muted and one hand on the keyboard—what essential information disappears or causes strain?
- **Cheapest experiment ($0):** Inspect a grayscale screenshot (`ludic compare`) and run `ludic style-check` for contrast/text scale; add distinct icons/shapes to color-coded items and a hold-to-toggle option in Variant B.
- **Remedies & tradeoffs:** Pair every color cue with shape/symbol/contrast, pair critical sounds with visual cues/captions, support action remapping + hold/toggle, and provide transparent comfort/assist toggles (`LUDIC-F07`). *Tradeoff:* Retrofitting remapping and redundant UI late costs more than building abstract bindings and shape-distinct silhouettes from Stage 4.
- **How to verify:** Verify `ludic style-check` contrast/text checks, full playability muted and in grayscale, working remapping/reduced-motion toggles, and test with diverse human players.

### SYM-39: "Players keep trying to interact with decorative props, or similar objects behave inconsistently"
- **Also sounds like:** doors won't open, looks clickable, fake props, inconsistent crates, why can't I climb this, silent interact button
- **Craft vocabulary:** False affordances, signifier contrast hierarchy, interaction grammar consistency, decorative separation, blocked-state feedback (`VOC-063`, `VOC-049`, `LUDIC-M04`).
- **Competing root causes:** Decorative props share the same silhouette/contrast/highlight tier as real interactables; identical assets are interactive in one room and static in another; pressing interact on a locked or out-of-reach object gives zero audiovisual response.
- **Diagnostic questions:** Watch a silent playtest (`LUDIC-P11`) for 3 minutes—which props do players walk up to or click expecting a reaction, and how do those props differ visually from genuine interactables?
- **Cheapest experiment ($0):** Lower contrast/saturation on background dressing in one test room, add a consistent visual cue + blocked-state feedback on real interactables, and decide explicitly which props *should* stay decorative rather than making everything interactive.
- **Remedies & tradeoffs:** Reserve peak contrast, clear framing, and hover/proximity prompts strictly for interactable objects; give unusable/locked objects honest feedback; distinguish decorative props visually instead of inflating scope by making every prop interactive. *Tradeoff:* Making every object interactive rarely improves a game and explodes testing cost—tie interactivity to core loop intent and player expectations.
- **How to verify:** Observe new testers in the room: false clicks on background dressing drop sharply, and every visually identical object obeys the same interaction rule.
