# Shared contract for milestone 1 (draft; becomes handbook text before any code)

Order: C-028, C-033, C-013, C-005, C-004. One owner per engine, so each engine's files change in one place and its tests rerun once.
All names are the same in web, Godot, Unity and Unreal, in that engine's own spelling.

## 1. Controlling the game (C-028)

| Call | Meaning |
| :--- | :--- |
| pause() / resume() | Game time stops. Drawing and the bridge go on. |
| step(frames, inputs) | Runs exactly that many fixed steps of 1/60 s while paused, with these inputs held. Returns state(). |
| reset(seed) | Starts the level again. Every random number of the game comes from this seed. |
| run_until(condition, max_frames) | Steps as fast as possible until a named event or a state value is reached. Says which of the two ended it. |
| state() | A small JSON object that the game fills in itself: frame, time_ms, seed, and what matters to the outcome. |

- Inputs are names of actions (move, jump), never keys, so remapping does not change a recording.
- Drive file, the same for every engine: { "schema_version": "1.0.0", "seed": 7, "steps": [ { "frames": 60, "inputs": { "move": 1 } }, { "until": "win", "max_frames": 3000 } ] }
- Result file: the same steps with state after each, plus the build stamp and tuning.
- Started from the command line in each engine, and from window.ludic in the browser.
- Web guarantees the same final state for the same seed and inputs. The physics of Godot, Unity and Unreal guarantee that only on the same computer and version. The test states which it proved.
- Session source is always "bot" once one of these was called.

## 2. Errors, slow frames and input delay (C-033)

Never one event per frame: Studio has a limit on bytes, and messages carry at most 200 events.

| Event | Fields | When |
| :--- | :--- | :--- |
| error | message, where, count | First time for each different message; repeats only raise count in frame_report. At most 20 different ones. |
| frame_report | seconds, frames, p50_ms, p95_ms, p99_ms, worst_ms, worst_at_ms, long_frames, errors | Every 10 s and at the end |
| long_frame | ms | A frame over 100 ms, at most one each second |
| input_delay | count, p50_ms, p95_ms | With each frame_report that had input |

- Time while the window is hidden, paused or loading is left out and said so.
- Input delay runs from the key press to the first frame shown after the action changed state(). What the screen adds cannot be measured from inside, and the text says that.
- Percentiles of a session are never averaged from reports. Each report also carries a histogram with fixed limits, and Ludic adds those up.
- Old playtest files without these events stay valid. The version goes to 1.2.0; 1.0.0 and 1.1.0 are still read.

## 3. Release mode (C-013)

- The build decides, not the player: release = true in the stamp, set by ludic build --release. Nothing typed or pressed in the game can undo it.
- In release mode: tuning comes from the promoted values inside the build, variants cannot be changed, no overlay, no hotkeys, no "Who is playing?", nothing is sent anywhere.
- Speed has to be measured on a release build, which takes no orders and sends nothing. So ludic build --release --capture makes the same build with one difference: it plays a drive file and writes the result to a local file. Its stamp says capture = true, and release-check refuses to pass it for players.
- ludic release-check <folder of the finished build> looks at the built files, not at the sources, because the bridges' own sources contain the address of Studio. It fails on: a stamp without release, more than one variant, a tuning overlay that can open, an address of this computer in the game's own files or settings.

## 4. Build (C-005)

- ludic build [--release] makes ludic-builds/<number>-<commit>/ with the game, the stamp and a report. Numbers never repeat.
- web: copy of the files that the game uses. Godot, Unity, Unreal: their own command line. A missing engine or export template is named, with what to install.
- Then it starts the built game, drives it with a drive file, and fails on any error event or when the game never reports.
- The CI template runs the same command. It is introduced in Stage 5.

## 5. Budgets (C-004)

- ludic/BUDGET.json: for each platform p95_ms, p99_ms, memory_mb, load_ms, build_mb. A value nobody chose is null and is reported as "not decided", never as passed.
- ludic perf-check compares a capture with the budget, or with --baseline. Exits with an error on a breach and names the worst moment (time, and the drive step).
- A capture counts only from a release build that a drive file played on a named device with named settings. The source is "bot".
- What an engine cannot report is listed as not measured.
- S08-C1 and S09-C3 accept only the saved result of this command.
