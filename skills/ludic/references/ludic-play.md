# Playbook: `ludic-play` (Start, Play, See and Compare a Real Game)

**Use when:** You are about to say how a game behaves or looks, after every change to a game, when the user asks you to play, try or test it, or before you ask a person to playtest it.

**Read first:** run `ludic taste` and follow what it prints (`LUDIC-M11`).

## Procedure

Every `ludic <command>` means `node <ludic-root>/bin/ludic.mjs <command>`. Add `--dir <game>` when you are not in the game's folder.

1. **Choose the way to play.** If you have tools named `ludic_play_start` and so on, use them. Otherwise use `ludic play`. Both need a web game and an installed Chrome, Edge, Brave or Chromium. For Unity, Unreal or Godot, write the steps into `ludic/drive.json` and run `ludic build`.
2. **Start and look.** MCP: `ludic_play_start` with `seed: 7`. Command line: `ludic play --seed 7`. Read `actions` (what a player can do), `state` and the picture. Open the picture file if your tool did not show it to you.
3. **Play a few steps.** One frame is 1/60 s and the game stands still between steps. Adapt the names to this game's `actions` and `state`:

   ```bash
   ludic play --seed 7 --steps '[{"frames":30,"inputs":{"move":1}},{"until":{"state":"x","at_least":240},"max_frames":300,"inputs":{"move":1}},{"frames":12,"inputs":{"move":1,"jump":1}},{"until":"end","max_frames":600,"inputs":{"move":1}}]'
   ```

   With MCP, give the same list as `steps` to `ludic_play`. `"until":"end"` stops at a win or a failure, and `ended_by` says which. With `"win"`, the game goes on after a failure. `reached: false` means that the step ended without what you waited for. Look at the picture to find out why. Hold an input for a step or let it go by leaving it out. A press is an input that goes from 0 to something.
4. **Fail once on purpose, and win once.** Look at both pictures. If you cannot win, run `ludic play-bots`: `way_to_win` holds steps that work, and a failure names the error or says that no bot won. For a long level, give `runGame()` a bot of its own first (`LUDIC-M09`, The game's own bots).
5. **Compare a change.** Use the same seed and steps before and after. For a value: `--set moveSpeed=300` or `--variant B`, or MCP `ludic_play_change` with `restart: true`. For matched side-by-side images + state diffs: `ludic compare` (`LUDIC-M17`). For feel: `ludic feel` before and after. Change one thing at a time. Trying a value this way changes no file, so it needs no checkpoint. The picture does not show such a value: read `values` in the result.
6. **Prove playability & divergence.** Run `ludic verify-play` (`ludic_verify_play`) to confirm reproducible starting states, divergent outcomes on alternative/refusal inputs (no scripted facades), and failure recovery without reloading. Always label captures honestly (`scripted_capture`, `live_gameplay_capture`, `concept_art`, etc., `LUDIC-M09`).
7. **Report** in three groups, each with its file, state or number: **Seen** (in a picture that you opened), **Measured** (from the state, events or a command), **Not tried**. Then one thing that you would change first, and why.

## What Counts

- **Seen** needs a picture that you looked at. Reading the code is not seeing.
- Your play is always labelled `bot`. It never completes a `human_only` criterion, and it never shows that something is fun. Say what a person still has to try.
- If the game does not start, report the error and stop. Do not describe a game that you did not see.

## Useful Calls

| Need | MCP | Command line |
| :--- | :--- | :--- |
| See it now | `ludic_play_look` | `ludic play --steps <file>` again |
| Pictures of earlier wins, failures and hesitations | `ludic_moments` | `ludic/moments/<session>/` |
| Where the pictures are | `picture` in the result | the same. Ludic keeps them out of Git and deletes old ones |
| What happened | `ludic_play_events` | `events` in the result |
| Real key presses, for a game without `runGame()` | `{"keys":["ArrowRight"],"ms":500}` as a step | the same in `--steps` |
| A page that is not `index.html` | `page` | `--page dist/index.html` |
| Repeat a person's recorded run, or try it on another variant | — | `ludic replay <recording.json> [--variant B]` |
| Prove input divergence & recovery | `ludic_verify_play` | `ludic verify-play [--spec FILE]` |
| Matched before/after comparison | `ludic_compare` | `ludic compare --steps <file> --set-b ...` |

Details, limits and the files: `handbook/methods/playing-the-game.md` (`LUDIC-M09`).
