# Playbook: `ludic-experiment` (Ludic Lab)

**Use when:** Running `/ludic experiment`, disproving or validating a risky assumption, or comparing variants without cloning the project.

**Read first:** run `ludic taste` and follow what it prints (`LUDIC-M11`).

## Procedure

1. Read `handbook/methods/ludic-lab.md` (`LUDIC-M01`).
2. **Prioritize by value/cost:** Focus on the single riskiest unresolved assumption in `ludic/STATE.json`.
3. **Pre-register before running:** Define hypothesis, independent variable, controlled variables, variants (A/B/C), evaluation method, and **success criteria in advance** using `starter/templates/experiment-record.md`.
4. **Keep implementation cheap:** Prefer config presets, feature flags, deterministic seeds, or isolated scenario rooms over parallel project copies.
5. **Log outcome honestly:**
   - Record evidence, limitations, confidence, and decision (`adopt`, `iterate`, `reject`, `pivot`) in `ludic/EXPERIMENTS.md` and via `ludic experiment`.
   - **If an experiment disproves the central assumption:** Do **not** rationalize it away. Recommend `revisit`, `pivot`, or `abandon`, update `ludic/DECISIONS.md` so future sessions do not repeat the dead end, and discard the failed code cleanly.
