# Playbook: `ludic-production` (Stage 8 — Production)

**Use when:** Scaling a validated game into Stage 8 production (architecture, full content, final art/audio, persistence, accessibility, performance budgets).

## Procedure

1. Read `handbook/lifecycle/S08-production.md` (`LUDIC-S08`), `handbook/frameworks/accessibility-inclusive.md` (`LUDIC-F07`), and `handbook/principles/P08-fidelity-vs-feel.md` (`LUDIC-P08`).
2. **Protect validated fun:** Snapshot Stage 4–7 feel timings, input responsiveness, and core loop metrics before layering final animations, shaders, or cutscenes.
3. **Verify Stage 7 clearance first:** If Stage 7 human validation is missing or overridden, flag the risk clearly before committing to multi-week asset production.
4. **Implement production essentials:**
   - Modular content pipelines & save/persistence reliability
   - Baseline accessibility (`LUDIC-F07`: remapping, redundant cues, readable text, motion options)
   - Explicit frame-time / memory budgets and regression checks
5. **Guard scope:** Capture post-ship ideas in `ludic/BACKLOG.md` instead of expanding release scope mid-production.
