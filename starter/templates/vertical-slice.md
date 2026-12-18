# Vertical Slice Quality Benchmark (`LUDIC-M16`)

Prove one representative block, room, or encounter across all four quality axes before multiplying Stage 8 content or running batch asset generation.

## 1. Representative Slice
- **Slice chosen (e.g., Level 1, Street Block A, Boss Encounter):**
- **Workflow scale (`lightweight` / `standard` / `full`):**
- **Why this slice represents the real shipping game:**

## 2. Four-Axis Quality Floor
| Axis | Verification Command / Check | Target / Threshold | Measured Result |
| :--- | :--- | :--- | :--- |
| **1. Playability** | `ludic verify-play` (graybox & art-swapped) | Reproducible start, input divergence, recovery | |
| **2. Game Feel** | `ludic feel --save` | Responsiveness & timing locked by owner | |
| **3. Presentation** | `ludic style-check` + `ludic check-model` + human look | Readable at play distance & thumbnail size | |
| **4. Performance** | `ludic build --release --capture` + `ludic perf-check` | Meets `ludic/BUDGET.json` on weakest target device | |

## 3. Content-Masking Red-Flag Check
- [ ] Does the core 10-second loop hold up without extra unlocks, lore, or visual clutter?
- [ ] Do unguided human testers (`ludic bar` / `LUDIC-P11`) choose to continue without coaching?

## 4. Sign-Off Before Scaling Content
- **Benchmark version / commit:**
- **Known remaining limits:**
- **Approved to scale `ludic/CONTENT.md`:** `Yes` | `Revisit (reason)`
