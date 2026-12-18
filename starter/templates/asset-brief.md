# {{GAME_NAME}} — Asset Brief & Acceptance Criteria (`LUDIC-M14`, `LUDIC-M07`, `LUDIC-M18`)

Complete before generating or commissioning an asset. Never bake gameplay collision or pivots into visual art.

## 1. Purpose & Format
- **Asset name:**
- **Format:** `2D Sprite` | `Pixel Art` | `3D Mesh` | `Material` | `Animation` | `Audio SFX` | `Music`
- **Target feeling served (`VISION.md`):**
- **Where the player sees/hears it (camera distance & speed):**

## 2. Invariants (Must Stay Fixed)
- **World units & dimensions:**
- **Local pivot / origin / grip socket:**
- **Collision shape (owned by code/graybox):**
- **Event trigger / zero-silence frame (for SFX/animation):**

## 3. In-Game Production-Readiness Checklist (Generated ≠ Production-Ready)
Do **not** mark an asset production-ready solely because it generated cleanly or looks appealing in an isolated preview. Verify inside the actual game scene:
- [ ] **Silhouette & readability:** Recognizable at gameplay camera distance, motion speed, and 160 px thumbnail/grayscale (`LUDIC-M17`).
- [ ] **Scale, alignment & pivots:** Matches world units, grounds cleanly on surfaces, and aligns with sockets (`ludic check-model`).
- [ ] **Collision decoupling:** Gameplay collider remains owned by code/graybox; swapping visual asset preserves feel (`ludic verify-play` & `ludic feel`).
- [ ] **Rigging & animation compatibility:** Skeleton hierarchy, skin weights (≤4/vertex), root motion, and event frames work in-engine.
- [ ] **Materials, lighting & accessibility:** Reads cleanly under real scene lighting, meets `ludic/STYLE.json` contrast/palette rules, and preserves colorblind/grayscale cues.
- [ ] **Runtime cost & conventions:** Meets triangle/texture/memory/loudness budgets (`ludic style-check`, `ludic perf-check`) and project naming rules.

## 4. Reference & Cost Plan (`LUDIC-M18`)
- **Approved reference sheet / concept-vs-blockout comparison attached:**
- **Missing reference material needed before generating/refining:** _List turnaround views, scale anchors, or lighting refs still missing._
- **Source strategy:** `Local / Code ($0)` | `Free Licensed` | `Paid Generation (requires ludic spend-cap)`
- **Estimated cost & `GEN-ID` (if paid):**
- **Acceptance decision:** `Accept (Production-Ready)` | `Keep as Blockout / Placeholder` | `Fix Locally` | `Reject (reason)`
