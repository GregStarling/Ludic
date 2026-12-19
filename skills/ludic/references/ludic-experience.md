# Playbook: `ludic-experience` (Stage 2 — Experience Design)

**Use when:** Defining target player feelings, peak experience moments, design pillars, player fantasy, or explicit non-goals.

**Read first:** run `ludic taste` and follow what it prints (`LUDIC-M11`).

## Procedure

1. Read `handbook/lifecycle/S02-experience-design.md` (`LUDIC-S02`), `handbook/principles/P01-peak-experience.md` (`LUDIC-P01`), and `handbook/principles/P07-design-for-a-feeling.md` (`LUDIC-P07`).
2. **Peak-first framing:** Ask or draft the single most memorable 30-second moment a player will love (`LUDIC-P01`), then trace backward what skills and emotional setup lead into it.
3. **Emotional translation:** For each intended emotion (e.g., curiosity, dread, flow, cozy calm, strategic tension), name concrete mechanical rules, pacing valleys (`LUDIC-P06`), and sensory cues that enforce it—and flag contradictions.
4. **Sharpen pillars, intentional departures & non-goals:** Limit pillars to 3–5 concrete statements that actually rule *out* tempting features. Record structured creative intent with `ludic intent-set` and `ludic intent-add` (`protected` vs. `negotiable` vs. `unresolved`, intentional departures/deliberate friction, and explicit non-goals — `LUDIC-M07`) alongside `ludic/VISION.md` so downstream prompts, handoffs, and audits preserve what makes the game distinct without protecting bugs or accessibility barriers.
5. **Accessibility intent:** Check `handbook/frameworks/accessibility-inclusive.md` (`LUDIC-F07`) for early input/clarity assumptions that affect experience design.
6. **Direction:** Read `handbook/methods/creative-direction.md` (`LUDIC-M07`), then fill in `ludic/ART.md`, `AUDIO.md`, `UI.md` and `STYLE.json` with the user, starting from the agreed feelings. Propose choices and let the user decide. Leave `null` where nobody has decided. When the world matters, pick a reference property (`handbook/methods/scene-targets.md`, `LUDIC-M22`) and describe its reveal and return in the game camera. Keep this in `VISION.md` if the direction files are deferred.
7. **Bar for great:** Read `handbook/methods/great-game-bar.md` (`LUDIC-M10`) and write the bar with the user through `ludic bar-set`, at the latest in Stage 3. The user decides the opponent and the numbers. Say what the numbers can show, as the command prints it.
8. Update `ludic/VISION.md` and complete `S02-C1`..`S02-C3` with `ludic criterion` (evidence type, summary, `--ref ludic/VISION.md`) once confirmed by the user.
