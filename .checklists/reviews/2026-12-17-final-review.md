# Final review of the four big gaps, 2026-12-17

One fresh reviewer, who had not worked on any of this, read the code and tried it on a copy (base 77f7f23 plus the uncommitted work). Web games ran in a real Chrome. Unity, Unreal and Godot code was only read. This file sums up the report and says what was done about each finding.

## Verdicts

| ID | Verdict | Basis |
|---|---|---|
| C-028 | Met except Godot | Ran web |
| C-033 | Not met: findings 2 and 3 | Ran web |
| C-013 | Not met: finding 1 | Ran web |
| C-005 | Met except Godot | Ran web |
| C-004 | Met, with a gap: finding 4 | Ran web |
| C-007 | Met | Ran |
| C-006 | Met by reading | The reviewer could not start a fresh agent; the executor did |
| C-001, C-002, C-003, C-011, C-012, C-017, C-018, C-084, C-085, C-086 | Met | Ran the Verify steps (C-011 at Stage 7 instead of 8) |
| C-056, C-064 | Met by reading | Saved engine results |
| C-103, C-104 | Met except Godot and Node 18 | Through the project's tests with real Blender |
| C-043 | Met for web, Unity and Unreal | Ran web, read the others |
| C-105 | Unity and Unreal by saved results only | Not run by the reviewer |

## Findings and what was done

1. A tuning file with a mistake gave a release without the promoted values that still said "passed". Fixed: the build stops first. Test: "a build stops when the tuning file cannot be used".
2. Web: time in a hidden tab counted as one giant frame. Fixed, with a test.
3. Web: one error in one frame stopped the game loop for good. Fixed, with a test.
4. Limits for a platform name that Ludic does not use were ignored. Fixed: they are listed as not checked, and the handbook lists the names.
5. Unreal: a slow frame could skip a short input of the drive file. Fixed: the next step's time starts only after its inputs were given.
6. Unity and Unreal releases read their values from a readable file. Not changed: a player can always change local files. The handbook now says so.
7. `release-check` refused harmless placeholders such as `http://localhost`, and missed `//localhost:8080` and addresses in the local network. Fixed, with a test.
8. Unreal: an interrupted build left a release stamp in the project. Fixed: it is put back when Ludic is stopped, and one left by a killed build is not kept.
9. Build numbers repeat in CI. Fixed: `--number`, used in the CI template, which starts at 100001 so that it never meets the number of a local build. `perf-check` stays out of the template, because shared CI computers are too uneven to measure on.
10. Old speed results were shown as current. Fixed: `perf-check` and the store list say that the game or the tuning has changed.
11. Smaller ones, all fixed: notes after a blank line in a store list were lost; a syntax error took over two minutes to fail; an old `dist` folder got the newest stamp without a word; `--from .` copied older builds; playtest records dropped the build number; Unreal and Godot gave the state at an event one frame too low.

Also from the review: the web list now says why it has no entries about pictures, waiting times, ratings, signing and AI disclosure.

## Not checked by the reviewer

Godot, Node 18, Windows, Linux, a real CI runner, Unity and Unreal builds, web games packed by Vite or esbuild, a visible browser window, and whether the store entries match the official pages today.
