# Authored Sequence & Motion Sketch Brief (`LUDIC-M19`)

> **Optional template:** Skip entirely for games that do not benefit from authored cutscenes, narrative beats, tutorial clips, or trailers.

## 1. Purpose & Necessity Check
- **Sequence ID & Title:**
- **Type:** `cutscene` | `narrative_beat` | `tutorial_clip` | `trailer` | `motion_sketch`
- **Why this sequence serves the game (why gameplay alone is not enough):**
- **Target audience & intended feeling (`LUDIC-P07`):**
- **What the viewer must know or feel by the end:**
- **Total length & frame rate:** e.g., `10.0 s at 24 fps = 240 frames`
- **Provenance label (`LUDIC-M09`):** `motion_sketch` | `motion_reference` | `offline_render` | `scripted_capture` *(never label mockups or generated video as `live_gameplay_capture`)*

## 2. Continuity & Scale Invariants
- **Subjects & real-world scale anchors:** (e.g., hero `1.75 m`, boss `4.2 m`, doorway `2.1 m`)
- **Fixed landmarks & screen direction:** (e.g., player moves left-to-right; lighthouse stays frame-right)
- **What the greybox cannot show:** (e.g., blowing snow, facial nuance, shader glow, cloth physics)

## 3. Timed Shot / Action-Beat List
*(Time cuts in whole frames; verify row counts sum exactly to the total.)*

| Shot | Start–End (s) | Frames | Camera / Framing | Motion & Action (what changes vs. stays fixed) | What Viewer Learns | Audio Cue & Entry |
| :--- | :--- | ---: | :--- | :--- | :--- | :--- |
| 1 | 0.00–2.50 | 60 | | | | |
| 2 | 2.50–6.00 | 84 | | | | |
| 3 | 6.00–10.00 | 96 | | | | |

## 4. Blocking Review Checklist (Before Appearance or Paid Renders)
- [ ] Played at 1x speed **with sound off**—story/action reads cleanly?
- [ ] Inspected first, middle, and last frames of key shots and both sides of every cut?
- [ ] Verified silhouette readability at 160 px thumbnail and grayscale (`ludic compare`)?
- [ ] Revised only the affected shot(s) instead of regenerating the full sequence?

## 5. Separate Visual & Audio Direction (`LUDIC-M07`, `LUDIC-M14`)
*(Keep placeholder blockout shapes out of appearance prompts so simple shapes can become finished subjects.)*

- **Character / subject reference sheet(s):**
- **Location / lighting / weather reference(s):**
- **Audio direction & entry beats:** (define deliberately—do not assume audio follows automatically from video)

## 6. Role-Assigned Production Handoff (In-Engine Sequencer, Animator, or Optional Generator)
- **Target tool / workflow:** (e.g., Godot AnimationPlayer, Unity Timeline, Unreal Sequencer, Blender, or optional external generator)
- **Input jobs:**
  - *Motion sketch:* cuts, framing, camera travel, relative distances, and major beats (guidance—not rigid frame-by-frame tracing where natural movement is desired)
  - *Appearance references:* identity, materials, lighting, atmosphere
- **Explicit exclusions (specific failures to avoid):** (e.g., extra cuts, duplicated subject, drifted screen direction, altered scale)
- **Spend plan (`LUDIC-M18`, if paid cloud generation is proposed):** `GEN-___` (`$0` default cap; requires human `ludic spend-cap` before submission)

## 7. In-Game Validation & Evidence Boundary
- **In-game checks:** entry/exit control handback, aspect ratio, audio loudness (`ludic style-check`), skippability, captions, reduced-motion option (`LUDIC-F07`)
- **What this sequence establishes:**
- **What remains unvalidated (requires interactive play / human testers):**
