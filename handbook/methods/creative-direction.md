---
id: LUDIC-M07
title: Creative Direction and Asset Records
category: method
license: CC-BY-4.0
stages: [2, 4, 8, 9]
summary: Agree how the game looks, sounds and reads before making assets, check what can be measured, and record where every asset came from.
---

# Creative Direction and Asset Records (`LUDIC-M07`)

Assets made one at a time, by different people, tools or AI models, drift apart. Each one can look good alone while the game as a whole looks like nobody decided anything. Direction is the set of decisions that stops this. It is written down before the first asset, so that everyone who makes one starts from the same place.

## The Direction Files

If the creator wants a world they can get lost in, start with [one playable route](scene-direction.md#make-one-short-route-worth-revisiting). Connect a [visual target](scene-targets.md) to an action and a view back. Keep the chosen property and the test in the vision until the direction files exist. A style check cannot judge a street's sense of place.

| File | What it holds |
| :--- | :--- |
| `ludic/ART.md` | Why the game looks the way it does, and how to recognise an asset that belongs |
| `ludic/AUDIO.md` | The sound palette, what music is for, and what must be heard first |
| `ludic/UI.md` | What the player must read, in which order, and how controls show their state |
| `ludic/STYLE.json` | The same decisions as rules that a program can read: palette, contrast, sizes, loudness |

Each heading in the three documents asks a question. Write the answer below the question or in its place. `ludic style-check` reports every heading that has no answer or is gone.

The documents give reasons and the JSON file gives rules. When they disagree, ask the person who owns the direction instead of choosing one.

**Start from feelings.** Copy the target feelings from `ludic/VISION.md` (`LUDIC-P07`) into `feelings`. Each direction choice should serve one of them. A choice that serves none is a habit, not a direction.

**Undecided is not the same as free.** In `STYLE.json`, `null` means that nobody has decided yet, and `"any"` means that somebody decided there is no limit. Only the first one is reported.

## Preserving Creative Intent Across Iterations

AI-assisted refinements naturally drift toward genre averages, smoothing out unusual pacing, deliberate friction, asymmetry, or narrative ambiguity until a distinctive game feels generic. Carry project-level creative intent forward in `ludic/STATE.json` (with `ludic intent-set`, `ludic intent-add`, `ludic intent-update`, and `ludic intent-check`, or MCP `ludic_intent`) so it flows automatically into `ludic/HANDOFF.md`, `ludic prompt`, and `ludic playtest-task`:

- **Hook & riskiest assumption:** The one line that makes the game worth trying, and the assumption most likely to sink it (`ludic intent-set --hook "..." --riskiest "..."`). The hook also goes into `ludic/VISION.md`; the riskiest assumption is the one `ludic/HANDOFF.md` shows, so a new session tests it first.
- **Target player experience & emotional arc:** What the player should feel (`LUDIC-P07`) and how that feeling shifts.
- **What this game must NOT become:** Explicit non-goals and anti-feelings that rule out genre-default bloat.
- **Mutability status on commitments:** Mark each commitment as **`protected`** (core pillar or intentional departure—e.g. deliberate reload friction, asymmetric turn costs, no minimap), **`negotiable`** (tunable lever free to adjust), **`unresolved`** (open creative question), or **`revised`** (intentionally changed with recorded rationale).
- **Present tradeoffs, never silently overrule:** When a potentially useful improvement clashes with a `protected` commitment, non-goal, or rejected decision (`ludic intent-check`), surface the tradeoff to the creator instead of quietly smoothing it away. Creators can always revise a prior commitment intentionally with `ludic intent-update <INT-ID> --status revised --reason "..."`.
- **Never protect bugs or inaccessibility:** Distinguish intentional creative choices from accidental limitations, broken controls, soft-locks, or accessibility barriers (`LUDIC-F07`). Slow deliberate pacing can be protected; unreadable text or dropped inputs cannot.
- **Keep decisions durable:** Record major accepted or rejected choices with `ludic decision --alternatives "..." --protection protected|negotiable` so rationale persists in `ludic/DECISIONS.md` and protected choices never scroll off `ludic/HANDOFF.md`.

## What a Program Can Check

`ludic style-check` measures images, sounds and text sizes against the rules. `ludic style-check hero.png` checks one file before it goes into the game, and needs only the rules about that kind of file to be decided.

| Status | Meaning |
| :--- | :--- |
| `failed` | A rule is broken, or a rule or question is undecided |
| `unchecked` | Nothing is wrong so far, but Ludic could not measure everything. A person has to look at what is listed |
| `passed` | Every rule is decided and kept, and every file that the check covers was measured |

| Rule | How it is measured |
| :--- | :--- |
| `palette` | Share of solid pixels that are close to a palette colour. `palette_tolerance` is how far a colour may be from the palette (0 is exact, about 2 is just visible, 10 is clearly different). `palette_coverage` is the share that has to fit. See-through and half see-through pixels, such as soft edges, are left out |
| `pixel_scale` | In pixel art, every drawn pixel must be a square of this many image pixels. This finds pixels that are smaller or uneven. It cannot find art drawn with pixels that are too large, because a plain shape looks the same |
| `max_image_size` | Longest side in pixels |
| `contrast_pairs` | Contrast ratio between two colours that you name, as in WCAG: 1 is none and 21 is black on white |
| `min_contrast` | The same ratio in every style sheet rule that sets both a text colour and a background. When a picture or gradient lies behind the text, the rule is unchecked. Colours set in two different rules or in `style` attributes, and text in canvas code, Godot and Unity, are not compared |
| `loudness`, `max_peak_db` | Integrated loudness in LUFS (ITU-R BS.1770) and the highest sample. When several `loudness` entries match a file, the strictest one applies |
| `min_text_px`, `type_scale` | Text sizes written in style sheets, web pages, JavaScript, TypeScript, GDScript, C#, and Godot and Unity scenes, at the size the interface was designed for |

Some rules are lists. `files` is a path or a pattern, where `*` stands for any part of a name and `**` for any folders:

```json
"contrast_pairs": [{ "name": "text on panel", "colors": ["#f4e9d8", "#1b2a41"], "min": 4.5 }]
"loudness": [{ "files": "**", "max_lufs": -16 }, { "files": "music/**", "max_lufs": -24 }]
"exceptions": [{ "files": "art/logo.svg", "reason": "Greta compared it with the palette on 3 May" }]
```

**Data textures** such as normal maps hold numbers and not colours. The palette rule skips the files that `data_textures` names, and the result lists them. A file named like a normal map is skipped only when its pixels look like one, because `player_n.png` may also be a sprite that faces north. A normal map in a format that Ludic cannot read, such as KTX2, is therefore unchecked.

**Unchecked files.** Unreal assets, SVG pictures and text sizes that the game works out are examples. Look at them yourself. When one is fine, add it to `exceptions` with the reason, which leaves the whole file out of every rule. If ffmpeg is installed, Ludic uses it to read more formats.

**Text sizes.** Ludic converts `px`, `pt` and other fixed units. `1rem` is the size that the project sets for `html`, or else 16 px, the usual size in browsers. For `clamp()` the smallest size counts. Sizes in `em`, `%` or `vw` depend on their surroundings, so they are unchecked.

What the check does not cover:

- It finds text sizes by names such as `font-size`, `fontSize` and `font_size`, so it misses sizes set by a utility class, by a mixin, by rich-text tags or in other languages such as Lua.
- It does not see a size that a property or function returns, such as `int FontSize => 9;` in C#.
- In a call such as `add(style, "fontSize", 10, 72)`, it reads the number only when the call is known to set a value, as `setProperty`, `css` and `set` do.
- It skips what code writes to a log or an error, such as `console.log("font-size:", 9)`.
- Inside a string, only `font-size` counts as a style, so `"fontSize: " + size` is taken for a message.
- It does not look at videos, 3D models or fonts.
- `.psd`, `.psb` and Aseprite files count as pictures in Unity's `Assets`, in a Godot project and in a web folder called `public`, `static` or `www`. Elsewhere they count as source files, which are checked only when you name them or their folder. Of an Aseprite file Ludic can read only the size.
- Folders that a tool fills, such as `build/` at the top of the project, are left out and listed in the result. Name one to check it.

## What Only a Person Can Judge

An image can use the right colours and still be wrong. Shape language, line weight, lighting, animation and the banned looks are for a person to judge. `S08-C2` therefore needs three things: finished direction files, a passing result from `ludic run-check --kind style`, and a named person who writes down why the assets fit. Look at the assets together in the game, not one by one.

An AI model may say what it notices. It may not give the approval.

## Where Every Asset Came From

A game that cannot show its right to use an asset may have to be pulled from sale. Finding out years later who made a sound is often impossible, so record it on the day it is added.

`ludic/ASSETS.json` has one record for each piece of art, sound, font, plugin and package:

- **Origin:** made by hand, generated, bought, downloaded, commissioned, or unknown. For generated assets also the tool, the model, the prompt and the seed (or pass `--gen-id GEN-001` to auto-fill provider/model from your local spend ledger without copying prices into `ASSETS.json`). Before paying for external generation or running asset pipelines, follow [`LUDIC-M14`](asset-production.md) and [`LUDIC-M18`](generation-cost-controls.md).
- **License and proof:** the license and where it can be shown, for example a receipt or a page address.
- **Human edits:** what a person changed after generating or downloading it.
- **Approval:** who approved it. Approval belongs to the exact file and to its recorded source, author, tool, model, license and proof. When one of them changes, a person has to approve again. Changing only the notes keeps the approval. A rejection stays until the file changes or a person approves it.

Ludic never guesses a license. A `LICENSE` file beside an asset is shown as a hint, and the record stays `unknown` until a person has read it. Words such as "unknown", "TBD" or "n/a" count as no license and no proof, but Ludic cannot recognise every answer that says nothing. The one license Ludic fills in itself is "own work", for something recorded as made, and it is dropped when the origin is corrected. Ludic records what people say and does not give legal advice.

### One Record for a Folder

A folder name with `/` at the end becomes one record, for example for a pack that was bought as a whole. It covers everything in the folder that has no record of its own, so a part with another license can keep its own record. Recording a folder never removes the records inside it, and a part of a rejected folder stays rejected when it gets a record of its own. Files that a system or an engine adds (`.DS_Store`, `Thumbs.db`, `desktop.ini`, `.meta`, `.import`, `.uid`) are not part of a record.

No command removes a record. If you made one by mistake, delete its entry from `ludic/ASSETS.json`.

### Code by Other People

Ludic asks for a record in two cases:

- **Where other people's code usually lives:** every file in `vendor`, `third-party`, `addons` and Unity's or Unreal's `Plugins`, and packages kept in Unity's `Packages/`. Each plugin folder is one record, and so is each loose file. Only license texts and hidden files lying loose there are left out.
- **Anywhere else, such as `lib/`:** a compiled or minified library, and a script whose first lines hold a copyright or license notice by somebody else. If you compile a library such as a `.wasm` file yourself, let your tool write it to `build/` or `dist/`, or Ludic asks about it after every change.

To stop Ludic from asking about your own scripts, put the name that they use in the `LICENSE` file at the top of the project, or in `author` in `package.json`. Everyone named there counts as an owner, and so do the authors of things recorded as made. A notice that states a license but names nobody is yours if your `LICENSE` file or `package.json` states the same license, or if the notice only points to a `LICENSE` file. Do not record your own scripts to stop the question, because a recorded file is reported after every edit. Unreal's "Epic Games" notice, which is in every new Unreal project, does not count as somebody else's. A comment that only sounds like a notice can still be reported by mistake.

Any other project file can be recorded by its name, also one in a folder that Ludic leaves out. These things are not noticed, so record them yourself:

- A copied script outside those folders without a usual notice in the comments of its first 4 KB, or with a notice that names nobody and either states the same license as your project or only points to a `LICENSE` file.
- A part with its own license inside a plugin or a recorded folder, because the folder counts as one thing.
- npm packages under `devDependencies`, packages that another package brings along, and a `package.json` or `Packages/manifest.json` that is not at the top of the project. Tools often put game libraries into `devDependencies`, so look there.
- A change inside a package that keeps its version. The version comes from `package-lock.json` or Unity's `packages-lock.json`. With other lock files, only the version range in the manifest is compared.
- Files in folders that a tool fills, such as `build/`, Unity's `Library/` or the `Binaries/` of an Unreal plugin. `ludic assets-check` names the ones it skipped, except the tools' own folders such as `node_modules/` and `.git/`. A `dist/` or `build/` folder that came with a library is checked if the library is in one of the folders above, in `lib/` or `libs/`, or in a folder with a record, or if the library's own `package.json` names a file in it. A `package.json` with `"private": true` counts as a part of your game, not as a library, outside the folders for other people's code.

The list of places where an asset is used comes from its file name or its Unity ID in text files up to 8 MB. An asset that code loads by a name it puts together is not found.

## Commands

| Command | Use |
| :--- | :--- |
| `ludic assets-scan` | Add a record for every file that has none, and find where each asset is used |
| `ludic asset-record <file> --source generated --tool NAME --license TEXT ...` | Fill in a record |
| `ludic asset-approve <file> --observer NAME` | A person approves the exact file and its record |
| `ludic assets-check [--release]` | Report files without a record, changed files and missing licenses. With `--release`, also what nobody approved |
| `ludic run-check --kind assets` | Do the same check as `--release` and save the result that `S09-C3` needs |
| `ludic credits` | Write the credits, the third-party notices and the AI disclosure from the records. License files are copied in if they are plain text |
