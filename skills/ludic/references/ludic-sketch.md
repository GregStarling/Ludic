# Playbook: `ludic-sketch` (Motion Sketching, Visual Experiments & Optional Cinematics)

**Use when:** A creator says *"show me what you mean"*, wants to compare camera/telegraph/timing/framing alternatives cheaply before writing production code, runs `/ludic sketch`, or asks to plan an authored cutscene, tutorial clip, or trailer.

**Read first:** run `ludic taste` and follow what it prints (`LUDIC-M11`).

Read `handbook/methods/motion-sketching.md` (`LUDIC-M19`) before sketching or planning a sequence.

## Procedure

### 1. Translate Intent & Pick the Simplest Representation
1. If the request is ambiguous (*"more floaty, not slow"*, *"make the chase feel intense"*, *"boss needs a clearer tell"*), run `ludic vocab "<intent>"` (`LUDIC-V00`) or `ludic diagnose "<symptom>"` (`LUDIC-M13`) first to surface 2–3 concrete design leads in plain English.
2. **Apply the Seeing-vs.-Playing Gate (`LUDIC-M19`):**
   - If the hypothesis depends on **player input responsiveness, jump/movement feel, reversal comfort, dodge/parry fairness, balance, or human enjoyment**, do **not** rely on a non-interactive animation. Switch to a Stage 4 interactive prototype (`ludic scaffold`, `ludic.tuning.json`, `ludic feel`) and record what still requires human play (`LUDIC-P13`).
   - If the hypothesis is about **framing, scale, sightlines, silhouette readability, telegraph clarity, spacing, UI transitions, or authored beat timing**, choose the cheapest valid representation: annotated frame → key-pose frame strip (3–6 frames) → repeatable short motion sketch → existing engine preview.
3. Choose tools based on the job (`LUDIC-M19` Section 6): prefer zero-install diagrams, browser Canvas/SVG/Three.js sketches, or the target game engine before external tools. Treat `cth9191/cpp-motion-guide` (MIT) strictly as an optional external tool for repeated 3D film-camera blocking.

### 2. Build Controlled Variants & Compare Side by Side
1. Keep the arena, subject silhouette, starting state, and camera/viewport matched across takes; change **one meaningful variable** (or explicitly list interacting variables).
2. Make low-fi sketches self-explanatory without polished art: show elapsed `ms` / frame counts, phase labels (`wind-up / active / recovery`), ghosted trajectories, camera deadzones/look-ahead markers, or scale anchors. Use diagnostic overlays (wireframe, silhouette, grayscale, 160 px thumbnail) only when they answer a specific question.
3. Compare 2–4 takes using existing `ludic compare` (`LUDIC-M17`):
   - Live web runs: `ludic compare --steps <file> --takes <takes.json>`
   - Engine-agnostic frame strips/sequences: `ludic compare --takes <takes.json> --fps 12 --evidence-kind motion_sketch`
4. Explain each variant's intended effect and tradeoffs in plain English. Preserve the decision—and the learned craft terminology—in existing project records (`ludic experiment`, `ludic decision`, `ludic options-*`, `ludic.tuning.json`, or `ludic taste-add`). Never create duplicate tracking files.
5. State explicitly **what the comparison established** and **what remains unvalidated** (especially hands-on human feel and playtesting).

### 3. Optional Authored Cutscenes, Tutorials & Trailers
1. **Necessity gate first:** Ask whether the game actually benefits from an authored sequence. Skip completely if gameplay or in-engine beats work better.
2. When warranted, follow `LUDIC-M19` Section 7 using `starter/templates/sequence-brief.md`:
   - Lock intent, audience, target feeling (`LUDIC-P07`), and a timed shot/action-beat list (flagging what a greybox cannot show).
   - Block cheaply and review at 1x speed **with sound off**; revise single shots rather than regenerating everything.
   - Define visual (`ART.md`/`STYLE.json`) and audio (`AUDIO.md`) references separately—keep placeholder shapes out of appearance prompts and author audio timing deliberately.
   - Assign each handoff input a clear job (motion sketch = guidance for beats/framing/continuity, not rigid tracing when natural motion is wanted).
   - **Spend & honesty guardrails:** Run `ludic spend-plan` (`$0` default cap; human-only `ludic spend-cap`, `LUDIC-M18`) before any paid cloud job. Never label a mockup or generated trailer as `live_gameplay_capture`, and never substitute raster video for an interactive mechanic.
