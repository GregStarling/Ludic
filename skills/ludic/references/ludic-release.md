# Playbook: `ludic-release` (Build, Measure, Release & Stores)

**Use when:** Making a build for testers or players, measuring speed, checking a finished build, or preparing a store (`/ludic ship`).

**Read first:** run `ludic taste` and follow what it prints (`LUDIC-M11`).

## Procedure

1. Read `handbook/methods/build-and-release.md` (`LUDIC-M08`). For the release itself also read `handbook/lifecycle/S09-refinement-and-release.md` (`LUDIC-S09`).
2. **Check where the project stands:** `ludic status`. If human tests (`S07`, `S09-C2`) are missing, say so. Building and preparing can go on, but it is the user who decides to release without them. `ludic bar` shows whether players passed the bar for great (`LUDIC-M10`). Without a pass, `S09-C4` stays closed until the user decides with `ludic bar-override`, which you never run for them.
3. **Give the game a drive file:** `ludic/drive.json` plays one good round and goes where most is happening. Wait for places and events instead of counting frames. The game needs the current bridge files from `runtime/` and a state to report.
4. **Build:** commit first. `ludic build` is for testers, `ludic build --release --capture` for players. Read `report.json`. Fix what it names in the game. Never weaken the drive file to make it pass.
5. **Measure:** agree on `ludic/BUDGET.json` with the user. Never fill in limits from the numbers you just measured. Then run `ludic perf-check`. On a breach, start at the worst moment it names. Save the result with `ludic run-check --kind performance`.
6. **Check the files that players get:** `ludic release-check ludic-builds/<build>/game`. Tell the user about every note, above all the files it could not read.
7. **Prepare the store:** ask which store, then run `ludic store-ready --store steam|itch|ios|android|web` and load only that list. Open the official page behind an entry before relying on it. Start with waiting times, because some take weeks. Draft texts and pictures, and let a person approve them.
8. **Review:** complete `starter/templates/release-readiness.md`, and complete `S09-C4` with it.

## Guardrails

1. A person creates accounts, pays, signs, answers rating, tax and legal questions, uploads, submits and presses release. Say which of these steps are next and stop there.
2. Never ask for passwords, keys or certificates, and never write them into the project.
3. Give players `game/`, never `capture/`.
4. "undecided" and "not measured" are not passes. Numbers from a fast computer say nothing about a phone.
5. A passing `release-check` means that certain mistakes were not found. Do not call the game approved or finished because of it.
6. Godot builds are written from Godot's documentation and were never tried with a real Godot. Say so.
7. When `release-check` lists a privacy declaration as open, tell the user what it found. Only a person runs `ludic privacy-declare` (`LUDIC-F06`, Testers' privacy).
