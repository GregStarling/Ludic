---
id: LUDIC-T05
title: "Proven Tools: Dialogue, Inventory, Saving and UI"
category: method
license: CC-BY-4.0
stages: [3, 5, 6, 8]
summary: What to use for dialogue and branching story, inventories, save and load, menus and HUD, debug panels, and game-state structure, per platform, with licenses checked.
---

# Proven Tools: Dialogue, Inventory, Saving and UI (`LUDIC-T05`)

Part of the Proven Tools catalog. The rules and the defaults tables live in the hub, [`LUDIC-M20`](../methods/proven-tools.md).

## Contents

- Dialogue and branching story
- Inventory and items
- Save and load
- Menus, HUD and debug panels
- Game-state structure (ECS)
- Catalog entries `TOOL-068` to `TOOL-082`

## Dialogue and Branching Story

**Use a scripting language made for it.** Writing branching dialogue in code buries the writing in brackets and makes it hard to change. Narrative scripting languages let the creator write in something close to a screenplay, with choices and conditions, and the game reads it. Two proven ones, both MIT: `TOOL-068` ink (from inkle, made for heavily branching stories) and `TOOL-070` Yarn Spinner (made for conversations with characters).

- **Browser:** `TOOL-068` ink, run with `TOOL-069` inkjs.
- **Godot:** `TOOL-071` Dialogue Manager, a native Godot dialogue language and editor. If the story is already in ink, community Godot ink plugins exist (the C# one needs the .NET build of Godot).
- **Unity:** `TOOL-070` Yarn Spinner. Ink also has an official Unity integration (`TOOL-068`).
- **Unreal:** `TOOL-072` Inkpot (ink for Unreal).
- **Native:** `TOOL-073` inkcpp (young).

What the characters say, when, and what it changes is the creator's writing and the game's rules. The language only carries it.

**Spellbook:** `VOC-051` interactive narrative, state flags and reactive relationships, `VOC-050` state flags and consequences.

## Inventory and Items

**Rules, not a library.** An inventory is data (a list of items with counts) plus rules (how much fits, what stacks, what can be equipped) plus a screen that shows it. The rules are game design and change from game to game, so libraries rarely fit. Write the data and rules yourself, keep them separate from the screen, and test the rules without the screen.

- **Godot:** `TOOL-074` GLoot if a grid or weight-limited inventory with ready-made UI saves time.
- **Elsewhere:** no default. Write it.

**Spellbook:** `VOC-092` crafting and recipes, `VOC-044` resource economy, `VOC-045` loot tables.

## Save and Load

**Rules plus the platform's storage.** Saving is turning the game's state into text or bytes and back. Every platform has storage and a JSON reader. The craft is deciding what to save, and giving each save a version number so an update can still read old saves (`VOC-059`).

- **Browser:** `localStorage` for small saves; IndexedDB for large ones, through `TOOL-075` idb-keyval. Browsers may clear storage for sites not visited in a while, so offer an export-to-file button for anything precious.
- **Godot:** `FileAccess` with JSON, or saving `Resource` files. [Docs](https://docs.godotengine.org/en/stable/tutorials/io/saving_games.html). Loading `Resource` files a player could swap can run code in them, so don't use them for files players share.
- **Unity:** `JsonUtility` built in, written with `File` to `Application.persistentDataPath`.
- **Unreal:** the built-in `SaveGame` object. [Docs](https://dev.epicgames.com/documentation/en-us/unreal-engine/saving-and-loading-your-game-in-unreal-engine).
- **Native:** `TOOL-076` nlohmann/json, or cJSON (MIT) for C.

## Menus, HUD and Debug Panels

**The engine's UI for the game; a small panel for tuning.**

- **Browser:** HTML and CSS laid over the canvas. Menus, text and settings screens are what the browser is best at, and need no library. For live tuning panels during development, `TOOL-079` lil-gui (or Tweakpane, MIT, quieter). Ludic's own Studio also tunes values (`LUDIC-M06`).
- **Godot:** built-in `Control` nodes and themes.
- **Unity:** UI Toolkit, or the older uGUI. [UI Toolkit](https://docs.unity3d.com/Manual/UIElements.html).
- **Unreal:** UMG, with the Common UI plugin for gamepad-friendly menus (not marked experimental in Epic's documentation when checked). [UMG](https://dev.epicgames.com/documentation/en-us/unreal-engine/umg-ui-designer-for-unreal-engine).
- **Native:** `TOOL-077` Dear ImGui for debug and tool screens; `TOOL-078` RmlUi for player-facing menus written in HTML-like markup.

**Spellbook:** `VOC-064` HUD and diegetic UI, `VOC-063` visual hierarchy, `VOC-067` remapping, `VOC-068` captions.

## Game-State Structure (ECS)

An entity-component system (ECS) stores the game as plain data tables and runs systems over them. It helps games with thousands of similar things on screen. Most small games don't need one, and plain objects are easier to read. If one is wanted:

- **Browser:** `TOOL-080` bitECS (MPL-2.0).
- **Native:** `TOOL-081` flecs (C and C++) or `TOOL-082` EnTT (C++).
- **Unity:** Unity's own Entities package. **Godot, Unreal:** use the engine's node or actor model; Unreal also has Mass for very large crowds.

## Catalog

### TOOL-068: ink
- **Use it for:** branching stories and dialogue written in a simple markup, with choices, conditions and variables. Editor: Inky.
- **License:** MIT (ink and the official Unity integration).
- **Alive:** ink release v1.2.1, May 2026; Unity integration 2.0.0, July 2026.
- **Checked:** 2026-12-18, [ink](https://github.com/inkle/ink), [Unity integration](https://github.com/inkle/ink-unity-integration).

### TOOL-069: inkjs
- **Use it for:** running ink stories in the browser. The browser dialogue default.
- **License:** MIT.
- **Alive:** release v2.4.0, February 2026, with commits in December 2026.
- **Checked:** 2026-12-18, [repository](https://github.com/y-lohse/inkjs).

### TOOL-070: Yarn Spinner
- **Use it for:** character dialogue written as screenplay-like scripts with choices, commands and variables. The Unity dialogue default; a Godot version (C#) exists.
- **License:** MIT (core, Unity and Godot packages).
- **Alive:** Unity release v3.3.2, 2026-11-17; Godot release v0.3.23, 2026-10-06 (version 0.x).
- **Checked:** 2026-12-18, [Yarn Spinner](https://github.com/YarnSpinnerTool/YarnSpinner), [Unity](https://github.com/YarnSpinnerTool/YarnSpinner-Unity), [Godot](https://github.com/YarnSpinnerTool/YarnSpinner-Godot).

### TOOL-071: Dialogue Manager (Godot)
- **Use it for:** branching dialogue in Godot, written in a script-like format in a built-in editor, in GDScript or C#. The Godot dialogue default.
- **License:** MIT.
- **Alive:** release v4.2.0, 2026-10-30.
- **Checked:** 2026-12-18, [repository](https://github.com/nathanhoad/godot_dialogue_manager).

### TOOL-072: Inkpot (Unreal)
- **Use it for:** running ink stories in Unreal, with Blueprint support.
- **License:** MIT.
- **Alive:** release v1.42.21, 2026-11-01.
- **Checked:** 2026-12-18, [repository](https://github.com/The-Chinese-Room/Inkpot).

### TOOL-073: inkcpp — young
- **Use it for:** running ink stories in native C++ games (it also has an Unreal plugin).
- **License:** MIT.
- **Alive:** release v0.1.12, September 2026. Version 0.1 with a small community: test it on your story early.
- **Checked:** 2026-12-18, [repository](https://github.com/JBenda/inkcpp).

### TOOL-074: GLoot (Godot) — optional
- **Use it for:** inventories in Godot: grid, stack and weight limits, with ready-made UI controls.
- **License:** MIT.
- **Alive:** release v3.0.2, 2026-07-05.
- **Checked:** 2026-12-18, [repository](https://github.com/peter-kish/gloot).

### TOOL-075: idb-keyval
- **Use it for:** saving larger data in the browser's IndexedDB with a one-line get and set.
- **License:** Apache-2.0.
- **Alive:** npm 6.3.0, 2026-07-08.
- **Checked:** 2026-12-18, [repository](https://github.com/jakearchibald/idb-keyval).

### TOOL-076: nlohmann/json
- **Use it for:** reading and writing JSON in native C++ (save files, settings, level data). For C, cJSON (MIT) does the same.
- **License:** MIT, both.
- **Alive:** release v3.12.0, April 2025, with commits in December 2026.
- **Checked:** 2026-12-18, [repository](https://github.com/nlohmann/json), [cJSON](https://github.com/DaveGamble/cJSON).

### TOOL-077: Dear ImGui
- **Use it for:** debug menus, tuning panels and in-game tools in native games. Not meant for player-facing menus.
- **License:** MIT.
- **Alive:** release v1.93.1, 2026-11-26.
- **Checked:** 2026-12-18, [repository](https://github.com/ocornut/imgui).

### TOOL-078: RmlUi
- **Use it for:** player-facing menus and HUD in native games, laid out with an HTML and CSS-like language.
- **License:** MIT.
- **Alive:** release 6.3, August 2026, with commits in December 2026.
- **Checked:** 2026-12-18, [repository](https://github.com/mikke89/RmlUi).

### TOOL-079: lil-gui
- **Use it for:** quick sliders, checkboxes and colour pickers to tune values live in a browser game during development. Tweakpane (MIT, last release November 2024) is the alternative.
- **License:** MIT.
- **Alive:** npm 0.21.0, 2025-10-12.
- **Checked:** 2026-12-18, [repository](https://github.com/georgealways/lil-gui), [Tweakpane](https://github.com/cocopon/tweakpane).

### TOOL-080: bitECS — MPL-2.0
- **Use it for:** an entity-component system in JavaScript, for browser games with very many entities.
- **License:** MPL-2.0 (allowed: changes to bitECS's own files must be shared, not your game).
- **Alive:** npm 0.4.0, 2025-12-06.
- **Checked:** 2026-12-18, [repository](https://github.com/NateTheGreatt/bitECS).

### TOOL-081: flecs
- **Use it for:** an entity-component system in C and C++, with queries, relationships and a web-based inspector.
- **License:** MIT.
- **Alive:** release v4.2.0, 2026-11-04.
- **Checked:** 2026-12-18, [repository](https://github.com/SanderMertens/flecs).

### TOOL-082: EnTT
- **Use it for:** an entity-component system in modern C++, header-only.
- **License:** MIT.
- **Alive:** release v4.0.0, 2026-07-23.
- **Checked:** 2026-12-18, [repository](https://github.com/skypjack/entt).
