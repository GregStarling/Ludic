---
id: LUDIC-M20
title: Proven Tools
category: method
license: CC-BY-4.0
stages: [1, 3, 4, 5, 8]
summary: Start from a proven open-source library instead of writing a system from scratch, choose it by where people will play the game, and never pick one that stops the creator selling their game.
---

# Proven Tools (`LUDIC-M20`)

Physics, collisions and vehicles are solved problems. Mature open-source libraries get the hard parts right: contacts between shapes, mass and friction, and fast objects that never pass through thin ones. An agent that writes these from scratch spends the creator's time rediscovering bugs those libraries fixed years ago. The same is true of navmeshes, noise, dialogue scripting, networking and much else a game needs.

So Ludic is opinionated. For each need and each platform it names one default, with the reasons. The creator can always choose something else. The default is a starting point, not a rule.

This page holds the rules and the defaults tables. The catalog entries live here (physics and vehicles, `TOOL-001` to `TOOL-008`) and in six pages:

| Page | Covers | Entries |
| :--- | :--- | :--- |
| [`LUDIC-T01` Movement, Combat and Enemy AI](../tools/movement-combat-ai.md) | Character controllers, platformer feel, melee, guns and projectiles, pathfinding, steering, behaviour trees, state machines | `TOOL-009`–`TOOL-020` |
| [`LUDIC-T02` Animation, Cameras, Input and Audio](../tools/animation-camera-input-audio.md) | Skeletal animation, IK, tweening, cameras, keyboard, gamepad and touch, sound and music | `TOOL-021`–`TOOL-043` |
| [`LUDIC-T03` Rendering, Effects and 2D Art](../tools/rendering-effects.md) | 2D and 3D in the browser, native frameworks, particles, pixel-art tools | `TOOL-044`–`TOOL-055` |
| [`LUDIC-T04` Tilemaps, Level Editing and Procedural Generation](../tools/levels-procgen.md) | Level editors, seeded random numbers, noise, dungeons | `TOOL-056`–`TOOL-067` |
| [`LUDIC-T05` Dialogue, Inventory, Saving and UI](../tools/story-data-ui.md) | Dialogue and story, inventories, save and load, menus, debug panels, ECS | `TOOL-068`–`TOOL-082` |
| [`LUDIC-T06` Multiplayer, Steam and Shipping](../tools/multiplayer-shipping.md) | Online play, rollback, Steam features, desktop wrappers for web games | `TOOL-083`–`TOOL-100` |

## The Library Handles the How, the Creator's Rules the What

A library decides how bodies touch. It does not decide how a hit should feel. That is the creator's taste (`LUDIC-M11`), and the two must be kept apart.

Configure the library to follow the creator's rules, and turn their sentences into tests (`LUDIC-M23`). In a street racer, one creator said a square hit should leave you at the speed of what you hit. With a physics library, that means making traffic bodies the player cannot push (kinematic) and giving the contact no bounce. A library left at its defaults does something else: two cars of equal mass, one at 120 and one at 80, both end near 100. Both are real choices. Build both and let the creator play them blind (`LUDIC-M06`).

Rules that are not physics stay in game code. A rumble strip that slows you more the longer you stay on it is a rule, not a contact.

Some games need no physics library at all. A road drawn Pole Position style is flat sprites scaled to look deep, with no 3D bodies, and a tile or turn grid has nothing to collide. Plain rules in game code are normal there.

## Rule or Library?

Many things a creator asks for are game rules, not libraries. Say so honestly instead of forcing a library onto them:

- **Running, jumping, platformer feel:** the creator's rules, written on the engine's character controller. No library knows how your jump should feel.
- **Fighting:** rules (when an attack starts, how long it hurts, how long you recover) plus the engine's overlap check.
- **Guns:** rules (spread, recoil, ammo) plus a raycast or a moving shape.
- **Enemy behaviour:** a state machine you write; a behaviour-tree library only when there are many behaviours to mix.
- **Inventory, crafting, economy:** data and rules.
- **Saving:** the platform's storage plus a version number on every save.

For these, the answer is "write the rules on the engine's built-in X", plus a reference implementation to study (`LUDIC-M15`) where a good one exists. A library is the answer when the problem is the same in every game: navmeshes, noise, audio playback, networking transport, dialogue scripting, level editors.

## First Question: Where Will People Play It?

Ask this in plain words before choosing any engine or library: on a phone, in a web browser, on a computer (Steam, itch.io), on a console, or in VR? The answer picks the engine, and the engine picks the tools.

| People will play it… | Default route | Why |
| :--- | :--- | :--- |
| In a web browser, on any device | three.js and Rapier, which `ludic new` starts on (see The Browser Starter below), with [genre starters](#browser-genre-starters) for racing, platformers and top-down action; Ludic's canvas starters for flat 2D toys | Nothing to install; phones play it too; fastest to test |
| As a phone app | Godot | Free, MIT, exports to iOS and Android, no fees |
| On a computer | Godot; Unreal for high-end 3D | Godot is free; Unreal's rendering suits "killer graphics" |
| On a console | Unity or Unreal | Console makers supply their kits to these directly; Godot reaches consoles through third-party porting services |

A game can start in the browser to find its feel and move to an engine later. Say so when you suggest it: the feel carries over, and the code mostly does not.

## The Browser Starter

`ludic new --platform browser` starts on the browser defaults: the `web-3d` starter draws with three.js (`TOOL-047`) and leaves every contact to Rapier (`TOOL-001`). Choose a canvas starter with `--template` only for a flat 2D toy.

- **Libraries are files, not packages.** The starter copies three.js 0.187.0 and `@dimforge/rapier3d-deterministic-compat` 0.21.0 into the game's own `vendor/` folder, each with its `LICENSE`, and the page loads them through an import map. There is nothing to install and no build step, and the licences go with every build. Both are recorded in the game's asset list (`ludic assets-check`); a person approves them before a release.
- **The rules run in Node too.** `rules.mjs` imports only Rapier, by its path, and steps the world at a fixed 1/60 s with no clock and no chance. Bots, tests, replays and the page play the same world. A reset builds the world again, so a run after a reset matches a fresh one. three.js and the page stay in `game.js`.
- **It fits Studio from the first day.** The stage keeps 16:9 and scales to the window or Studio's frame without scrolling. The page says "Starting the engine…" while Rapier loads, pauses on P or Esc, and after a loss waits for the player to press a key.
- **Adding a three.js addon:** copy its file from the same three.js version into `vendor/three/addons/`, with any file it imports, and import it as `three/addons/...`.

## The Profit Rule

Every default must let the creator sell their game, closed source, without asking anyone's permission.

| License | As a default? |
| :--- | :--- |
| MIT, Apache-2.0, BSD, zlib, Boost | Yes |
| MPL-2.0 | Yes. Changes to the library's own files must be shared, not the game. |
| LGPL | With care. Fine when linked as a separate library; hard on consoles and iOS. |
| GPL, AGPL | Never. The whole game would have to be released as GPL source, and console stores will not take it. Study it as a reference instead (`LUDIC-M15`). |
| Non-commercial, "for learning only" | Never. These forbid selling the game. |
| An engine's own license for its add-ons (Unity Companion License) | Yes, inside that engine. Unity's packages such as Cinemachine and the Input System use it; it covers games made with Unity and forbids building a competing product. |
| A tool's own free license (DOTween, PrimeTween, GSAP) | Not as a default. List it as an alternative with its terms stated, and only if it lets the creator sell the game. Read GSAP's terms before using it in a paid game (`TOOL-022`). |
| An editor that makes files but doesn't ship (Tiled and TrenchBroom are GPL) | Yes for making content. The license binds the program, not the levels you make with it. Load the files with a permissively licensed loader, and keep the editor's code out of the game. |

Engines with revenue terms are allowed, as long as you state the terms. As checked on the date below: Unity Personal is free while a company's yearly revenue and funding stay under $200,000, then paid seats apply. Unreal charges 5% of a product's lifetime gross revenue above $1 million, with sales on the Epic Games Store exempt. Godot is MIT, with no fees. Check the current terms before relying on them.

Art, sound and fonts follow the same rule (`LUDIC-M07`). Never use a "free download" copy of a paid asset. Those copies are licensed for testing only, if at all.

## Paid Tools

- **Open source first.** Recommend a paid tool only when no free option meets the need, and write down why.
- **Label it as paid,** with its price and the date you checked it.
- **No money changes the order.** Ludic earns nothing from any recommendation. If that ever changes, every such link is labelled wherever it appears, including when an agent repeats it, and the rules above still decide the ranking.

## What Ludic Checks Before Recommending

1. **License.** The profit rule above.
2. **Determinism.** Ludic's bots, replays and rewind need the same inputs to give the same result. Same-machine determinism is enough for local testing. Cross-platform determinism is needed when replays move between computers, or for online play that sends only inputs. Two traps outside any library: the browser's `Math.random()` cannot be seeded, so use a seeded generator for anything that affects play (`LUDIC-T04`); and anything timed (tweens, smoothing, cooldowns) must run on the game's own clock, not the wall clock. Where an entry says nothing about determinism, Ludic has not checked it.
3. **Platforms.** Where it runs, and how it gets there (native code, WebAssembly, an engine plugin).
4. **Alive.** Recent releases and an active issue tracker.
5. **Documented.** An agent can learn it from its documentation and examples.

## Browser Genre Starters

Three more starters begin on the same libraries, set up the same way as The Browser Starter above (vendored files with their licences, an import map, asset records): `ludic new --platform browser --template web-racing`, `web-platformer` or `web-top-down-3d`. Pick one when the game is one of these genres, so the creator starts from a playing game instead of hand-written physics.

| Starter | What it is | What its three versions ask |
| :--- | :--- | :--- |
| `web-racing` | Behind the car on a curving three-lane night road: traffic, roadside poles, rumble strips, checkpoints and a clock. The chase camera never rolls. Traffic is kinematic and contacts have no bounce and no friction, so a square hit leaves you at the other car's speed and a square pole hit stops you. The car's corners are cut back, so a clip glances off. | How the car takes a corner: grips, slides wide, or heavy and fastest flat out. Each version has its own starting clock, so all three are equally fair. |
| `web-platformer` | Run and jump to a flag, drawn in 3D from the side, on Rapier's character controller. Coyote time, jump buffering and a short hop when the key is let go are rules in `rules.mjs`. | How a jump feels: snappy, floaty, or heavy. |
| `web-top-down-3d` | Cross an arena past patrolling guards and dash through a laser fence. You slide along walls, and Rapier's sensors report what touches you. The older `web-top-down` keeps its hand-written movement. | How moving and dashing feel: tight, weighty, or slippery. |

**Why the platformer is 3D from the side.** All three starters share one pair of libraries, both proven in a real game. Rapier's 3D character controller handles the platformer's collisions, and a side camera gives the 2D view. Rapier 2D would mean a second physics build that no Ludic game has used yet. A flat 2D platformer with hand-written rules is still `web-canvas`.

**Built for Ludic's checks.** Each starter's `rules.mjs` imports only Rapier, by a relative path, because Node has no import map. Bots, tests and the drive file therefore play exactly the rules the page plays. `sim.mjs` holds a driver that knows the level (`driverChoice`), and Ludic's greedy bot follows it. `ludic sim` wins with it on all three versions, and `ludic/drive.json` wins the first version in the browser. After changing the level, change the driver to suit it, then record a new drive with `node sim.mjs drive > ludic/drive.json`. The page scales to fit Studio at 16:9, says "Starting the engine…" while it loads, pauses on P or Esc, waits for Enter after a win or a loss, and never shows which version is playing, so blind rounds stay blind.

Each entry records the date it was checked. Recheck any entry more than a year old before relying on it.

Engine built-ins named in the tables are what each engine documents. Ludic read Godot's class reference for deprecated and experimental markers, and checked Unity's package versions. For Unreal, only StateTree, Common UI, Control Rig and networking (not marked experimental) and the Mover plugin (experimental) were checked; Epic's site blocked the rest. Check the status of any other Unreal feature for your engine version.

## Defaults: Physics and Vehicles

| Need | Browser | Godot | Unity | Unreal | Native C/C++ |
| :--- | :--- | :--- | :--- | :--- | :--- |
| 2D physics | `TOOL-001` Rapier 2D | Built-in 2D physics | Built-in 2D physics | — | `TOOL-002` Box2D v3 |
| 3D physics | `TOOL-001` Rapier 3D | `TOOL-003` Jolt (a project setting) | Built-in (PhysX, `TOOL-004`) | Built-in (Chaos) | `TOOL-003` Jolt |
| Arcade car | Rapier's vehicle controller, or game rules on kinematic bodies | Built-in `VehicleBody3D` | Built-in `WheelCollider`; `TOOL-007` if that can't reach the feel | `TOOL-006` Chaos Vehicles | `TOOL-003` Jolt vehicles |
| Road drawn Pole Position style | No library: game rules | — | — | — | — |
| Soft-body crashes (bending metal) | None recommended yet | None recommended yet | None recommended yet | `TOOL-006` Chaos Modular Vehicles (partly) | Study `TOOL-008`; don't ship its code |
| Simulation car | The tire model matters more than the physics library. Ludic has no free drop-in to recommend yet; build arcade-first and add tire realism step by step (`VOC-015`). | | | | |

## Defaults: Movement, Combat and Enemy AI

"Rules" means the creator's rules in game code (see Rule or Library above). Entries and engine notes: [`LUDIC-T01`](../tools/movement-combat-ai.md).

| Need | Browser | Godot | Unity | Unreal | Native C/C++ |
| :--- | :--- | :--- | :--- | :--- | :--- |
| Running and jumping | Rules on Rapier's character controller (`TOOL-001`), or on a tile grid | Rules on `CharacterBody2D/3D` | Rules on `CharacterController` | Rules on `CharacterMovementComponent` | Rules on Jolt `CharacterVirtual` (`TOOL-003`) |
| Platformer feel to study | `TOOL-009` Celeste player code | `TOOL-009` | `TOOL-010` Ultimate 2D Controller | `TOOL-009` | `TOOL-009` |
| Melee hits | Rules + overlap tests | Rules + `Area2D/3D` | Rules + `Physics.OverlapBox` | Rules + overlap queries | Rules + physics queries |
| Guns and projectiles | Rules + raycasts | Rules + `RayCast` nodes | Rules + `Physics.Raycast` | Rules + line traces | Rules + physics raycasts |
| Navmesh pathfinding | `TOOL-011` recast-navigation-js | Built-in navigation | AI Navigation package | Built-in Navigation System | `TOOL-013` Recast & Detour |
| Grid pathfinding | Write A* | Built-in `AStarGrid2D` | Write A* | Write A*, or a navmesh | Write A* |
| State machines | Write it | Write it, or `TOOL-017` LimboAI | Write it | StateTree | Write it |
| Behaviour trees | `TOOL-016` mistreevous | `TOOL-017` LimboAI | Unity Behavior package | Built-in Behavior Trees | `TOOL-019` BehaviorTree.CPP |
| Steering and flocking | `TOOL-015` Yuka, or write it | Write it | Write it | Write it | Write it |

## Defaults: Animation, Cameras, Input and Audio

Entries and engine notes: [`LUDIC-T02`](../tools/animation-camera-input-audio.md).

| Need | Browser | Godot | Unity | Unreal | Native C/C++ |
| :--- | :--- | :--- | :--- | :--- | :--- |
| 3D skeletal animation | three.js `AnimationMixer` | Built-in `AnimationTree` | Built-in Animator | Animation Blueprints | `TOOL-029` ozz-animation |
| 2D bone animation | `TOOL-028` Rive (free with splash screen); `TOOL-027` Spine (paid) | Built-in `Skeleton2D` | 2D Animation package | Sprite sheets | Sprite sheets; `TOOL-027` Spine (paid) |
| IK | three.js `CCDIKSolver` | `TwoBoneIK3D` and other IK modifiers | Animation Rigging package | Control Rig and IK Rig | `TOOL-029` ozz-animation |
| Tweening | `TOOL-021` tween.js | Built-in `Tween` | `TOOL-023` LitMotion | Timelines | `TOOL-026` tweeny |
| Cameras | Rules (follow, dead zone); `TOOL-030` for orbit views | `Camera2D`; `TOOL-031` Phantom Camera | `TOOL-032` Cinemachine | Spring arm + camera | Rules |
| Keyboard, gamepad, touch | Built-in browser APIs; `TOOL-035` nipplejs for a touch joystick | Built-in Input Map | Input System package | Enhanced Input | `TOOL-033` SDL3 |
| Sound and music | `TOOL-036` howler.js; `TOOL-037` Tone.js for generated music | Built-in | Built-in | Built-in | `TOOL-038` miniaudio |
| Adaptive music middleware | — | — | `TOOL-041` FMOD or `TOOL-042` Wwise (paid; free below limits) | `TOOL-041` or `TOOL-042` | `TOOL-041` or `TOOL-042` |

## Defaults: Rendering and Effects

Engines draw the game themselves. Entries: [`LUDIC-T03`](../tools/rendering-effects.md).

| Need | Browser | Godot | Unity | Unreal | Native C/C++ |
| :--- | :--- | :--- | :--- | :--- | :--- |
| 2D drawing | Canvas 2D with Ludic's starters; `TOOL-044` Phaser when the game outgrows it | Built-in | Built-in | Paper2D | `TOOL-050` raylib |
| 3D drawing | `TOOL-047` three.js | Built-in | Built-in | Built-in | `TOOL-050` raylib |
| Particles | Phaser built-in; `TOOL-051` three.quarks for three.js | `GPUParticles2D/3D` | Particle System or VFX Graph | Niagara | `TOOL-053` Effekseer |
| Making pixel art | `TOOL-054` Pixelorama on any platform; `TOOL-055` Aseprite (paid) | | | | |

## Defaults: Levels and Procedural Generation

Entries: [`LUDIC-T04`](../tools/levels-procgen.md).

| Need | Browser | Godot | Unity | Unreal | Native C/C++ |
| :--- | :--- | :--- | :--- | :--- | :--- |
| 2D tilemaps and levels | `TOOL-056` LDtk (Phaser also reads `TOOL-057` Tiled) | Built-in `TileMapLayer` | Built-in Tilemap | Paper2D tile maps | `TOOL-056` LDtk, or `TOOL-057` Tiled with `TOOL-058` tmxlite |
| 3D levels from blocks | — | `TOOL-059` TrenchBroom with `TOOL-060` func_godot | Built-in editor | Built-in editor | — |
| Seeded random numbers | Write a 10-line generator; `TOOL-067` pure-rand | `RandomNumberGenerator` | `Unity.Mathematics.Random` | `FRandomStream` | Write it |
| Noise | `TOOL-062` simplex-noise | Built-in `FastNoiseLite` | `Mathf.PerlinNoise`, or `TOOL-061` | Material and PCG noise | `TOOL-061` FastNoiseLite |
| Dungeons and maps | Rules; `TOOL-063` rot.js | Rules; `TOOL-065` Gaea | Rules; `TOOL-066` Edgar | Rules; PCG framework for scenery | Rules; study `TOOL-064` |

## Defaults: Dialogue, Inventory, Saving and UI

Entries: [`LUDIC-T05`](../tools/story-data-ui.md).

| Need | Browser | Godot | Unity | Unreal | Native C/C++ |
| :--- | :--- | :--- | :--- | :--- | :--- |
| Dialogue and branching story | `TOOL-068` ink with `TOOL-069` inkjs | `TOOL-071` Dialogue Manager | `TOOL-070` Yarn Spinner | `TOOL-072` Inkpot | `TOOL-073` inkcpp |
| Inventory | Rules | Rules; `TOOL-074` GLoot | Rules | Rules | Rules |
| Save and load | JSON in `localStorage`; `TOOL-075` idb-keyval for large saves | `FileAccess` and JSON | `JsonUtility` | `SaveGame` | `TOOL-076` nlohmann/json |
| Menus and HUD | HTML and CSS over the canvas | `Control` nodes | UI Toolkit | UMG with Common UI | `TOOL-078` RmlUi |
| Debug and tuning panels | `TOOL-079` lil-gui; Ludic Studio (`LUDIC-M06`) | The editor while the game runs | The editor while the game runs | The editor while the game runs | `TOOL-077` Dear ImGui |

## Defaults: Multiplayer, Steam and Shipping

Ask first whether the game needs to be online at all. Entries: [`LUDIC-T06`](../tools/multiplayer-shipping.md).

| Need | Browser | Godot | Unity | Unreal | Native C/C++ |
| :--- | :--- | :--- | :--- | :--- | :--- |
| Online play, server in charge | `TOOL-083` Colyseus | Built-in multiplayer; `TOOL-087` netfox | `TOOL-088` Netcode for GameObjects | Built-in replication | `TOOL-091` GameNetworkingSockets |
| Peer-to-peer, a few players | `TOOL-084` PeerJS | Built-in (ENet or WebRTC) | `TOOL-088` | Built-in | `TOOL-092` ENet |
| Rollback | Gap | `TOOL-087` netfox | None found | Not checked | `TOOL-094` GGPO |
| Steam features | `TOOL-100` steamworks.js (Electron builds; quiet) | `TOOL-095` GodotSteam | `TOOL-096` Steamworks.NET | Built-in Steam subsystem | Steamworks SDK |
| A web game as a desktop app | `TOOL-098` Electron; `TOOL-099` Tauri | — | — | — | — |

## Gaps: Common Requests With No Good Free Tool Yet

Say so plainly when a creator asks for one of these, and offer the honest route.

- **Simulation car tire model.** Build arcade-first (`VOC-015`).
- **Soft-body crashes (bending metal)** outside Unreal. Study `TOOL-008`.
- **Rollback netcode in the browser and Unity.** `TOOL-086` netplayjs is quiet, and a quick search found nothing maintained for Unity. Unreal was not checked; its Mover plugin is experimental. Build deterministic simulation first.
- **2D bone animation in the browser with no cost or branding.** Rive's free tier shows a splash screen and Spine is paid. Sprite sheets are the free route.
- **Adaptive music middleware that is open source.** FMOD and Wwise are free only below their limits.
- **Steam features for a wrapped browser game.** `TOOL-100` steamworks.js covers Electron but is quiet; nothing was found for Tauri.
- **Free hosting for online games.** Servers and relays usually cost money; Ludic has not checked any free tier.
- **A maintained 2D platformer controller for Unity.** A quick search found only reference code (`TOOL-010`).
- **Inventory, melee combat and character feel.** No library by design: these are rules.

**When a creator's request is not covered.** Help them first: research a tool under the rules on this page, or say it is a rule they write. Then note the need with `ludic gap-add --need "<what is missing, in general terms>"`. The note stays on the creator's computer (`~/.ludic/gaps.json`) and holds only that short need, the platform and any tool found, never their words or game details. To get it added for everyone, the creator runs `ludic gap-send <GAP-ID>` in their own terminal. Ludic shows exactly what would be sent and asks every time, and on a yes opens a pre-filled request on Ludic's GitHub, which they submit themselves. An agent can note a gap but never send one. The maintainers check each request with the same rules before it joins this catalog.

## Catalog

### TOOL-001: Rapier (2D and 3D)
- **Use it for:** physics in browser games, 2D or 3D. The browser default.
- **Platforms:** browser (WebAssembly, npm `@dimforge/rapier2d` / `@dimforge/rapier3d`); also Rust.
- **License:** Apache-2.0.
- **Alive:** npm 0.21.0, 2026-09-25. The JavaScript bindings moved into the main Rapier repository (`typescript` folder); the old `rapier.js` repository is archived.
- **Determinism:** the standard builds are deterministic on the same machine. The `-deterministic` packages are deterministic across platforms, and slower.
- **Vehicles:** includes a ray-cast vehicle controller (`DynamicRayCastVehicleController`, ported from Bullet's). It is barely documented, so start from a working example.
- **Watch out:** some bundlers struggle with the `.wasm` file; the `-compat` packages avoid that. `Math.sin` and `Math.cos` in your own code can differ between platforms and break cross-platform determinism.
- **In Ludic:** the `web-3d` starter ships `@dimforge/rapier3d-deterministic-compat` 0.21.0 in `vendor/rapier/`; the same world steps identically in Node and Chrome.
- **Checked:** 2026-12-18, [rapier.rs determinism](https://rapier.rs/docs/user_guides/javascript/determinism), [vehicle controller](https://rapier.rs/javascript3d/classes/DynamicRayCastVehicleController.html).

### TOOL-002: Box2D v3
- **Use it for:** 2D physics in native code, and the reference 2D engine.
- **Platforms:** C library; most engines' 2D physics descend from Box2D.
- **License:** MIT.
- **Determinism:** cross-platform, as tested by its author on x64 and ARM.
- **In the browser:** planck.js is an MIT JavaScript port of the older Box2D v2, deterministic only within one JavaScript runtime. Prefer Rapier 2D.
- **Checked:** 2026-12-18, [Box2D determinism](https://box2d.org/posts/2024/08/determinism/), [repository](https://github.com/erincatto/box2d).

### TOOL-003: Jolt Physics
- **Use it for:** 3D physics in native games and in Godot. Fast, with wheeled, tracked and motorcycle vehicles built in.
- **Platforms:** C++; built into Godot from 4.4 as an alternative 3D engine (marked experimental there at first; check your version); JoltPhysics.js for the browser (WebAssembly, MIT).
- **License:** MIT.
- **Determinism:** deterministic, with a build option for cross-platform results.
- **Watch out:** JoltPhysics.js needs objects freed by hand.
- **Checked:** 2026-12-18, [repository](https://github.com/jrouwe/JoltPhysics), [Godot docs](https://docs.godotengine.org/en/stable/tutorials/physics/using_jolt_physics.html), [JoltPhysics.js](https://jrouwe.github.io/JoltPhysics.js).

### TOOL-004: PhysX 5
- **Use it for:** 3D physics when you're already on an engine built on it, such as Unity's 3D physics.
- **License:** BSD-3 for the CPU source.
- **Determinism:** not confirmed by Ludic. Check its documentation before relying on replays.
- **Why not a default:** for native code, Jolt covers the same ground and states its determinism.
- **Checked:** 2026-12-18, [NVIDIA's announcement](https://developer.nvidia.com/blog/open-source-simulation-expands-with-nvidia-physx-5-release).

### TOOL-005: Havok for the Web (Babylon.js)
- **Use it for:** 3D physics in a game already built on Babylon.js.
- **License:** described by the Babylon.js team as free, including for commercial use. The WebAssembly module is closed source and thinly documented.
- **Watch out:** Havok for Unity is a different, paid product.
- **Checked:** 2026-12-18, [npm package](https://www.npmjs.com/package/@babylonjs/havok).

### TOOL-006: Chaos Vehicles and Chaos Modular Vehicles (Unreal)
- **Use it for:** cars in Unreal. The modular system also covers vehicles built from parts and their destruction.
- **License:** part of Unreal (see the profit rule for Unreal's royalty).
- **Watch out:** the plugins sit in Unreal's Experimental folder, and Epic advises against shipping experimental features. Check the status for your engine version.
- **Checked:** 2026-12-18, [Epic's overview](https://dev.epicgames.com/documentation/unreal-engine/chaos-modular-vehicles-overview).

### TOOL-007: NWH Vehicle Physics 2 (Unity) — paid
- **Use it for:** detailed car handling in Unity, when the built-in `WheelCollider` can't reach the feel.
- **Price:** $60 on the Unity Asset Store when checked.
- **Why paid is allowed here:** Unity has no free vehicle system of this depth. Try the built-in wheels first.
- **Checked:** 2026-12-18, [Asset Store](https://assetstore.unity.com/packages/tools/physics/nwh-vehicle-physics-2-166252).

### TOOL-008: Rigs of Rods — reference only
- **What it is:** a soft-body vehicle simulator, where cars are springs and masses that bend and break.
- **License:** GPL-3.0. Building a game on its code would force the whole game to be GPL, so study how it works (`LUDIC-M15`) and write your own.
- **Checked:** 2026-12-18, [repository](https://github.com/RigsOfRods/rigs-of-rods).
