# Playbook: `ludic-feel` (Stage 4–5 — Game Feel & Core Loop)

**Use when:** Tuning responsiveness, movement, acceleration, momentum, hitstop, camera damping, audio/visual feedback, or completing the Stage 5 playable loop.

## Procedure

1. Read `handbook/principles/P08-fidelity-vs-feel.md` (`LUDIC-P08`), `handbook/frameworks/fun-lenses-feel-chemistry.md` (`LUDIC-F02`), and `handbook/lifecycle/S05-core-gameplay-loop.md` (`LUDIC-S05`).
2. **Diagnose feel layers separately:**
   - **Input & buffering:** Latency, deadzones, input queuing, coyote time, cancel windows.
   - **Motion envelope:** Attack, sustain, release/deceleration curves (avoid instant binary start/stop unless deliberate).
   - **Impact & consequence:** Hitstop/freeze frames, knockback, camera micro-shake (with accessibility toggle), flash/particle silhouette, crisp sound hierarchy.
   - **Readability:** Can the player tell state changes *without* reading numbers?
3. **Propose side-by-side variants:** Expose 2–3 parameter presets (`A`, `B`, `C`) via `ludic.tuning.json` and `Ludic Lab` (`LUDIC-M01`, `LUDIC-M06`) rather than guessing one magic number.
4. **Stage 5 Loop & Retry Friction:** Measure time-to-retry after failure (`LUDIC-P05`), locate the weakest 10-second segment (`LUDIC-P02`), and verify `S05-C4` only with observed human voluntary replay.
