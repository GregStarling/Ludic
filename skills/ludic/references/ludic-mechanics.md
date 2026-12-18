# Playbook: `ludic-mechanics` (Stage 3 — Mechanics Design)

**Use when:** Turning experience pillars into concrete verbs, rules, Three Cs, interaction matrices, and the smallest testable toy.

**Read first:** run `ludic taste` and follow what it prints (`LUDIC-M11`).

## Procedure

1. Read `handbook/lifecycle/S03-mechanics-design.md` (`LUDIC-S03`), `handbook/principles/P02-next-ten-seconds.md` (`LUDIC-P02`), and `handbook/principles/P04-mechanic-interactions.md` (`LUDIC-P04`). When the creator describes ideas in plain English or needs craft terminology/options, query `ludic vocab` (`LUDIC-V00`).
2. **Next-Ten-Seconds & Mechanic Cards:** Specify goal, available verbs, control inputs, camera/viewport visibility, feedback, and recovery across a typical ten-second beat—adapted to genre (action, puzzle, tactics, or narrative). Use the **Mechanic Card** in `starter/templates/mechanics-spec.md` to keep player-facing behavior, timing feel, edge cases, and acceptance criteria cleanly separated from technical implementation options (`LUDIC-V00`).
3. **Three Cs check:** Define Character/Entity, Camera/Interface, and Controls (`LUDIC-F01`), plus instructive failure & retry path (`LUDIC-P05`).
4. **Interaction Matrix:** In `standard` or `full` scale, populate `starter/templates/interaction-matrix.md` inside `ludic/DESIGN.md`. Flag isolated mechanics with empty cells as candidates for cutting or merging.
5. **Scope the Stage 4 toy:** Define the smallest interactive experiment (`LUDIC-P03`)—and check `LUDIC-P03` exceptions if the game is narrative or purely deductive (minimal single-scenario stakes without meta-progression).
6. Update `ludic/DESIGN.md`, then complete Stage 3 criteria with `ludic criterion` (evidence type, summary, `--ref ludic/DESIGN.md`).
