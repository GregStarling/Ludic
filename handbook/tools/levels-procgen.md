---
id: LUDIC-T04
title: "Proven Tools: Tilemaps, Level Editing and Procedural Generation"
category: method
license: CC-BY-4.0
stages: [3, 5, 6, 8]
summary: What to use for tilemaps and level editors, noise, dungeon and map generation, and seeded random numbers, per platform, with licenses checked.
---

# Proven Tools: Tilemaps, Level Editing and Procedural Generation (`LUDIC-T04`)

Part of the Proven Tools catalog. The rules and the defaults tables live in the hub, [`LUDIC-M20`](../methods/proven-tools.md).

## Contents

- Tilemaps and level editors
- Seeded random numbers
- Noise
- Dungeons and maps
- Catalog entries `TOOL-056` to `TOOL-067`

## Tilemaps and Level Editors

**Use an editor; don't build one.** Laying out levels by hand in code is slow, and a level editor is a large project of its own. Engines have tilemap editors built in. For browser and native games, a standalone editor saves the level as a file your game loads.

- **Browser and native 2D:** `TOOL-056` LDtk (MIT) is the default. `TOOL-057` Tiled is the long-standing alternative, and Phaser loads Tiled maps directly.
- **Godot:** built-in `TileMapLayer` nodes. The older `TileMap` node is deprecated in Godot 4.8; use one `TileMapLayer` per layer. [Docs](https://docs.godotengine.org/en/stable/tutorials/2d/using_tilemaps.html). Community importers for LDtk and Tiled maps exist; check their licenses.
- **Unity:** the built-in Tilemap system. [Docs](https://docs.unity3d.com/Manual/tilemaps/tilemaps-landing.html).
- **Unreal:** Paper2D tile maps for 2D; for 3D, the level editor itself.
- **Native:** `TOOL-058` tmxlite loads Tiled maps; LDtk saves plain JSON that any JSON library reads (`TOOL-076`).
- **3D levels built from blocks (boomer-shooter style) in Godot:** `TOOL-059` TrenchBroom with `TOOL-060` func_godot.

**GPL editors are fine for authoring.** Tiled and TrenchBroom are GPL programs. The profit rule is about code that ships inside your game. A map file you made with a GPL editor is your work, and loaders like tmxlite (zlib) and libtiled (BSD) keep GPL code out of the game. Don't copy the editor's own source into the game.

**Spellbook:** `VOC-047` level topology, `VOC-048` landmarks and signposting, `VOC-006` grid vs continuous movement.

## Seeded Random Numbers

**Write it; it is ten lines.** Procedural generation, replays and bots all need random numbers that repeat from a seed. The browser's `Math.random()` cannot be seeded, so never use it for anything that affects play. A small seeded generator (such as sfc32 or mulberry32) is about ten lines of code, gives the same numbers on every machine because it uses integer maths, and needs no library. If you'd rather install one, `TOOL-067` pure-rand. Engines have seeded generators built in: Godot's `RandomNumberGenerator`, Unity's `Unity.Mathematics.Random`, and Unreal's `FRandomStream`.

Ludic has not checked whether the engines' generators give the same sequence on every platform. Test before relying on that for online play.

## Noise

**Use a library.** Noise (Perlin, simplex, cellular) makes natural-looking terrain, clouds and variation.

- **Browser:** `TOOL-062` simplex-noise, or the JavaScript version of `TOOL-061` FastNoiseLite.
- **Godot:** built-in `FastNoiseLite` resource (the same library). [Docs](https://docs.godotengine.org/en/stable/classes/class_fastnoiselite.html).
- **Unity:** `Mathf.PerlinNoise`, or `noise.snoise` in the Unity.Mathematics package; or the C# version of `TOOL-061`.
- **Unreal:** noise nodes in materials and in the PCG framework.
- **Native:** `TOOL-061` FastNoiseLite.

Noise uses floating-point maths. It repeats on the same machine; Ludic has not checked whether it gives identical values across different processors.

## Dungeons and Maps

**Rules first, then a library.** A dungeon generator is the creator's level-design taste in code: what rooms are for, how they connect, where the reward sits. Libraries give proven building blocks (rooms and corridors, cellular caves, field of view), but the shape of a good level is yours to decide and test.

- **Browser:** `TOOL-063` rot.js, a roguelike toolkit (dungeon and cave generators, field of view, pathfinding, scheduling, seeded random numbers).
- **Godot:** `TOOL-065` Gaea, a node-based generator.
- **Unity:** `TOOL-066` Edgar for Unity, for room-based layouts from a graph you draw.
- **Unreal:** the built-in PCG (Procedural Content Generation) framework, mainly for placing scenery across large worlds. [Docs](https://dev.epicgames.com/documentation/en-us/unreal-engine/procedural-content-generation-overview).
- **Any platform:** study `TOOL-064` Wave Function Collapse before writing a tile-based generator.

**Spellbook:** `VOC-035` systemic design and procedural generation, `VOC-043` run-based play.

## Catalog

### TOOL-056: LDtk
- **Use it for:** designing 2D levels (tiles, entities, layers, multiple worlds) and saving them as JSON. The default level editor for browser and native 2D games.
- **License:** MIT.
- **Alive:** last release v1.5.3 in January 2024, with commits into November 2026. Stable and usable; watch for slow releases.
- **Checked:** 2026-12-18, [repository](https://github.com/deepnight/ldtk).

### TOOL-057: Tiled
- **Use it for:** 2D tile maps and object layers, saved as TMX or JSON. Supported by Phaser and many loaders.
- **License:** the editor is GPL; libtiled and the map viewers are BSD. Maps you make are your own files (see the GPL note above).
- **Alive:** release v1.12.2, May 2026, with commits in December 2026.
- **Checked:** 2026-12-18, [repository](https://github.com/mapeditor/tiled), [license list](https://github.com/mapeditor/tiled/blob/master/COPYING).

### TOOL-058: tmxlite
- **Use it for:** loading Tiled maps in native C++ games.
- **License:** zlib.
- **Alive:** release v1.4.5, March 2026.
- **Checked:** 2026-12-18, [repository](https://github.com/fallahn/tmxlite).

### TOOL-059: TrenchBroom
- **Use it for:** building 3D levels from brushes (blocks you cut and shape), Quake style. Fast for blocking out 3D spaces.
- **License:** GPL-3.0 for the editor. Maps are yours (see the GPL note above).
- **Alive:** release v2026.2, 2026-08-21.
- **Checked:** 2026-12-18, [repository](https://github.com/TrenchBroom/TrenchBroom).

### TOOL-060: func_godot
- **Use it for:** importing TrenchBroom (and other Quake-format) maps into Godot as scenes with collision.
- **License:** MIT.
- **Alive:** release 2025.12, 2025-12-28.
- **Checked:** 2026-12-18, [repository](https://github.com/func-godot/func_godot_plugin).

### TOOL-061: FastNoiseLite
- **Use it for:** noise in almost any language. One file each for C, C++, C#, JavaScript, Rust, GLSL, HLSL and more. Built into Godot.
- **License:** MIT.
- **Alive:** release v1.1.1, March 2024, with commits in October 2026. Small and finished rather than abandoned.
- **Checked:** 2026-12-18, [repository](https://github.com/Auburn/FastNoiseLite).

### TOOL-062: simplex-noise
- **Use it for:** 2D, 3D and 4D simplex noise in the browser. Takes your own seeded random function, so it repeats from a seed.
- **License:** MIT.
- **Alive:** release 4.0.3, July 2024. Small and finished.
- **Checked:** 2026-12-18, [repository](https://github.com/jwagner/simplex-noise.js).

### TOOL-063: rot.js
- **Use it for:** roguelikes and grid games in the browser: map generators, field of view, lighting, pathfinding, turn scheduling and a seeded random generator.
- **License:** BSD-3-Clause.
- **Alive:** npm 2.2.1, 2024-11-13. Mature and quiet.
- **Checked:** 2026-12-18, [repository](https://github.com/ondras/rot.js).

### TOOL-064: Wave Function Collapse — reference
- **What it is:** the original implementation of the algorithm that builds maps and textures from small example patterns, so neighbouring tiles always fit.
- **License:** MIT.
- **Use it as:** a reference to study (`LUDIC-M15`). Engine ports and rewrites exist; check each one's license.
- **Checked:** 2026-12-18, [repository](https://github.com/mxgmn/WaveFunctionCollapse).

### TOOL-065: Gaea (Godot)
- **Use it for:** procedural 2D and 3D maps in Godot, built from a graph of generator nodes.
- **License:** MIT.
- **Alive:** release v1.4.1, April 2025, with commits in December 2026.
- **Checked:** 2026-12-18, [repository](https://github.com/gaea-godot/gaea).

### TOOL-066: Edgar for Unity
- **Use it for:** room-based 2D level layouts in Unity, generated from a graph of how rooms connect.
- **License:** MIT.
- **Alive:** release v2.1.0, 2026-07-30.
- **Checked:** 2026-12-18, [repository](https://github.com/OndrejNepozitek/Edgar-Unity).

### TOOL-067: pure-rand
- **Use it for:** seeded random number generators in JavaScript, if you'd rather not write your own.
- **License:** MIT.
- **Alive:** npm 8.4.2, 2026-07-10.
- **Checked:** 2026-12-18, [repository](https://github.com/dubzzz/pure-rand).
