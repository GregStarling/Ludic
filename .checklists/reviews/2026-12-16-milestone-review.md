# Independent review, 2026-12-16: first milestone, Blender path and Unreal

Five reviewers, each working in its own copy. Status of each finding is kept in the checklist, not here.

=== unreal
  C-064: met
  unreal-1 [real_bug] C-064 Changing level counts as a new attempt and reports a false slow retry
  unreal-2 [real_bug] C-064 Deaths where the body stays in the level are never counted
  unreal-3 [real_bug] C-064 A game named like an engine module gets a starter that cannot be built
  unreal-4 [real_bug] C-064 With two players in one process, one playtest file overwrites the other
  unreal-5 [real_bug] C-064 A menu that opens while the question is on screen loses its input mode
  unreal-6 [real_bug] C-064 NaN in the tuning file is accepted, stops the character and makes the playtest file unreadable
  unreal-7 [minor] C-064 Names that differ only in capitals are treated as the same name
  unreal-8 [minor] C-064 In an online game the server keeps remote players at the untuned speed
  unreal-9 [minor] C-064 Studio receives events out of order
  unreal-10 [minor] C-064 The engine test still passes when several bridge rules are broken
  unreal-11 [minor, NOT reproduced] C-064 The engine test cannot start Unreal's .bat files from the usual Windows folder
  unreal-12 [minor] C-064 Very long digit strings in event data make the playtest file unreadable
  unreal-13 [real_bug] outside C-064 NOT part of C-064: package.json in the live repository was overwritten during the review

=== blender
  C-103: not_met
  C-104: not_met
  C-105: not_met
  C-056: met
  C-061: met
  blender-1 [blocks_item] C-103 Textures not wired straight into Principled BSDF are dropped without a word
  blender-2 [real_bug] C-103 A rig left in Rest Position exports clips that do not move, and passes
  blender-3 [real_bug] C-103 Blocked Python drivers give a wrong shape and animation with status 'passed'
  blender-4 [real_bug] C-103 Movement that comes from a constraint to another animated object is missing, and passes
  blender-5 [blocks_item] C-104 Without Blender, the checks that only Blender can do are not listed as not run
  blender-6 [blocks_item] C-104 An FBX whose texture file is missing passes the model check
  blender-7 [blocks_item] C-104 Cut and damaged files can be reported as passed
  blender-8 [real_bug] C-104 check-model on a .blend skips objects shown through collection instances
  blender-9 [real_bug] C-104 An unapplied scale on a parent object is not reported
  blender-10 [real_bug] C-103 Two rigs with the same bone names get each other's clips, and this is not reported
  blender-11 [blocks_item] C-105 The Unity import test does not compare clip count or length, materials, normals, UVs or bone names
  blender-12 [minor] C-105 The check that the Unity test rejects Blender's usual export accepts any problem as proof
  blender-13 [real_bug] C-103 A pose without keyframes is lost in .glb, and so is the pose of a hidden rig in every format
  blender-14 [minor] C-103 Clip length in .glb is wrong when the scene uses a frame rate base other than 1
  blender-15 [minor] C-103 Smaller reporting faults: false unit warning, unclear error, and unlisted objects

=== evidence
  C-017: not_met
  C-043: met
  C-009: met
  evidence-1 [blocks_item] C-017 The game's build number is dropped from web playtest records
  evidence-2 [blocks_item] C-017 Saved simulation reports, scorecards and non-human bundles are never flagged as outdated
  evidence-3 [real_bug] C-017 A criterion that cites an old playtest bundle by file path looks current
  evidence-4 [real_bug] C-017 If Git fails for any reason, outdated evidence silently looks current
  evidence-5 [real_bug] C-017 After Studio restarts, an open web game's play data loses its build and tuning
  evidence-6 [real_bug] C-017 Ludic's own output files make fresh evidence look outdated
  evidence-7 [real_bug] C-017 Changes to game files that Git ignores, or uncommitted changes in a submodule, are not noticed
  evidence-8 [real_bug] C-017 Without Git, a bundle that has no build or tuning data is never reported as unknown
  evidence-9 [real_bug] C-017 A fresh simulation of another variant is reported as outdated, with a false reason
  evidence-10 [minor] C-017 Manual playtest records are always listed as possibly outdated
  evidence-11 [minor] C-017 A tuning file added after the evidence is not noticed
  evidence-12 [minor] C-017 Small changes to large tuning values are not noticed
  evidence-13 [minor] C-043 Play from an unconfirmed second game can join a confirmed human session in Studio
  evidence-14 [minor] C-017 The web option that loads the build stamp is not documented
  evidence-15 [minor] C-009 All production criteria can be waived with a one-letter reason, with no override recorded

=== studio
  C-085: not_met
  C-083: not_met
  C-084: not_met
  studio-1 [real_bug] C-085 Opening a downloaded project in Studio can run programs from its .git/config
  studio-2 [blocks_item] C-085 Files with obvious private names are still served to the game
  studio-3 [blocks_item] C-083 A playbook cites src/unreal.mjs, which the stated rule does not resolve
  studio-4 [blocks_item] C-084 Nested .gitignore matches leave a teammate's .ludic incomplete without a warning
  studio-5 [real_bug] C-084 Uninstall deletes, and install overwrites, a user's own skill named ludic
  studio-6 [real_bug] C-084 Uninstalling Cursor or Copilot also removes the Antigravity install
  studio-7 [real_bug] C-085 A game can crash Studio by sending play data with large session names
  studio-8 [real_bug] C-085 A game can lock the user out of Studio with cookies
  studio-9 [real_bug] C-084 FBX files from export-model contain the maker's absolute path
  studio-10 [real_bug] C-085 Studio sliders do not change a newly scaffolded game
  studio-11 [minor] C-085 Links to files outside the project are still followed in two places
  studio-12 [minor] C-085 Studio passes the private token to the game if it is in a /game/ link
  studio-13 [minor] C-084 Install and uninstall can change or delete the user's text in CLAUDE.md and AGENTS.md
  studio-14 [minor] C-084 Uninstall without --target does nothing and does not say so
  studio-15 [minor] C-083 The installed runtime README links to files that are not installed

=== records
  C-020: met
  C-022: not_met
  C-036: met
  C-037: met
  C-038: met
  C-086: not_met
  records-1 [blocks_item] C-022 Checkpoints miss a quick same-size edit, so a restore can change nothing and still report success
  records-2 [blocks_item] C-022 Restoring a checkpoint permanently destroys local edits in files marked skip-worktree or assume-unchanged
  records-3 [real_bug] C-022 A merge conflict elsewhere in the repository blocks both saving and restoring
  records-4 [real_bug] C-022 A nested repository can block every checkpoint and restore, with unclear errors
  records-5 [real_bug] C-022 If a change deletes .gitignore, the restore removes previously ignored files such as node_modules and .env
  records-6 [minor] C-022 Restored files can differ in line endings and permissions
  records-7 [minor] C-022 Parallel checkpoints with the same label and content can fail
  records-8 [blocks_item] C-086 scope-check reads newer project formats instead of refusing them
  records-9 [real_bug] C-036 The MCP server stops answering while Git reads large untracked files before each simulation
  records-10 [minor] C-036 A run with zero or invalid run counts reports passed: true
  records-11 [minor] C-036 A program that a game starts in its own process group keeps running after the sim
  records-12 [minor] C-037 never_read does not list coyoteTimeMs when the rules stop using it
  records-13 [minor] C-020 ludic render can overwrite the generated pages with an older version, and check does not notice


# Reviewer: unreal

## unreal-1 [real_bug] C-064 Changing level counts as a new attempt and reports a false slow retry
FILE runtime/unreal/LudicBridge/Source/LudicBridge/Private/LudicBridgeSubsystem.cpp:149-156 and :416
REPRO In a third-person starter with my probe plugin (review-unreal/RevProbe, mode 'levels'): lose the character once, respawn, play on, call OpenLevel twice without failing, then report one win. Then run analyzePlaytestBundle on the saved file. Log: review-unreal/run-levels.log.
SAW Events: attempt_fail at 4470, retry_start(1002) and attempt_start at 5473, then retry_start(5235) and attempt_start at 9706, then retry_start(10213) and attempt_start at 14683. One fail and one win became 4 attempts. Median retry time is 5235 ms, voluntary replay is 100%, completion is 25%, and Ludic warns of 'high retry friction'. All of that came from walking through two level changes. The delay is measured from a fail that the player had already retried. By the same rule (line 144), a game that restarts the level on death records no failure at all.
SUGGEST While an attempt is active, carry it over a level change instead of starting a new one. Clear LastEndSeconds once a retry has been reported. Say in the docs that a game which reloads the level on death must report attempt_fail itself.

## unreal-2 [real_bug] C-064 Deaths where the body stays in the level are never counted
FILE runtime/unreal/LudicBridge/Source/LudicBridge/Private/LudicBridgeSubsystem.cpp:144-156
REPRO Probe mode 'ragdoll' in a starter with bTrackAttempts on. Three times: UnPossess the character, call RestartPlayer one second later, and remove the old body one second after that. Log: review-unreal/run-ragdoll.log.
SAW Three deaths and three new characters gave total_attempts 1 and total_fails 0. The player's new character replaces AppliedPawn before the old body is destroyed, so the 'same attempt goes on' rule for getting into a car applies. The text written into DefaultGame.ini says 'Each new character is an attempt, and losing it is a failed one', and the handbook says the same of the starters. Leaving the body behind for a while is a common way to show death in shooters.
SUGGEST Tell 'moved to another existing pawn' from 'got a newly spawned character after having none'. At least say in the ini text and handbook that a death which leaves the body must be reported with TrackEvent("attempt_fail").

## unreal-3 [real_bug] C-064 A game named like an engine module gets a starter that cannot be built
FILE src/scaffold.mjs:543-545
REPRO node bin/ludic.mjs scaffold --template unreal-first-person --name Chaos --dir <new>, then Build.sh ChaosEditor Mac Development -project=<new>/Chaos.uproject. Same for --name Water, Cascade and 'Enhanced Input'.
SAW scaffold reports success for all four, and all four builds exit 6. Chaos: 'Module AnimGraphRuntime (Engine) should not reference module Chaos (Project)'. Water, Cascade and EnhancedInput: 'Plugin X does not contain the X module, but lists it in ...uplugin'. The check only looks at folders directly under Engine/Source/Runtime, Developer, Editor and Programs. It misses nested modules and all plugin modules: 1925 of the 2351 module names in this engine. Not every missed name breaks: Avalanche and Stomp built.
SUGGEST Collect the names of all *.Build.cs files under Engine/Source and Engine/Plugins and compare without regard to capitals, or always add a suffix to the module name.

## unreal-4 [real_bug] C-064 With two players in one process, one playtest file overwrites the other
FILE runtime/unreal/LudicBridge/Source/LudicBridge/Private/LudicBridgeSubsystem.cpp:64 and :483
REPRO Probe mode 'twin': create two UGameInstance objects in one process with InitializeStandalone, track one event in each, and shut both down. This stands in for Play In Editor with two players. Log: review-unreal/run-twin.log.
SAW Both instances logged 'Saved this playtest in .../ludic-playtest-1797476407.json'. Only one file exists and it holds player 'two'; player 'one' is lost. Session ids and file names only contain whole seconds. From the same cause, two instances that start in the same second would share one session id, so Studio would merge them. Two separate game processes started together did not collide in three rounds, because they started a second apart.
SUGGEST Add a few random characters (FGuid) to SessionId and use the session id in the file name.

## unreal-5 [real_bug] C-064 A menu that opens while the question is on screen loses its input mode
FILE runtime/unreal/LudicBridge/Source/LudicBridge/Private/LudicBridgeSubsystem.cpp:334-343 and :363-373
REPRO Probe mode 'menu', in a window: while the question is open the game calls SetInputMode(FInputModeUIOnly()) and sets bShowMouseCursor, as a main menu does. Then type a name and press Enter. Log: review-unreal/run-menu.log.
SAW After the answer: ignoreInput=0 and capture=2, which is the game-only mode saved when the question first opened. The menu had asked for interface-only input. bIsOurs cannot tell the game's own interface-only mode from the bridge's, so the newer wish is dropped and the game gets keys and mouse behind its menu. I did not click real menu buttons in this state.
SUGGEST Wait to show the question until the game's first menu had its chance, or document that a game with a start menu should set bAskTester=False and call AskTester() itself at a suitable moment.

## unreal-6 [real_bug] C-064 NaN in the tuning file is accepted, stops the character and makes the playtest file unreadable
FILE runtime/unreal/LudicBridge/Source/LudicBridge/Private/LudicTuning.cpp:9-15
REPRO Set "default": NaN for moveSpeed in Content/Ludic/ludic.tuning.json, run the game (review-unreal/run-nan.log), then JSON.parse the saved playtest. Separately, feed corpus files 13, 14 and 52 to FLudicTuning::Parse (review-unreal/parse.log).
SAW Unreal's JSON reader accepts NaN, and every range check is false for NaN. MaxWalkSpeed became nan and the character did not walk normally. The saved playtest contains "moveSpeed":nan, so JSON.parse fails and the whole session is lost. validateTuningConfig rejects the file, and by reading so does Unity's bridge. 1e999 is also accepted, as infinity; I showed that only in the parser.
SUGGEST Add FMath::IsFinite(Out) to ReadNumber.

## unreal-7 [minor] C-064 Names that differ only in capitals are treated as the same name
FILE runtime/unreal/LudicBridge/Source/LudicBridge/Private/LudicTuning.cpp:74-90, LudicBridgeSubsystem.cpp:184
REPRO Corpus files 18, 19, 20, 22 and 23 through FLudicTuning::Parse and validateTuningConfig: node review-unreal/cmp.mjs parse.log.
SAW A file with a variant named 'Default' is valid for Ludic, but Unreal ignores the whole file. Params 'speed' and 'Speed' become one param with the second default. Variants 'A' and 'a' become one. active_variant 'a' and an override for 'S' are accepted although Ludic rejects them. From reading the code, not run: line 184 compares the file text without regard to capitals too, so an edit that only changes capitals is not reloaded.
SUGGEST Compare with ESearchCase::CaseSensitive, and have validateTuningConfig reject names that differ only in capitals.

## unreal-8 [minor] C-064 In an online game the server keeps remote players at the untuned speed
FILE runtime/unreal/LudicBridge/Source/LudicBridge/Private/LudicBridgeSubsystem.cpp:115-116 and :165
REPRO Active variant B (moveSpeed 620). Start a listen server ('Lvl_ThirdPerson?listen' -port=17911) and a client (127.0.0.1:17911), and print MaxWalkSpeed of every player character on both. Logs: review-unreal/run-srv.log and run-cli.log.
SAW The client's own game uses 620 for its character. The server uses 500 for that same character, because the bridge only follows the first local player. The server decides movement, so the two disagree. By reading, a second split-screen player is not tuned either. I did not measure the effect on movement. The handbook's list of limits does not mention this.
SUGGEST On the server, apply tuning to every player character, or list 'single player only' as a limit in the handbook.

## unreal-9 [minor] C-064 Studio receives events out of order
FILE runtime/unreal/LudicBridge/Source/LudicBridge/Private/LudicBridgeSubsystem.cpp:454-472
REPRO node review-unreal/burst.mjs sends 40 numbered events, one per frame, to the real Studio server and prints the order in GET /api/telemetry. Separately, swap a same-millisecond retry_start and attempt_start in a bundle and compare analyzePlaytestBundle.
SAW All 43 events arrived, in the order 0 1 6 2 8 7 3 10 11 12 9 4 ... The analysis sorts by t_ms, so most numbers stay right. Events with the same time keep their arrival order: with retry_start and attempt_start swapped, the retry is counted twice and the median retry time changed from 2500 to 4000 ms. That swap was made by hand in a small example, not seen in a real respawn. The engine test only compares the number of events, so it cannot notice.
SUGGEST Send one request at a time from a queue, or add a sequence number that Studio sorts by. Compare the order in the engine test.

## unreal-10 [minor] C-064 The engine test still passes when several bridge rules are broken
FILE tests/engines/unreal-game.mjs:118-190
REPRO In a copy of the plugin (review-unreal/mutate.py): remove the range and step checks from Parse; replace the hesitation rule so it fires once in frame 1; remove the limits from SetParam; drop all values when the file is invalid; remove the level-change rule; make 'Not now' count as a person. Rebuild and run the third-person play phase. I confirmed the changes were in the built library.
SAW All 6 play checks still say ok, although the playtest holds a false hesitation after 33 ms. The prompt sequence, run from the editor build with the same plugin and compared by eye, also looked right; I did not package the broken version. Control: removing only the moveSpeed line makes the test fail in two checks, so it does catch broken values. Nothing tests a bad tuning file, 'Not now', hesitation, SetParam or a level change.
SUGGEST Add a step that writes an invalid file and expects the old values to stay, a 'Not now' run that expects 'unverified', one idle wait, and one level change.

## unreal-11 [minor] C-064 The engine test cannot start Unreal's .bat files from the usual Windows folder
FILE tests/engines/unreal-game.mjs:29
REPRO By reading: spawn(program, args, { shell: true }) for .bat files does not quote the path, and the default engine folder is C:\Program Files\Epic Games. A stand-in on this Mac with the same call and a folder named 'Program Files' fails.
SAW Stand-in result: '/bin/sh: .../Program: No such file or directory', exit 127. Not run on Windows. It only affects the test, not the scaffold or the plugin.
SUGGEST Run cmd.exe /d /s /c with a quoted command line, and quote arguments that contain spaces.

## unreal-12 [minor] C-064 Very long digit strings in event data make the playtest file unreadable
FILE runtime/unreal/LudicBridge/Source/LudicBridge/Private/LudicBridgeSubsystem.cpp:49-54
REPRO Probe mode 'odd': TrackEvent("pickup", {id: 400 times '9'}), then JSON.parse the saved file. Log: review-unreal/run-odd.log.
SAW The file contains "id":inf, so JSON.parse fails and the whole session is lost. Unlikely in practice.
SUGGEST Write the value as text when Atod does not give a finite number.

## unreal-13 [real_bug] outside C-064 NOT part of C-064: package.json in the live repository was overwritten during the review
FILE package.json
REPRO cat package.json; git diff --stat -- package.json
SAW The file now holds only {"type":"module"} (18 bytes, changed 2026-12-16 20:54:43). Scripts, bin, name, version and license are gone, so the documented 'npm test', 'npm run test:unreal' and 'npm run verify-handbook' have no script to run. I do not know what did it. At that time my commands worked only in review-unreal/probe, and I found no Ludic source file that writes a package.json. The one match is tests/scaffold.test.mjs:91, which writes exactly this text into its own folder. I left the file alone because the repository is read-only for me.
SUGGEST Restore it from /private/tmp/claude-501/s/532437867267/scratchpad/review-unreal/repo/package.json, my copy from 20:41, which still has the uncommitted test:unity and test:unreal scripts. 'git checkout' would lose those two lines.

NOT CHECKED
- Opening a starter in the Unreal editor window, choosing Yes to build the missing modules, and turning the plugin on in Edit > Plugins. I built from the command line and ran the games with -game. In the Blueprint-only project the plugin was already enabled in the .uproject.
- Real Play In Editor with two players. Two game instances in one process stood in for it.
- Windows and Linux: nothing was run there. Windows paths were judged by reading only.
- Unreal versions other than 5.8.2. The docs say 'Unreal Engine 5', but only 5.8 is installed here.
- The first-person starter as a packaged game, Shipping builds, and packaging a Blueprint-only project with the plugin.
- A gamepad, touch, a real mouse and real key repeat. All keys were simulated. With W held for 5 seconds the bridge logs hesitation while the character walks. Unity and Godot also count only new key presses (by reading), so I did not list it as an Unreal finding.
- A broken GetParam: I stopped that run before it gave a result, so I make no claim about it.
- Clicking real menu buttons after the input mode was lost, and the visible effect of the 500 against 620 speed difference between server and client.
- Godot code: Godot is not installed. I only read the parts of LudicBridge.gd about input and retry times.
- I did not run unreal-game.mjs as one command. The same checks ran in phases because of the 10-minute limit per command.
- Side effects to know about: Unreal writes logs and caches under ~/Library. I also started 'npm test --silent' once in the live repository, after package.json had been overwritten. It printed nothing, npm may have written a log under ~/.npm, and the hash of runtime/unreal, src and tests/engines was the same afterwards.


# Reviewer: blender

## blender-1 [blocks_item] C-103 Textures not wired straight into Principled BSDF are dropped without a word
FILE runtime/blender/ludic_export.py
REPRO In Blender, make a mesh with a packed image linked Image Texture > Separate Color > Roughness and Metallic (the usual packed ORM setup), plus a second image linked straight to Base Color. Run: ludic export-model z_tex_orm.blend --target unity --out out. Repeat with an image through Mix (Multiply), Hue/Saturation, an Emission shader or a Diffuse BSDF, and with a UDIM image.
SAW status 'passed', findings []. For the ORM case only T_Color.png is written; T_ORM.png is missing from the .fbm folder and the FBX. For Mix, Hue, Emission, Diffuse and UDIM no .fbm folder is written at all, so the model arrives with no texture. With --target web, a Diffuse BSDF texture is also lost with status 'passed'. The handbook says textures saved inside the file are written out too.
SUGGEST Compare the images used by visible materials with the textures in the exported file, and report each one that is missing, as lostClips already does for animations.

## blender-2 [real_bug] C-103 A rig left in Rest Position exports clips that do not move, and passes
FILE runtime/blender/ludic_export.py
REPRO Make a rigged mesh with a keyed 'Walk' action, set armature.pose_position = 'REST', save, and run ludic export-model for unity, unreal, web or godot. Import the result and compare the mesh at the first and middle frame.
SAW All four targets say 'passed', and the file contains Walk with its full 1 s. For unity, unreal and web I measured the movement: 0.0 m. The same action moves the mesh 0.35 m in Blender once the rig is set to Pose Position. Blender's viewport is also still in this state, but nothing tells the user that the clip is frozen.
SUGGEST Set pose_position to 'POSE' before exporting, since the file is never saved, or add a finding.

## blender-3 [real_bug] C-103 Blocked Python drivers give a wrong shape and animation with status 'passed'
FILE src/blender.mjs
REPRO Put a scripted driver on a bone rotation with the expression bpy.context.scene.frame_current*0.05, add a 'Walk' action on another bone, save, and run ludic export-model --target unity (also web). Compare frame 13 with Blender opened with scripts allowed.
SAW The tip of the mesh is at (0.226, -0.276, 0.955) in both exports, but at (0.096, -0.608, 0.773) in Blender with scripts allowed: about 0.4 m off. Status 'passed', findings []. Ludic starts Blender with --disable-autoexec, and Blender then sets bpy.app.autoexec_fail = True with the driver's text, which Ludic never reads. Simple driver expressions still work.
SUGGEST After evaluating the scene, add a finding or refuse when bpy.app.autoexec_fail is set, quoting bpy.app.autoexec_fail_message.

## blender-4 [real_bug] C-103 Movement that comes from a constraint to another animated object is missing, and passes
FILE runtime/blender/ludic_export.py
REPRO Make an empty 'Orbit' with a rotation action 'Spin', and a mesh 'Moon' with a Child Of constraint to it. Run ludic export-model for unity, unreal and web.
SAW In Blender, Moon moves from (2, 0, 0) to (-1.98, 0.28, 0). In the files the clip Spin animates only Orbit: the .glb has the single channel Orbit.rotation, and in the FBX Moon has no action. So the visible mesh stands still. Status 'passed', findings [] for all three targets.
SUGGEST Sample the visible mesh points per action in Blender, as shown_points already does for Unreal, and report objects that move in Blender but have no animation in the file.

## blender-5 [blocks_item] C-104 Without Blender, the checks that only Blender can do are not listed as not run
FILE src/models.mjs
REPRO Unset LUDIC_BLENDER, keep Blender off PATH, and run: ludic check-model tests/fixtures/models/body.fbx, then the same for ship.glb.
SAW For body.fbx, not_checked lists only the three missing limits (triangles, size, texture). For ship.glb it adds only the note about faces with more than four corners. Skipped modifiers and flipped normals on open models are never named as Blender-only checks in either report. check-model on a .blend without Blender prints only an error. The Verify line asks to confirm that the Blender-only checks are listed as not run.
SUGGEST Always add the Blender-only checks to not_checked for .fbx and .glb, with the reason and 'check the .blend'.

## blender-6 [blocks_item] C-104 An FBX whose texture file is missing passes the model check
FILE src/models.mjs
REPRO Export an FBX from Blender that uses willgo.png beside it, delete willgo.png, then run: ludic check-model texlater.fbx
SAW status 'passed', findings [], and not_checked says nothing about the texture. The facts show the texture with no width or height. Only with --max-texture does it become 'unchecked'. An FBX with the placeholder path T_U.<UDIM>.png passes the same way.
SUGGEST In checkModel, add a missing-texture finding, or an unchecked entry, for every texture that has no data, whether or not a limit is given.

## blender-7 [blocks_item] C-104 Cut and damaged files can be reported as passed
FILE src/model-fbx.mjs
REPRO (a) Remove the last 1 to 176 bytes of tests/fixtures/models/body.fbx and run check-model. (b) Fill everything after the JSON part of ship.glb with zeros and run check-model.
SAW (a) status 'passed' for cuts of 1, 50, 120, 160, 170 and 176 bytes; only the FBX footer is missing, and a cut of 200 gives 'unchecked'. (b) status 'passed' with 104 triangles, although every triangle has shrunk to a single point. The Accept line says damaged files are never reported as passed.
SUGGEST Require the FBX footer after the last block. Report a mesh whose triangles all have no area as damaged or unchecked.

## blender-8 [real_bug] C-104 check-model on a .blend skips objects shown through collection instances
FILE runtime/blender/ludic_export.py
REPRO Put a mesh with an eight-sided face, no UV map, scale 2 and a modifier hidden in the viewport into a collection that is not linked to the scene, and show it with a collection instance. Run: ludic check-model z_instance_ngon.blend. Repeat with a mesh that has two flipped faces.
SAW status 'passed', findings [] for both files. not_checked lists only the triangle and size limits. inspect() looks for faults only in view_layer.objects and skips the UV check when is_instance is true. An export still catches scale, UVs and flipped faces from the file, but with --target web the n-gon and the hidden modifier are never reported.
SUGGEST Run the per-object checks on every original object found in graph.object_instances.

## blender-9 [real_bug] C-104 An unapplied scale on a parent object is not reported
FILE src/models.mjs
REPRO Parent a mesh at scale 1 to an empty at scale 3. Run check-model on the .blend, and on its unity and web exports.
SAW 'passed' with no findings in all three cases, although the mesh is shown at three times its own size and the parent reaches the engine with scale 3. Only the mesh's own scale is read. Imported kits often have a scaled parent like this.
SUGGEST Also check the scale of parents, or the scale in the world matrix.

## blender-10 [real_bug] C-103 Two rigs with the same bone names get each other's clips, and this is not reported
FILE src/blender.mjs
REPRO Make one .blend with Hero_Rig and Orc_Rig that use the same bone names, with actions Hero_Walk, Hero_Idle, Orc_Walk and Orc_Idle. Run ludic export-model for unity, unreal and web.
SAW The file has 4 actions. The unity and unreal FBX files have 8 clips, including Hero_Rig|Orc_Walk and Orc_Rig|Hero_Walk, with status 'passed' and no finding. With web, both Walk clips are lost. That is reported, but the message says Blender exports only actions that fit a visible object, which these do. The same misleading message appears for a plain door object with two actions exported to web.
SUGGEST Report clips that were added to another rig. For .glb, tell the user how to keep the extra actions, for example one rig per file.

## blender-11 [blocks_item] C-105 The Unity import test does not compare clip count or length, materials, normals, UVs or bone names
FILE tests/engines/unity/LudicEngineTest.cs
REPRO Take problemsWith out of tests/engines/unity.mjs, feed it a perfect SK_Body built from make_models.py's truth.json, then add two extra clips. For the rest, read the Model and Part classes in LudicEngineTest.cs.
SAW Two extra clips give no problems. Normals, UVs, material names, bone names and positions, and clip lengths are never written by the Unity side, so wrong values there cannot be noticed. The Unreal test does compare normals, UVs, bones, and the number and length of clips. The Accept text asks for clips and materials to be compared with Blender's numbers.
SUGGEST Record these in LudicEngineTest.cs and compare them as the Unreal test does.

## blender-12 [minor] C-105 The check that the Unity test rejects Blender's usual export accepts any problem as proof
FILE tests/engines/unity.mjs
REPRO Feed problemsWith a perfect SM_Ship in which only the fin's packed picture is missing.
SAW One problem is returned, and one is enough for 'the test notices Blender's usual export settings' to pass. A usual export may lose that packed picture anyway, so the saved result does not show that scale 100 and rotation were the reason. The saved JSON keeps no numbers to settle it. Fed directly, scale 100 and a 270 degree turn are noticed. The Unreal test accepts any problem in the same way.
SUGGEST Require the scale or rotation problem by name, and save the measured numbers.

## blender-13 [real_bug] C-103 A pose without keyframes is lost in .glb, and so is the pose of a hidden rig in every format
FILE runtime/blender/ludic_export.py
REPRO (a) Pose a rigged mesh without keyframes and run export-model --target web. (b) Do the same with the rig hidden, for any target.
SAW (a) Blender shows the model 0.694 m tall, but the .glb holds it 1.2 m tall in its rest pose. Status 'passed'. (b) For unity, unreal and web the mesh arrives in its rest pose, with points up to 0.49 m away from Blender's, and without its skeleton. Status 'passed'; the only hint is hidden_not_exported: ['Rig'].
SUGGEST Compare the size Blender reports with the size of the exported file. Both numbers already exist. Add a finding when a visible skinned mesh uses a hidden rig.

## blender-14 [minor] C-103 Clip length in .glb is wrong when the scene uses a frame rate base other than 1
FILE src/blender.mjs
REPRO Set fps = 25 and fps_base = 2, key an action from frame 0 to 25, then run export-model for web and unity.
SAW The clip lasts 2 s in Blender and in the FBX, but 0.5 s in the .glb. Status 'passed'. With 24 fps and base 1.001 the error is only 0.2 percent. The fault is in Blender's glTF exporter, but Ludic already reads both lengths and does not compare them.
SUGGEST Compare clip lengths with Blender's and report a difference.

## blender-15 [minor] C-103 Smaller reporting faults: false unit warning, unclear error, and unlisted objects
FILE runtime/blender/ludic_export.py
REPRO (a) Unit system None with scale_length 0.01, --target web. (b) A rig linked from another .blend, --target unreal. (c) An object in a collection excluded from the view layer, --target unity.
SAW (a) status 'failed', saying the model arrives 100 times too large, although Blender ignores the unit scale in this mode and the file matches Blender exactly. (b) The export is refused with 'bpy_struct: attribute "name" from "Object" is read-only', which does not tell the user what to do. (c) The excluded object is not exported and not named in hidden_not_exported.
SUGGEST Use the same unit rule as inspect(). Explain that linked rigs must be made local. List excluded objects too.

NOT CHECKED
- Unity and Unreal were not started, as instructed. C-056 and C-105 are judged from the code, the tests and the saved results. The C# was not compiled, because no C# compiler was available outside Unity.
- Godot is not installed. Its export was run only as a .glb from Blender, and LudicBridge.gd was judged by reading. No Godot import test exists.
- Node 18 is not installed here, so the Node 18 half of the C-104 Verify line was not run. Node 22, 24 and 26 were.
- The export findings were shown by opening the files again in Blender and with Ludic's own readers, not inside a game engine.
- I did not test whether Unity or Unreal accepts an FBX without its footer.
- Only Blender 5.2.1 on macOS was used. Older Blender versions, Windows and Linux were not tested.
- Very large files, the 10 minute time limit and several exports at the same time were not tested.
- Other work changed the repository during the review: handbook/methods/ludic-workbench.md, runtime/README.md, package.json and tests/unreal-project.test.mjs. I tested a copy made at the start. No file in my area differed from that copy at the end.
- Two things of mine landed outside the review folder: the temporary folders of my first test run, which used the system temp folder, and a small file /tmp/null, which I made by mistake and removed.


# Reviewer: evidence

## evidence-1 [blocks_item] C-017 The game's build number is dropped from web playtest records
FILE src/build-info.mjs
REPRO t5.mjs, 'appver': scaffold web-canvas, add package.json with version 1.2.3, commit, play it in Chrome through Studio, confirm a name, export the bundle and ingest it. cleanPlayedBuild keeps only commit, uncommitted_changes, source_tree and stamped_at from the stamp. The scaffolded game.js never passes appVersion.
SAW The bundle had build.app_version null and build.stamp.app_version '1.2.3'. The saved record's played.builds[0].app_version is null. `ludic sim` on the same project recorded 1.2.3.
SUGGEST When build.app_version is empty, use stamp.app_version in cleanPlayedBuild or describePlayedBuilds.

## evidence-2 [blocks_item] C-017 Saved simulation reports, scorecards and non-human bundles are never flagged as outdated
FILE src/build-info.mjs
REPRO t1.mjs 'uncited' and t6.mjs: save `ludic sim --out ludic/sim.json` and a `ludic scorecard` result in ludic/, ingest one bot and one unverified bundle, then change hitstopMs (t6) or the code (t1) and run `ludic status --json`.
SAW older_evidence was [] and status printed no warning. findOlderEvidence looks only at completed criteria and state.playtests. No command writes to state.scorecards, and bot or unverified bundles get no record. A simulation report or scorecard is flagged only once a completed criterion cites it.
SUGGEST Also check the build saved in ludic/playtests/*.json and in saved simulation and scorecard reports, or keep a record of each when it is made.

## evidence-3 [real_bug] C-017 A criterion that cites an old playtest bundle by file path looks current
FILE src/build-info.mjs
REPRO t5.mjs 'cite': ingest a confirmed bundle, change hitstopMs and rules.mjs, then complete S04-C4 with --ref ludic/playtests/PT-BUNDLE-....json and S04-C1 with --ref PT-001. t1.mjs 'uncited' does the same with a bot bundle.
SAW S04-C1 was flagged, but S04-C4 was not, although both cite the same playtest. With a bot bundle nothing at all was flagged. buildInReport looks for a top-level 'build', which archived bundles ({bundle, analysis}) do not have, so the criterion is judged by the build on the day it was completed.
SUGGEST For archived bundles, read the builds and tuning from bundle.sessions with describePlayedBuilds.

## evidence-4 [real_bug] C-017 If Git fails for any reason, outdated evidence silently looks current
FILE src/build-info.mjs
REPRO t7.mjs: ingest a bundle and edit rules.mjs, which is flagged correctly. Then do one of these: run `git init` in an empty vendor/ folder, add a file that cannot be read, or move .git away. Run `ludic status` again.
SAW In all three cases the flag disappeared (older_evidence []), with exit code 0 and no message. source_tree was null because the Git error is caught and dropped. For the nested folder Git says: 'vendor/' does not have a commit checked out, fatal: adding files failed. fileChanges returns nothing when the current source_tree is null.
SUGGEST When evidence has a source_tree but the current one cannot be worked out, report 'could not compare the game files' with Git's reason.

## evidence-5 [real_bug] C-017 After Studio restarts, an open web game's play data loses its build and tuning
FILE runtime/web/ludic-runtime.js
REPRO t3.mjs: play the web toy in Chrome through Studio and confirm a name. Stop Studio, play on, start Studio on the same ports, wait 31 seconds, play on, then ingest the live bundle from GET /api/telemetry.
SAW The new live session had source 'human', build null and tuning []. The page's own exportBundle() still had both. The saved record has null commit, source_tree and app_version. A later tuning change was not named; status said only 'its game version was not recorded'. sendToStudio deletes the unsent build and tuning even when nothing was sent. Studio's 'holding as much live play data as it can' message tells people to restart it. By reading only: Unity also marks the build as sent without checking the answer.
SUGGEST Clear the unsent build and tuning only after a successful answer, and send them again when Studio does not know the session.

## evidence-6 [real_bug] C-017 Ludic's own output files make fresh evidence look outdated
FILE src/build-info.mjs
REPRO (a) t1.mjs 'simout': `ludic sim sim.mjs --runs 2 --out cur.json` in the project folder, as skills/ludic/references/ludic-workbench.md suggests, then cite cur.json. (b) t5.mjs 'chkout': run-check with a command that writes results.xml. (c) t5.mjs: save the exported playtest file in the project. (d) t2.mjs 'inst': `ludic install --target cursor`.
SAW Each one caused 'game files have changed since', though no game file had changed. In (a) the new report, an earlier criterion and PT-001 were all flagged at once. In (b) the check was already outdated when it was first cited.
SUGGEST Leave Ludic's reports, exported bundles and installed skill files out of the file comparison, or write reports into ludic/ by default and say so in the documents.

## evidence-7 [real_bug] C-017 Changes to game files that Git ignores, or uncommitted changes in a submodule, are not noticed
FILE src/build-info.mjs
REPRO t2.mjs 'ignored': put assets/ in .gitignore, ingest a bundle, then change assets/level1.json. t2.mjs 'submod': ingest a bundle, then edit a file inside a submodule without committing.
SAW older_evidence was [] in both cases. For the ignored file, uncommitted_changes was also false. For the submodule it was true, but the source_tree stayed the same. The handbook says only that the comparison 'needs Git'.
SUGGEST Add a hash of changed submodule contents. Document that ignored files are not compared, or warn when large ignored folders exist.

## evidence-8 [real_bug] C-017 Without Git, a bundle that has no build or tuning data is never reported as unknown
FILE src/build-info.mjs
REPRO t2.mjs 'nogit': in a project without Git, ingest a confirmed bundle that has no build and no tuning, then change hitstopMs and rules.mjs and run status.
SAW older_evidence was [], although the record holds no version information at all. A web game that passes its tuning straight to createLudicRuntime({tuning}) exports such a bundle: t4.mjs 'inline' gave tuning [] and stamp null.
SUGGEST Report 'the tuning it was played with was not recorded' when played.tuning is empty, and record the first tuning values when the runtime starts.

## evidence-9 [real_bug] C-017 A fresh simulation of another variant is reported as outdated, with a false reason
FILE src/build-info.mjs
REPRO t1.mjs 'simvar': with active variant A, run `ludic sim sim.mjs --variant B --out ludic/simB.json`, cite it for S04-C1 and run status. Nothing else changes.
SAW 'S04-C1: ludic/simB.json: the active variant was B and is now A'. The active variant was A the whole time. The skill text tells people to try other values with --variant B.
SUGGEST Save the project's active variant apart from the simulated one, and compare only the values of the simulated variant.

## evidence-10 [minor] C-017 Manual playtest records are always listed as possibly outdated
FILE src/state.mjs
REPRO t1.mjs 'manual': `ludic playtest --observer Greg --findings ok`, then `ludic status --json` with nothing changed.
SAW 'PT-001: its game version was not recorded' from the first moment. The record holds no build, and there is no option to add one, although the playtest guide recommends this command for human-only criteria.
SUGGEST Save describeBuild with a manual playtest, or let the person name the build.

## evidence-11 [minor] C-017 A tuning file added after the evidence is not noticed
FILE src/build-info.mjs
REPRO t7.mjs 'notune2': complete S04-C1 while the project has no tuning file, then add ludic/ludic.tuning.json with hitstopMs 90 and run status.
SAW older_evidence was []. tuningChanges returns nothing when no tuning was recorded, and the tuning file is left out of the file comparison.
SUGGEST Report that a tuning file was added when the evidence has none and the project now does.

## evidence-12 [minor] C-017 Small changes to large tuning values are not noticed
FILE src/build-info.mjs
REPRO t2.mjs 'round': add a valid parameter with default 1000000, ingest a bundle, then change it to 1000004.
SAW older_evidence was [], because values are compared to six significant digits.
SUGGEST Compare with Math.fround on both sides, without cutting to six digits.

## evidence-13 [minor] C-043 Play from an unconfirmed second game can join a confirmed human session in Studio
FILE src/studio.mjs
REPRO t4.mjs 'merge': POST to /api/telemetry with session_id SES-UNITY-1767225600 and a confirmed human, then POST an event with the same ID, source 'unverified' and no confirmation. Unity and Godot (and Unreal) build this ID from the start time in whole seconds, so two copies started in the same second share it. I sent the requests by script and did not run the engines.
SAW Studio returned one session with source 'human' holding both events. A later 'bot' message for the same ID starts a separate session, and the earlier events stay human.
SUGGEST Add a random part to the session IDs in Unity, Godot and Unreal, as the web bridge does.

## evidence-14 [minor] C-017 The web option that loads the build stamp is not documented
FILE runtime/README.md
REPRO Search docs, README.md, skills, adapters, runtime/README.md and the workbench handbook page for buildUrl. Then read loadTuningFromUrl in runtime/web/ludic-runtime.js.
SAW buildUrl appears only in the code and the scaffold. The README tells people to run `ludic build-stamp`, but an existing web game that follows it never loads the stamp, because that needs both buildUrl and loadTuningFromUrl.
SUGGEST Document buildUrl and appVersion in the web row of runtime/README.md, or look for ludic.build.json beside the tuning file by default.

## evidence-15 [minor] C-009 All production criteria can be waived with a one-letter reason, with no override recorded
FILE src/state.mjs
REPRO t4.mjs 'waive': `ludic criterion --stage 8 --id S08-C1..C4 --status waived --summary x`, then `ludic advance`.
SAW All four were accepted, advance moved to Stage 9 and overrides stayed at 0. The exclusion is saved with approved_by 'user' even when no observer is named. The Accept text covers only completing a criterion, so this does not break the item.
SUGGEST Ask who approved the waiver, and show waived production criteria in status.

NOT CHECKED
- Godot was judged by reading only, because it is not installed: the prompt, the headless bot marking, the build data and the export were never run.
- Unity was judged by reading only, because the task said not to start it. Its prompt, confirmation and stamp loading were not seen working.
- Unreal's bridge was not reviewed, apart from how it makes session IDs.
- Whether a real person is counted as a bot when their browser was opened by a debugging tool. From the code, navigator.webdriver marks any such browser as a bot.
- The human confirmation was made with trusted DevTools input, not by a real person. The handbook documents that a program controlling real input can answer the prompt.
- Forging a bundle, STATE.json or a Studio request by hand was not treated as a finding, because the handbook describes the format and the records are known to be editable.
- A custom web game on its own server using --game-origin, and Studio with --allow-remote.
- Git LFS, worktrees, Git filters, very large repositories, and Linux or Windows.
- A change of the same size within the same second as a commit was tried 9 times and always noticed. This does not rule it out on other Git builds.
- The full test suite was not run, only the build-info, telemetry, state and studio test files, in a copy.


# Reviewer: studio

## studio-1 [real_bug] C-085 Opening a downloaded project in Studio can run programs from its .git/config
FILE src/git.mjs:11 (runGit), reached through src/build-info.mjs createStamp and src/studio.mjs stampUrl
REPRO node /private/tmp/claude-501/s/532437867267/scratchpad/review-studio/scripts/gitrce.mjs
It copies a scaffolded toy with a .git folder, sets core.fsmonitor (or filter.evil.clean / filter.evil.process plus .gitattributes) in the project's own .git/config, starts Studio and requests /game/ludic/ludic.build.json on the game address.
SAW All three settings ran the attacker's command as the user. The control without them did not. Scaffolded games request this file when they load, and any game can request it, so opening Studio is enough. This needs a project that arrives with its .git folder, such as a zip; a normal git clone does not carry .git/config. No Accept clause covers this.
SUGGEST Do not run git status or git add with the project's own configuration from Studio. Override core.fsmonitor and core.hooksPath and neutralise filters, or ask before using Git in a project that Studio has not opened before.

## studio-2 [blocks_item] C-085 Files with obvious private names are still served to the game
FILE src/studio-guard.mjs:60 (PRIVATE_NAME)
REPRO node /private/tmp/claude-501/s/532437867267/scratchpad/review-studio/scripts/hostile.mjs and read the 'private?' lines.
SAW 200 for 'rootkey (1).csv', 'credentials (1).json', 'my passwords.txt', 'env.txt', 'cookies.json', 'keys.json', a config.json holding a password, and notes/diary.txt. The pattern must end at the keyword and only accepts - _ . as separators, so the '(1)' a browser adds to a second download defeats it. Only the game itself can read these; other websites cannot. A hostile game could send them elsewhere.
SUGGEST At least accept spaces as separators and ignore a trailing ' (1)' or '-2'. For text and JSON files, consider serving only those in folders the game uses, or state plainly that other text files in the project are visible to the game.

## studio-3 [blocks_item] C-083 A playbook cites src/unreal.mjs, which the stated rule does not resolve
FILE skills/ludic/references/ludic-workbench.md:9, skills/ludic/SKILL.md:21, tests/install.test.mjs:65
REPRO node review-studio/scripts/paths.mjs "<installed project>" for any target.
SAW 'src/unreal.mjs' is reported unresolved in every installed skill. SKILL.md says only handbook/, starter/, runtime/ and docs/ paths are inside the Ludic root, so an agent would look in the game's own src/ folder. This line is the advice that stops Unreal crash uploads to Epic. The install test's pattern (handbook|starter|runtime|docs|bin) skips src/, so it passes.
SUGGEST Add src/ to the rule in SKILL.md, or cite the full path, and add src/ to the test's pattern.

## studio-4 [blocks_item] C-084 Nested .gitignore matches leave a teammate's .ludic incomplete without a warning
FILE src/install.mjs:54 (partsGitIgnores)
REPRO bash review-studio/scripts/last.sh, section 'teammate clones'. It writes one ignore rule, installs, commits, clones and runs commands in the clone.
SAW Only top-level parts are checked, so no warning appeared for any of these rules. '*.mjs': 37 files missing and every command fails with a raw Node 'Cannot find module'. 'web/' (a common web-export folder name): scaffold fails with 'ENOENT ... runtime/web/ludic-runtime.js'. 'project/': init fails with ENOENT. 'templates/': 17 files missing, so 11 cited paths no longer resolve.
SUGGEST Pass every copied file to git check-ignore, not just the top-level names, and have the completeness check in bin/ludic.mjs compare against a list of shipped files.

## studio-5 [real_bug] C-084 Uninstall deletes, and install overwrites, a user's own skill named ludic
FILE src/install.mjs:289 (uninstallLudic), src/install.mjs:244 (installLudic)
REPRO bash review-studio/scripts/un.sh, sections 'pre-existing non-Ludic skill' and 'user files inside installed folders'.
SAW In a project where Ludic was never installed, uninstall --target all deleted .claude/skills/ludic with the user's own SKILL.md and mine.md. Install replaced an unrelated SKILL.md there without a warning. Uninstall also deleted a team note added to the installed skill folder, and upgrade deleted a note added inside .ludic. The .ludic folder has an ownership check (isToolkit); the skill folders have none.
SUGGEST Check that SKILL.md is Ludic's before replacing or removing the folder, and remove only files that Ludic ships.

## studio-6 [real_bug] C-084 Uninstalling Cursor or Copilot also removes the Antigravity install
FILE src/install.mjs:27 (SHARED_SKILL_USERS) and :287
REPRO install --target antigravity; install --target cursor; uninstall --target cursor (un.sh, section 'antigravity + cursor').
SAW The shared .agents/skills/ludic folder and .ludic were both removed, so Antigravity lost Ludic. The output did not mention Antigravity. A code comment notes that Antigravity cannot be detected, but docs/INSTALL.md says .ludic/ goes only 'with the last tool'.
SUGGEST Record installed targets in a small file inside .ludic, or keep the shared folder and say so.

## studio-7 [real_bug] C-085 A game can crash Studio by sending play data with large session names
FILE src/studio.mjs:240 (receivePlayData)
REPRO bash review-studio/scripts/last.sh, section 'flood crash'; also node --max-old-space-size=8000 review-studio/scripts/flood.mjs.
SAW The 32 MB limit counts only events, tuning and build, not session_id or tester. 500 posts with a 1.9 MB session_id and no events were all accepted, and memory reached 2,399 MB. With a 1,000 MB heap the server died after 274 requests with 'JavaScript heap out of memory'. Unsaved live play data is lost.
SUGGEST Limit the length of session_id and tester, cap the number of sessions, and count the whole stored record toward the limit.

## studio-8 [real_bug] C-085 A game can lock the user out of Studio with cookies
FILE src/studio.mjs (game and Studio share a hostname)
REPRO node review-studio/scripts/bomb.mjs. The game sets 20 cookies of 3,500 bytes with path=/ and a one-year lifetime, in real Chrome.
SAW After the game loaded once, Studio's own /api/state returned 431, and reloading Studio showed 'HTTP ERROR 431'. Browsers share cookies between ports, so this lasts until the user clears cookies for 127.0.0.1. It should affect other projects and local servers on that hostname too; I did not test those.
SUGGEST Raise the server's maxHeaderSize and expire unknown cookies from Studio's responses, or serve the game from a different loopback name, such as localhost when Studio is on 127.0.0.1.

## studio-9 [real_bug] C-084 FBX files from export-model contain the maker's absolute path
FILE src/blender.mjs (Unity FBX export)
REPRO node .ludic/bin/ludic.mjs export-model ship.blend --target unity --out 'out unity'; strings 'out unity/ship.fbx' | grep <project path>
SAW The FBX holds the full path of the project folder on the exporting computer. On a normal setup that includes the user's home folder name. The file is meant to be committed with the game. I found no mention of this in ludic-workbench.md or runtime/README.md.
SUGGEST Export from a neutral temporary path or remove the path from the FBX, and add a test that searches exported files for the project path.

## studio-10 [real_bug] C-085 Studio sliders do not change a newly scaffolded game
FILE studio/index.html (loadLab), src/tuning.mjs:18
REPRO node review-studio/scripts/normal.mjs; screenshot at review-studio/lab.png.
SAW New toys start with variant A active, but the Studio sliders edit the defaults. I set Move Speed to 110 and saved; the file changed, but the running game still showed 340 from variant A. The same applies to 7 of the 10 sliders, and Studio does not say so. This does not break an Accept line of C-085, but it affects the 'move a slider to feel the change' step in C-087.
SUGGEST Make the sliders edit the active variant, or start new toys on 'default', or show which sliders the active variant overrides.

## studio-11 [minor] C-085 Links to files outside the project are still followed in two places
FILE src/studio.mjs:202 (refuseOutsideLinks skips hidden names) and :283 (loadArchivedPlaytests), src/build-info.mjs readAppVersion
REPRO node review-studio/scripts/hostile.mjs, lines 'hidden playtest links' and 'stamp via link'.
SAW A link named ludic/playtests/.b.json to an outside file was read and its analysis shown. For a non-JSON outside file, the first characters appeared in the error text. Separately, a package.json link to an outside file put that file's version value into the build stamp, which the game can read.
SUGGEST Skip hidden names in loadArchivedPlaytests, and refuse outside links in readAppVersion.

## studio-12 [minor] C-085 Studio passes the private token to the game if it is in a /game/ link
FILE src/studio.mjs (307 redirect for /game/)
REPRO node review-studio/scripts/evil.mjs remote, last line. It opens http://<studio>/game/index.html?token=<token>.
SAW The redirect keeps the query, so the game's own page address contains the Studio token and its code can read it. Studio never prints such a link, so a user would have to build it by hand.
SUGGEST Remove the token from the address before redirecting, and set the cookie instead.

## studio-13 [minor] C-084 Install and uninstall can change or delete the user's text in CLAUDE.md and AGENTS.md
FILE src/install.mjs:108 (upsertMarkedBlock), :132 (removeMarkedBlock)
REPRO bash review-studio/scripts/un.sh, sections 'byte identity', 'indentation after block' and 'two blocks / marker mention'.
SAW If the user's own text mentions the start marker, a second install treated everything from there to the real end marker as Ludic's block and deleted the user's line 'Important rule.' Uninstall also removed the indentation of text after the block, dropped trailing Windows line endings and added a final newline.
SUGGEST Match markers only when they are alone on a line, use the last start marker before the end marker, and leave surrounding whitespace as it was.

## studio-14 [minor] C-084 Uninstall without --target does nothing and does not say so
FILE src/cli.mjs:395
REPRO install --target claude, then uninstall --dir <game> (last.sh, section 'default uninstall output').
SAW It assumes antigravity, prints an empty actions list and exits 0, while .claude, .ludic and the CLAUDE.md block stay. Upgrade without --target does find the installed tools.
SUGGEST Use findInstalledTargets as upgrade does, or say which installs remain.

## studio-15 [minor] C-083 The installed runtime README links to files that are not installed
FILE runtime/README.md
REPRO node review-studio/scripts/paths.mjs '<project installed with all>' 1
SAW Three links to ../tests/engines/results/ (unity.json, unreal.json, unreal-game.json) are broken in every installed copy, because tests/ is not copied. No playbook cites this README directly.
SUGGEST Copy those result files, or link to them in the online repository.

NOT CHECKED
- Access from a real second device. Token mode was tested only on loopback, using --host 127.1. The project's own security test briefly listened on 0.0.0.0 with a token while I ran it.
- Firefox, Safari and Edge. Only Chrome was used.
- Windows behaviour, including colon names, reserved names and file locking.
- The Unreal scaffold templates. I did not run them, and did not start the Unreal editor or Unity.
- Godot: not installed, so I only confirmed that the scaffold and export commands exit 0. I did not review the Godot bridge code.
- Whether Claude Code, Codex, Cursor, Copilot and Antigravity actually load the installed skill. I checked only files, paths and commands.
- A person confirming they are the tester in the game prompt. Automated Chrome is always recorded as a bot.
- Whether the cookie lockout also affects other projects and other local servers. I expect it does, because browsers share cookies between ports.
- The advisor review step timed out, so nobody else checked my approach.
- My first run of the uninstall, upgrade and moved-project scripts was void because of a shell mistake of mine. The results reported here come from the corrected rerun.


# Reviewer: records

## records-1 [blocks_item] C-022 Checkpoints miss a quick same-size edit, so a restore can change nothing and still report success
FILE src/git.mjs
REPRO mkdir t && cd t && git init -q && ludic scaffold --dir . && git add -A
id=$(ludic checkpoint --label good | node -p 'JSON.parse(fs.readFileSync(0)).id')
node -e 'const f="rules.mjs";fs.writeFileSync(f,fs.readFileSync(f,"utf8").replace("\"jumpVelocity\", 540","\"jumpVelocity\", 100"))'
sleep 1.2; ludic checkpoint-restore $id; grep jumpVelocity rules.mjs

The trigger: a tracked file is rewritten in place at the same size, in the same clock second it was written and staged, and the checkpoint or restore runs in a later second. An edit that makes a new file, such as macOS `sed -i`, is not affected (10 of 10 restored).
SAW The bad value stayed on disk with exit 0 and files_restored [] in 5 of 10 runs. In the other direction (scaffold, add, commit, edit, then checkpoint), the checkpoint held the old 540 while the disk had 100 in 9 of 10 runs. With the writes aligned to one second it failed 15 of 15, and returning to that checkpoint later lost the edit. Plain `git status` sees the same edit.

Cause: withOwnIndex copies the user's index, and the copy gets a newer modification time. Git uses that time to decide which files need a content check, so it skips them.
SUGGEST After copyFileSync, give the copy the original's times: const st = fs.statSync(users); fs.utimesSync(own, st.atime, st.mtime). I tried this in a second copy and failures went from 15 of 15 to 0 of 15. Add a test that writes in place and waits over a second.

## records-2 [blocks_item] C-022 Restoring a checkpoint permanently destroys local edits in files marked skip-worktree or assume-unchanged
FILE src/checkpoint.mjs
REPRO git init -q; echo g > game.js; echo 1 > keys.cfg; git add -A; git commit -qm 1
id=$(ludic checkpoint --label old | node -p 'JSON.parse(fs.readFileSync(0)).id')
echo 22 > keys.cfg; git commit -qam 2; git update-index --skip-worktree keys.cfg   # same with --assume-unchanged
echo 'my local settings' > keys.cfg
u=$(ludic checkpoint-restore $id | node -p 'JSON.parse(fs.readFileSync(0)).undo_with')
ludic checkpoint-restore $u; cat keys.cfg
SAW keys.cfg contains '1' after the restore and is still '1' after the undo. 'my local settings' is in no Git object (0 matches across all blobs). Both flags behave the same and there is no warning. The copied index keeps the flags, so `git add --all` skips the file, but the restore still overwrites it.
SUGGEST In the private index only, clear both flags before `git add`, for example with `git update-index --no-skip-worktree --no-assume-unchanged` for the flagged files that exist on disk. Another option is to compare each file about to be replaced with the undo checkpoint and refuse if they differ.

## records-3 [real_bug] C-022 A merge conflict elsewhere in the repository blocks both saving and restoring
FILE src/checkpoint.mjs
REPRO In a repository with game/a.js and other.txt: save a checkpoint with --dir game, create a merge conflict in other.txt only, change game/a.js, then run `ludic checkpoint --label x --dir game` and `ludic checkpoint-restore <id> --dir game`.
SAW Both exit 1 with: Git could not complete "write-tree": other.txt: unmerged ... game/a.js keeps the bad content. Nothing is lost, but the change cannot be undone with Ludic until an unrelated conflict is resolved. A conflict inside the project folder works.
SUGGEST Remove unmerged entries outside the project folder from the private index before write-tree, or write only the project's own subtree.

## records-4 [real_bug] C-022 A nested repository can block every checkpoint and restore, with unclear errors
FILE src/checkpoint.mjs
REPRO Case 1: save a checkpoint, break a.js, then `mkdir plug; echo p > plug/p; git -C plug init`, then run checkpoint-restore.
Case 2: save a checkpoint with plug/p.js as a normal file, run `git init`, add and commit inside plug, then run checkpoint-restore.
SAW Case 1: exit 1, 'Git could not complete "-c": error: 'plug/' does not have a commit checked out'. Case 2: exit 1, 'Pathspec 'plug/p.js' is in submodule 'plug''. In case 2 I confirmed that both files on disk were unchanged. Nothing is lost, but an agent running `git init` in a subfolder is enough to make its other changes impossible to undo. The handbook says nested repositories are left alone and listed.
SUGGEST Leave a nested repository with no commits out of the checkpoint and list it under not_included. For saved files inside a folder that is now a repository, skip them and say so, or explain which folder to move.

## records-5 [real_bug] C-022 If a change deletes .gitignore, the restore removes previously ignored files such as node_modules and .env
FILE src/checkpoint.mjs
REPRO printf 'node_modules/\n.env\n' > .gitignore; mkdir node_modules; echo 'export const v=1' > node_modules/lib.mjs; echo "import './node_modules/lib.mjs';console.log('plays')" > game.mjs
Save a checkpoint, `rm .gitignore`, restore the checkpoint, then run `node game.mjs`.
SAW files_removed lists node_modules/lib.mjs and the game fails with ERR_MODULE_NOT_FOUND, so the earlier build no longer plays. In a second case .env was removed too. The files are still held in the undo_with checkpoint, so nothing is lost for good.
SUGGEST Do not delete files that the target checkpoint's own .gitignore would ignore.

## records-6 [minor] C-022 Restored files can differ in line endings and permissions
FILE src/checkpoint.mjs
REPRO 1) .gitattributes with `* text=auto` (or core.autocrlf=input) and an untracked CRLF file: save, edit, restore, compare bytes.
2) A 0600 or 0444 file: save, edit, restore, check the mode.
SAW 1) The restored file has LF instead of CRLF, and the undo checkpoint does as well. 2) The files come back as 0644. This is how Git normally behaves, but the handbook does not mention it and says every file of the game is returned.
SUGGEST Document it, or turn off line-ending conversion for the private add and checkout.

## records-7 [minor] C-022 Parallel checkpoints with the same label and content can fail
FILE src/checkpoint.mjs
REPRO In a small repository: for i in $(seq 1 12); do ludic checkpoint --label agent & done; wait
SAW 8 of 12 exited 1 with 'cannot lock ref ... reference already exists'. A separate run of 30 had 12 failures. The ID is the time in milliseconds plus the commit hash, and identical commits in the same second have the same hash. The errors are visible and nothing is lost.
SUGGEST Add a random part to the ID, or treat an existing ref that points to the same commit as success.

## records-8 [blocks_item] C-086 scope-check reads newer project formats instead of refusing them
FILE src/probe.mjs
REPRO ludic init --dir p; set schema_version to "9.9.9" in p/ludic/STATE.json; run `ludic scope-check --dir p`. Also call the MCP tool ludic_scope_check with the same folder. Then replace lifecycle with {"progress":{"stage":8}} and run it again.
SAW Exit 0 and "checked": true, "stage": 1 with stage 1 warnings, even when the file has no lifecycle and says stage 8. No message about the format. Every other command that reads these records refuses. checkScopeCreep parses STATE.json itself and falls back to stage 1.
SUGGEST Use loadState(absDir) in checkScopeCreep.

## records-9 [real_bug] C-036 The MCP server stops answering while Git reads large untracked files before each simulation
FILE src/project-sim.mjs
REPRO Scaffold the web starter in a Git repository, commit it, add an untracked 400 MB file of random data, start one MCP session, call ludic_run_sim with timeout_seconds 1, and send pings meanwhile.
SAW With 400 MB, pings went unanswered for 7.4 s and 6.9 s in two sessions, and the result came after about 7 s despite the 1 s limit. With 1.5 GB a ping took 39.5 s. The CLI took 9.5 s and 7.4 s on two runs in a row, against 0.3 s without the file, because the work is thrown away and repeated each time. Cause: describeBuild runs `git add` with spawnSync in the server process before the sim starts, with no time limit. It ended by itself each time, so this is a long block and not a permanent hang.
SUGGEST Run the build description in the child process or asynchronously, include it in the time limit, and give runGit a timeout. Report an unknown source_tree when it takes too long.

## records-10 [minor] C-036 A run with zero or invalid run counts reports passed: true
FILE src/sim.mjs
REPRO ludic sim sim.mjs --runs abc; echo $?
ludic sim sim.mjs --runs 0; echo $?
MCP ludic_run_sim with runs_per_persona 0, -5 or "abc", or with personas [].
SAW Exit 0 and passed: true with win_rate null although no game was played. With personas [] there are no flags at all. An unknown persona name such as "nosuch" is also accepted.
SUGGEST Require whole numbers above 0 for runs and steps, and known persona names.

## records-11 [minor] C-036 A program that a game starts in its own process group keeps running after the sim
FILE src/child-group.mjs
REPRO In createGame: spawn("sleep", ["45"], { stdio: "inherit", detached: true }), then run ludic_run_sim and check the process id.
SAW The result returned in 1.4 s, but the sleep process was still alive afterwards. Ordinary children and grandchildren were stopped. The file's comment says none is left running.
SUGGEST Document this limit.

## records-12 [minor] C-037 never_read does not list coyoteTimeMs when the rules stop using it
FILE src/scaffold.mjs
REPRO In a scaffolded web starter, replace getParam("coyoteTimeMs", 120) with 0 in rules.mjs, then run `ludic sim sim.mjs` and read tuning.never_read.
SAW never_read is ["screenShakeScale"] although rules.mjs no longer mentions coyoteTimeMs. Removing gravity the same way was reported correctly. The generated sim.mjs reads config.coyoteTimeMs itself to place a bot hint, which counts as the game having read it.
SUGGEST Get the hint's value through the world object, or read it in a way that does not count.

## records-13 [minor] C-020 ludic render can overwrite the generated pages with an older version, and check does not notice
FILE src/cli.mjs
REPRO Start `ludic render`, pause it with SIGSTOP 40 to 130 ms after it starts, run `ludic backlog --title NEWITEM`, send SIGCONT, then look in BACKLOG.md and run `ludic check`.
SAW BACKLOG.md lacked NEWITEM in 11 of 20 forced runs, and `ludic check` exited 0 in all 11. STATE.json was always right and the next write repairs the page. It did not happen without the pause (0 of 150 natural races). The render command reads the state and writes the pages without taking the project lock.
SUGGEST Wrap load and render in withProjectLock.

NOT CHECKED
- npm test result: all 99 tests passed in each of three full runs in the scratch copy (about 20 s each, none skipped, Blender tests included). No flaky test seen.
- Godot is not installed. I read the Godot starter code and its ignore file only; nothing was run.
- Unity and Unreal were not started, as instructed. I did not create an Unreal starter, so its ignore file was judged by reading only.
- The web game was run in Node with a stubbed page, not in a real browser. I compared game.js with createWorld in rules.mjs, not with sim.mjs createGame, which adds random hold lengths for the bots.
- No independent agent was asked to follow the playbooks. I ran the C-022 steps myself. I read SKILL.md rule 8 and searched the references for checkpoint guidance, but did not read every reference in full.
- Windows, network drives, drives without hard links, and several computers sharing one project folder.
- Git LFS, custom Git filters, fsmonitor and calls from inside Git hooks.
- A process ID reused by another program while an old lock file remains.
- The running Studio was checked only for refusing a newer format. Its other writes were outside this area.
- ~/Ludic was not changed: the commit, git status and the hashes of the 12 reviewed files matched at the end. No processes of mine were left running, and test projects were deleted. The scratch copy, scripts and suite logs remain in /private/tmp/claude-501/s/532437867267/scratchpad/review-records/.
