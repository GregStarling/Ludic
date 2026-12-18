# Playbook: `ludic-experiment` (Ludic Lab)

**Use when:** Running `/ludic experiment`, disproving or validating a risky assumption, or comparing variants without cloning the project.

**Read first:** run `ludic taste` and follow what it prints (`LUDIC-M11`).

## Procedure

1. Read `handbook/methods/ludic-lab.md` (`LUDIC-M01`).
2. **Prioritize by value/cost:** Focus on the single riskiest unresolved assumption in `ludic/STATE.json`.
3. **Pre-register & bound the loop before running:** Define hypothesis, isolated variable, variants (A/B/C), baseline checkpoint (`ludic checkpoint`), attempt cap (`--max-attempts`), stopping condition, regression checks, and **success criteria in advance** (`starter/templates/experiment-record.md`, `ludic experiment`). Check proposed changes against protected intent (`ludic intent-check`) and present tradeoffs rather than silently overriding.
4. **Keep implementation cheap & pick the right representation (`LUDIC-M19`):** Use annotated stills, frame strips, or short motion sketches (`ludic compare --takes ...`) for framing, readability, or timing questions; use config presets, feature flags, deterministic seeds, or a playable Stage 4 toy whenever player input, feel, or agency is the variable under test. Never treat a visual sketch as proof of interactive feel or fun.
5. **Log attempts & conclude honestly:**
   - Log each try with `ludic experiment-attempt <EXP-ID>`; stop at the attempt limit and present evidence to the creator.
   - Conclude with `ludic experiment-conclude <EXP-ID>` (`keep`, `revert`, `reject_proxy_mismatch`, `iterate`, `pivot`). If an automated metric improved while human feel worsened, reject it explicitly (`reject_proxy_mismatch`) and restore the baseline (`ludic checkpoint-restore`).
   - **If an experiment disproves the central assumption:** Do **not** rationalize it away. Recommend `revisit`, `pivot`, or `abandon`, update `ludic/DECISIONS.md` so future sessions do not repeat the dead end, and discard the failed code cleanly.
