# Playbook: `ludic-polish` (Stage 9 — Refinement & Release)

**Use when:** Preparing a release candidate, validating onboarding, resolving release blockers, running final Scorecards, or writing a post-release/abandonment retrospective.

**Read first:** run `ludic taste` and follow what it prints (`LUDIC-M11`).

## Procedure

1. Read `handbook/lifecycle/S09-refinement-and-release.md` (`LUDIC-S09`) and `handbook/methods/retrospective.md` (`LUDIC-M05`).
2. **Fresh-eyes onboarding check (`S09-C2`, `human_only`):** Observe a new tester start from Screen 1 with zero coaching (`LUDIC-P11`). Fix first-minute confusion before polishing late-game details.
3. **Accessibility & edge-case sweep (`S09-C3`):** Verify key remapping, contrast/subtitles, save-reload safety, window resizing/resolutions, and controller/keyboard/touch switching. The same criterion needs a passing `ludic run-check --kind assets`: every asset with an origin, a license and a person's approval (`LUDIC-M07`).
4. **Final Scorecard & Release Readiness:** Evaluate via `ludic scorecard` (`LUDIC-M02`), check for any P0 override, run `ludic credits`, and complete `starter/templates/release-readiness.md` for one build that `ludic build --release --capture` made and passed. For the build, the checks on it and the store, follow `LUDIC-M08`.
5. **Retrospective (`LUDIC-M05`):** After shipping, pivoting, or abandoning, complete `starter/templates/retrospective.md`. Keep project-specific lessons separate from general handbook proposals.
