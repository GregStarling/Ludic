# Playbook: `ludic-prototype` (Stage 4 — Interactive Toy)

**Use when:** Building the first minimal interactive prototype in the user's game project or when a user asks for production features during early prototyping.

## Procedure

1. Read `handbook/lifecycle/S04-interactive-toy.md` (`LUDIC-S04`), `handbook/principles/P03-toy-before-game.md` (`LUDIC-P03`), and `handbook/principles/P08-fidelity-vs-feel.md` (`LUDIC-P08`).
2. **Enforce Stage 4 scope gently:**
   - **Build now:** Core verb responsiveness, minimal test arena/board, cheap high-contrast shapes, placeholder audio feedback, live-tunable parameter config.
   - **Defer to `ludic/BACKLOG.md`:** Authentication, leaderboards, achievements, monetization, elaborate menus, cosmetics, final art, social systems, extra modes, speculative abstractions.
   - **User override rule:** If the user explicitly asks for a deferred system anyway (or it is required to test the central hypothesis), explain the tradeoff once, log the exception/override if needed, and **execute the user's explicit request** rather than refusing.
3. **Expose tuning parameters:** Put physics, timing, acceleration, or rule constants in `ludic/ludic.tuning.json` (`ludic scaffold` or `ludic tuning-init`) so variants can be compared rapidly.
4. **Keep `S04-C4` (`human_only: true`) honest:** Mark technical build checks complete when verified, **never** mark "enjoyable without objectives/rewards" complete until the user or human tester records hands-on observation.
5. Classify any surprising prototype quirks via `LUDIC-P10` (preserve happy accidents before patching them out).
