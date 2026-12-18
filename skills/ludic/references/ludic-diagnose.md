# Playbook: `ludic-diagnose` (Symptom-to-Hypothesis Troubleshooting)

**Use when:** A developer says *"something feels off/floaty/mushy/empty/flat/unfair"*, doesn't know the technical term for a defect, or suspects a scene looks impressive yet isn't genuinely playable.

**Read first:** run `ludic taste` and follow what it prints (`LUDIC-M11`).

## Procedure

1. **Translate the symptom first:** Run `ludic diagnose "<user's plain-English complaint>"` (or MCP `ludic_diagnose`) to map the observation to craft vocabulary, competing root causes, and diagnostic questions (`LUDIC-M13`). When a concept's tradeoffs, alternatives, or 2D/3D applicability need clarification, query `ludic vocab` (`LUDIC-V00`).
2. **Consult established craft before inventing a cure:** When the cause involves an unfamiliar mechanic, camera, shader, or pipeline problem, check `handbook/methods/reference-driven-development.md` (`LUDIC-M15`) and capture a brief study (`starter/templates/reference-study.md`) before guessing.
3. **Run the cheapest `$0` experiment:** Test the competing causes locally on existing shapes or parameters (`LUDIC-M01`, `LUDIC-P12`). Do **not** spend external generation budget before isolating the defect (`LUDIC-M18`).
4. **Compare under matched conditions:** Capture before/after with identical seed, camera, and steps using `ludic compare` (`LUDIC-M17`). Inspect thumbnail and grayscale views in `compare.html`.
5. **Prove real playability:** Confirm ordinary controls produce reproducible starts, divergent outcomes on alternative inputs, and clean recovery using `ludic verify-play` (`LUDIC-M09`).
6. **Keep human judgment separate:** Present what was technically verified vs. what still requires hands-on human feel and playtesting (`LUDIC-P11`).
