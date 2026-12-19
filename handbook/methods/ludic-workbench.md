---
id: LUDIC-M06
title: Ludic Workbench — Live Tuning, Probes, Simulation & Telemetry
category: method
license: CC-BY-4.0
stages: [4, 5, 6, 7, 8, 9]
summary: Operational toolchain connecting Ludic design discipline to live game runtimes, headless bots, static engine probes, and human playtest bundles.
---

# Ludic Workbench (`LUDIC-M06`)

Ludic Workbench turns methodology guidance into runnable, zero-dependency engineering tools while keeping `human_only` validation strictly protected (`LUDIC-P13`).

## Workbench Modules

| Module | CLI / MCP | Purpose |
| :--- | :--- | :--- |
| **Playing the Game** | `ludic play`, `play-bots`, `feel`, `replay`, MCP `ludic_play_*` | Starts the real web game, plays it step by step, returns pictures and state, lets bots search it and measures how it feels. See [`LUDIC-M09`](playing-the-game.md). |
| **The Bar & Taste** | Studio `Judge` / `Play`, `ludic bar`, `ludic taste`, `ludic options` | What players must do for the game to count as great ([`LUDIC-M10`](great-game-bar.md)), and what its owner likes, with weak versions rejected first ([`LUDIC-M11`](taste.md)). A person confirms directly in Ludic Studio (or in a terminal). |
| **Live Tuning & A/B Lab** | `ludic tuning-init`, `ludic tuning-diff`, `ludic tuning-promote` | Declarative `ludic.tuning.json` sliders, A/B/C variants, blind A/B testing, and winner promotion into `DECISIONS.md`. |
| **Runtime Bridges** | `runtime/web`, `runtime/godot`, `runtime/unity`, `runtime/unreal` | Drop-in SDKs for live HUD tuning, procedural SFX (`ludic-sfx.js`), deterministic input replay, and behavioral telemetry. |
| **Behavioral Telemetry** | `ludic playtest-analyze`, `ludic playtest-ingest` | Computes median first-action, retry friction, hesitation spikes, death hotspots, and voluntary replay rates. Only play that a person confirmed satisfies `human_only` gates. |
| **Headless Bot Simulator** | `ludic sim <sim-module.mjs>` | Runs `random`, `greedy`, `cautious`, `aggressive`, and `noop` bots to catch crashes, soft-locks, impossible loops, and dominant strategies before human playtests. |
| **Engine & Scope Probes** | `ludic probe`, `ludic scope-check` | Read-only static inspection for Web, Godot, and Unity; Unreal projects are only recognized and counted (missing delta-time, instant-snap motion, slow retries, unclamped shake, oversized assets). The scope check finds production work that is too early in Stages 1–4, and files that the content list does not cover in Stages 5–9. |
| **Stage 4 Scaffolds** | `ludic scaffold --template ...` | Generates self-contained `web-3d` (three.js and Rapier, the default for `ludic new`; see [`LUDIC-M20`](proven-tools.md#the-browser-starter)), `web-canvas` (platformer), `web-top-down`, `web-physics-toy`, `web-tactical-grid`, `godot`, or `unity` greybox prototypes with fixed timesteps and 3 live `A/B/C` variants; 3D browser genre starters on the same libraries (`web-racing`, `web-platformer`, `web-top-down-3d`, see [`LUDIC-M20`](proven-tools.md#browser-genre-starters)); or a 3D Unreal project (`unreal-third-person`, `unreal-first-person`). |
| **Checkpoints** | `ludic checkpoint`, `ludic checkpoint-restore` | Saves the whole game before a change and returns to it when the change made things worse. `ludic new` starts Git in a folder that has none and saves the first checkpoint, "untouched scaffold", so this works from the start. |
| **Build Records** | `ludic build-stamp`, `ludic status` | Names the game version behind every result and lists evidence that may be out of date. |
| **Recorded Checks** | `ludic run-check --kind ...` | Runs a project's own accessibility or regression test, or Ludic's own performance, style or asset check, and saves a result that production criteria can cite. |
| **Builds, Speed & Release** | `ludic build`, `perf-check`, `release-check`, `store-ready` | Makes builds that were started and played, measures them against a budget, and prepares stores. See [`LUDIC-M08`](build-and-release.md). |
| **Blender Models** | `ludic export-model`, `ludic check-model` | Exports a `.blend` file with the settings each engine needs, and finds model faults before they reach the engine. |
| **Local Studio (Playtable) & MCP** | `ludic`, `ludic xray`, `ludic studio`, `ludic mcp` | Canvas-first 3-room local workbench (`Play`, `Watch`, `Judge`) with **Daylight Studio** and **Warm Darkroom** themes, Tier-0 read-only X-Ray for existing games, Tier-1 live Blind Tasting Flights, Studio-native human confirmation (`via: "studio"`), and stdio JSON-RPC 2.0 MCP server. |

## Where the Tuning File Lives

Each engine can read `ludic.tuning.json` from one place only, so every Ludic command and Studio use that same place:

| Project | Tuning file |
| :--- | :--- |
| Unity | `Assets/StreamingAssets/ludic.tuning.json` |
| Godot | `ludic.tuning.json` beside `project.godot` |
| Unreal | `Content/Ludic/ludic.tuning.json` |
| Everything else | `ludic/ludic.tuning.json` |

`ludic check` reports a second copy, because edits to it would change nothing in the game. `ludic tuning-init` moves a misplaced file to the right place.

`ludic scaffold` takes over values that you tuned before you chose an engine. The Unreal starters need values for a 3D game in centimetres, so they replace an unchanged 2D file, and refuse one with your own changes instead of losing them.

## Who Played

Every session has one of three sources:

| Source | Meaning |
| :--- | :--- |
| `human` | The tester answered the game's question "Who is playing?" and agreed to be recorded. |
| `unverified` | Nobody has answered yet. Play on the maker's own computer starts like this. |
| `bot` | A program played. Automated browsers and games run without a window are marked this way by themselves. |

Only `human` sessions become playtest records. Nothing can turn `bot` into `human`. The prompt is a question, not a lock: a program that controls a normal mouse could still answer it, so never let an agent answer for a tester.

When each bridge asks, and what happens before the answer, is described in [`LUDIC-M12`](play-data.md). The Unity, Godot and Unreal bridges have a switch for players who are not testers (`askTester`, `ask_tester_at_start`, `bAskTester`).

## Which Version Was Played

A result only describes the version of the game that produced it. Ludic therefore saves the commit, whether there were uncommitted changes, a fingerprint of the game's files, the game's own version number, the platform and the tuning values with each playtest, simulation, scorecard, recorded check and completed criterion.

`ludic status` lists evidence that may be out of date and says what changed. It does not block anything: decide whether the change matters, then test again or keep the evidence. It also looks at the 200 newest reports saved in `ludic/`, whether or not a criterion cites them.

The comparison of files needs Git and covers every file that Git tracks or would track, including those in submodules. These do not count as game changes: Markdown files, Ludic's own records and reports, and installed Ludic skills. Files that Git ignores are not compared, so do not ignore assets that affect how the game plays. Let your tests write their reports to `ludic/` or to an ignored folder, so a new report does not look like a change to the game.

A playtest that you type in with `ludic playtest` is tied to the game as it is in the folder at that moment. Record it before you change anything.

`ludic build` puts a stamp into every build ([`LUDIC-M08`](build-and-release.md#builds)). For a build that it cannot make, such as one for a phone, run `ludic build-stamp` right before. It writes `ludic.build.json` beside the tuning file, and the game copies it into its play data. Without it, Ludic can compare the tuning values but not the files. While you play through Studio, or from the editor with Studio sync on, Studio fills this in.

## Studio (The Playtable)

Run `ludic` (or `ludic studio --dir <game>`) and open the address it prints. Studio opens in **Daylight Studio** by default with a one-click **Warm Darkroom** toggle, organized into three spatial rooms:

- **Play:** The live game canvas (with non-destructive read-only Preview Fix overlays during Door B audits, or a live Companion Monitor with setup snippets for native Unity/Godot/Unreal builds), tactile feel sliders, `1 / 2 / 3` Blind Tasting Flights with silent taste calibration, **Time-Travel Ghost Replays** (replaying either a benchmark sequence or **Rewind My Last Fail** from your real recorded inputs across `A / B / C`), and plain-English craft term lookup with **Playable Feel Pills**.
- **Watch:** The Playtest Reel timeline (wins, hesitations, failures, auto-hydrated moment notes, one-click **Build Shareable Playtest Kit**, and scoped agent tasks), embedded side-by-side comparisons (`ludic/comparisons/`), and the Tier-0 read-only **Live X-Ray Contact Sheet** (captured strictly in OS temp storage with zero repo writes).
- **Judge:** The Riskiest Assumption, the **Machine Proof vs. Human Proof** honesty split, live AI Taste Calibration score, the **Bored-Stranger Playable Critic** (`LUDIC-M03`) with a Visual Cut List, Creative Intent, inline **Bar for Great** editor, and the **Pending Your Call** decision queue.

### Human Confirmation in Studio

When working inside **Codex, Claude Code, or Antigravity**, agents run without an interactive terminal. Studio is therefore the primary human confirmation surface for taste entries, Blind Tasting Flight picks, playtest notes, `human_only` criteria, Bar results/overrides, and external generation spend caps. Studio verifies real same-origin browser clicks (`e.isTrusted`, non-webdriver, non-headless, ephemeral in-memory session proof, and deliberate typed confirmation for high-stakes guardrails) and never exposes confirmation endpoints over MCP. Terminal confirmation (`askPerson`) remains available as an optional CLI fallback.

### Tuning

The sliders start on the variant that the game uses, and Studio names it. Moving a slider saves the value in `ludic.tuning.json`. A running web game takes it over within a second and keeps its place in the level, also when you change the file in an editor. Each slider says where its value comes from: the variant itself, or the defaults. You can also edit the defaults or another variant. Studio then says that the game uses something else, and offers to switch the game to what you are editing.

The game's own overlay (F9) has the same sliders. They change the running game at once, and only "Save these values" writes them into the file. A value that somebody is trying out stays when the file changes, until they reload the page. A file with a mistake changes nothing in the game.

Every attempt carries the values it was played with, and every change is recorded as `tuning_change` with who made it: the player in the overlay, Studio, the file or a program.

### Running Games

The Ludic Lab tab lists each web game that is connected now. From there you can pause it, play one step, start the level again, switch the variant and take a picture. Stepping and starting again mark the session as play by a bot, because a program then moves the game. Pausing does not. Unity, Godot and Unreal games do not take these orders. Unity and Unreal take over a changed tuning file while they run. Godot reads it at the start and whenever the game calls `load_tuning()`.

The overlay shows whether the game is connected to Studio. Play data waits in the page until Studio answers and is then sent from the beginning, so a game may be started first. Data from a page that was closed before that is lost, unless the tester exported it. Studio writes what it gets to `ludic/playtests/live/` within a second. When it starts again, it lists the sessions of the last seven days that no playtest record holds yet, apart from today's play. Each file there can also be read in with `ludic playtest-ingest`.

### The Blind Test

In the overlay, "Blind test" mixes two variants and calls them #1 and #2. Until the vote, the names, values, sliders, notes and variant keys are hidden, and the tester's screen names the variant only after the vote. The play data and the saved moments do name it, so do not show them to the tester. A change to the tuning file during the test reaches the game after the vote. The order comes from the browser's secure random source and not from the game's seed. Both must be played before a vote counts. One vote never names a winner: `ludic playtest-analyze` needs enough votes that chance is an unlikely explanation ([`LUDIC-M12`](play-data.md)).

### Blind Tasting Flights in Studio

Studio's Play room plays the variants as #1, #2 and #3 in an order that it keeps for the whole flight. Three rules keep the comparison fair:

- **Every slot starts at the start line.** A switch to another slot puts the game back at the start of its level, so the clock and the position of one version never carry over into the next. A web game started with `runGame()` does this through its own `reset`. A game with its own loop registers `ludic.onRestart(() => …)` and goes back to its start screen there; registering it also tells Studio that the game is ready for keys. A game with neither is loaded again. A game opened with Pop out hears of the switch through the tuning file, restarts the same way, and then shows its slot as `#?`, because it cannot know which one Studio chose. A restart that a switch causes is recorded with the reason `switch`, so it never counts as a player who chose to play again.
- **The game must hear the keys.** After a click on a slot, Studio hands the keyboard to the game. Whenever the game does not have it, for example after a click elsewhere in Studio, the play area says "Click the game to give it your keys", and one click there gives them back. While the game loads, the play area says so, because keys pressed then are lost.
- **Nothing names the variant until the pick.** In a flight, Studio tells the game that it is blind, also in a game opened with Pop out. `ludic.getActiveVariant()` then returns the slot, such as `#2`, the F9 overlay hides the variant buttons, the sliders and the recorder, and Studio's Reveal Labels button is the only way to see the letters. A game must never show the active variant on screen: show nothing, or the slot. The play data still names the variant.

### What a Game Can Do

A game in Studio runs at an address of its own. It can send play data and pictures, which Studio saves in `ludic/moments/`, at most 300 of them. It can save numbers in the tuning file, for parameters that already exist, within their limits, in a variant that already exists. It cannot change anything else in the project, read what other games sent, or give orders to another game. Its own code can save tuning values without anybody pressing a button, so look at `git diff` after you ran a game that you do not trust.

### What a Game Can Read

A game that you open in Studio can read the files in its project folder, and its code could send them anywhere. So treat an unknown game as you would treat any program you download. Studio refuses these files:

- hidden files and folders, such as `.env` and `.git`
- the project's records in `ludic/`, except the tuning file
- text files whose name says that they hold passwords or keys, such as `credentials (1).json`, `my passwords.txt` or `secrets.js`
- text files that hold a private key or a well-known access token, whatever they are called
- file types that games do not normally use, and links to places outside the project

**The game can read every other file in the folder.** Studio cannot know that `notes.txt` is your diary, or that a `config.json` holds a password of your own. It recognises only the tokens of well-known services, and it does not look inside packed files such as `.gz`. Keep private files out of the project folder.

When Studio refuses a file that the game asked for, it shows the name and the reason at the top of the page. If the file is safe, restart Studio with `--serve "<file>"`, as the message says. Names like `keys.json`, `tokens.json` and `secret-level.json` are ordinary game data and are served.

### Limits

- Studio holds up to 1,000 live sessions and 32 MB of play data in memory, counted with the room it takes there. It then refuses more until you download the data, read it in and restart Studio. A name may have 200 characters and any other text 10,000.
- Browsers share cookies between all servers on one address, whatever their port. A game that stores many large cookies does not stop Studio, but other local servers at `127.0.0.1` may answer with error 431. Clear the cookies for that address in the browser to fix it. If you use Studio with `--allow-remote`, such a game can push out the cookie that signs you in. The open page keeps working, but the game or a reloaded page may then ask for the token. Open the full address that Studio printed again.

## Unreal Projects

`ludic scaffold --template unreal-third-person` (or `unreal-first-person`) makes a project from Epic's own template in your Unreal installation and adds Ludic's plugin. Ludic contains none of Epic's files; the ones in your project stay under Epic's licence. You need Unreal's C++ tools, because the engine builds the plugin the first time you open the project.

The plugin puts these values on the player's character while the game runs, so most 3D games need no code for them. Lengths are in centimetres, as in Unreal:

| Value | What it changes |
| :--- | :--- |
| `moveSpeed`, `acceleration`, `deceleration` | Walking |
| `jumpVelocity`, `gravity`, `airControl` | Jumping. `gravity` is an acceleration, such as 980 |
| `cameraArmLength`, `cameraLagSpeed` | Distance and catch-up speed of a third-person camera |
| `fieldOfView`, `lookSensitivity` | The view |

A value that the file leaves out keeps the project's own setting. Read any other value yourself with `GetParam`, in C++ or Blueprint. Limits:

- Ludic sets a value when the file changes or a new character appears. Game code that sets it all the time wins, such as the sprint in Epic's Horror variant.
- `lookSensitivity` works for games that turn with `AddControllerYawInput`, as Epic's templates do, and needs "Enable Legacy Input Scales" in the project's input settings, which is on by default.
- Tuning and play data follow the first local player of each running game. A second player on a split screen gets neither. In an online game, a server does not put the values on the characters of players who joined from elsewhere, so server and player can disagree about speed. Test movement in a single-player session.
- Unreal treats `Speed` and `speed` as one name, so Ludic refuses a tuning file with two names that differ only in capitals.

The question "Who is playing?" turns the game's input off until it is answered. The game goes on behind it, so attempts are not counted until then. If your game has a start menu, set `bAskTester=False` in `Config/DefaultGame.ini` and call `AskTester()` when play begins. A menu that opens behind the question gets the keys and mouse back after the answer, but the plugin can miss that the menu asked for them if it uses interface-only input with the mouse lock mode "Lock On Capture".

In the starters, the keys 1, 2 and 3 switch to variant A, B and C. Set `bVariantKeys=False` when your game uses these keys. In a project that you add the plugin to, they are off until you set `bVariantKeys=True`.

In your own C++ code, add `"LudicBridge"` to `PublicDependencyModuleNames` in your game's `.Build.cs` file (the starters have it already), include `LudicBridgeSubsystem.h`, and write:

```cpp
GetGameInstance()->GetSubsystem<ULudicBridgeSubsystem>()->TrackEvent("attempt_win");
```

### What Counts as an Attempt

The starters follow the player's character with `bTrackAttempts=True`:

| What happens | What is recorded |
| :--- | :--- |
| The player gets the first character | An attempt starts |
| The character is removed, such as by a fall out of the level | A failure. If the game does not bring the player back, the plugin does, after `retryDelayMs` |
| The player loses control of the character, which stays in the level, and later gets a newly made one | A failure at the moment the control was lost, then a new attempt |
| The player takes over a character that was already there, such as a car, or returns to the old one | The same attempt goes on |
| The player moves from one character straight to another, such as in a transformation | The same attempt goes on |
| Another level opens | The same attempt goes on |

A spectator does not count as a character. Waiting without a character is not hesitation.

Give a main menu level a game mode whose Default Pawn Class is None. Otherwise Unreal puts a character in it, the first attempt starts in the menu, and going back to the menu after a win looks like another try.

Four things only your game knows, so report them with `TrackEvent`:

- **A win:** `attempt_win`.
- **The moment of a death after which the body stays for a while:** `attempt_fail`, right when the player dies. The plugin sees only that the body is removed, so without this the failure comes late and the retry looks instant. Epic's Combat and Shooter levels work this way.
- **A death that the plugin cannot see:** `attempt_fail`, before the new character appears. That is a death after which the game reloads the level, moves the player straight from the dead body to a new one, or goes on with a character that was already there, the same one included. In the last case, report `attempt_start` too when play goes on.
- **A new character that is no new attempt:** if your game takes the character away and makes a new one for another reason, such as a choice of hero or a cutscene, turn `bTrackAttempts` off and report attempts yourself.

On the computer of a player who joined an online game, the plugin may not see the moment without a character. Report attempts yourself there.

### Playtest Files

The starters save a playtest when the game ends, so testers without Studio can send you a file. Each session has one file. It is in `Saved/Ludic` of the project or the packaged game. A packaged Mac game keeps it in `~/Library/Containers/<bundle ID>/Data/Library/Application Support/Epic/<project>/Saved/Ludic` instead, and a Mac game packaged for Shipping cannot send play data to Studio, because Unreal gives such builds no network access. Use Development packages for playtests, or add this to `Config/DefaultEngine.ini`:

```ini
[/Script/MacTargetPlatform.XcodeProjectSettings]
ShippingSpecificMacEntitlements=(FilePath="/Game/Build/Mac/Resources/Sandbox.Client.entitlements")
```

## Play Data From Other Engines

Any game can write a playtest file that `ludic playtest-ingest` accepts:

```json
{
  "schema_version": "1.2.0",
  "source": "human",
  "game": "My Game",
  "sessions": [
    {
      "session_id": "SES-1",
      "tester": "Maya",
      "tester_confirmed_at": "2026-01-31T10:00:00Z",
      "build": { "engine": "LÖVE 11.5", "platform": "Windows", "app_version": "0.3", "stamp": null },
      "tuning": [{ "t_ms": 0, "variant": "A", "values": { "jumpVelocity": 540 } }],
      "events": [{ "type": "attempt_start", "t_ms": 120 }]
    }
  ]
}
```

`stamp` is the content of `ludic.build.json`. Add a `tuning` entry whenever the values change. Set `tester_confirmed_at` only when the tester answered a question in the game.

## Simulating the Real Game

A simulation is only worth trusting when it runs the game's own rules. In the web starter, `rules.mjs` decides everything that affects the outcome. `game.js` draws it and `sim.mjs` lets bots play it, so change rules there and nowhere else. Follow the same split in your own game.

`ludic sim` loads the project's tuning file. Each report lists the variant, the values used, and under `never_read` the values the simulated game ignored. If a value you are testing is in that list, the result says nothing about it. Read values by name (`config.gravity`): code that copies the whole object counts as having read everything.

A program that your game starts in a process group of its own keeps running after the simulation. Ludic stops everything else.

## Undoing a Change

Save a checkpoint when the game runs well and before each change. Measure before and after in the same way, such as with `ludic sim --baseline`, the project's tests, or a playtest. If the result is worse, there are two honest choices: restore the checkpoint, or record a decision that says why the change stays.

`ludic checkpoint-restore` returns every file of the game, including the tuning file, and removes files added since. It saves the present version first, so going back can be undone too. These stay as they are:

- the records in `ludic/`, so a failed attempt is still remembered
- Ludic itself and its installed skills
- files that Git ignores, now or at the time of the checkpoint, unless a saved file needs their place; then they are kept in the undo checkpoint
- folders that are Git repositories of their own, such as submodules; the result lists them, and you go back inside them with Git

Files come back byte for byte. Of their permissions, only whether a file can be run is kept. A checkpoint belongs to the folder it was made in, so several games can share one repository.

## Blender Models

1. Model in metres, with the front of the model facing -Y (Blender's front view).
2. Run `ludic export-model <file.blend> --target unity --out <game>/Assets/Models`. For Unreal, export to a folder outside the game and drag the file into the Content Browser. The source file is never changed, and textures saved inside it are written out too.
3. Read the findings. Each names the object and the fix. Add your own limits with `ludic check-model <file> --max-triangles N --max-size METRES --max-texture PIXELS`.

Blender's usual FBX settings reach Unity with a scale of 100 and turned on their side. Ludic's settings arrive with scale 1, no rotation and the front facing +Z. For Unity, the export also adds `Assets/Ludic/Editor/LudicModelImport.cs`, which keeps the top object when a model is first imported. Later changes to a model's import settings are left alone.

For Unreal, Ludic writes `.fbx` for a model with a skeleton and `.glb` for any other, because each arrives better that way. Keep Unreal's own import settings. Ludic's files then arrive at the right size, with bones at scale 1, no extra bones for a normal rig, sharp edges kept and normal maps the right way up. Make objects that are linked from another `.blend` file local first. Three things to know:

- **Direction:** the front faces +Y, as Unreal's own characters do. For a prop or vehicle that must face +X, set the import rotation offset to a yaw of -90.
- **Shading of rigged models:** Unreal works their normals out again. Turn off Recompute Normals on import to keep Blender's.
- **Roughness of rigged models:** Unreal reads the picture as a colour. Ludic names it in the findings; turn off sRGB for it and connect it to Roughness.

| Target | File | Checked in the real engine |
| :--- | :--- | :--- |
| `unity` | `.fbx` | Yes: size, rotation, shading, UVs, materials, textures, bones and animation, in Unity 6000.7.0f1 with Blender 5.2.1 |
| `unreal` | `.fbx` with a skeleton, else `.glb` | Yes: size, shading, textures, bones, animation and shape keys, in Unreal Engine 5.8.2 with Blender 5.2.1 |
| `godot` | `.glb` | Not yet |
| `web` | `.glb` | Not yet |

### What an export is compared with

After an export, Ludic plays every animation in Blender and in the file, and compares the pictures, shapes, movement and clip lengths. A difference is a finding, and the finding names the object and what to do:

- **Pictures and materials:** a model file holds pictures, not Blender's nodes. An `.fbx` file holds only pictures connected straight to Principled BSDF. A `.glb` file also holds roughness and metallic packed into one picture. For anything else, such as colour changes, noise or UDIM tiles, bake the material to pictures. Bake a height picture (Bump node) to a normal map.
- **Movement:** a file holds keyframes of objects, bones and shape keys. Movement from a constraint or a driver must be baked first, with Object > Animation > Bake Action and Visual Keying. Movement by a modifier, and Preserve Volume in the Armature modifier, cannot be held at all. A mesh that follows a hidden rig arrives without its skeleton, so show the rig.
- **Physics:** Ludic never plays it. Rigid bodies, cloth, soft bodies and sparks or other emitted particles are findings. Bake a rigid body to keyframes, and make the rest in the engine. Fluids, dynamic paint and simulation nodes make the result `unchecked`.
- **What has no faces:** hair and Grease Pencil drawings are left out. Model them with faces. Hair particles that show copies of a mesh, such as grass, do arrive.
- **Hiding with keyframes:** a file cannot hold it. Scale the object to 0 instead, or hide it in the engine.
- **Scripts:** Ludic never runs Python from a model file. A driver that needs it does nothing, and Ludic names it.
- **Parts that a clip leaves alone:** they keep the pose that Blender shows when you save the file. Clear the pose before you save if a clip should start from the rest pose.
- **Whose animation it is:** each rig or object gets only its own, and each clip plays alone, without other NLA tracks. Animations of hidden objects, cameras and other scenes are left out and listed under `animations_not_exported`. An animation made for a deleted object is a finding: choose it in the Action Editor for the object that should play it and press Stash. If the file does not say whose an animation is, every object that it fits gets it, and the result says so.

Rigs are exported in pose position, so a rig left in Rest Position still moves. Exported files do not contain the names of your folders. If a picture or a name in the model still does, Ludic reports it.

### What Ludic cannot tell

`unchecked` means that Ludic could not read or compare something, and `not_checked` says what. It is not a pass. Examples are compressed geometry, a text FBX, a file that was cut off, or a picture that is not beside its `.fbx` file. The limits are:

- Only a check of the `.blend` file finds modifiers that are turned off and shape keys that a modifier removes. A `.glb` file also hides faces with more than four corners. `check-model` lists these for every other file.
- A single flat surface that faces the wrong way cannot be detected.
- Ludic notices a damaged file when its parts do not fit together or contradict each other, not every damage. A few changed bytes in an `.fbx` file can pass. A `.glb` file has no checksum, so a larger damaged part can pass too, even with wrong movement, if its numbers still look possible. Export it again if you doubt a file.
- Movement is compared at up to four moments of each clip, for some points of each object, so a short movement between them can be missed. A very large model with many animations is compared in part, and the result names the rest.
- Movement of copies in a collection instance is held by a `.glb` file but not by an `.fbx` file.
- Until a clip plays, an animated rig in a `.glb` file stands in its rest position.
- Colours, lights and material settings other than pictures are not compared.
