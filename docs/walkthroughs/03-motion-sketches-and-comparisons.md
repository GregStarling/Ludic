# Walkthrough 3: Motion Sketches, Controlled Comparisons & Knowing When to Play

> **Illustrative Walkthrough Notice:** The three game examples below are simulated walkthroughs demonstrating [`LUDIC-M19`](../../handbook/methods/motion-sketching.md) across contrasting design uncertainties: a **camera behavior comparison**, an **enemy attack telegraph**, and a **feel question where a motion sketch must give way to an interactive test**—plus a brief contrast on when to use (or skip) the optional authored-sequence workflow.

---

## Example 1: Camera Behavior Comparison (Chase Intensity)

### 1. Novice Intention
> *"The camera should make this chase feel more intense."*

### 2. Plain-English Translation (`ludic vocab` / `ludic prompt`)
Running `ludic vocab "The camera should make this chase feel more intense"` surfaces three concrete craft leads (`LUDIC-V01`, `LUDIC-V06`):
- **`VOC-010` Camera Perspective & Framing:** Closer framing and subtle FOV shifts increase perceived speed and claustrophobia, at the cost of peripheral hazard visibility.
- **`VOC-011` Camera Look-Ahead, Deadzone & Smoothing (Damping):** How the camera tracks motion—rigid lock, damped lag, or forward look-ahead—changes both tension and readability.
- **`VOC-061` Juice & Feedback Hierarchy:** Subtle camera impulse/shake heightens urgency, but must remain toggleable (`VOC-069`) and never obscure obstacles.

### 3. Simplest Valid Representation (`LUDIC-M19`)
Framing, chaser proximity on screen, and forward hazard lead distance are **spatial and temporal framing questions**. A **3-variant repeatable motion sketch** (12 frames at 12 fps across an identical 1-second corridor sprint with fixed wall markers, identical runner/chaser motion, and overlaid camera target + hazard-distance readouts) answers the framing tradeoff cheaply in minutes—without writing production camera-rig code first.

### 4. Controlled 3-Take Comparison (`ludic compare`)
```bash
ludic compare --takes camera-takes.json --fps 12 \
  --title "Chase Camera Framing: Rigid vs Damped vs Look-Ahead" \
  --evidence-kind motion_sketch
```

| Variant | What Changes | What Stays Fixed | What the Creator Sees & Learns |
| :--- | :--- | :--- | :--- |
| **A: Rigid Follow** | Camera locks 1:1 on runner center | Runner path, chaser gap (3.5 m), corridor pillars, 16:9 viewport | Runner stays centered; micro-hops jerk the horizon; chaser sits halfway to the left edge. |
| **B: Damped Follow** | Exponential follow smoothing (`lag = 140 ms`) | Same path, gap, pillars, viewport | Smooth momentum; when the runner vaults or brakes, the camera briefly lets the chaser loom closer in frame—raising tension—but lags behind sudden turns. |
| **C: Look-Ahead + Tighter Frame** | `+18%` forward offset in travel direction | Same path, gap, pillars, viewport | Upcoming hazards appear 250 ms earlier while pushing the runner closer to the trailing edge so the chaser crowds the frame. |

### 5. Carrying Learning Forward & What Remains Unvalidated
- **Learned vocabulary:** *look-ahead offset*, *camera damping*, *framing tension*, *hazard lead distance*.
- **Recorded cleanly in existing Ludic state:** Creator logs `EXP-004` via `ludic experiment`, adds `cameraDamping` and `cameraLookAheadPx` to `ludic.tuning.json`, and saves preference via `ludic taste-add`.
- **What this sketch established:** Look-ahead + mild damping gives both earlier obstacle sightlines and closer trailing chaser tension in a straight chase.
- **What remains unvalidated (requires real play):** Whether look-ahead whips disorientingly or causes motion sickness when a **real player** reverses direction rapidly or backs into a corner (`SYM-15`, `LUDIC-F07`). That must be verified interactively in the playable build.

---

## Example 2: Enemy Boss Attack Telegraph (200 ms vs. 350 ms vs. 550 ms)

### 1. Novice Intention
> *"I want the boss to give the player a chance to recognize that something bad is about to happen."*

### 2. Plain-English Translation (`ludic vocab`)
Running `ludic vocab "I want the boss to give the player a chance to recognize that something bad is about to happen"` surfaces:
- **`VOC-019` Attack Telegraph & Anticipation Cues:** High-contrast silhouette posture, warning sound, and reach cues communicating an incoming threat before impact (`SYM-13`).
- **`VOC-016` Action Phases (Startup, Active, Recovery):** Separating wind-up (*startup*), lethal strike (*active*), and vulnerability (*recovery / punish window*).

### 3. Simplest Valid Representation (`LUDIC-M19`)
Before rigging a 3D boss or authoring final VFX, a **key-pose frame strip / short 2D silhouette motion sketch** showing three wind-up durations (`200 ms`, `350 ms`, `550 ms`) with explicit elapsed-`ms` readouts, phase labels (`WIND-UP` / `ACTIVE` / `RECOVERY`), and a `1.75 m` hero silhouette for scale isolates readability cleanly.

### 4. Controlled 3-Take Comparison (`ludic compare`)
Inspecting the three takes in `ludic/comparisons/<CMP-ID>/compare.html` using the synchronized **1x / 0.5x player**, **Thumbnail (160 px silhouette)** toggle, and **Grayscale (value contrast)** toggle reveals:
- **200 ms wind-up:** At 1x speed, the raised-hammer silhouette flashes too briefly to distinguish from normal idle bobbing—right at the floor of human visual reaction time (`SYM-13`).
- **350 ms wind-up:** The boss pulls back into a distinct high-contrast silhouette that reads clearly even at **160 px grayscale**, followed by a crisp active swing and a readable recovery pause.
- **550 ms wind-up:** Unmistakably legible, but feels slow and low-urgency unless paired with directional tracking or secondary hazards.

### 5. Carrying Learning Forward & What Remains Unvalidated
- **Learned vocabulary:** *attack telegraph*, *startup frames*, *active frames*, *recovery/punish window*, *silhouette readability*.
- **Carried forward:** Creator records `EXP-005` (`ludic experiment`) and exposes `bossWindupMs: 350`, `bossActiveMs: 110`, and `bossRecoveryMs: 420` in `ludic.tuning.json` so designers can tune without re-animating final art (`LUDIC-M14`).
- **What this sketch established:** Visual silhouette and value-contrast readability at play distance and thumbnail scale.
- **What remains unvalidated (requires real play):** Whether players react fairly mid-combat while managing movement, whether audio cues land cleanly (`LUDIC-F07`), and whether players blame their own timing rather than calling the boss "cheap" during silent human playtesting (`LUDIC-P11`, `SYM-13`).

---

## Example 3: Where a Motion Sketch MUST Give Way to an Interactive Test

### 1. Novice Intentions
> *"I want jumping to feel more floaty, but not slow."*  
> *"I want the character to feel heavier without making the controls frustrating."*

### 2. Plain-English Translation (`ludic vocab`)
- **"Floaty, but not slow"** → **`VOC-003` Variable Jump Height & Jump Arc Shaping**: separate **apex hang-time** (lower gravity near the peak of the jump) from crisp takeoff velocity and faster **asymmetric fall gravity** (`gravityDown > gravityUp`) plus early-release **jump cut**.
- **"Heavier without frustrating controls"** → **`VOC-004` Acceleration, Deceleration, Momentum & Friction** + **`VOC-062` Animation Feel Principles**: preserve instant 1–2 frame `input_to_motion` responsiveness while conveying mass through landing squash/dust, brief follow-through settle, and slightly firmer deceleration (`SYM-07`, `SYM-10`).

### 3. Why a Motion Sketch Fails Here (*Seeing Is Not Playing*)
You *could* render a neat animated arc showing three jump curves side by side—and it would still **mislead you**. Watching a capsule float at an apex tells you nothing about:
- Whether pressing jump 2 frames before landing feels responsive or eaten (`VOC-002`, `SYM-01`).
- Whether cutting the jump early on a short tap feels snappy in your thumb.
- Whether "heavier" startup acceleration feels grounded or like wading through mud (`SYM-10`).

### 4. Immediate Handoff to Stage 4 Interactive Toy (`LUDIC-S04`, `LUDIC-M06`)
Following the **Seeing-vs.-Playing Handoff Rule (`LUDIC-M19`)**, skip video previsualization and test directly in a playable greybox toy (`ludic scaffold --template web-canvas`):

1. Expose three tunable variants in `ludic.tuning.json`:
   - `default`: symmetric gravity (`gravityUp: 1200`, `gravityDown: 1200`, `apexGravityScale: 1.0`, `landingSquashMs: 0`)
   - `B` (*Apex Hang, Crisp Fall*): `gravityUp: 1350`, `apexGravityScale: 0.48`, `gravityDown: 1950`, `jumpCutMultiplier: 0.45`
   - `C` (*Perceived Heft, Zero Input Lag*): instant takeoff (`input_to_motion <= 2` frames), `landingSquashMs: 65`, crisp landing thud SFX (`ludic-sfx.js`)
2. Verify technically with `ludic feel` (confirming `input_to_motion` stayed <= 2 frames while `jump_apex` and `jump_air_time` shifted as intended) and `ludic verify-play` (proving genuine input divergence).
3. Compare live in Ludic Studio's **Blind A/B Test** (`LUDIC-M06`, `LUDIC-M11`) with real hands on keyboard/controller.
4. Keep `S04-C4` (`Core interaction enjoyable without extrinsic rewards`) marked **`awaiting_human`** until a person plays and confirms a saved playtest (`ludic playtest-confirm`).

---

## Example 4: Optional Authored Sequence Contrast (Use Only When It Serves the Game)

- **When to skip completely:** A short-session arcade puzzle game (like *Ripple* in [Walkthrough 1](01-ripple-sensory-puzzle.md)) needs **zero** cutscenes or video pipelines. Ludic adds zero files or overhead.
- **When it serves the game:** A narrative action game wants a 10-second boss-entrance reveal. Using [`starter/templates/sequence-brief.md`](../../starter/templates/sequence-brief.md) and [`LUDIC-M19`](../../handbook/methods/motion-sketching.md#7-optional-workflow-authored-cinematics-cutscenes-tutorials--trailers):
  1. Write a 3-shot table totaling exactly `240 frames` at `24 fps`, flagging what the greybox cannot show (*blowing ash, glowing eye flare*).
  2. Block with simple shapes, watch at 1x **with sound off**, and revise only Shot 2 when the reveal happens too early (`ludic compare --evidence-kind motion_sketch`).
  3. Author separate character and arena appearance sheets (`LUDIC-M07`, `LUDIC-M14`) *without* blockout boxes in the image prompts, and list audio cues explicitly by timestamp.
  4. Hand off to the target engine sequencer (or run `ludic spend-plan` under the `$0` default cap before any optional paid video job, `LUDIC-M18`).
  5. Label the finished sequence honestly (`offline_render` or `motion_reference`, **never** `live_gameplay_capture`), and test skippability, captions, and smooth return of player control in-engine (`LUDIC-F07`).
