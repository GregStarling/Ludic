# Independent review, 2026-12-17: third look at the first milestone

Fresh reviewers, each in its own copy. One looked at scope, evidence and checkpoints, one at Unreal. Status of each finding is kept in the checklist, not here.
The second review is in [2026-12-17-second-review.md](2026-12-17-second-review.md).


## part 1

items:

- 1.0 not_met C-011
- 1.1 not_met C-018
- 1.2 met C-019
- 1.3 met C-022
- 1.4 not_met C-084
- 1.5 met C-009
- 1.6 not_met C-017

earlier_findings:

- 1.0 fixed 0.0
- 1.1 still_broken 0.1
- 1.2 still_broken 0.2
- 1.3 fixed 0.3
- 1.4 fixed 0.4
- 1.5 fixed 0.5
- 1.6 fixed 0.6
- 1.7 fixed 0.7
- 1.8 fixed 0.8
- 1.9 fixed 0.9
- 1.10 fixed 0.10
- 1.11 fixed 0.11
- 1.12 fixed 0.12
- 1.13 fixed 0.13
- 1.14 still_broken 3.0
- 1.15 still_broken 3.1
- 1.16 fixed 3.2
- 1.17 fixed 3.3
- 1.18 fixed 3.4

findings:

- 1.0 blocks_item C-018 After going back, an old playtest counts again when any new decision or the edited game file is cited with it
- 1.1 blocks_item C-018 The same old play bundle becomes new evidence when it is ingested again
- 1.2 blocks_item C-018 A git clone, a branch switch or a checkpoint restore makes old test files count as new
- 1.3 serious C-018 A criterion that was waived keeps its old playtest and can be completed with it after going back
- 1.4 serious C-018 A test that was run again is refused when its report says the same as before
- 1.5 blocks_item C-011 Listed features are still reported unless the title uses one exact word
- 1.6 serious C-011 Ludic reports its own build stamp, tuning file and import script as content that nobody agreed to
- 1.7 minor C-011 The advice for a frozen list does not work as printed
- 1.8 minor C-011 A second large feature of the same kind in one file is not reported
- 1.9 blocks_item C-017 Saved scorecards are never flagged as out of date
- 1.10 serious C-017 The read-only audit now changes the project records through `ludic scorecard`
- 1.11 blocks_item C-084 An absolute path is still saved in STATE.json when the cited file does not exist yet or is outside the project
- 1.12 minor C-084 run-check saves an absolute path from its command in the committed result
- 1.13 serious C-022 Checkpoint and restore still stop with a raw error when a temporary file disappears
- 1.14 minor C-018 An empty playtest record is accepted and counts as a new playtest
- 1.15 minor C-019 Other commands still answer a forgotten argument with 'undefined'

not_tested:

- 1.0 Unreal scaffold and its ignore rules, real Unity, Godot and Blender projects and the files those programs write: they were not started, as instructed. Engine projects came from `ludic scaffold` or were made by hand.
- 1.1 C-017 with a bundle that a real person played: I used a bundle made by script in the format of the web runtime. Bundles from Unity, Godot and Unreal were not tried.
- 1.2 S08-C2 with a passing style result: I waived it, because the style check is being changed by others. Asset records were left alone for the same reason.
- 1.3 Stage 9 exit criteria, and the assets result for S09-C3.
- 1.4 Projects made by the real Ludic 2.0.0: I imitated format 1.0.0 by editing STATE.json, then used the real `upgrade`.
- 1.5 Evidence rules in projects outside Git, and on other file systems or with clocks that differ between two computers.
- 1.6 Windows and Linux.
- 1.7 User scope for install, upgrade and uninstall, because it writes to the home folder.
- 1.8 C-022 with a separate AI agent that follows the playbook by itself: I made the change, measured it and restored it myself.
- 1.9 The full `npm test`. I ran the scope, state, records, checkpoint, scorecard and build-info tests: 71 of 71 pass.
- 1.10 Options: all 69 command and option pairs that my search found in the documents, playbooks, adapters, handbook and source texts, and the 133 pairs that the code reads, are accepted. I checked only that the option is known, not what each one does.
- 1.11 Speed was measured once on one project (about 7,500 files, 800 MB, 120 content items): scope-check 1.4 s, status 1.1 to 1.7 s, probe 2.8 s, first checkpoint 17 s, second 1.7 s. I saw no slow everyday command.
- 1.12 Cleanup: both Studio servers and the browser tab that I started are closed, and the repository copy has no changes. Scratch projects and logs remain in /private/tmp/claude-501/s/532437867267/scratchpad/review3/scope/work.


## part 2

items:

- 2.0 met C-064
- 2.1 cannot_tell C-105 (Unreal part)
- 2.2 met C-061 (Unreal part)
- 2.3 met C-043 (Unreal part)

earlier_findings:

- 2.0 fixed unreal-1
- 2.1 fixed unreal-2
- 2.2 still_broken unreal-3
- 2.3 fixed unreal-4
- 2.4 fixed unreal-5
- 2.5 fixed unreal-6
- 2.6 fixed unreal-7
- 2.7 documented_limit unreal-8
- 2.8 fixed unreal-9
- 2.9 fixed unreal-10
- 2.10 not_tested unreal-11
- 2.11 fixed unreal-12

findings:

- 2.0 serious C-064 The documented StudioUrl setting silently sends nothing, because Unreal cuts an unquoted address at //
- 2.1 serious C-064 Common game names still give a starter that cannot be built, although scaffold reports success
- 2.2 serious C-061 Studio's only button for a missing tuning file puts the 2D pixel preset into an Unreal project
- 2.3 serious C-064 In Epic's combat and shooter levels of the starters, a death is recorded 3 to 5 seconds late and the retry looks instant
- 2.4 serious C-064 Deaths while the question "Who is playing?" is open count as the tester's play
- 2.5 serious C-064 In any game with the plugin, the keys 1, 2 and 3 change the tuning variant; this is undocumented and cannot be turned off
- 2.6 serious C-064 A main menu level counts as play, and returning to it after a win counts as a voluntary retry
- 2.7 minor C-064 Holding a key and pausing the game are recorded as hesitation, and Ludic then advises to check onboarding
- 2.8 minor C-064 Calling the plugin from C++ as the generated settings say does not compile
- 2.9 minor C-061 tuning-init silently replaces the movement and camera values of a developer's own game
- 2.10 minor C-061 ludic check does not mention a second tuning file in a starter that was not initialised
- 2.11 minor C-064 The engine test still passes with three other broken rules

not_tested:

- 2.0 C-105 for Unreal: tests/engines/unreal.mjs needs Blender, which I was told not to start.
- 2.1 A Studio opened for other computers and the ?token= part of StudioUrl: the permission check refused the command that starts Studio on 0.0.0.0, and I did not look for another way. I only know that an address without quotation marks is cut at //.
- 2.2 The Unreal editor window: opening a project for the first time and choosing Yes to build, turning the plugin on in Edit > Plugins (I wrote the same line into the .uproject), and Play In Editor. All builds ran from the command line and the games with -game or as packages.
- 2.3 Calling the plugin's nodes from a real Blueprint graph.
- 2.4 A real mouse, gamepad, touch or person. All keys were simulated, so every session marked human in my runs was answered by my probe.
- 2.5 Windows and Linux, and Unreal versions other than 5.8.2. unreal-11 was judged by reading only.
- 2.6 A server and client over the network. Only the documented split-screen limit was reproduced.
- 2.7 One unexplained result: the first run of the second Shipping package ended with exit 1 and an empty log. Four later runs of it ended normally and sent events. The handbook's statement on Shipping is right: without the extra lines Studio got nothing, with them it got the session.
- 2.8 Side effects: the packaged games left playtests in ~/Library/Containers/com.YourCompany.LudicThird, .OwnBp and .GruneHohleThird, and Unreal wrote logs and caches under ~/Library. Build and packaging tools wrote a few files in the engine copy. The scratch folder holds 33 GB. The review copy of the repository is unchanged (git status is empty).
