# Playbook: `ludic-prototype` (Stage 4 — Interactive Toy)

**Use when:** Building the first minimal interactive prototype in the user's game project or when a user asks for production features during early prototyping.

**Read first:** run `ludic taste` and follow what it prints (`LUDIC-M11`).

## Procedure

1. Read `handbook/lifecycle/S04-interactive-toy.md` (`LUDIC-S04`), `handbook/principles/P03-toy-before-game.md` (`LUDIC-P03`), and `handbook/principles/P08-fidelity-vs-feel.md` (`LUDIC-P08`).
2. **Enforce Stage 4 scope gently:**
   - **Build now:** Core verb responsiveness, minimal test arena/board, cheap high-contrast shapes, placeholder audio feedback, live-tunable parameter config. If the location, visual reveal or sense of scale is the promise, use one short playable route (`handbook/methods/scene-direction.md`, `LUDIC-M21`) in the actual camera. Prove its decisive sightline, light, surface and response early. Keep other areas cheap.
   - **Defer to `ludic/BACKLOG.md`:** Authentication, leaderboards, achievements, monetization, elaborate menus, cosmetics, final art, social systems, extra modes, speculative abstractions.
   - **User override rule:** If the user explicitly asks for a deferred system anyway (or it is required to test the central hypothesis), explain the tradeoff once, log the exception/override if needed, and **execute the user's explicit request** rather than refusing.
3. **Expose tuning parameters:** Put physics, timing, acceleration, or rule constants in `ludic.tuning.json` (`ludic scaffold` or `ludic tuning-init`) so variants can be compared rapidly.
4. **Keep `S04-C4` (`human_only: true`) honest:** Mark technical build checks complete when verified, **never** mark "enjoyable without objectives/rewards" complete until the user or human tester records hands-on observation. It needs a saved playtest as its `--ref`, and the person runs the command in their own terminal to confirm it.
5. **Before making or choosing any image, model, sound or text**, also a placeholder that may stay, read the approved direction in `ludic/VISION.md` and, when present, `ludic/STYLE.json` and the matching page (`ART.md`, `AUDIO.md` or `UI.md`). Record its origin with `ludic asset-record` when you add it. For generated assets include the tool, model and prompt. Never invent a license.
6. Classify any surprising prototype quirks via `LUDIC-P10` (preserve happy accidents before patching them out).
