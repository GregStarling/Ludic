# Playbook: `ludic-feel` (Stage 4–5 — Game Feel & Core Loop)

**Use when:** Tuning responsiveness, movement, acceleration, momentum, hitstop, camera damping, audio/visual feedback, or completing the Stage 5 playable loop.

**Read first:** run `ludic taste` and follow what it prints (`LUDIC-M11`).

## Procedure

1. Read `handbook/principles/P08-fidelity-vs-feel.md` (`LUDIC-P08`), `handbook/frameworks/fun-lenses-feel-chemistry.md` (`LUDIC-F02`), and `handbook/lifecycle/S05-core-gameplay-loop.md` (`LUDIC-S05`).
2. **Diagnose feel layers separately:**
   - **Input & buffering:** Latency, deadzones, input queuing, coyote time, cancel windows.
   - **Motion envelope:** Attack, sustain, release/deceleration curves (avoid instant binary start/stop unless deliberate).
   - **Impact & consequence:** Hitstop/freeze frames, knockback, camera micro-shake (with accessibility toggle), flash/particle silhouette, crisp sound hierarchy.
   - **Readability:** Can the player tell state changes *without* reading numbers?
3. **Propose side-by-side variants:** Expose 2–3 parameter presets (`A`, `B`, `C`) via `ludic.tuning.json` and `Ludic Lab` (`LUDIC-M01`, `LUDIC-M06`) rather than guessing one magic number. When a symptom is unclear, run `ludic diagnose "<symptom>"` (`LUDIC-M13`). Play each variant, compare matched runs with `ludic compare` (`LUDIC-M17`), reject the weak ones in `ludic options`, and show the user only the best (`LUDIC-M11`).
4. **Measure before and after:** `ludic feel` on a web game reports frames to motion, jump shape, stopping distance and retry time from the real game. Save the numbers with `--save` only when the user says that it feels right. Then a later change that alters the feel fails the check.
5. **Stage 5 Loop & Retry Friction:** Measure time-to-retry after failure (`LUDIC-P05`), locate the weakest 10-second segment (`LUDIC-P02`), and verify `S05-C4` only with observed human voluntary replay.
6. **Keep the creator's rules:** When the creator says how the game must behave ("a square pole hit stops you dead"), record each sentence verbatim with `ludic rule-add` (or MCP `ludic_rule_add`), tell them right away to confirm it with `ludic rule-confirm`, turn it into a node test against the game's rules code linked with `ludic rule-link`, and run `ludic rules-check` after every change; when one fails, fix the game, never the test (`LUDIC-M23`).
