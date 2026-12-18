# Vertical Slice Quality Benchmark (`LUDIC-M16`)

Prove one representative block, room, or encounter across all four quality axes before multiplying Stage 8 content or running batch asset generation.

## 1. Representative Exemplar
- **Exemplar chosen (e.g., Core Loop, Level 1, Street Block A, Boss Encounter, Puzzle, UI Flow):**
- **Exemplar kind:** `vertical_slice` | `core_loop` | `level` | `encounter` | `puzzle` | `environment` | `mission` | `interaction` | `animation` | `ui`
- **Workflow scale (`lightweight` / `standard` / `full`):**
- **Why this exemplar represents the real shipping game:**
- **Reference files / scenes / recordings (`ludic slice --ref ...`):**

## 2. Living Reference Specification (Guide Subsequent Content)
- **Experiential criteria (what makes it feel right):**
- **Technical criteria (constraints, dependencies, linked checks/tests):**
- **Keep consistent across derivatives (invariants — `--keep-consistent`):**
- **Vary meaningfully to avoid cosmetic reskins (variation axes — `--vary`):**
- **Rejected alternatives & why they failed (`--rejected "idea => why"`):**

## 3. Four-Axis Quality Floor
| Axis | Verification Command / Check | Target / Threshold | Measured Result |
| :--- | :--- | :--- | :--- |
| **1. Playability** | `ludic verify-play` (graybox & art-swapped) | Reproducible start, input divergence, recovery | |
| **2. Game Feel** | `ludic feel --save` | Responsiveness & timing locked by owner | |
| **3. Presentation** | `ludic style-check` + `ludic check-model` + human look | Readable at play distance & thumbnail size | |
| **4. Performance** | `ludic build --release --capture` + `ludic perf-check` | Meets `ludic/BUDGET.json` on weakest target device | |

## 4. Content-Masking Red-Flag Check
- [ ] Does the core 10-second loop hold up without extra unlocks, lore, or visual clutter?
- [ ] Do unguided human testers (`ludic bar` / `LUDIC-P11`) choose to continue without coaching?
- [ ] Are we scaling only because the core mechanic has earned it (not trying to fix weak fun with more content)?

## 5. Sign-Off Before Scaling Content
- **Benchmark version / commit:**
- **Known remaining limits:**
- **Derivative validation rule:** _An approved exemplar guides new content—it never guarantees every derivative works. Validate each new piece and its cross-system interactions individually._
- **Approved to scale `ludic/CONTENT.md`:** `Yes` | `Revisit (reason)`
