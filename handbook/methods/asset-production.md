---
id: LUDIC-M14
title: AI-Assisted Asset Production Pipeline
category: method
license: CC-BY-4.0
stages: [4, 5, 8, 9]
summary: Engine- and model-agnostic workflow from concept and functional graybox through asset handoffs, technical budgets, animation checks, and gameplay swap validation.
---

# AI-Assisted Asset Production Pipeline (`LUDIC-M14`)

Generating an impressive image or 3D mesh is easy. Getting an asset that looks cohesive alongside everything else, respects your frame budget, animates cleanly, and preserves the feel of your gameplay is hard. Treating AI tools as vending machines produces mismatched, unplayable clutter (`LUDIC-M07`, `LUDIC-P08`).

This chapter defines an **engine-agnostic, model-agnostic, and provider-agnostic** pipeline from early visual direction to verified production assets.

---

## The Seven-Step Progression

1. **Visual & Audio Direction (`LUDIC-M07`):** Lock `ludic/ART.md`, `AUDIO.md`, `UI.md`, and `STYLE.json` before generating production assets. Every choice should serve a target feeling (`LUDIC-P07`).
2. **Reference Sheets & Mood Anchors:** Create or select approved character turnarounds, prop orthographics, and lighting references so every subsequent generation matches one look.
3. **Functional Graybox First (`LUDIC-P03`, `LUDIC-P08`):** Build the working mechanic with simple shapes, exact unit scale, collision hulls, pivots/hinges, and placeholder sounds. Prove it works with `ludic verify-play` and `ludic feel` before commissioning art.
4. **Asset Generation & Decomposition:** Generate isolated views, materials, or audio variations under a pre-approved cost plan (`LUDIC-M18`), keeping immutable source outputs separate from game-ready copies.
5. **Deterministic Preparation:** Use code and local tools (scripts, image slicers, Blender via `ludic export-model`) for everything that must be exact: tiling seams, normal maps, UVs, collision shapes, pivots, and scale.
6. **Technical & Style Verification:** Check geometry (`ludic check-model`), palette/loudness/pixel scale (`ludic style-check`), and provenance/licenses (`ludic asset-record`).
7. **Gameplay Swap Validation:** Swap the asset onto the working graybox rig and re-run `ludic verify-play`, `ludic feel`, and matched before/after captures (`LUDIC-M17`). If art changes gameplay outcomes or adds input delay, fix the coupling immediately.

---

## Functional Graybox & Interchangeable Art Contract

Never bake gameplay logic, collision boundaries, or pivot centers into a generated visual asset:

- **Code owns the contract:** World units, reach, collider bounds, hinge/pivot origin, movement velocity, and state-transition events live in the gameplay entity.
- **Art owns the skin:** Generated or authored sprites, meshes, and SFX attach to that tested parent. If an AI-generated door includes a wall or spins around its middle instead of its hinge, isolate the panel and align its origin to the graybox pivot *before* putting it in the level.
- **Swap test:** You should be able to toggle between graybox and final art at any time and get identical collision, timing, and event counts (`LUDIC-M09`).

---

## Handoff Invariants

At every handoff between stages, lock the invariants that must not drift:

| Handoff | What Must Stay Fixed | Quick Verification |
| :--- | :--- | :--- |
| **Concept → Reference Sheet** | Proportions, key silhouette landmarks, hinge/grip side, material cues | Overlay front and side/back views at identical scale; reject mirrored or drifted details |
| **Reference → 2D Sprite / Tile** | Canvas dimensions, baseline foot/pivot anchor, integer `pixel_scale`, palette | Run `ludic style-check <file>`; inspect on actual game background at thumbnail size |
| **Reference → 3D Mesh** | Overall outline, thickness, real-world units, local origin, unseen back faces | Rotate under one moving light; inspect back/underside; run `ludic check-model` |
| **Mesh → Engine Asset** | World scale, applied transforms (`scale = 1`), collision clearance, material slots | Toggle graybox/art in engine; run `ludic verify-play` through both sides |
| **Plain Rig → Dressed Character** | Skeleton proportions, bone rolls, contact frames, socket alignment | Test idle, start, stop, 180° turn, and prop grip side-by-side against plain mannequin |
| **Event → Audio Effect** | Single trigger on state transition, zero leading silence at impact frame | Mute music; test normal trigger, blocked trigger, and silent reset; check `ludic style-check` |
| **Integrated Scene → Build** | Real player controls, target frame budget, bundled relative paths | Run `ludic build --release --capture` and `ludic perf-check` |

---

## Practical AI Asset Patterns

- **Decompose for code:** Ask generation tools for clean, unshaded, orthographic or 4-view sheets on flat neutral backgrounds—then let scripts slice sprite sheets, extract tileable patches, compute normal maps, and rig meshes deterministically.
- **Attach what exists:** Pass an approved character sheet or a screenshot from the player camera as visual context when generating new props, textures, or companions so proportions, lens perspective, and palette stay consistent.
- **Keep immutable sources:** Store raw downloaded/generated files outside the shipped build folder alongside their prompt, model, seed, and license (`ludic asset-record`). Edit or optimize a separate game-ready copy so you can always regenerate or re-export cleanly.
- **Regenerate only with a changed hypothesis:** If an asset fails acceptance criteria, name the exact defect (silhouette muddiness, wrong back face, baked shadow in albedo, inconsistent line weight) before trying again—never blind-roll expensive variations (`LUDIC-M18`).

---

## Multi-Format Acceptance Criteria & Budgets

Adapt checks to your game's visual format without forcing 3D rules onto 2D games or vice versa:

### 2D & Vector / Painted Art
- Consistent line weight, shading direction (or unlit flat albedo if scene-lit), and camera perspective across foreground and background layers.
- Pivot/origin aligned cleanly (e.g., bottom-center for characters, exact hinge/socket for props).
- Transparent padding trimmed or standardized so hitboxes match visual bounds.

### Pixel Art
- Strict uniform `pixel_scale` across characters, tiles, props, and UI—no mixed pixel sizes ("mixels") and no rotated sub-pixels unless intentional.
- Nearest-neighbor filtering enabled; `ludic style-check` passes `pixel_scale` and `palette` checks (`LUDIC-M07`).

### 3D Stylized & Realistic
- `ludic check-model` passes with zero unapplied scales, negative/mirrored scales, missing UVs, inside-out normals, or missing textures, and stays within `--max-triangles`, `--max-size`, and `--max-texture`.
- Materials avoid baked directional shadows in albedo and use varied roughness (`SYM-23`) so surfaces respond believably to moving scene lights.
- Distant scenery uses low-cost silhouettes/cards rather than full collision geometry (`SYM-17`).

### Rigging & Character Animation
- Validate every locomotion and interaction loop on a **plain mannequin** before dressing or retargeting (`SYM-09`, `SYM-11`).
- Inspect **start, stop, 180° turn, step-up, and prop contact** from both sides; a clean idle pose often hides broken shoulders or foot-skate.
- Verify that adding animations does not inflate `input_to_motion` or lock the player out of cancels (`SYM-10`).

### Audio & SFX
- Trim leading silence so the impact transient lands on frame 0 of the gameplay event.
- Confirm non-clipping loudness (`ludic style-check`) and keep core gameplay readable with audio muted (`LUDIC-F07`).

### Optional Authored Cutscenes, Tutorials & Trailers
- Only author video or cinematic sequences when they genuinely serve the game; follow [`LUDIC-M19`](motion-sketching.md#7-optional-workflow-authored-cinematics-cutscenes-tutorials--trailers) to block cheaply first, separate appearance from motion guides, keep `$0`-default spend controls (`LUDIC-M18`), and never label generated video as captured gameplay.

---

## What Only a Person Can Approve

Automated checks verify technical hygiene (formats, triangles, palette fit, loudness, divergence). Only a human designer can judge whether shape language, motion personality, and atmosphere serve the game's feelings (`ludic asset-approve --observer NAME`, `LUDIC-M07`).
