---
id: LUDIC-M08
title: Drive, Measure, Build and Release
category: method
license: CC-BY-4.0
stages: [5, 6, 7, 8, 9]
summary: Let a program play the real game, measure its speed and errors, make numbered builds that players can get, and prepare each store.
---

# Drive, Measure, Build and Release (`LUDIC-M08`)

A game that runs on its maker's computer is not yet a game that others can play. This chapter covers the way from one to the other. The same words mean the same thing in web, Godot, Unity and Unreal games.

Introduce `ludic build` in Stage 5, as soon as there is a whole round to play. A pipeline that has run fifty times by Stage 9 holds no surprises on release day.

## Driving the Game

A program can play the real game, one step at a time, without a keyboard. That is how an agent tries a change, and how a build is tested.

| Call | Meaning |
| :--- | :--- |
| `pause()`, `resume()` | Game time stops and goes on. The picture and Ludic keep running. |
| `step(frames, inputs)` | Runs exactly that many fixed steps of 1/60 s with these inputs held, then pauses. |
| `reset(seed)` | Starts the level again. Every random number that affects the outcome comes from this seed. |
| `run_until(condition, max_frames)` | Steps as fast as possible until something happens, and says whether it did. |
| `state()` | What matters to the outcome, as the game itself reports it, with `frame`, `time_ms` and `seed`. |
| `drive(file)` | Plays a drive file from start to end. |

Godot and Unreal use their own spelling of these names. In Godot, Unity and Unreal a step takes real engine frames, so `step`, `run_until` and `drive` finish a moment later and then report. On the web they return at once.

- **Inputs are actions, not keys:** `move` from -1 to 1, `jump` 0 or 1. Remapping the keys does not break a drive file. An input that goes from 0 to something counts as one press.
- **A session that was driven is play by a `bot`**, from the first `pause`, `resume`, `step`, `reset`, `run_until` or `drive` until it ends, whoever played before. Only reading `state()` changes nothing. Give your game's own pause menu a pause of its own.
- **Leave clocks out of `state()`**, because Ludic adds them. Ludic also uses it to see whether a key press had an effect.

### Drive files

`ludic/drive.json` describes one good run through the game:

```json
{
  "schema_version": "1.0.0",
  "seed": 7,
  "steps": [
    { "until": { "state": "x", "at_least": 240 }, "max_frames": 300, "inputs": { "move": 1 } },
    { "frames": 12, "inputs": { "move": 1, "jump": 1 } },
    { "until": "win", "max_frames": 600, "inputs": { "move": 1 } }
  ]
}
```

A step has either `frames`, or `until` with `max_frames`. `until` is `"win"` (the event `attempt_win`), `"fail"` (`attempt_fail`), `"end"` (whichever of the two comes first, and `ended_by` then says which), the name of any other event that the game reports, or a value from `state()` with one of `equals`, `at_least` and `at_most`. When an event ends a step, the saved state is the one at that event, before the game starts the next round.

Wait for a place or an event instead of counting frames where you can. The file then still works after somebody changes the speed.

The result lists the state after each step, whether each `until` was reached, every error, the build and the tuning. A run passes when every step was reached and there was no error.

### What "the same run" means

The same seed, inputs and tuning give the same final state. How far that goes depends on the engine:

| Engine | What can be relied on |
| :--- | :--- |
| Web, with rules like those in the starter's `rules.mjs` | The same in every browser that computes the same numbers. Functions such as `Math.sin` may differ between browsers. |
| Godot, Unity, Unreal | The same on the same computer, with the same version of the engine and the game. Their physics promise no more than that. |

### Connecting a game

- **Web:** call `ludic.runGame({ step, reset, state, draw, readInputs })`. Ludic then runs the loop. `step(inputs)` moves the game on by 1/60 s, `reset(seed)` starts the level, `readInputs()` turns keys into actions. Use `ludic.random()` for every random number that affects the outcome. In the browser's console, the calls are in `window.ludic`.
- **Unity:** add every `LudicBridge*.cs` file: `LudicBridge.cs` and the four that hold the rest of its class. Set `LudicBridge.Instance.StateProvider`, and start your level again when `ResetRequested` is raised. Without a listener, Ludic loads the scene again. Read actions with `LudicInput`, such as `LudicInput.Action("dash", ownValue)` for one of your own, and do what decides the outcome in `FixedUpdate`. `Step`, `RunUntil`, `ResetLevel` and `Drive` are coroutines, so start them with `StartCoroutine`.
- **Unreal:** the calls are `StepGame`, `RunUntil`, `ResetGame`, `DriveFile` and `GetStateJson`, and `OnDriveDone` says when one is finished. Call `SetStateValue` for what matters, or leave it out and Ludic reports the character's position and speed. `move`, `forward`, `jump`, `look_yaw` and `look_pitch` work on any Character. For other actions, bind `OnDriveInput`. `reset` opens the level again.
- **Godot:** set `state_provider` to a function that returns a Dictionary, and connect `reset_requested`, or Ludic loads the scene again. Use `await` with `step`, `run_until`, `reset`, `drive`, `replay` and `compare_replay`. `drive_actions` says which input actions `move` and `jump` press, and which ones a recording reads. Report a restart that the player chose with `track_attempt_start("player")`. `restart_after(seconds)` starts the level again by itself, counted in steps so that a replay does it at the same step, and that attempt says `auto`. Record with `start_recording(seed)` and `stop_recording()`, which saves the recording in `user://`. `npm run test:godot` tests the Godot bridge with Godot 4.8. Other versions are not tested yet.

From the command line, start a development build with a drive file and a place for the result. Each engine has its own names for the same things:

| | Unity | Unreal | Godot, after `--` |
| :--- | :--- | :--- | :--- |
| Play a drive file | `-ludicDrive=<file>` | `-ludicDrive=<file>` | `--ludic-drive=<file>` |
| Where the result goes | `-ludicResult=<file>` | `-ludicResult=<file>` | `--ludic-result=<file>` |
| Save the run as a recording | `-ludicRecord=<file>` | not yet | `--ludic-record=<file>` |
| Play a recording again, in place of a drive file | `-ludicReplay=<file>` | not yet | `--ludic-replay=<file>` |
| Compare it with a variant | `-ludicVariant=<name>` | not yet | `--ludic-compare=<name>` |
| Send the play data to Studio | `-ludicStudio=<address>` | `-ludicStudio=<address>` | `--ludic-studio=<address>` |

Godot runs faster than real time only with its own option `--fixed-fps 60`.

## Errors, Slow Frames and Input Delay

Every session also records how well the game ran. These are summaries, never one event for each frame.

| Event | Fields | When |
| :--- | :--- | :--- |
| `error` | `message`, `where`, `count` | The first time each different uncaught error happens, for at most 20 different ones. Repeats raise `errors` in the next report. |
| `frame_report` | `seconds`, `frames`, `p50_ms`, `p95_ms`, `p99_ms`, `worst_ms`, `worst_at_ms`, `long_frames`, `errors`, `histogram`, `left_out_ms` | Every 10 seconds and at the end |
| `long_frame` | `ms` | A frame of more than 100 ms, at most one each second |
| `input_delay` | `count`, `p50_ms`, `p95_ms`, `histogram` | With a frame report, when there was input to measure |

`p95_ms` is the time that 95 of 100 frames stayed within. Players notice the slowest frames, not the average, so look at `p95_ms`, `p99_ms` and `worst_ms`.

**Reports are never averaged.** The average of two percentiles is not a percentile. Each report carries a histogram: how many frames fell into each of a fixed set of limits. `ludic playtest-analyze` adds the histograms up and reads the percentiles of the whole session from the sum. Such a percentile is the upper limit of its group, so it can be a little higher than the exact time.

**Left out:** time in which the window was hidden, the game was paused by Ludic, or a level was loading. `left_out_ms` says how much of each.

**Input delay** runs from the key press to the first frame shown after `state()` changed. Ludic measures only presses made while `state()` stood still, because in a moving game nobody can tell which change the press caused. Unity reports a key at the start of the next frame, so there the time before that is missing. The keyboard, the screen and the graphics driver add time that cannot be measured from inside the game. To know the whole delay, film the screen and the key with a fast camera.

What each engine counts as an error:

| Engine | Errors |
| :--- | :--- |
| Web | Uncaught exceptions and rejected promises |
| Unity | Exceptions |
| Unreal | Lines in the log marked Error, and failed `ensure` checks. Shipping builds have no log, so there only a crash shows |
| Godot | Script errors and `push_error`, in Godot 4.5 and later |

A crash ends the program, so no report of it can arrive. `ludic build` notices it, because the game then never finishes its run. On a Mac, Unreal 5.8 itself sometimes crashes in its first half second, before the game begins. Ludic then starts it once more and says so in the report.

## Release Mode

Tuning sliders, variant keys and play data are for makers and testers. The build decides whether they are there, not the player: `ludic build --release` sets it, and nothing that is typed or pressed in the game can undo it.

In a release build:

- the values come from the promoted variant and are part of the build; a changed tuning file does nothing
- there are no other variants, no overlay, no hotkeys and no "Who is playing?"
- nothing is recorded or sent
- the calls that drive the game do nothing

This keeps honest players away from your tools. It is no lock: whoever changes the files of a game on their own computer can change its values, in Unity and Unreal even in a readable file, `ludic.build.json`. A game in which players compete has to check results on a server.

Use `ludic.isRelease` (web), `LudicBridge.IsRelease` (Unity), `IsRelease()` (Unreal) or `is_release()` (Godot) to hide your own cheats and test menus too.

### Checking a finished build

`ludic release-check <folder>` looks at the files that players would get, not at the project. It fails when:

- the build has no stamp, or its stamp does not say that it is a release
- it is a capture build (see below)
- it holds more than one set of tuning values
- the tuning controls can still open
- one of the game's own files holds an address on the maker's computer, such as `http://localhost:8080`. Without a port, such as `http://localhost`, it is only noted, because libraries use that as a placeholder

When the build can send or save player data, the check also lists a **privacy declaration** as open, and its status is `open` until a person has made one with `ludic privacy-declare`. It looks for Ludic's play data being on, a stamp that says `"play_data": true`, and known analytics and crash-report services in the game's own files, by their addresses and by the names of their packages. A declaration counts only when a person confirmed it in a terminal. A release that `ludic build --release` made, with nothing of that kind added, needs none.

The check cannot know what a game sends to a server of its own. When a web game's files call `sendBeacon` or open a `WebSocket`, the result notes the file and the address. If it sends anything about players, a person makes the declaration. What the declaration says is in [Testers' privacy](play-data.md#testers-privacy).

It does not look inside encrypted or compressed files, and lists those that it could not read. A passing result means that these mistakes were not found. It does not mean that the game is good, or that a store will accept it.

## Builds

`ludic build` makes a build for testers, and `ludic build --release` one for players. Each goes to `ludic-builds/<number>-<commit>/`:

| Part | Content |
| :--- | :--- |
| `game/` | What you give to testers or upload |
| `report.json` | Number, commit, tuning, size, engine version, what the test run showed |
| `capture/` | Only with `--capture`: the copy that was measured. Never give this to players |

Numbers never repeat, even after you delete old builds, because `ludic/builds.json` keeps the list. A CI runner starts from a fresh copy each time, so give it a number of its own with `--number`. The template below starts at 100001, far away from the numbers of your own builds. The folder `ludic-builds/` keeps itself out of Git.

| Engine | How it is built | What you need |
| :--- | :--- | :--- |
| Web | Ludic copies the project's game files and leaves out notes, tests and file types it does not know, unless you add `--serve .ext`. A file that the game asks for and does not get fails the build. If your game has a build step of its own, run that first and add `--from dist` | Chrome, Edge, Brave or Chromium, for the test run |
| Unity | Unity's own command line, for this computer | The version of Unity that the project names, signed in, and the project closed in the editor |
| Unreal | Unreal's packaging tool, for this computer; release builds use the Shipping configuration, which has no error messages, so run a build for testers too. The first build adds lines to `Config/`; commit them | Unreal and its C++ tools |
| Godot | `--export-release` or `--export-debug` | Godot, its export templates, and an export preset. The game side is tested with Godot 4.8, a finished build not yet |

If something is missing, Ludic names it and says how to get it. Builds for phones and consoles need the engine's own export and the store's tools.

### The test run

A build that starts is the least a player can expect. So Ludic makes a copy of the finished build, starts it, and lets it play `ludic/drive.json` at normal speed. The build fails when the game reports an error, does not reach a step, or never reports at all. Without a drive file, the game only has to run for two seconds, and the report says that nobody played it.

The copy differs from the build in one thing: its stamp says `capture`, so it plays the drive file and writes the result to a local file. The real release build takes no orders and sends nothing, so it could not be tested this way. Ludic starts that one too, for a few seconds, and checks that it keeps running.

### In CI

[`starter/ci/github-actions.yml`](../../starter/ci/github-actions.yml) runs the same command after each push and keeps the build. Copy it to `.github/workflows/build.yml`. It works as it is for web games. Unity, Unreal and Godot need a runner that has the engine and its license.

## Performance Budgets

Decide how fast the game has to be before you fill it with content. Cutting afterwards costs more.

`ludic/BUDGET.json` holds the limits for each platform. The names are `Web`, `macOS`, `Windows` and `Linux`, and `all` counts where a platform has no number of its own:

```json
{
  "schema_version": "1.0.0",
  "platforms": {
    "all": { "p95_ms": 17.5, "p99_ms": 25, "memory_mb": 600, "load_ms": 3000, "build_mb": 200 },
    "Android": { "p95_ms": 34, "p99_ms": 40 }
  }
}
```

- `null` means that nobody decided yet. Ludic reports that as "not decided", never as passed. Write `"any"` when you decided that there is no limit.
- A 60 Hz screen shows a frame every 16.7 ms, and ordinary timing varies by a few tenths. A limit of 16.7 would fail a perfect game; 17.5 is a useful one. For 30 frames a second, use about 34.
- Use the weakest device that you promise to support. A fast computer proves nothing about a phone.

### Measuring

1. `ludic build --release --capture` plays the drive file in a release build at normal speed and saves the result in `ludic/captures/`.
2. `ludic perf-check` compares the newest capture of a release with the budget. It ends with an error on a breach, and names the worst moment: when it was, how long it took, and in which step of the drive file.
3. `ludic perf-check --baseline <older capture>` finds what got slower, even within the budget. Both captures must come from the same device and settings.
4. `ludic run-check --kind performance` saves the result. `S08-C1` and `S09-C3` accept nothing else.

A capture counts only when a drive file played a release build, because development builds are slower and have more in memory. It records the device and the settings: processor, memory, graphics, window size, and whether there was a visible window. Name the device with `--device "Steam Deck"`. A web game is measured without a visible window unless you add `--window`; use that for the numbers you rely on.

Anything the engine cannot report is listed as "not measured". Ludic does not read temperature or battery use.

A drive file that stands still in the first room measures an empty room. Let it go where most is happening.

For a game in an engine that Ludic has no bridge for, let your own test write a file in the same form as those in `ludic/captures/`.

## Preparing a Store

Stores ask for far more than a working build, and some of it takes weeks. Start in Stage 8.

`ludic store-ready --store steam` writes `ludic/release/steam.md`: what that store requires, who has to do it, and the official page that says so, with the date on which it was read. The profiles are `steam`, `itch`, `ios`, `android` and `web`. Load only the one you need.

- **Rules change.** A profile is a list of what to look up, not the rules themselves. Open each official page before you rely on it. Ludic warns when a profile is more than 90 days old.
- **A person submits.** Creating accounts, paying fees, signing agreements, answering rating questions, uploading, submitting and releasing are decisions with legal and financial effects. An agent may prepare the texts and files for them. It never does them on its own.
- **Ludic never asks for or stores passwords, keys or certificates.** Keep them in the store's own tool or in your CI system's secrets, never in the project.

Every game that others will play needs the minimum, however small it is: a measured release build, saves that survive an update if there are any, and a passed `ludic release-check`. That is why the release review (`S09-C4`) is part of lightweight projects too.
