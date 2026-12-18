# Playbook: `ludic-depth` (Stage 6 — Depth and Mastery)

**Use when:** Evaluating whether mechanics remain interesting over time, testing emergence, mitigating dominant strategies, or creating depth without feature bloat.

**Read first:** run `ludic taste` and follow what it prints (`LUDIC-M11`).

## Procedure

1. Read `handbook/lifecycle/S06-depth-and-mastery.md` (`LUDIC-S06`), `handbook/principles/P04-mechanic-interactions.md` (`LUDIC-P04`), and `handbook/frameworks/emergence-and-level-design.md` (`LUDIC-F05`).
2. **Expand depth horizontally before adding verbs:**
   - Check the Interaction Matrix (`ludic/DESIGN.md`): connect existing systems (e.g., terrain × projectile × status) before inventing a new button.
   - Apply **Orthogonal Unit Differentiation** (`LUDIC-F05`, `VOC-031`): replace stat-scaled clones with functionally distinct enemy/card/item roles.
   - Use `ludic vocab --related <VOC-ID>` or `ludic vocab --explore --genre <g> --dimension <d>` to discover adjacent systemic interactions and check `avoid_when` guardrails before proposing new mechanics.
3. **Hunt dominant strategies:** Identify any single tactic that beats >70% of encounters safely, and run a "banned-option" stress test.
4. **Verify skill progression:** Ensure learned skills change *how* the player decides (`LUDIC-F02`), not just bigger damage numbers.
5. **Triage happy accidents (`LUDIC-P10`):** Classify emergent discoveries as `broken`, `confusing`, `detrimental`, `unexpectedly delightful`, or `strategically interesting`; convert promising ones into controlled `Ludic Lab` experiments before refactoring them away.
