---
id: LUDIC-M09
title: Play, Watch and Measure the Real Game
category: method
license: CC-BY-4.0
stages: [4, 5, 6, 7, 8, 9]
summary: How an agent starts the real game, plays it, sees it, records and repeats a run, lets bots search it, and measures how it feels. What such play proves, and what it never proves.
---

# Play, Watch and Measure the Real Game (`LUDIC-M09`)

Code that looks right can play wrong. Before you say anything about how a game behaves, play it and look at it. This chapter is about play by programs. Play by people is in [`LUDIC-F06`](../frameworks/playtesting-and-empiricism.md).

## What Counts as Observed

| Kind | What it needs | Example |
| :--- | :--- | :--- |
| **Seen** | A picture that you looked at, and its file | "At the win, the goal overlaps the player (`ludic/moments/…-win.png`)." |
| **Measured** | A state, an event or a number from the running game, with the build and the values | "With variant A, the jump is at its highest after 367 ms." |
| **Concluded** | Anything from reading the code, or from a simulation | "The code suggests that the jump buffer also works in the air. Not tried." |

Name the kind each time you report something. A screenshot that nobody opened is not seen. If you could not start the game, say so, and report nothing as seen.

Play by a program is always labelled `bot`. It can show that a game works, that a level can be won, and that a change had an effect. It can never show that the game is fun, clear or worth another round. Those need a person.

## Playing Step by Step

The game stands still between your steps, so you have time to look and think.

| You have | Start | Play | Look |
| :--- | :--- | :--- | :--- |
| Ludic's MCP tools | `ludic_play_start` | `ludic_play`, `ludic_play_change`, `ludic_play_events` | The tools return pictures. Also `ludic_play_look` and `ludic_moments` |
| Only a command line | `ludic play --steps <file or JSON>` plays everything in one run | Run it again with more steps. The same seed and steps lead to the same place | Open the files named under `picture` |
| A browser tool of your own | `ludic studio`, then open the game's address | `ludic.pause()`, `ludic.reset(7)`, `ludic.step(30, { move: 1 })` in the page | Your tool's screenshot, and `ludic.state()` |

These work with web games and need Chrome, Edge, Brave or Chromium. For Unity, Unreal and Godot, write the steps into `ludic/drive.json` and run `ludic build`, which plays them in the real game and reports every state. The steps are described in [`LUDIC-M08`](build-and-release.md#driving-the-game).

A good first round has six parts:

1. **Start** with a fixed seed. Look at the picture and write down what a new player would think they can do.
2. **Move** for half a second. Compare the state before and after.
3. **Fail on purpose.** Look at the picture of that moment. Can you see why you failed?
4. **Win**, or find out why you cannot.
5. **Change one value**, start again with the same seed and repeat the same steps. Compare the states and pictures.
6. **Report** what you saw and measured, with the files, and what you did not try.

A web game that does not call `runGame()` has no state that Ludic can read. Real key presses (`{ "keys": ["ArrowRight"], "ms": 500 }`) and pictures still work there, but the game does not stand still and no two runs are alike.

## Pictures of Important Moments

While Studio runs, or Ludic plays the game, each win, failure and hesitation saves a picture and the state of that same moment in `ludic/moments/<session>/`. When many come at once, all states are kept, but only the newest pictures; `pictures_lost` says how many are missing. The file name starts with the time in the session, in milliseconds. Studio shows the newest in its Playtests tab, and `ludic_moments` gives them to an agent. Ludic keeps the newest 300 and leaves them out of Git.

When a game draws with WebGL, the picture can be empty, because the browser has already cleared it. Draw the game in `draw()` of `runGame()`, or create the context with `preserveDrawingBuffer: true`. `ludic play` and the MCP tools photograph the whole page and do not have this problem.

## Recording and Repeating a Run

A recording holds the seed, the values and the inputs of every step, including the steps where a key was let go. Because the game's rules are the same each time, it ends in the same state.

- **Record:** press F9 in the game, then Record. In code, call `startRecording(seed)` and `stopRecording()`. Recording starts the level again, and does not turn a person's play into a bot's. When the level is started again from outside the game's steps, the recording begins anew there and says `"restarted": true`. A restart key that is one of the inputs of `step()`, as in the web starter, is recorded like any other.
- **Repeat:** `ludic replay <recording.json>` says whether the run ended the same way. If it did not, something that affects the outcome does not come from the rules: a clock, `Math.random()`, or a value that changed.
- **Compare:** `ludic replay <recording.json> --variant B` runs the same inputs with B's values. It reports the first step at which the two runs differ, and how each one ended. The inputs were made for the old values, so a run that now fails does not show that B is worse. It shows what B changes.

In Godot, call `start_recording(seed)` and `stop_recording(file)`, then `await replay(recording)` or `await compare_replay(recording, "B")`. From a terminal, start the game with these options after `--`: `--ludic-drive=<file> --ludic-record=<file>` records a drive and `--ludic-replay=<file>` repeats a recording. Both need `--ludic-result=<file>`, where the answer goes. This is tested with Godot 4.8.

A recording is also a drive file. Copy a good one to `ludic/drive.json` and every build repeats it.

## Bots

`ludic play-bots` plays the real game many times faster than a person. It draws only some of the steps, so an error in a picture that is rarely shown can be missed: look at the game with `ludic play` too.

| Bot | What it does | What it tells |
| :--- | :--- | :--- |
| `random` | Presses things without a plan | How often luck wins, and which inputs cause an error |
| `search` | Goes back to the places it has seen least and tries something new from there | Whether the level can be won at all, with the inputs that win it |
| `script` | Plays `ludic/drive.json`, if there is one | Whether the known good run still works |
| The game's own | Plays by rules the game gives it, such as "change lanes away from the next car" | Whether a player who knows the game can finish a long level, with the inputs that win it |

The command fails when the game reports an error, and then gives the inputs that lead to it. It also fails when no bot wins. That means that either the level is impossible or the search was too short, so try `--seconds 120`, or give the game a bot of its own (below), before you change the level. One try ends after 60 seconds of play in the game. For a longer level, set `--run-seconds`.

Bots know the actions from `runGame({ actions: { move: [-1, 0, 1], jump: [0, 1] } })`. They tell places apart by what `state()` returns, so a state without the player's position leaves them blind. A quick win by `search` does not mean that a level is easy. It tries thousands of inputs that no person would.

`ludic sim` is different: it runs a model of the rules. Use it for balance over many rounds, and `play-bots` for the game itself.

### The game's own bots

`search` knows nothing about the game, and every try starts again at the beginning of the level. On a long level, such as a 50-second race, it can search for minutes without reaching the end. A short rule written by someone who knows the game finishes it at once. Write that rule beside the game's rules, in the same file that runs in Node and in the browser, and give it to `runGame()` under a name:

```js
import { pickLane } from "./sim.mjs";
ludic.runGame({ step, reset, state, draw, readInputs, actions, bots: { lanes: (state, rng) => ({ steer: pickLane(state) }) } });
```

A bot gets the state of every step, and a random number source of its own, and returns the inputs for that step as numbers or true/false. `ludic play-bots` lets each such bot play up to `--runs` times, all of them together for at most `--seconds` after each has played once, and counts the wins. Its first win is `way_to_win`, a drive file that plays the same way again. When the game's bot has won, the search is left out unless `--policies` names it. `--policies lanes` plays only that bot. A game that gives bots but no `actions` is played by its bots alone, because `random` and `search` need the actions. An error inside the bot is reported as the bot's, not the game's.

A bot that wins proves that the level can be finished by someone who plays well. It does not show how hard the level is for a person, and a bot that plays perfectly can hide a level that is too easy. Use its win rate on each variant as a first comparison, and let people decide.

## How the Game Feels, in Numbers

`ludic feel` gives the real game fixed inputs and measures the answer:

| Number | Meaning |
| :--- | :--- |
| `input_to_motion`, `jump_to_motion` | Steps of 1/60 s from the input to the first change |
| `to_full_speed`, `top_speed` | Start of a run |
| `stop_frames`, `stop_distance` | End of a run |
| `jump_apex`, `jump_height`, `jump_air_time` | Shape of a jump from a short press |
| `jump_freeze` | Steps in which everything stood still, such as hitstop |
| `retry_time` | From a failure to the next try |

When the person who decides says that the game feels right, save the numbers with `ludic feel --save`. From then on, `ludic feel` fails when one of them moved by more than 5%, and by at least one step. So a change somewhere else in the game cannot quietly alter the feel.

The numbers describe the rules of the game. The delay of the keyboard, the browser and the screen comes on top, and [`input_delay`](build-and-release.md#errors-slow-frames-and-input-delay) measures a part of it. Numbers do not say what feels good. They say whether it is still the same.

If your `state()` uses other names, or the game has no jump, describe it in `ludic/feel.json`. Leave out what is already right:

```json
{
  "x": "shipX", "y": "altitude", "up": 1,
  "move": { "thrust": 1 }, "jump": { "boost": 1 },
  "fail": [{ "frames": 600, "inputs": { "thrust": 1 } }],
  "settle_frames": 30, "run_frames": 60
}
```

`up` is -1 when a smaller `y` is higher on the screen. `fail` holds steps that end in a failure.

## Proof of Playability

A screenshot or a passing build proves that an app launches, not that a game is genuinely playable. Scripted tours, auto-advancing scenes, and hardcoded win states can look convincing while ignoring the player.

Separate four distinct questions and never treat one as proof of another:

| Layer | Question | What Can Verify It |
| :--- | :--- | :--- |
| **1. Technical functionality** | Do ordinary controls work, diverge cleanly on different choices, and recover from failure? | `ludic verify-play`, `ludic play-bots`, `ludic feel` (`scripted_capture`, `bot`) |
| **2. Usability** | Does an unguided person understand what to do and why they failed? | Silent human observation (`LUDIC-P11`) |
| **3. Game feel** | Does the interaction feel responsive, weighty, and crisp? | Human feel judgment + `ludic feel --save` lock |
| **4. Enjoyment** | Do target players choose this game and come back on their own? | Human-only tests in `LUDIC-M10` (The Bar for Great) |

### The Divergence & Recovery Proof (`ludic verify-play`)

Prove that a mechanic responds to player agency instead of playing back a hidden script:

1. **Reproducible starting state:** Reset twice to the same seed and verify identical initial state.
2. **Intended path (Run A):** Use ordinary player controls (not debug flags or auto-tours) to perform the mechanic or reach the goal.
3. **Alternative / refusal path (Run B):** From the **exact same start**, deliberately take another action—walk past the door, stand still, or choose the opposite branch. Confirm that state and visuals diverge and that no win/progress event fired falsely.
4. **Failure & recovery (Run C):** Trigger a miss, collision block, or failure state, then recover and succeed without reloading the application. Check for soft-locks, stale prompts, or duplicate events.
5. **Asset-swap invariance:** Run the same proof before and after replacing graybox shapes with production art (`LUDIC-M14`). If art changes mechanical outcomes, fix the coupling.

Add a project-specific test in `ludic/playability.json` (or run `ludic verify-play` with no spec for a basic input-vs-idle divergence probe on any `runGame()` web game). To record the result as citable check evidence, run `ludic run-check --kind playability` (or `ludic run-check --kind playability -- <command>` for Unity, Godot, Unreal, or custom engines). Pair this with cold-launch checks (`ludic build --release`), edge inputs (press/hold/interrupt/focus-loss), and exported audio checks (confirm non-zero, unclipped sound aligns with visual contact).

## Honest Evidence & Capture Labels

Label every image, clip, or build with its exact origin so nobody mistakes concept art or a scripted demo for live gameplay (`LUDIC-M17`):

| Label | What It Is | What to Preserve |
| :--- | :--- | :--- |
| `concept_art` | Generated still, painted target, or image edit | Source inputs, prompt/seed, design intent |
| `motion_sketch` | Disposable low-fi animated or multi-frame previsualization testing framing, timing, or readability (`LUDIC-M19`) | Variable tested, fixed landmarks/timing, and what remains unvalidated until playable |
| `motion_reference` | Generated video or animation study of a proposed move | Original input and target movement change |
| `offline_render` | Film rendered offline from a 3D scene | Camera, scene version, and renderer |
| `scripted_capture` | In-engine capture driven by programmed inputs (`ludic play`, `ludic verify-play`) | Build, seed, input script, and uncut take |
| `live_gameplay_capture` | Human playing an actual build (never a mockup, previsualization, or AI-generated trailer) | Controls, working build, and uncut take |
| `playable_build` | Something another person can launch and control | Tested launch path, version, dependencies, known limits |
