---
id: LUDIC-M17
title: Evidence-Based Visual and Behavioral Comparison
category: method
license: CC-BY-4.0
stages: [4, 5, 6, 7, 8, 9]
summary: Evaluate design, feel, and visual alternatives through controlled matched captures, five-view checks, frame-by-frame analysis, and independent evaluation axes.
---

# Evidence-Based Visual and Behavioral Comparison (`LUDIC-M17`)

Saying *"the new lighting looks better"* or *"movement feels snappier now"* without comparing matched takes invites confirmation bias. Worse, an AI agent can show a flattering close-up render from a brand-new camera angle that hides a broken doorway, sliding feet, or lost player control.

Controlled comparison isolates **one change at a time** under **identical conditions** so both humans and automated checks can see exactly what improved—and what broke.

---

## Controlled Matched Comparisons

A comparison is valid only when everything except the variable under test stays fixed:

| Condition | Must Match Between A and B | Why Mismatches Mislead |
| :--- | :--- | :--- |
| **Starting state & seed** | Same saved position, seed, and initial world state | Different RNG spawns or starting speeds mask the real effect |
| **Inputs** | Same player step sequence or recorded replay (`ludic replay`) | Playing slightly differently makes A vs. B unattributable |
| **Camera & viewport** | Same lens/FOV, camera height, aspect ratio, and resolution | Zooming in or changing angle hides silhouette and scale defects |
| **Lighting & time of day** | Same sun direction, exposure, and weather | Dramatic lighting can flatter a broken mesh or muddle contrast |
| **Evidence type** | Same provenance tier (`LUDIC-M09`) | Comparing concept art or an offline render against live gameplay is apples-to-oranges |

`ludic compare` enforces matched seed, steps, and viewport automatically for web games (and validates declared conditions/dimensions when comparing two image files from any engine), flagging any mismatch explicitly rather than hiding it.

---

## The Five-View Capture Protocol

A single hero angle hides almost every practical game defect. Before accepting a scene, character, or mechanic change, inspect five views:

1. **Decision-distance player view:** Start in the normal gameplay camera at the exact distance where a player must read the space and make a choice.
2. **Point-of-contact close-up:** Frame where hands meet handles, feet meet stairs, wheels meet ground, hull meets water, or hitboxes meet targets (`SYM-07`, `SYM-08`, `SYM-11`).
3. **Reverse / exit view (180° turn):** Check the return path, reflections behind the player, and back faces that single-view concept art never showed.
4. **Least-flattering plausible route:** Push the camera into a corner, under an arch, behind a pillar, or right next to a wall (`SYM-15`).
5. **Gameplay-speed continuous run with a deliberate mistake:** Move at real traversal speed, make one wrong turn or miss, and recover (`LUDIC-M09`).

---

## Frame-by-Frame, Thumbnail & Silhouette Analysis

- **Three-frame contact check:** For any interaction, jump, attack, or animation, capture and compare **pre-contact**, **contact**, and **post-contact** frames. Look for foot-skate, early/late triggers, or missing anticipation/follow-through (`SYM-07`, `SYM-09`).
- **Thumbnail-scale check (~160 px wide):** Shrink the player-camera screenshot to thumbnail size before touching micro-detail. If the 5 largest shapes, negative spaces, or exit sightlines fail to read at thumbnail size, surface textures will not save it (`SYM-16`, `SYM-18`).
- **Grayscale contrast check:** Strip color saturation to verify figure-ground separation—interactive objects, hazards, and text must read by luminance contrast alone, not hue (`SYM-22`, `LUDIC-F07`).

`ludic compare` generates a self-contained HTML viewer (`ludic/comparisons/<CMP-ID>/compare.html`) supporting two or more controlled takes (`--takes`), frame sequences from any engine or sketching tool, synchronized playback and frame-stepping controls, per-step state diffs, pixel-change percentages, an explicit evidence-scope banner (separating visual evidence from playable feel per [`LUDIC-M19`](motion-sketching.md)), and instant **Thumbnail** and **Grayscale** toggles so you can run all three checks in seconds.

---

## Four Independent Evaluation Axes

Evaluate alternatives along four independent axes so strength on one never excuses failure on another:

1. **Structure & Silhouette:** Proportions, scale anchors, negative space, figure-ground clarity.
2. **Motion & Contact:** Weight, stride-to-speed match, secondary lag, camera stability, zero clipping.
3. **Functionality & Divergence:** Different inputs produce honestly different outcomes; recovery works; zero art-coupled regressions (`ludic verify-play`).
4. **Visual & Audio Fidelity:** Palette harmony, material roughness response, crisp event-synced audio (`ludic style-check`).

---

## Connecting Comparison to Options & Experiments

- **Before committing a fix:** Use `ludic compare` inside a [Ludic Lab](ludic-lab.md) experiment (`LUDIC-M01`) to isolate one parameter or asset change.
- **Before showing the user choices (`LUDIC-M11`):** Use `ludic options` to compare >=3 genuinely distinct versions, reject the weak ones citing what you actually saw or played (`ludic/comparisons/...` or `ludic/moments/...`), and present only the strongest candidate (or `none`).
- **Honest labeling:** Always preserve the exact provenance label (`concept_art`, `motion_sketch`, `motion_reference`, `offline_render`, `scripted_capture`, `live_gameplay_capture`, `playable_build` from `LUDIC-M09`). Never show a motion sketch, scripted capture, or offline render as live human gameplay.
