---
id: LUDIC-M16
title: Quality Benchmarks and Vertical Slices
category: method
license: CC-BY-4.0
stages: [5, 6, 7, 8]
summary: Establish and verify one representative playable slice across playability, feel, presentation, and performance before scaling content production.
---

# Quality Benchmarks and Vertical Slices (`LUDIC-M16`)

Adding ten levels, fifty props, or a procedural city generator to a shaky core loop does not make a game better—it makes the underlying problems ten times more expensive to fix. Before multiplying content, establish **one complete, representative playable slice** that proves the quality floor across mechanics, feel, presentation, and performance.

---

## One Finished Block Before Ten Half-Built Ones

A **vertical slice** (or "golden block") is the smallest self-contained slice of your actual game—one room, one encounter, one street block, or one full round—taken all the way to your intended shipping quality standard.

Unlike a Stage 4 toy (`LUDIC-S04`), which intentionally uses minimal graybox visuals, a vertical slice validates how **gameplay, representative art/audio, UI, and frame budgets hold together at the same time**. Once that single slice passes, every subsequent level, biome, or procedural module is measured against it.

---

## The Four-Axis Quality Floor

Rather than inventing separate scoring paperwork, anchor your vertical slice to four concrete, verifiable axes using existing Ludic checks:

| Axis | Benchmark Question | Verification |
| :--- | :--- | :--- |
| **1. Playability** | Can an ordinary player start reproducibly, diverge between choices, fail, and recover without soft-locks—both in graybox and with final assets? | `ludic run-check --kind playability` (or `ludic verify-play`, `LUDIC-M09`) |
| **2. Game Feel** | Do responsiveness, movement arcs, hitstop/impact, and retry friction stay crisp after representative animation/audio arrive? | `ludic feel --save` locked after human sign-off (`LUDIC-M09`) |
| **3. Presentation & Readability** | Do assets follow `ART.md`/`AUDIO.md`/`UI.md` and remain readable at play distance and thumbnail scale? | `ludic style-check` + `ludic check-model` + human review (`LUDIC-M07`, `LUDIC-M14`) |
| **4. Performance** | Does the representative slice (with real action, not an empty idle room) hit target frame pacing and memory budgets on the weakest supported device? | `ludic build --release --capture` + `ludic perf-check` (`LUDIC-M08`) |

> **Important distinction:** Passing the four-axis vertical slice proves **production craft feasibility**. It does **not** prove players love the game. Human enjoyment and retention are governed separately by [`LUDIC-M10` (The Bar for Great)](great-game-bar.md) and silent playtesting (`LUDIC-P11`).

---

## Adapting Rigor to Project Scale (`LUDIC-S00`)

Avoid production bureaucracy on small or experimental projects:

- **`lightweight` (jams / small sketches):** No separate vertical-slice document needed. Simply finish and verify **one complete playable round or room** (playability + feel + clean launch) before adding a second puzzle, wave, or level.
- **`standard` (indie games):** Complete [`starter/templates/vertical-slice.md`](../../starter/templates/vertical-slice.md) and name your slice with `ludic slice --name "..."` for one representative level/block/encounter before expanding `ludic/CONTENT.md` across Stage 8 production. `ludic status` and `ludic/HANDOFF.md` roll up all four axes automatically from Stage 7 onward.
- **`full` (commercial / multi-month games):** Require all four axes plus representative persistence, baseline accessibility (`LUDIC-F07`), and a target-device performance capture before scaling team or AI asset batches.

---

## Red Flags: When Content Is Masking Foundational Problems

Stop adding content immediately and investigate (`LUDIC-P12`, `ludic revisit`) if you spot any of these patterns:

1. **The "More Content Will Fix It" Trap:** Testers quit in minute 2, and the proposed fix is *"add 5 more enemy types / a skill tree / deeper lore"* instead of fixing the dull or confusing 10-second loop (`LUDIC-P02`).
2. **Progression as Painkiller:** Players only endure the core verb to unlock the next reward (`LUDIC-S04`).
3. **Quantity Over Block Quality:** One street block feels copied, empty, or scale-broken (`SYM-14`, `SYM-17`), yet the team scales a procedural generator to 100 blocks.
4. **Stat Inflation Disguising Unclear Telegraphs:** Adjusting damage/HP numbers repeatedly when the real cause is an unreadable attack wind-up (`SYM-13`) or input delay (`SYM-01`).
5. **Unverified Asset Multiplication:** Generating dozens of assets before proving one character rig or prop pipeline survives the graybox swap (`LUDIC-M14`, `LUDIC-M18`).
6. **Empty-Room Performance Claims:** Claiming 60 fps from an early empty prototype while avoiding testing the slice under real AI, lighting, and VFX load (`LUDIC-M08`).

---

## Using the Benchmark as a Living Exemplar

Before scaling content—whether for a solo creator building a 2D game or a team building a 3D world—make the validated slice a **living reference** (`ludic slice` / MCP `ludic_slice` and [`starter/templates/vertical-slice.md`](../../starter/templates/vertical-slice.md)):

- **Experiential & technical criteria:** Record *why* the exemplar succeeds in both player experience and engineering/performance terms, plus the dependencies and tests backing it.
- **Invariants vs. meaningful variation:** State explicitly what must stay consistent (`--keep-consistent`, e.g. sightline rules, hit-stop cadence, camera clearance) and what must vary across new content (`--vary`, e.g. spatial twist, enemy pairing, environmental hazard) so subsequent AI-assisted content produces genuine variety rather than cosmetic reskins. Track each derivative's planned twist via `ludic content --variation "..."`.
- **Rejected alternatives (anti-examples):** Log approaches that looked plausible on paper but failed in play (`--rejected "idea => why it failed"`) so future agents do not repeat dead ends.
- **Independent work against shared references:** Independent levels, encounters, puzzles, or assets can be produced in parallel against the same exemplar invariants, then evaluated before integration.
- **An approved exemplar never guarantees derivative quality:** Every new level, encounter, asset, or combination still requires individual and cross-system validation (`ludic feel`, `ludic perf-check --baseline`, `ludic verify-play`, `LUDIC-M17`).
- **Earn the right to scale:** Only unlock bulk content or asset generation (`LUDIC-M18`) after the fundamental mechanic is genuinely enjoyable—more content is never the remedy for a weak core loop.
