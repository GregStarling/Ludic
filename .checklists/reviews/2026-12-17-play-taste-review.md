# Reviews of playing the game, honest measurements and taste, 2026-12-17

Two rounds, each by reviewers who had not built any of it: one per area (play; play data and privacy; taste and the bar). In both rounds another agent tried to refute every finding. All worked on copies with the real commands, a real Chrome and a real MCP client. The reviewers were AI agents. No real players took part.

## Verdicts of the second round

| ID | Verdict |
|---|---|
| C-030, C-031, C-034 | Met, web part |
| C-039, C-042 | Met, web part |
| C-077, C-094, C-095, C-096, C-098, C-099 | Met |
| C-093 | The tools work. Needs Greg's own choices |
| C-097 | The tools work. Needs real target players |

C-023, C-024, C-025, C-026, C-027, C-029, C-032, C-035, C-044 and C-045 were tried in the first round. The second round checked the repairs that touched them. The engine parts of C-026, C-030 and C-034 rest on the tests in the real engines, in `tests/engines/results/`.

## First round

53 findings in the web parts and the tools: 51 confirmed, 2 refuted because the handbook states them as limits (a program that controls a normal browser can answer for a person, and somebody can write vote files by hand). Another 26 came from reading Godot's bridge. The ones that mattered most:

1. Play data went out before a player away from the maker's computer had agreed, and "Not now" still kept it.
2. A key held through an automatic restart counted as a new try, so replay numbers were too good.
3. Bots missed errors that came while drawing or on the win screen.
4. Studio lost all live play data when it stopped.
5. A stuck game left a browser running.
6. After a miss, the same unchanged game could be tested against the bar again until it passed, and the misses vanished from the status.
7. Godot's bridge was read by five reviewers before Godot was installed: 26 faults.

All were repaired, and the repairs were checked again in the second round.

## Second round

Every fault of the first round held as repaired, except two that were repaired only in part (the pictures of a deleted tester, the count of lost pictures over MCP). New faults, all confirmed by the second agent and repaired after this review:

1. The game's jump key answered the question "Who is playing?", because the agree button had the focus. The same in Unreal. Repaired in both.
2. Studio wrote a tester's real name to disk when the project still had an older `ludic-runtime.js`. Names are now replaced first.
3. Play from earlier test days was counted again in the next record and hid the play of today. Studio now shows it apart, and reading the same session in twice is reported.
4. The starter's own restart input was refused by `ludic play`.
5. A project with an older `ludic-runtime.js` stopped with an unclear error. The message now says what to replace.
6. One early blind vote threw out all honest votes of a prediction test.
7. `taste-votes --holds new` crashed when two new votes contradicted each other.
8. A person could not choose a wrongly rejected version without changing a dislike that still holds.
9. A pass against a weaker opponent was shown as a pass against the new one. Such a part is open again now.
10. Smaller ones: pictures left after deleting a tester, a refusal lost when Studio was not running, wrong status lines, lost pictures counted wrongly over MCP, values that are no numbers ignored over MCP, stopping a test one player early to repeat it, notes counted as a changed game, a late-night reminder left out, private words not stopped in every field, three messages that led nowhere.

Two test failures that had been put down to a busy computer were then traced. One was real: a click on the panel was lost when the panel was drawn again at that moment. Repaired. The other was in the test itself.

## Third round

The repairs of the second round were reviewed again, by four new reviewers (play; play data and privacy; taste and the bar; the Godot and Unreal bridges), each followed by a skeptic who tried to refute every finding. The first run stopped at a usage limit after the play-data area; the other three areas were run again with Opus. All 20 findings were confirmed and repaired. Each code repair has a check that fails without it: a project test, or for the address fault and the status line the play reviewer's own script in a real Chrome. Two were corrections of the handbook only:

1. After a refusal, the deletion request could stay on an address where Studio does not run, while the page promised the deletion. It now tries every address. The status line was also wrong when the game itself asked the question.
2. Play that a tester added after the maker read their session in was hidden after a restart of Studio; an open, idle page could move yesterday's play into today's; the Studio page did not show the warning about reading a session in twice; earlier play stayed offered after it was read in.
3. A tester's code stayed in `ludic/BAR.json`, which may not be edited by hand. `ludic bar-forget CODE` now takes it out, and the deletion steps say to stop Studio first and name the file.
4. A failed save was not tried again; a refusal did not reach play data archived without a record; after a program played, the player could not refuse.
5. Godot kept a recording after "Do not record my play" and before the answer; a packed array in an event stopped all later sending; the waiting count went negative.
6. `--holds both` could not be combined with another contradiction, and the advice then led to replacing the entry the person had kept; parts of an entry were not seen as a quote; older taste files lost honest votes; text that a game loads from its data folders counted as a note; `ludic status` and `ludic bar-test` disagreed about notes.
7. The handbook promised that Ludic refuses the person's words everywhere in a project; it now says what is checked and what agents must not do.

The repairs of the third round have tests, and the Godot ones ran in real Godot 4.8, but there was no fourth review.

## Not checked

Real players, Greg's own choices, finished Godot builds (no export templates), Unity WebGL, phones, Windows, Linux, Node 18, MCP setup in real Codex, Antigravity and Copilot, recording and replay in Unreal (not built).
