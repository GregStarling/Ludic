---
id: LUDIC-T03
title: "Proven Tools: Rendering, Effects and 2D Art"
category: method
license: CC-BY-4.0
stages: [3, 4, 5, 8]
summary: What to draw a game with in the browser (2D and 3D) and in native code, what to use for particles and effects, and free tools for making pixel art, with licenses and prices checked.
---

# Proven Tools: Rendering, Effects and 2D Art (`LUDIC-T03`)

Part of the Proven Tools catalog. The rules and the defaults tables live in the hub, [`LUDIC-M20`](../methods/proven-tools.md).

Engines (Godot, Unity, Unreal) draw the game themselves, so this page matters most for browser and native games.

## Contents

- 2D in the browser
- 3D in the browser
- Native C/C++ frameworks
- Particles and effects
- Making 2D art
- Catalog entries `TOOL-044` to `TOOL-055`

## 2D in the Browser

**Start with plain Canvas; reach for a framework when the game needs one.** Ludic's web starters draw with the browser's built-in Canvas 2D, and many small games never need more. Move up when you need several of these at once: thousands of sprites, tilemaps from an editor, cameras, sound and asset loading.

- **Default when the game outgrows Canvas:** `TOOL-044` Phaser, a complete 2D game framework (rendering, input, sound, cameras, tilemaps, tweens, particles and simple physics).
- **Only need fast drawing:** `TOOL-045` PixiJS, a 2D renderer you build your own game structure around.
- **Small, playful games written quickly:** `TOOL-046` Kaplay.

## 3D in the Browser

- **Default:** `TOOL-047` three.js. The most used, with the most examples, and what Ludic's 3D starters assume.
- **Alternative:** `TOOL-048` Babylon.js, a more complete engine (physics through Havok, `TOOL-005`, plus an inspector and GUI system).
- **Alternative with an editor:** `TOOL-049` PlayCanvas, an engine with a browser-based visual editor.

## Native C/C++ Frameworks

For a creator writing a native game without an engine:

- **Default:** `TOOL-050` raylib, a simple library for drawing, sound and input, with many examples.
- **Lower level:** SDL3 (`TOOL-033`) for windows, input and its GPU API, with your own drawing.

**Spellbook for this section:** `VOC-072` to `VOC-081` (lighting, materials, performance budgets), `VOC-063` silhouette readability.

## Particles and Effects

**Engines have this built in.** Particles (sparks, smoke, dust, magic) come with every engine and with Phaser. Use the built-in system first.

- **Browser 2D:** Phaser's built-in particles; with PixiJS, `TOOL-052` particle-emitter.
- **Browser 3D:** `TOOL-051` three.quarks for three.js. Babylon.js has particles built in.
- **Godot:** `GPUParticles2D/3D` and `CPUParticles2D/3D`. [Docs](https://docs.godotengine.org/en/stable/classes/class_gpuparticles2d.html).
- **Unity:** the built-in Particle System, or VFX Graph for very large counts.
- **Unreal:** Niagara. [Docs](https://dev.epicgames.com/documentation/en-us/unreal-engine/niagara-overview).
- **Native, or one effect tool for every engine:** `TOOL-053` Effekseer.

GPU particles are not repeatable between runs on every machine. Keep anything that affects play (damage, collisions) out of particle systems, and they cannot break replays.

**Spellbook:** `VOC-061` juice, `VOC-017` impact feedback, `VOC-069` reduced motion and sensory intensity.

## Making 2D Art

A tool used only to make art does not ship inside the game, so its license does not bind the game. The art you make is yours. (Asset licenses for things you download are a different matter: `LUDIC-M07`.)

- **Pixel art and sprite animation:** `TOOL-054` Pixelorama (free, MIT), or `TOOL-055` Aseprite (paid, the popular choice).

## Catalog

### TOOL-044: Phaser
- **Use it for:** complete 2D browser games: rendering, input, sound, cameras, tilemaps, tweens and particles in one package.
- **License:** MIT.
- **Alive:** release v4.3.0, 2026-12-10.
- **Watch out:** Phaser 4 is a major change from Phaser 3, and most tutorials online are for Phaser 3. Check which version an example targets.
- **Checked:** 2026-12-18, [repository](https://github.com/phaserjs/phaser).

### TOOL-045: PixiJS
- **Use it for:** fast 2D drawing in the browser (WebGL and WebGPU) when you want to write the rest of the game yourself.
- **License:** MIT.
- **Alive:** release v8.24.0, 2026-12-18.
- **Checked:** 2026-12-18, [repository](https://github.com/pixijs/pixijs).

### TOOL-046: Kaplay
- **Use it for:** small 2D browser games and game jams; a short, friendly API. The community fork of Kaboom.js.
- **License:** MIT.
- **Alive:** stable npm 3001.0.19, 2025-06-15; version 4000 is in alpha (4000.0.0-alpha.28, 2026-12-08), with commits in December 2026.
- **Checked:** 2026-12-18, [repository](https://github.com/kaplayjs/kaplay).

### TOOL-047: three.js
- **Use it for:** 3D in the browser. The browser 3D default.
- **License:** MIT.
- **Alive:** release r187, 2026-10-30.
- **Watch out:** three.js is a renderer, not a game engine. Physics (`TOOL-001`), navigation (`TOOL-011`) and sound come from elsewhere.
- **In Ludic:** the `web-3d` starter ships r187 (`build/three.module.js` and `build/three.core.js`) in `vendor/three/` (`LUDIC-M20`).
- **Checked:** 2026-12-18, [repository](https://github.com/mrdoob/three.js).

### TOOL-048: Babylon.js
- **Use it for:** 3D browser games that want more built in than three.js: physics integration, GUI, an inspector and particles.
- **License:** Apache-2.0.
- **Alive:** release 9.40.0, 2026-12-14.
- **Checked:** 2026-12-18, [repository](https://github.com/BabylonJS/Babylon.js).

### TOOL-049: PlayCanvas
- **Use it for:** 3D browser games built in a visual editor, like a lightweight engine.
- **License:** the engine is MIT. The editor's source is also MIT on GitHub; PlayCanvas also runs a hosted editor service whose plans and prices Ludic did not check.
- **Alive:** engine release v2.25.0, 2026-12-17.
- **Checked:** 2026-12-18, [engine](https://github.com/playcanvas/engine), [editor](https://github.com/playcanvas/editor).

### TOOL-050: raylib
- **Use it for:** native 2D and 3D games written in C (bindings exist for many languages), when you don't want an engine. Also builds for the browser.
- **License:** zlib.
- **Alive:** release 6.2, 2026-10-15.
- **Checked:** 2026-12-18, [repository](https://github.com/raysan5/raylib).

### TOOL-051: three.quarks
- **Use it for:** particles and visual effects in three.js, with an online editor.
- **License:** MIT.
- **Alive:** version 0.18.0, 2026-11-17. Version 0.x.
- **Checked:** 2026-12-18, [repository](https://github.com/Alchemist0823/three.quarks).

### TOOL-052: particle-emitter (PixiJS)
- **Use it for:** particles in PixiJS games.
- **License:** MIT.
- **Alive:** npm 5.0.10, January 2026; last GitHub release v5.0.8 in 2022. Quiet; check it works with your PixiJS version.
- **Checked:** 2026-12-18, [repository](https://github.com/pixijs-userland/particle-emitter).

### TOOL-053: Effekseer
- **Use it for:** particle effects authored once in its own editor and played in Unity, Unreal, Godot, the browser or native code.
- **License:** MIT.
- **Alive:** release 1808, 2026-10-30.
- **Checked:** 2026-12-18, [repository](https://github.com/effekseer/Effekseer).

### TOOL-054: Pixelorama
- **Use it for:** drawing and animating pixel art. The free default.
- **License:** MIT.
- **Alive:** release v1.2.4, 2026-11-03.
- **Checked:** 2026-12-18, [repository](https://github.com/Orama-Interactive/Pixelorama).

### TOOL-055: Aseprite — paid
- **Use it for:** pixel art and sprite animation. The most widely used pixel-art tool.
- **Price:** the FAQ gave $19.99 as the minimum to get the ready-made downloads when checked. Ludic did not confirm a store price.
- **License:** source available under the Aseprite EULA, not an open-source license; you may not redistribute the program. The FAQ says your creations can be used in personal or commercial products.
- **Why paid is allowed here:** Pixelorama covers the same ground for free. Aseprite is listed because so many creators already own it.
- **Checked:** 2026-12-18, [FAQ](https://www.aseprite.org/faq/).
