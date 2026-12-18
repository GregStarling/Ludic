---
id: LUDIC-M19
title: Motion Sketching, Visual Experiments, and Authored Cinematics
category: method
license: CC-BY-4.0
stages: [2, 3, 4, 5, 6, 8, 9]
summary: Use low-cost motion sketches and controlled visual comparisons to clarify design intent cheaply, separate seeing from playing, choose tools for the job, and run optional AI-assisted cinematic workflows.
---

# Motion Sketching, Visual Experiments, and Authored Cinematics (`LUDIC-M19`)

> **Show what you mean cheaply before committing to production code or final artwork—and never mistake watching a sketch for playing the game.**

Creators often know the experience they want without knowing the craft words to specify it: *"I want jumping to feel more floaty, but not slow,"* *"the camera should make this chase feel more intense,"* *"the boss should give the player a chance to recognize something bad is coming,"* or *"the character should feel heavier without frustrating controls."* Explaining those differences in text alone leaves both creator and AI agent guessing.

A **motion sketch** is a disposable, low-fidelity demonstration built to answer one specific design question cheaply before investing in production implementation, polished artwork, or paid generation.

---

## 1. The Show-What-You-Mean Feedback Loop

Build directly on Ludic's existing vocabulary (`LUDIC-V00`), diagnostics (`LUDIC-M13`), experiments (`LUDIC-M01`), taste/options (`LUDIC-M11`), and matched comparison (`LUDIC-M17`) rather than inventing a parallel workflow:

1. **Describe the intended experience in plain English:** Start with what the player should perceive, feel, or decide (`LUDIC-P02`, `LUDIC-P07`).
2. **Translate into concrete design leads:** Use `ludic vocab` / `ludic prompt` (`LUDIC-V00`) or `ludic diagnose` (`LUDIC-M13`) to surface 2–3 relevant craft concepts, plain-English explanations, and tradeoffs.
3. **Demonstrate the difference at the lowest valid cost:** Pick the simplest representation from the ladder below that actually tests the uncertainty.
4. **Compare controlled alternatives side by side:** Change one meaningful variable (or name interacting variables explicitly) across 2–3 takes under matched conditions (`ludic compare`, `ludic options-new`).
5. **Choose, learn the language, and carry the decision forward:** Record *why* the chosen option worked—using the learned craft vocabulary—in `ludic/EXPERIMENTS.md`, `ludic/DECISIONS.md`, `ludic.tuning.json`, or `~/.ludic/taste.json` (`ludic taste-add`).

---

## 2. Choose the Simplest Representation That Answers the Question

A video is not automatically better than a still image, and an image is not automatically better than a playable toy. Pick the cheapest representation that resolves the active uncertainty:

| Representation | Best For Answering | Avoid When |
| :--- | :--- | :--- |
| **1. Annotated frame or diagram** | Scale anchors, sightlines, silhouette hierarchy, camera placement/FOV, composition, UI focal order | The question depends on motion timing, easing, or camera travel |
| **2. Key-pose frame strip (3–6 frames)** | Attack phases (wind-up / active / recovery), pre-contact/contact/post-contact alignment, cut continuity, before/after state readability | Smoothness, pacing rhythm, or continuous camera velocity is the uncertainty |
| **3. Repeatable short motion sketch** | Camera follow/damping/look-ahead/zoom, enemy telegraph timing, projectile arcs, hazard reveals, UI transitions, encounter staging, authored beat pacing | The hypothesis depends on player agency, input latency, control feel, or emergent play |
| **4. Existing engine preview** | Engine-specific lighting, shadow grounding, camera wall-occlusion, shader readability, animation blending | You do not yet know the basic framing, timing, or silhouette—greybox cheaper first |
| **5. Interactive playable toy (`LUDIC-P03`)** | Jump feel, weight vs. responsiveness, dodge/parry fairness, camera lag during player reversals, balance, difficulty, enjoyment | Never skip this when player input or decision-making is part of the hypothesis |

Use these across any applicable domain (cameras, locomotion, combat telegraphs, spatial readability, UI transitions, pacing) without building dedicated subsystems for each use case.

---

## 3. Critical Distinction: Seeing Is Not Playing

A scripted animation or motion sketch can clarify framing, pacing, silhouette readability, scale, visual consistency, or authored motion. **It cannot establish that an interactive mechanic feels responsive, fair, balanced, accessible, or fun during actual play.**

Always keep four evidence classes distinct (`LUDIC-M09`, `LUDIC-P13`):

| Evidence Class | What It Establishes | What It Never Establishes |
| :--- | :--- | :--- |
| **Visual / motion evidence** (`concept_art`, `motion_sketch`, `motion_reference`, `offline_render`) | Silhouette clarity, spatial scale, composition, framing, timing readability, cut continuity | Input responsiveness, control feel, agency, fairness, balance, or enjoyment |
| **Technical evidence** (`scripted_capture`, `bot`, `ludic feel`, `ludic verify-play`) | Deterministic execution, frame budgets, input divergence, timing regressions, reachability | Whether a human understands, prefers, or enjoys playing it |
| **Designer preference** (`ludic taste`, `ludic options-choose`) | What the creator likes, dislikes, or wants to explore next | Whether target players share that preference (`LUDIC-M11`) |
| **Observed human gameplay** (`live_gameplay_capture`, confirmed `PT-*`, `ludic bar`) | Actual human comprehension, control comfort, tactile feel, fairness, and voluntary enjoyment | Unchanged behavior after later edits (re-verify against build version) |

**Handoff Rule:** Switch immediately from a motion sketch to an interactive prototype (`LUDIC-S04`, `ludic scaffold`, `ludic.tuning.json`) whenever the hypothesis touches input responsiveness, control feel, reversal comfort, decision-making, or emergent behavior. Every experiment record (`starter/templates/experiment-record.md`) and `ludic compare` viewer must state both what the evidence shows and what remains unvalidated.

---

## 4. Make Low-Fidelity Sketches Self-Explanatory

A good motion sketch communicates intended behavior cleanly **without** polished artwork—and avoids decorative detail that distracts from the design decision (`LUDIC-P08`):

- **Show timing and state explicitly:** Overlay frame number / elapsed milliseconds (`0 ms`, `200 ms`, `350 ms`), active phase labels (`wind-up`, `active`, `recovery`), or state badges so reviewers see *why* two takes differ.
- **Visualize invisible mechanics:** Draw ghosted trajectory arcs, camera target/deadzone boxes, look-ahead offsets, hitbox/hurtbox outlines, hazard sightlines, or spacing ticks directly on the sketch.
- **Anchor real scale:** Include one familiar reference (e.g., a 1.75 m human silhouette beside a 2.1 m doorway) so proportions and camera height read immediately (`SYM-14`).
- **Keep fixed landmarks fixed:** Reuse the exact same arena, subject silhouette, starting position, and traversal path across compared takes so pixel and timing changes reflect only the variable under test.
- **Use diagnostic passes only when they answer a specific question:**
  - *Wireframe / collider overlay* → clipping, overlaps, and geometry penetration (`SYM-06`).
  - *Flat silhouette / ID colors + 160 px thumbnail* → figure-ground separation and readability at play distance (`SYM-18`, `SYM-22`).
  - *Grayscale value check* → luminance contrast independent of hue (`LUDIC-F07`, built into `ludic compare`).
  - *Depth / clean-plate view* → foreground-background separation or empty-set continuity when blocking multi-shot sequences.
  - Do **not** generate extra diagnostic passes merely because a renderer supports them.

For time-based sketches, use repeatable, frame-accurate playback and step-through inspection (`ludic compare --takes ...` builds a synchronized multi-variant player with play/pause, speed, frame stepping, filmstrip, thumbnail, and grayscale views).

---

## 5. Refine Cheaply Before Polishing (Four Separable Concerns)

Resolve uncertainty at the lowest-cost useful level by separating four concerns that rarely need to be solved simultaneously:

| Concern | What Lives Here | Cheapest Way to Iterate |
| :--- | :--- | :--- |
| **1. Structure** | Geometry, spatial relationships, composition, positioning, action beats, scale | Greybox primitives, scale anchors, annotated stills, shot lists |
| **2. Motion & behavior** | Timing, trajectories, animation arcs, camera movement, interaction rules, sequencing | Repeatable motion sketches, tunable parameters (`ludic.tuning.json`), playable Stage 4 toy |
| **3. Appearance** | Materials, textures, lighting, character design, atmosphere, visual styling | `ART.md` / `STYLE.json`, isolated reference sheets, lighting swatches (`LUDIC-M07`, `LUDIC-M14`) |
| **4. Feedback & experience** | Audiovisual cues, readability, responsiveness, haptics, player perception | Placeholder SFX + hitstop/flashes early (`LUDIC-P08`), then human playtesting (`LUDIC-P11`) |

**Critical Exception — Cheap Must Not Mislead:** These concerns are separable for *many* experiments, not all. If the game's core hypothesis depends on visual perception, lighting/shadow stealth, audio timing, atmosphere, or their interplay, use the **minimum representative fidelity** required to test that hypothesis honestly (`LUDIC-P08` Exceptions).

**Surgical Revision & Baseline Discipline:**
- Revise the cheap artifact before the expensive one.
- Change **one shot, frame range, or parameter** instead of regenerating an entire sequence or scene indiscriminately.
- When integrating final art or animation over a validated baseline, preserve the approved contract (`LUDIC-M14`) and verify against the saved baseline with `ludic compare`, `ludic feel`, and `ludic verify-play`.

---

## 6. Choose Tools Based on the Job, Not the Benchmark

Evaluate sketching and previsualization tools against the actual job—authoring and revision effort, time to useful feedback, install friction, cross-platform support, reproducibility, maintainability, novice accessibility, engine integration, ongoing cost, and output quality:

| Tool Approach | Strengths | Limits & Costs | Choose When |
| :--- | :--- | :--- | :--- |
| **Annotated frame / SVG / Markdown diagram** | Instant, `$0`, zero install, cross-platform, crystal clear for static spatial questions | Cannot show motion timing or feel | Testing layout, scale, sightlines, silhouette hierarchy, or UI order |
| **Frame strip + `ludic compare`** | `$0`, engine-agnostic (works with PNGs from any tool), synchronized scrubber + pixel/state diff + thumbnail/grayscale | Requires rendering or exporting frames first | Comparing 2–4 controlled variants of camera framing, telegraphs, or before/after swaps |
| **Self-contained browser sketch (HTML5 Canvas / SVG / Three.js)** | Zero build step, instant cross-platform sharing, easy interactive sliders and deterministic frames | 3D lighting/rigs less rich than a full DCC or game engine | Rapid 2D/3D motion sketches, parameter visualizers, or novice-friendly interactive comparisons |
| **Target game engine (`runGame()`, Godot, Unity, Unreal)** | Zero translation loss; directly reusable as Stage 4 toy; real physics, input, and camera occlusion | Higher initial setup if project doesn't exist yet | Any interactive feel question, engine-specific camera/lighting check, or live variant tuning |
| **Blender (EEVEE / Workbench)** | Artist-editable 3D scenes, full rig/camera/timeline control, free & cross-platform | Heavier install, slower script-driven iteration for pure code agents | Artist-driven 3D staging, character animation blocking, or assets also exported via `ludic export-model` |
| **Specialized compiled greybox renderer (e.g., `cth9191/cpp-motion-guide`, MIT)** | Fast repeatable 24 fps 3D camera blocking with built-in shot/frame-range re-renders and diagnostic passes | Optional external toolchain (C++/compiler/Python/ffmpeg); video-first rather than interactive gameplay | Repeated multi-shot 3D cinematic camera blocking where its fixed pipeline pays back setup friction |

**Benchmark Caution (Epistemic Honesty, `LUDIC-H02`):** `cth9191/cpp-motion-guide` publishes an informative timing comparison (10m 16s C++ vs. 14m 27s Three.js/HyperFrames vs. 16m 30s Blender EEVEE for one 25-second, 12-shot 24 fps brief on one Windows RTX 5090 PC). Its own documentation notes that the C++ renderer was already built beforehand and that no equally customized Three.js starter was tested. Treat that result as evidence that **a small, constrained, AI-addressable tool tuned to a specific job cuts revision friction**—not as proof that C++ is universally faster or cheaper than browser, engine, or Blender workflows. Core Ludic guidance always stays free (`$0`) and works without paid services or mandatory external renderers.

---

## 7. Optional Workflow: Authored Cinematics, Cutscenes, Tutorials & Trailers

**Necessity Gate First:** Many great games need **zero** authored cutscenes or generated videos. Skip this entire section unless an authored sequence (intro beat, narrative moment, tutorial clip, or trailer) genuinely serves the player or store page. Never force cinematics into a game that plays better without them.

When an authored sequence *does* serve the game, follow this adaptable 8-step workflow (template: [`starter/templates/sequence-brief.md`](../../starter/templates/sequence-brief.md)):

1. **Establish intent:** Define the sequence's purpose, target audience, intended feeling (`LUDIC-P07`), runtime budget, and the exact information each moment must convey.
2. **Write a concise shot / action-beat list:** For each beat or shot, lock start/end time, exact frame count, subject, camera framing/movement, action, what the viewer learns, fixed continuity landmarks, and **what a greybox cannot show** (e.g., blowing snow, subtle facial expression, particle haze).
3. **Block cheaply with a motion sketch:** Use the simplest shapes that show where to look, relative scale, and screen direction. Watch at 1x speed **with sound off**—if the story or action fails to read silently, fix the blocking before polishing. Inspect first, middle, and last frames of key shots and both sides of every cut.
4. **Iterate surgically on beats and timing:** Change one variable at a time (e.g., lens, timing beat, reveal hold) and re-render only the affected shot or frame range. Save baseline takes for side-by-side review (`ludic compare --evidence-kind motion_sketch`).
5. **Define visual and audio direction separately:** Use `ludic/ART.md`, `AUDIO.md`, and `STYLE.json` (`LUDIC-M07`, `LUDIC-M14`) to create consistent, role-focused reference sheets (character sheet, prop/creature sheet, empty location). Keep placeholder blockout geometry **out** of appearance prompts so a rough sphere can become a living subject. Define audio cues deliberately (sounds, loudness, exact entry timestamps) instead of assuming sound follows automatically from visual references.
6. **Build a role-assigned production handoff:** Whether handing off to an in-engine sequencer (Godot AnimationPlayer, Unity Timeline, Unreal Sequencer), an animator, or an optional video generator:
   - Assign every input a single explicit job (motion sketch = cuts, framing, camera travel, distances, and major beats; separate images = character identity, props, location/light).
   - Treat the motion sketch as **guidance rather than rigid frame-by-frame tracing** when natural organic movement is desired—preserve beats, scale, screen direction, and continuity without copying stiff placeholder arcs.
   - List explicit continuity invariants, timed beats (stating what changes and what stays fixed), audio plan, and specific failure exclusions.
   - **Cost & license discipline (`LUDIC-M18`, `LUDIC-M07`):** External paid generators are strictly optional. Present known cost estimates and run `ludic spend-plan` first; never run a paid cloud job without a human-approved `ludic spend-cap`. Record all assets and licenses in `ludic/ASSETS.json`.
7. **Review low-cost drafts and fix only the weak shot:** Start with a low-resolution draft and compare cut points, continuity, and readability against your approved motion sketch (`ludic compare`). Repair weak shots surgically (e.g., re-blocking a single shot or bridging approved start/end frames) rather than rolling the entire sequence again. Lock the edit before final high-resolution rendering or upscaling—and re-review any fresh high-resolution generation because performance can shift.
8. **Validate in actual game context:** Test transitions out of and back into player control, aspect ratios, frame pacing, audio mix (`ludic style-check`), skippability, captions, and reduced-motion accessibility (`LUDIC-F07`).

**Non-Negotiable Honesty Rules:**
- **Never present a mockup, previsualization, or AI-generated trailer as captured gameplay.** Preserve exact provenance labels (`motion_sketch`, `motion_reference`, `offline_render`, `scripted_capture`, `live_gameplay_capture` from `LUDIC-M09`).
- **Never substitute generated raster video for an interactive gameplay mechanic.** Video shows a fixed sequence; games require player agency verified by `ludic verify-play` and human playtesting.
