# Walkthrough 1: *Ripple* (Short-Session Touch Sensory Puzzle)

> **Fictional Project Notice:** *Ripple* is a fictional project with **simulated evidence** created to demonstrate Ludic on a small, touch-first sensory puzzle game (`lightweight`/`standard` hybrid, `puzzle` scorecard preset).

## Profile
- **Genre / Platform:** Touch sensory puzzle / Mobile & tablet
- **Scale:** `standard` (outer meta-loops marked inapplicable per [`LUDIC-P09`](../../handbook/principles/P09-overlapping-loops.md))
- **Intended Feeling (`LUDIC-P07`):** Tactile calm and curious discovery; anti-feeling: frantic countdown stress.

## Stages 1–3 Summary *(Simulated)*
- **Peak Experience (`LUDIC-P01`):** Timing two intersecting water ripples so constructive interference gently lifts a sleeping koi over a bamboo barrier without breaking calm water ambience.
- **Riskiest Assumption:** Touch-dragging ripples feels deeply satisfying on its own, or is merely pretty wallpaper with shallow mechanics.
- **Scope Guardrail (`LUDIC-S04`):** Daily challenges, unlockable fish skins, and seasonal ponds deferred immediately to `ludic/BACKLOG.md`.

- **Bar for Great (`LUDIC-M10`):** Written before Stage 4 with `ludic bar-set`: the koi moment above with the words "koi, waves, lift, barrier", a published pond puzzle to hold up against, and 12 players for each part.

## Stage 4: Interactive Toy & Ludic Lab (`LUDIC-M01`) *(Simulated)*
Instead of building 20 puzzle levels, the team builds one pond sandbox with zero score UI (`LUDIC-P03`) and tests **Experiment `EXP-001`**:
- **Variants:**
  - *Variant A:* Simple radial push on tap.
  - *Variant B:* Drag velocity shapes directional wave crests with constructive intersection boost.
  - *Variant C:* Hold-and-release charge rings.
- **Simulated Observation (human_playtest, observer: "Maya", 4 testers):** Testers spent <20 seconds with Variant A, showed mild frustration holding still in Variant C, and spent 4+ minutes voluntarily experimenting with Variant B's colliding wave crests—discovering an unplanned "double-bounce" quirk (`LUDIC-P10` Happy Accident preserved).
- **What is still open:** Maya's notes are saved as playtest `PT-001`. They show that Variant B holds attention. Whether the interaction is enjoyable without rewards (`S04-C4`) is for a person to say: somebody on the team completes it with `--ref PT-001` and confirms it in a terminal window. Until then it waits.

## Status View at Stage 4 (`ludic status` output style)

```text
Ripple | Development review
Stage 4 of 9 • Interactive toy (scale: standard)
Objective • Determine whether manipulating water is intrinsically satisfying.
Progress • 2 of 4 criteria satisfied.

| Criterion | Status | Evidence |
| :--- | :--- | :--- |
| S04-C1: Minimal interactive prototype runs cleanly | Complete | automated_technical |
| S04-C2: Key feel and physics/timing parameters exposed | Complete | automated_technical |
| S04-C3: Interaction models compared in Ludic Lab | In progress | ai_design |
| S04-C4: Core interaction enjoyable without extrinsic rewards | Awaiting human evaluation | — |

Bar for great • Version 1 (2026-03-02), to hold up against Quiet Pond. "ludic bar" shows all of it.
Player comparison • not tested yet.
Return visits • not tested yet.
Remembered moment • not tested yet.

Biggest unresolved risk • The interaction may be visually appealing but mechanically shallow.
Recommended next action • Compare Variant B vs. B+double-bounce in silent playtest before adding puzzle goals.
Deferred ideas • Daily challenges, unlockable fish, seasonal environments.
```

## Adapting the Scorecard (`puzzle` Preset)
- `meaningful_decisions` raised to `20%`, `clarity` raised to `15%`, `game_feel` `5%` (note: for touch sensory focus, creator overrides `game_feel` to `15%` and `replayability` to `5%`—custom weights summing to `100%`).
- `emergent_depth` left `untested` until Stage 6 rather than scored as `0`.
