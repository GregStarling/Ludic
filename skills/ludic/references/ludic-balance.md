# Playbook: `ludic-balance` (Difficulty, Fairness & Economy)

**Use when:** Reviewing or tuning difficulty curves, randomness, risk/reward, retry friction, or progression balance.

**Read first:** run `ludic taste` and follow what it prints (`LUDIC-M11`).

## Procedure

1. Read `handbook/principles/P05-instructive-failure.md` (`LUDIC-P05`), `handbook/principles/P06-emotional-rhythm.md` (`LUDIC-P06`), and `handbook/principles/P12-diagnose-before-prescribing.md` (`LUDIC-P12`).
2. **Diagnose before adjusting numbers:** Check whether a spike comes from unreadable telegraphs, camera blind spots, or input latency (`LUDIC-P12`) before flattening HP or damage values.
3. **Audit fairness & recoverability:**
   - Can players see danger *before* taking unrecoverable damage?
   - Can a small mistake be recovered through skillful play?
   - Are RNG spikes bounded or telegraphable?
4. **Measure retry friction:** Time from failure to next decision (`LUDIC-P05`). Cut tedious walk-backs and unskippable transitions.
5. **Check progression balance:** Verify upgrades unlock *new decisions* or expressive play rather than forcing repetitive stat grinding (`LUDIC-F03`, `LUDIC-F05`).
6. Use headless simulation harnesses (`LUDIC-M01`) for quantitative curve checks when available, then confirm perceived fairness with human playtests.
