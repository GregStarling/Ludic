# Playbook: `ludic-workbench` (Runtime, Lab, Sim, Telemetry & Studio)

**Use when:** Scaffolding a Stage 4 toy, wiring live `ludic.tuning.json` sliders, running headless balance simulations, probing existing games, ingesting playtest telemetry bundles, or launching `ludic studio`.

**Read first:** run `ludic taste` and follow what it prints (`LUDIC-M11`).

## Quick Commands

- **Read-only audit X-Ray & probe:** `ludic xray --dir <game>` (zero-write read-only scan + Playtable Tier-0 view) or `ludic probe --dir <game>` (also runs `scope-check`).
- **Stage 4 toy starters (8 web chassis + engines):** `ludic scaffold --template web-3d|web-canvas|web-top-down|web-physics-toy|web-tactical-grid|web-racing|web-platformer|web-top-down-3d|godot|unity|unreal-third-person|unreal-first-person --dir <dir> --name "..."`. `web-3d` (three.js + Rapier in `vendor/`) is what `ludic new` uses; keep its `rules.mjs` free of three.js and the page so bots run it in Node (`LUDIC-M20`, The Browser Starter). Adapt `rules.mjs` and the 3 `A/B/C` variants in `ludic.tuning.json` to match the user's hook. The Unreal ones need an installed engine and an empty folder.
- **Racing, platformer or top-down game in the browser:** start from `web-racing`, `web-platformer` or `web-top-down-3d` (three.js and Rapier, `handbook/methods/proven-tools.md#browser-genre-starters`) rather than writing physics. After changing the level, update `driverChoice` in `sim.mjs` until `ludic sim` wins again, then run `node sim.mjs drive > ludic/drive.json` so `play-bots` still has a winning run.
- **Unattended Unreal runs:** add `NO_UPLOADS` from `src/unreal.mjs`, or a crash sends the project's log and paths to Epic.
- **Live tuning & variants:** `ludic tuning-init` → `ludic tuning-validate` → `ludic tuning-diff --a default --b A` → `ludic tuning-promote --variant A`
- **Tuning file location:** differs by engine. Let the commands find it and never create a second copy.
- **Blender models:** `ludic export-model <file.blend> --target unity|unreal|godot|web --out <folder>`, then `ludic check-model <file>`. Fix findings in Blender, not in the engine. The Unity and Unreal results are confirmed in the real engines; Godot and web are not yet.
- **Headless bot sim & CI regression:** `ludic sim <sim.mjs> --runs 50 --baseline <base.json> --out <cur.json>` uses the project's tuning file. Try other values with `--variant B` or `--set name=number`. Ignore conclusions about any value listed in `never_read`.
- **Out-of-date evidence:** `ludic status` lists results from an older version of the game. Tell the user, and repeat the tests that the change affects.
- **Playtest telemetry:** `ludic playtest-analyze <bundle.json>` and `ludic playtest-ingest <bundle.json> --observer "..."`
- **Recorded checks:** `ludic run-check --kind accessibility|regression --dir <game> -- <test command>` prints the `ref` that `S08-C3`, `S08-C4` and `S09-C3` need. `--kind performance` (for `S08-C1` and `S09-C3`), `--kind style` (for `S08-C2`) and `--kind assets` (for `S09-C3`) need no command.
- **Play the real game:** use the play playbook (`ludic play`, `play-bots`, `feel`, `replay`, or the `ludic_play_*` MCP tools). In all engines, a drive file: `handbook/methods/build-and-release.md` (`LUDIC-M08`).
- **Builds:** `ludic build` for testers. For speed, release builds and stores, use the release playbook.
- **Local Studio & MCP:** `ludic studio --dir <game> --port 4173` and `ludic mcp`. If the game runs on its own address, add `--game-origin <address>`.
- **Connect your MCP tools:** `ludic install --target <tool> --mcp --dir <game>` adds Ludic's server to the tool's project config and reports how many tools answered. The user still approves or turns it on in the tool. Details: `docs/INSTALL.md`.

## Guardrails

1. Read `handbook/methods/ludic-workbench.md` (`LUDIC-M06`) when first wiring runtime bridges or telemetry.
2. Never treat `bot` or `unverified` telemetry, or `ludic sim` runs, as `human_only` playtest evidence. Only the tester may answer the game's "Who is playing?" prompt.
3. Keep `ludic probe` strictly read-only on non-adopted codebases.
4. `unchecked` from `check-model` is not a pass. Tell the user what could not be read.
5. Never use `run-check` on a command that does not test the named quality, and never use `--allow-remote` unless the user asks for it.
