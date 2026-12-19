---
id: LUDIC-T01
title: "Proven Tools: Movement, Combat and Enemy AI"
category: method
license: CC-BY-4.0
stages: [3, 4, 5, 6, 8]
summary: What to use for character controllers, platformer feel, melee hits, guns and projectiles, pathfinding, steering, behaviour trees and state machines, per platform, with licenses checked.
---

# Proven Tools: Movement, Combat and Enemy AI (`LUDIC-T01`)

Part of the Proven Tools catalog. The rules (where people will play, the profit rule, what Ludic checks) and the defaults tables live in the hub, [`LUDIC-M20`](../methods/proven-tools.md). This page holds the entries.

Unless an entry says otherwise, Ludic has not checked the tool's determinism. Test it before relying on replays or rewind.

## Contents

- Running, jumping and character controllers
- Melee combat and hitboxes
- Guns, projectiles and hitscan
- Enemy AI: pathfinding and navmesh
- Enemy AI: steering, behaviour trees and state machines
- Catalog entries `TOOL-009` to `TOOL-020`

## Running, Jumping and Character Controllers

**Rules, not a library.** How a character runs, jumps and lands is the game's feel, and it is the creator's to tune (`LUDIC-M11`). No library knows that your jump should hang at the top or that you can turn in mid-air. What a tool can give you is the boring part underneath: moving a shape through the level without sinking into walls, sliding along slopes, and stepping up stairs. That is a **character controller**. Write the feel as your own code on top of one.

Use the engine's controller:

- **Browser:** Rapier's character controller (`TOOL-001`), or your own code on a tile grid when the game is 2D and blocky. Ludic's web starters are plain JavaScript and need no library for this. [Rapier guide](https://rapier.rs/docs/user_guides/javascript/character_controller).
- **Godot:** `CharacterBody2D` and `CharacterBody3D` with `move_and_slide()`. [Docs](https://docs.godotengine.org/en/stable/classes/class_characterbody2d.html).
- **Unity:** the built-in `CharacterController` component for 3D. [Docs](https://docs.unity3d.com/Manual/class-CharacterController.html). For 2D, a kinematic `Rigidbody2D` with your own collision checks.
- **Unreal:** the `CharacterMovementComponent` that comes with the Character class. [Docs](https://dev.epicgames.com/documentation/en-us/unreal-engine/character-movement-component-in-unreal-engine). Its successor, the Mover plugin, is marked experimental by Epic as of 5.9, so don't build on it yet.
- **Native C/C++:** Jolt's `CharacterVirtual` (`TOOL-003`), or your own swept collision on Box2D shapes (`TOOL-002`).

Then study how shipped games did the feel. Two readable reference implementations: Celeste's player code (`TOOL-009`) and a small Unity 2D controller (`TOOL-010`). Copy the ideas, coyote time and jump buffering among them, not the numbers. Reference study is `LUDIC-M15`.

**Spellbook:** `VOC-001` coyote time, `VOC-002` input buffering, `VOC-003` variable jump height, `VOC-004` acceleration and momentum, `VOC-008` traversal verbs, `VOC-009` corner correction, `VOC-014` kinematic vs rigid bodies.

## Melee Combat and Hitboxes

**Rules plus hit detection.** A sword swing is game rules (when the attack starts, how long it is dangerous, how long the player is stuck recovering) and a check for whether one shape overlaps another during the dangerous frames. No library writes the rules for you. Every engine already has the overlap check:

- **Browser:** Rapier intersection queries (`TOOL-001`), or rectangle and circle overlap tests in your own code for 2D. Those are a few lines and need no library.
- **Godot:** `Area2D` and `Area3D` for hitboxes and hurtboxes, or `ShapeCast` for a one-frame sweep. [Docs](https://docs.godotengine.org/en/stable/classes/class_area2d.html).
- **Unity:** `Physics.OverlapBox` / `Physics2D.OverlapBox` during the active frames, or trigger colliders.
- **Unreal:** overlap and sweep queries on collision components.
- **Native:** your physics library's overlap queries (`TOOL-002`, `TOOL-003`).

Keep hit detection on the game's fixed step, not the frame rate, so a fast swing never skips over a target and replays stay the same (`VOC-059`).

**Spellbook:** `VOC-016` action phases, `VOC-017` hit stop, `VOC-018` hitboxes and hurtboxes, `VOC-019` telegraphs, `VOC-021` parry, `VOC-022` i-frames, `VOC-023` knockback, `VOC-024` combos, `VOC-082` disarm, `VOC-088` grab and throw.

## Guns, Projectiles and Hitscan

**Rules plus a ray or a body.** Hitscan (the bullet arrives instantly) is one raycast. A visible projectile is a small moving shape checked each step; fast ones need continuous collision detection or a raycast from the last position to the new one, or they pass through thin walls. Recoil, spread, ammo and damage are rules. Every engine and physics library in the hub has raycasts and shape casts; no extra library is needed.

- **Godot:** `RayCast3D` / `RayCast2D` nodes, or `PhysicsDirectSpaceState3D.intersect_ray()` in code. [Docs](https://docs.godotengine.org/en/stable/classes/class_raycast3d.html).
- **Unity:** `Physics.Raycast`; set fast rigidbodies to continuous collision detection.
- **Unreal:** line traces (`LineTraceByChannel`).
- **Browser and native:** the physics library's ray and shape casts (`TOOL-001`, `TOOL-002`, `TOOL-003`).

Reuse projectile objects instead of creating and destroying hundreds a second (pooling) once there are many on screen.

**Spellbook:** `VOC-013` aim assist and raycasts, `VOC-027` projectiles and hitscan, `VOC-014` continuous collision detection.

## Enemy AI: Pathfinding and Navmesh

**A library pays off here.** Finding a route around obstacles is a solved problem. On a tile grid, A* is short enough to write and test yourself. On free 3D ground, use a navmesh (a map of walkable surfaces), and don't write the navmesh builder yourself.

- **Browser:** `TOOL-011` recast-navigation-js for navmeshes; write A* for tile grids (`TOOL-014` exists but is quiet).
- **Godot:** built-in navigation (`NavigationRegion2D/3D`, `NavigationAgent2D/3D`) and `AStarGrid2D` for grids. Godot 4.8's class reference marks the navigation region and agent nodes as experimental, meaning their API may change; they are still the default. [Docs](https://docs.godotengine.org/en/stable/tutorials/navigation/navigation_introduction_2d.html), [AStarGrid2D](https://docs.godotengine.org/en/stable/classes/class_astargrid2d.html).
- **Unity:** the AI Navigation package (`NavMeshSurface`, `NavMeshAgent`). [Docs](https://docs.unity3d.com/Packages/com.unity.ai.navigation@2.0/manual/index.html).
- **Unreal:** the built-in Navigation System. [Docs](https://dev.epicgames.com/documentation/en-us/unreal-engine/navigation-system-in-unreal-engine).
- **Native:** `TOOL-013` Recast & Detour.

**Spellbook:** `VOC-054` pathfinding, navmesh and local avoidance, `VOC-055` encounter directors.

## Enemy AI: Steering, Behaviour Trees and State Machines

**Mostly rules.** What an enemy wants and how it decides is design. A guard with three moods (patrol, chase, search) is a **state machine**: a variable and a switch statement. Write that yourself. Reach for a **behaviour tree** library only when enemies have many behaviours that need to be mixed and reused, and when a visual editor helps the creator read them. Steering (seek, flee, arrive, wander, flocking) is a handful of vector formulas from Craig Reynolds' work; write them or take them from `TOOL-015`.

- **Browser:** your own state machine; `TOOL-016` mistreevous if a behaviour tree is needed; `TOOL-015` Yuka for steering.
- **Godot:** `TOOL-017` LimboAI (behaviour trees and state machines, with an editor). `TOOL-018` Beehave is the alternative.
- **Unity:** the Unity Behavior package (`com.unity.behavior`, a visual behaviour-graph editor from Unity, version 1.0.17 when checked). [Docs](https://docs.unity3d.com/Packages/com.unity.behavior@1.0/manual/index.html). `TOOL-020` NPBehave if you'd rather write trees in code.
- **Unreal:** built-in Behavior Trees, and StateTree (not marked experimental in Epic's documentation when checked). [Behavior Trees](https://dev.epicgames.com/documentation/en-us/unreal-engine/behavior-trees-in-unreal-engine), [StateTree](https://dev.epicgames.com/documentation/en-us/unreal-engine/state-tree-in-unreal-engine).
- **Native:** your own state machine; `TOOL-019` BehaviorTree.CPP when a tree is needed.

**Spellbook:** `VOC-052` perception and suspicion, `VOC-053` FSM, behaviour tree, utility AI, GOAP, `VOC-056` schedules and routines, `VOC-029` attack patterns.

## Catalog

### TOOL-009: Celeste player code — reference only
- **What it is:** the player-movement class from Celeste, released by its developers as a learning resource. A widely studied example of forgiving platformer controls.
- **License:** MIT for the code in the repository. The game and its art are not included.
- **Alive:** the repository is archived (read-only); the code will not change.
- **Use it as:** a reference for coyote time, jump buffering, corner correction and dash handling. It depends on the developers' own engine, so it is not a drop-in.
- **Checked:** 2026-12-18, [repository](https://github.com/NoelFB/Celeste).

### TOOL-010: Ultimate 2D Controller (Unity) — reference
- **What it is:** a small, readable 2D platformer controller for Unity by Tarodev.
- **License:** MIT.
- **Alive:** last commit October 2023, no tagged releases. Treat it as a finished example rather than a maintained package.
- **Checked:** 2026-12-18, [repository](https://github.com/Matthew-J-Spencer/Ultimate-2D-Controller).

### TOOL-011: recast-navigation-js
- **Use it for:** navmesh pathfinding in browser games, including crowds of agents. The browser default for navmesh. Works with three.js and Babylon.js.
- **Platforms:** browser (WebAssembly build of Recast & Detour, `TOOL-013`), npm `recast-navigation`.
- **License:** MIT (Recast & Detour underneath are zlib).
- **Alive:** release 0.44.0, 2026-10-30.
- **Checked:** 2026-12-18, [repository](https://github.com/isaac-mason/recast-navigation-js).

### TOOL-012: navcat — alternative, young
- **Use it for:** navmesh pathfinding in plain JavaScript, with no WebAssembly. Same author as `TOOL-011`.
- **License:** MIT.
- **Alive:** npm 0.4.1, 2026-05-06, with commits in December 2026. Version 0.x: expect breaking changes.
- **Checked:** 2026-12-18, [repository](https://github.com/isaac-mason/navcat).

### TOOL-013: Recast & Detour
- **Use it for:** navmesh building (Recast) and pathfinding and crowds (Detour) in native games. The long-standing open-source navmesh library.
- **Platforms:** C++.
- **License:** zlib.
- **Alive:** last release v1.6.0 in May 2023, with commits into 2026. Mature and slow-moving.
- **Checked:** 2026-12-18, [repository](https://github.com/recastnavigation/recastnavigation).

### TOOL-014: EasyStar.js — quiet
- **Use it for:** A* on a tile grid in the browser, if you'd rather not write it.
- **License:** MIT.
- **Alive:** last npm release 0.4.4 in October 2020. Small and simple enough that this matters less, but A* is short enough to write and test yourself, and Ludic prefers that. PathFinding.js (MIT, last npm release 2022) is in the same state.
- **Checked:** 2026-12-18, [repository](https://github.com/prettymuchbryce/easystarjs), [PathFinding.js](https://github.com/qiao/PathFinding.js).

### TOOL-015: Yuka
- **Use it for:** steering behaviours, state machines, goal-driven agents, perception and navmesh movement in browser games. Pairs with three.js.
- **License:** MIT.
- **Alive:** the repository has commits in December 2026, but the last npm release is 0.7.8 from September 2022. Install from the repository or copy the parts you need.
- **Checked:** 2026-12-18, [repository](https://github.com/Mugen87/yuka).

### TOOL-016: mistreevous
- **Use it for:** behaviour trees in JavaScript or TypeScript, defined in a small text format or JSON.
- **License:** MIT.
- **Alive:** release 4.3.1, July 2025; commits in December 2026.
- **Checked:** 2026-12-18, [repository](https://github.com/nikkorn/mistreevous).

### TOOL-017: LimboAI (Godot)
- **Use it for:** behaviour trees and hierarchical state machines in Godot, with a visual editor and debugger. The Godot default.
- **Platforms:** Godot 4, as a GDExtension or a custom engine module.
- **License:** MIT.
- **Alive:** release v1.9.0, 2026-12-12.
- **Checked:** 2026-12-18, [repository](https://github.com/limbonaut/limboai).

### TOOL-018: Beehave (Godot) — alternative
- **Use it for:** behaviour trees built from nodes in the Godot scene tree, in plain GDScript.
- **License:** MIT.
- **Alive:** release v2.9.3, 2026-08-18.
- **Checked:** 2026-12-18, [repository](https://github.com/bitbrain/beehave).

### TOOL-019: BehaviorTree.CPP
- **Use it for:** behaviour trees in native C++, with XML trees and a separate visual editor (Groot). Built for robotics, used in games too.
- **License:** MIT. Check the license of the Groot editor separately before relying on it.
- **Alive:** release 4.11.0, 2026-11-08.
- **Checked:** 2026-12-18, [repository](https://github.com/BehaviorTree/BehaviorTree.CPP).

### TOOL-020: NPBehave (Unity) — alternative
- **Use it for:** behaviour trees written in C# code in Unity, when you don't want a visual editor.
- **License:** MIT.
- **Alive:** release 1.3.0, March 2025.
- **Checked:** 2026-12-18, [repository](https://github.com/meniku/NPBehave).
