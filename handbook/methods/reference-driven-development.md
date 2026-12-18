---
id: LUDIC-M15
title: Reference-Driven Development & Craft Index
category: method
license: CC-BY-4.0
stages: [1, 2, 3, 4, 5, 6, 8]
summary: Learn from established developer postmortems, talks, and open-source implementations before solving unfamiliar craft problems from scratch.
---

# Reference-Driven Development (`LUDIC-M15`)

When a developer or AI agent hits an unfamiliar game-craft problem—how a ledge-grab decides when to vault vs. run underneath, why a camera feels nauseating, or how to keep an ocean boat coupled to waves—reinventing a naive solution from scratch usually repeats mistakes the industry solved decades ago.

Reference-driven development means studying **why** an established solution works, **when** its assumptions hold, and **how** to test its core principle in an original scene—never copying another game's IP, names, maps, or protected assets.

---

## The Five-Step Reference Study Method

Use [`starter/templates/reference-study.md`](../../starter/templates/reference-study.md) whenever tackling an unfamiliar mechanic, camera, shader, or pipeline problem:

1. **Name the exact problem:** Pinpoint the symptom or mechanic (`LUDIC-M13`) before searching (e.g., *"preventing foot-skate on sharp turns"*, not *"make movement better"*).
2. **Study 1–2 primary craft sources:** Prefer firsthand developer talks (GDC), written postmortems, official engine docs, or inspectable open-source code over vague summaries.
3. **Extract four things:**
   - **Mechanism:** What rule, math, timing window, or architecture actually produces the result?
   - **Assumptions:** What genre, camera, framerate, or control scheme does it assume?
   - **Failure modes:** How does this technique break or feel bad when misapplied?
   - **Cheap local test:** What minimal graybox scene can verify the principle in 30 minutes?
4. **Adapt to an original test scene:** Build the principle into your own game's units, controls, and rules—never transplant third-party names, assets, or copyrighted designs.
5. **Verify with matched comparison (`LUDIC-M17`):** Compare baseline vs. reference-inspired candidate under identical seed, camera, and inputs (`ludic compare`), then test with human players.

---

## Problem-Indexed Craft Reference Library

Every entry below carries an explicit epistemic label (`LUDIC-H02`). Treat practitioner talks and open-source case studies as **informed hypotheses to test locally**, never universal laws.

### Game Feel, Combat & Input Responsiveness

| Problem Area | Primary Reference | Tier | What to Extract & Test Locally |
| :--- | :--- | :--- | :--- |
| **Input envelopes, buffering, coyote time** | Steve Swink, *Game Feel* (`LUDIC-F02`); Maddy Thorson, *Celeste* movement notes | Practitioner Heuristic | Separate rise vs. fall gravity, jump-release cut, input buffer (80–120 ms), and coyote window; measure with `ludic feel`. |
| **Impact, hitstop & screenshake** | Jan Willem Nijman, *The Art of Screenshake* (Vlambeer); Martin Jonasson & Petri Purho, *Juice It or Lose It* | Practitioner Heuristic | Test brief hitstop (2–4 frames), hit-flash, directional knockback, and audio transients—while preserving an accessibility motion toggle (`LUDIC-F07`). |
| **Attack readability & risk-reward** | Masahiro Sakurai, *Creating Games* (hitstop, startup/active/recovery, telegraphing) | Practitioner Heuristic | Check whether enemy attacks read clearly 250–400 ms before impact with sound muted (`SYM-13`). |

### Cameras, Framing & Scale

| Problem Area | Primary Reference | Tier | What to Extract & Test Locally |
| :--- | :--- | :--- | :--- |
| **2D platformer / side-scroller cameras** | Itay Keren, *Scroll Back: The Theory and Practice of Cameras in Side-Scrollers* (GDC 2015) | Practitioner Heuristic | Platform snapping, vertical deadzones, look-ahead smoothing, and camera-window bounds so jumping doesn't bob the horizon. |
| **3D camera pitfalls & occlusion** | John Nesky, *50 Game Camera Mistakes* (GDC) | Practitioner Heuristic | Test tight corners, arches, and 180° turns (`LUDIC-M17`) for spring-arm clipping, sudden flips, and motion sickness. |

### Level Design, Spatial Clarity & Procedural Generation

| Problem Area | Primary Reference | Tier | What to Extract & Test Locally |
| :--- | :--- | :--- | :--- |
| **Teaching mechanics without text** | Koichi Hayashida, *Thinking in 3D: Super Mario 3D Land* (GDC 2012, Kishōtenketsu) | Practitioner Heuristic | Safe intro (*Ki*), development (*Shō*), twist (*Ten*), payoff (*Ketsu*)—test whether an unguided player clears *Ki* in 30 seconds (`SYM-19`). |
| **Procedural rooms with authored pacing** | Derek Yu, *Spelunky* (Boss Fight Books / GDC) | Practitioner Heuristic | Author a guaranteed critical path first, fill room templates with local variance, and run solver/bot checks (`ludic play-bots`) to catch unwinnable seeds. |
| **Pathfinding, grids, line-of-sight & hex/2D math** | Amit Patel, *Red Blob Games* ([redblobgames.com](https://www.redblobgames.com/)) | Established Craft / Interactive | Inspect interactive visual explanations of A*, flow fields, visibility polygons, and movement math before coding custom spatial algorithms. |

### Systems Architecture, Rendering & Character Rigging

| Problem Area | Primary Reference | Tier | What to Extract & Test Locally |
| :--- | :--- | :--- | :--- |
| **Decoupled game architecture** | Robert Nystrom, *Game Programming Patterns* ([gameprogrammingpatterns.com](https://gameprogrammingpatterns.com/)) | Practitioner Heuristic | Game loop / fixed timestep, command pattern (enables `ludic replay`), state machines, object pooling (fixes GC stutter `SYM-28`). |
| **Character rig retargeting** | Epic Games, *Retargeting Bipeds with IK Rig* (and Unity/Godot humanoid retargeting docs) | Official Engine Doc | Reuse compatible movement setups and test shoulder/hand/foot contacts on a plain mannequin before custom rigs (`SYM-11`). |
| **Procedural shaders & SDFs** | Inigo Quilez ([iquilezles.org](https://iquilezles.org/)); Jasper Flick, *Catlike Coding* ([catlikecoding.com](https://catlikecoding.com/)) | Practitioner Heuristic | Isolate one lighting, water, or material behavior on a test swatch before applying it across a scene. |

---

## AI-Assisted & Open-Source Case Studies

These recent open-source projects and practitioner notes (surfaced during research around [`GAME.md`](https://gist.github.com/theatlas-hub/3b0c9acff4ae13ce65025151faa184ae)) illustrate practical patterns for AI-assisted builds. Inspect their actual code and verify playability in your own runtime—a compelling clip or repository never substitutes for testing your own game (`LUDIC-M09`):

| Source | Category | Concrete Craft Pattern to Study | Key Limit to Keep in Mind |
| :--- | :--- | :--- | :--- |
| **`kevintngo/space-hoops`** ([GitHub](https://github.com/kevintngo/space-hoops)) | Open-Source Case Study | "Decompose for code" (4-view character sheets & flat-background prop sheets sliced by script), attaching current game screenshots to preserve camera/style, and pairing every audio prompt with written acceptance intent. | Pipeline assumes external paid generation APIs—apply `LUDIC-M18` cost controls and run local graybox first. |
| **`lovisdotio/low-sun`** ([GitHub](https://github.com/lovisdotio/low-sun)) | Open-Source Case Study | Zero-engine WebGL2 driving prototype showing how spending detail on the player's vehicle and near-road cues signals speed while keeping distant traffic cheap (`SYM-18`). | Custom raw WebGL2 loop is instructional, not a general-purpose engine requirement. |
| **`gokayfem/shader-skills`** ([GitHub](https://github.com/gokayfem/shader-skills)) | Open-Source Case Study | Modular GLSL composition and dependency bundling: isolate and test one lighting or atmospheric effect at a time rather than prompting monolithic shaders. | Shader beauty alone proves nothing about gameplay feel (`LUDIC-P08`). |
| **`flowith-ai/OpenShanshui`** ([GitHub](https://github.com/flowith-ai/OpenShanshui)) | Open-Source Case Study | Separating distant parallax silhouettes/billboards from navigable foreground geometry—useful for testing sideways motion and depth perception (`SYM-17`). | Scenic flythroughs are not core gameplay loops unless player decisions interact with the space. |
| **`petergpt/cpp-3d-styles`** ([GitHub](https://github.com/petergpt/cpp-3d-styles)) | Open-Source Case Study | Pairing visual style examples directly with minimal runnable implementation source so developers can inspect the math behind a look. | Visual style libraries require adaptation to fit `STYLE.json` and target performance budgets. |
| **PJ Accetturo, `GAME.md` (Dec 2026)** ([Gist](https://gist.github.com/theatlas-hub/3b0c9acff4ae13ce65025151faa184ae)) | Practitioner Synthesis / Individual Opinion | "Walk past the door" two-take divergence tests, support-plane wave fitting (`SYM-08`), matched before/after captures, and `$0`-default generation ledgers. | Oriented toward 3D/Unreal/paid-generation workflows; social-clip viewing lists are unverified inspirations, not tested builds. |
| **`cth9191/cpp-motion-guide` (Chase AI, 2026, MIT)** ([GitHub](https://github.com/cth9191/cpp-motion-guide)) | Open-Source Case Study / Practitioner Workflow | Cheap greybox shot blocking before costly video renders, shot/frame-range surgical re-renders, diagnostic passes (`wire`, `depth`, `ids`, `clean`), separating blockout geometry from appearance sheets, and role-assigned production handoffs (`LUDIC-M19`). | Built for linear video previsualization, not interactive game feel; its benchmark tested an already-built custom renderer on one Windows PC without an equally customized Three.js starter. Optional external resource only. |
