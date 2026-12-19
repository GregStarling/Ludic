---
id: LUDIC-T02
title: "Proven Tools: Animation, Cameras, Input and Audio"
category: method
license: CC-BY-4.0
stages: [3, 4, 5, 8]
summary: What to use for skeletal animation, IK, tweening, cameras, keyboard, gamepad and touch input, sound effects and music, per platform, with licenses and prices checked.
---

# Proven Tools: Animation, Cameras, Input and Audio (`LUDIC-T02`)

Part of the Proven Tools catalog. The rules and the defaults tables live in the hub, [`LUDIC-M20`](../methods/proven-tools.md).

Unless an entry says otherwise, Ludic has not checked the tool's determinism. Anything that animates over time (tweens, camera smoothing, animation blending) stays repeatable for replays only if you advance it with the game's own clock, not the wall clock.

## Contents

- Skeletal animation and IK
- Tweening (smooth movement of values)
- Cameras
- Input: keyboard, gamepad and touch
- Audio: sound effects, music and mixing
- Catalog entries `TOOL-021` to `TOOL-043`

## Skeletal Animation and IK

**The engine does this.** Playing and blending animations made in Blender or another tool is built into every engine and into three.js. Inverse kinematics (IK: feet that land on uneven ground, a hand that reaches a handle) is built in too.

- **Browser 3D:** three.js `AnimationMixer` for clips and blending; the `CCDIKSolver` add-on for IK.
- **Unity 2D:** Unity's free 2D Animation package (skeletal animation on sprites; version 17.0.4 when checked).
- **Browser 2D:** sprite sheets need no library. For bone-based 2D animation, `TOOL-028` Rive (free tier, MIT runtimes) or `TOOL-027` Spine (paid).
- **Godot:** `AnimationPlayer` and `AnimationTree`; `TwoBoneIK3D` and the other `SkeletonModifier3D` IK nodes. `SkeletonIK3D` is marked deprecated in Godot 4.8, so don't start new work on it. [AnimationTree](https://docs.godotengine.org/en/stable/tutorials/animation/animation_tree.html), [TwoBoneIK3D](https://docs.godotengine.org/en/stable/classes/class_twoboneik3d.html).
- **Unity:** the Animator (Mecanim) and the Animation Rigging package for IK (version 1.4.1 when checked). [Docs](https://docs.unity3d.com/Packages/com.unity.animation.rigging@1.4/manual/index.html).
- **Unreal:** Animation Blueprints, Control Rig and IK Rig. Control Rig was not marked experimental in Epic's documentation when checked. [Control Rig](https://dev.epicgames.com/documentation/en-us/unreal-engine/control-rig-in-unreal-engine).
- **Native:** `TOOL-029` ozz-animation.

**Spellbook:** `VOC-062` animation feel principles, `VOC-080` character animation systems and rigging.

## Tweening

**A small library or the engine's own.** A tween moves a value smoothly from A to B over time with an easing curve: a menu sliding in, a coin bouncing, a door swinging. Godot has `Tween` built in and Unreal has Timelines. Elsewhere a small library saves time.

- **Browser:** `TOOL-021` tween.js. Its `update(time)` takes a time you pass in, so drive it from the game clock.
- **Godot:** built-in `Tween`. [Docs](https://docs.godotengine.org/en/stable/classes/class_tween.html).
- **Unity:** `TOOL-023` LitMotion (MIT). `TOOL-024` PrimeTween and `TOOL-025` DOTween are popular and free but under their own licenses.
- **Unreal:** built-in Timelines and curve assets.
- **Native:** `TOOL-026` tweeny.

`TOOL-022` GSAP is the best-known web animation library. Read its entry before using it in a game you will sell.

## Cameras

**Mostly rules, with a helper.** Where the camera looks, how far ahead it leads, how softly it follows and how it avoids walls is feel (`VOC-010` to `VOC-012`). Engines give you the camera; the follow behaviour is yours to tune. Camera helpers save writing smoothing, dead zones and collision.

- **Browser 2D:** your own follow code (a dead zone and smoothing are a few lines). Phaser has a camera with follow and dead zone built in (`TOOL-044`).
- **Browser 3D:** `TOOL-030` camera-controls for orbit and inspection views; your own code for gameplay follow cameras.
- **Godot:** `Camera2D` has smoothing, limits and drag margins built in. `TOOL-031` Phantom Camera adds follow modes, framing and transitions in 2D and 3D.
- **Unity:** `TOOL-032` Cinemachine.
- **Unreal:** `SpringArmComponent` and `CameraComponent` for follow cameras with collision.
- **Native:** your own code.

**Spellbook:** `VOC-010` camera perspective, `VOC-011` look-ahead, dead zone and smoothing, `VOC-012` camera collision, `VOC-069` reduced motion.

## Input: Keyboard, Gamepad and Touch

**The platform has it; the mapping is rules.** Browsers have the keyboard, pointer (mouse and touch) and Gamepad APIs built in, with no library needed. What you write is the mapping from buttons to actions (so players can remap them), dead zones and response curves for sticks, and input buffering.

- **Browser:** the built-in `KeyboardEvent`, Pointer Events and Gamepad API; `TOOL-035` nipplejs for an on-screen joystick on phones.
- **Godot:** the built-in Input Map and `InputEvent` system. [Docs](https://docs.godotengine.org/en/stable/tutorials/inputs/inputevent.html). `TOOL-034` G.U.I.D.E adds context-based mappings and in-game rebinding.
- **Unity:** the Input System package (version 1.20.2 when checked, Unity Companion License: see the hub). [Docs](https://docs.unity3d.com/Packages/com.unity.inputsystem@1.20/manual/index.html).
- **Unreal:** Enhanced Input. [Docs](https://dev.epicgames.com/documentation/en-us/unreal-engine/enhanced-input-in-unreal-engine).
- **Native:** `TOOL-033` SDL3, with its community gamepad database.

**Spellbook:** `VOC-005` input mapping, dead zones and response curves, `VOC-002` input buffering, `VOC-067` input remapping and hold/toggle alternatives.

## Audio: Sound Effects, Music and Mixing

**The engine plays sound; mixing is craft.** Every engine plays and mixes sound. The browser's Web Audio API does too, but it is low-level, and a small library smooths over its quirks (sounds that won't play until the player taps, and format differences).

- **Browser:** `TOOL-036` howler.js for sound effects and music playback; `TOOL-037` Tone.js for music made in code or adaptive music.
- **Godot:** built-in audio buses, `AudioStreamPlayer` and effects.
- **Unity, Unreal:** built-in audio. For large adaptive soundtracks, the paid middleware `TOOL-041` FMOD or `TOOL-042` Wwise, both free below their budget limits.
- **Native:** `TOOL-038` miniaudio. `TOOL-039` SoLoud is the alternative; `TOOL-040` OpenAL Soft is LGPL, so use it with care.
- **Making sound effects:** `TOOL-043` jsfxr generates retro sound effects in the browser.

**Spellbook:** `VOC-070` spatial audio, `VOC-071` adaptive music and dynamic mixing, `VOC-068` captions.

## Catalog

### TOOL-021: tween.js
- **Use it for:** tweening numbers and object properties in browser games. The browser default.
- **License:** MIT.
- **Alive:** release v25.0.0 in July 2024, with commits into November 2026. Small and stable.
- **Determinism:** you pass the time into `update()`, so it repeats exactly when driven from a fixed game clock.
- **Checked:** 2026-12-18, [repository](https://github.com/tweenjs/tween.js).

### TOOL-022: GSAP — not for a paid game without reading the terms
- **What it is:** a powerful web animation library, now owned by Webflow and offered at no charge.
- **License:** GreenSock's own "standard no charge" license, not an open-source one. When Ludic read it, the license page said the no-charge use applies only if end users are not charged a fee to use the product. A game sold for money may not qualify. It also bars use in tools that compete with Webflow's animation builder.
- **Ludic's view:** never a default. Use tween.js (`TOOL-021`) or engine tweens instead. If a creator wants GSAP in a paid game, they should read the current license themselves first.
- **Checked:** 2026-12-18, [license](https://gsap.com/standard-license), [repository](https://github.com/greensock/GSAP).

### TOOL-023: LitMotion (Unity)
- **Use it for:** fast tweens in Unity, built on Unity's job system. The Unity default.
- **License:** MIT.
- **Alive:** release v2.0.2 in May 2026, with commits in December 2026.
- **Checked:** 2026-12-18, [repository](https://github.com/annulusgames/LitMotion).

### TOOL-024: PrimeTween (Unity) — custom free license
- **Use it for:** tweens in Unity with no memory allocations. A popular alternative.
- **License:** its own license. You may use and modify it in free and commercial games shipped as apps. You may not resell or redistribute it, even modified. Not an open-source license, so not a Ludic default.
- **Checked:** 2026-12-18, [repository and license](https://github.com/KyryloKuzyk/PrimeTween).

### TOOL-025: DOTween (Unity) — custom free license
- **Use it for:** tweens in Unity. The long-standing popular choice.
- **License:** its own license. Free in commercial and non-commercial projects; you may modify the code only for your own use and may not redistribute modified versions. A paid Pro version exists. Not an open-source license, so not a Ludic default.
- **Alive:** latest tag v1.2.815, commits in July 2026.
- **Checked:** 2026-12-18, [repository](https://github.com/Demigiant/dotween).

### TOOL-026: tweeny
- **Use it for:** tweening in native C++ games. Header-only.
- **License:** MIT.
- **Alive:** release v4.2.0, 2026-10-27.
- **Checked:** 2026-12-18, [repository](https://github.com/mobius3/tweeny).

### TOOL-027: Spine — paid
- **Use it for:** 2D skeletal animation (bones and meshes on 2D art) with runtimes for browsers, Godot, Unity, Unreal and C++.
- **Price:** Spine Professional is $379 per person (listed down from $449) when checked. Businesses with $500,000 or more in yearly revenue or funding need Spine Enterprise ($2,499 base plus $379 per user). Ludic did not find a cheaper Essential tier listed on the purchase page when checked.
- **License:** the editor is proprietary. The runtimes' license requires each user of a product to have their own Spine Editor license, unless you hold one and follow the editor license's section 2. In practice: buy the editor before shipping a game that uses the runtimes.
- **Why paid is allowed here:** it is the industry standard for 2D skeletal animation. Try Rive (`TOOL-028`), Godot's built-in `Skeleton2D`, or plain sprite sheets first.
- **Checked:** 2026-12-18, [purchase page](https://esotericsoftware.com/spine-purchase), [runtimes license](https://github.com/EsotericSoftware/spine-runtimes/blob/4.3/LICENSE).

### TOOL-028: Rive — free tier with a splash screen
- **Use it for:** interactive 2D vector animation and animated UI, with state machines, for browsers and engines.
- **Price:** the Free plan ($0) lets you ship what you make, but exports play a Rive splash screen. The cheapest paid plan, Cadet, was $9 per seat per month when checked and removes it.
- **License:** the editor is proprietary; the runtimes are MIT, with no royalties.
- **Alive:** web runtime 2.61.0, 2026-12-17.
- **Checked:** 2026-12-18, [pricing](https://rive.app/pricing), [web runtime](https://github.com/rive-app/rive-wasm).

### TOOL-029: ozz-animation
- **Use it for:** skeletal animation playback, blending and IK in native C++ games.
- **License:** MIT.
- **Alive:** release 0.17.0, 2026-08-01.
- **Checked:** 2026-12-18, [repository](https://github.com/guillaumeblanc/ozz-animation).

### TOOL-030: camera-controls (three.js)
- **Use it for:** orbit, pan, dolly and smooth transitions for three.js cameras. Good for viewers, editors and strategy views.
- **License:** MIT.
- **Alive:** release v3.1.2, November 2025, with commits in October 2026.
- **Checked:** 2026-12-18, [repository](https://github.com/yomotsu/camera-controls).

### TOOL-031: Phantom Camera (Godot)
- **Use it for:** follow, framing, look-at and transitions between cameras in Godot 2D and 3D.
- **License:** MIT.
- **Alive:** release v0.12.1.1, 2026-12-02. Version 0.x: expect changes between releases.
- **Checked:** 2026-12-18, [repository](https://github.com/ramokz/phantom-camera).

### TOOL-032: Cinemachine (Unity)
- **Use it for:** follow, framing, camera blending and collision in Unity. The Unity default.
- **License:** Unity Companion License (usable in Unity games, including commercial ones; see the hub).
- **Alive:** version 3.1.8, 2026-11-23.
- **Checked:** 2026-12-18, [docs](https://docs.unity3d.com/Packages/com.unity.cinemachine@3.1/manual/index.html), [license file](https://github.com/Unity-Technologies/com.unity.cinemachine/blob/main/com.unity.cinemachine/LICENSE.md).

### TOOL-033: SDL3 and SDL_GameControllerDB
- **Use it for:** windows, keyboard, mouse, touch and gamepad input (and audio) in native games. SDL_GameControllerDB is a community list of gamepad mappings.
- **License:** zlib, both.
- **Alive:** SDL release 3.4.22, 2026-12-01; the controller database had commits on 2026-12-17.
- **Checked:** 2026-12-18, [SDL](https://github.com/libsdl-org/SDL), [SDL_GameControllerDB](https://github.com/mdqinc/SDL_GameControllerDB).

### TOOL-034: G.U.I.D.E (Godot) — optional
- **Use it for:** input that changes with context (on foot, driving, in a menu), action combos and in-game rebinding in Godot.
- **License:** MIT.
- **Alive:** release v0.15.1, 2026-11-02. Version 0.x.
- **Checked:** 2026-12-18, [repository](https://github.com/godotneers/G.U.I.D.E).

### TOOL-035: nipplejs
- **Use it for:** an on-screen virtual joystick for touch screens in browser games.
- **License:** MIT.
- **Alive:** release v1.0.4, 2026-05-26.
- **Checked:** 2026-12-18, [repository](https://github.com/yoannmoinet/nipplejs).

### TOOL-036: howler.js
- **Use it for:** sound effects and music in browser games. Handles the browser's autoplay rules, audio sprites and fallbacks. The browser default.
- **License:** MIT.
- **Alive:** last release v2.2.4 in September 2023, with commits into November 2025. Quiet, and widely used. If it ever breaks, the Web Audio API underneath is built into browsers.
- **Checked:** 2026-12-18, [repository](https://github.com/goldfire/howler.js).

### TOOL-037: Tone.js
- **Use it for:** music and sound made in code: synthesizers, sequencing, effects and adaptive music in the browser.
- **License:** MIT.
- **Alive:** release 15.1.22, with commits on 2026-12-18.
- **Checked:** 2026-12-18, [repository](https://github.com/Tonejs/Tone.js).

### TOOL-038: miniaudio
- **Use it for:** audio playback, mixing and effects in native games. One file, no dependencies. The native default.
- **License:** your choice of public domain (Unlicense) or MIT No Attribution.
- **Alive:** release 0.11.26, 2026-10-31.
- **Checked:** 2026-12-18, [repository](https://github.com/mackron/miniaudio).

### TOOL-039: SoLoud — quiet alternative
- **Use it for:** game audio in native code, with filters and 3D sound.
- **License:** zlib (bundled third-party parts have their own liberal licenses; see its legal page).
- **Alive:** last tagged release February 2020; last commit August 2024. Works, but prefer miniaudio for new projects.
- **Checked:** 2026-12-18, [repository](https://github.com/jarikomppa/soloud).

### TOOL-040: OpenAL Soft — LGPL, with care
- **Use it for:** 3D positional audio through the OpenAL API in native games.
- **License:** LGPL. Fine as a separately linked shared library on desktop; awkward on consoles and iOS, where static linking is the norm (see the hub's profit rule).
- **Alive:** release 1.25.2, May 2026, with commits in December 2026.
- **Checked:** 2026-12-18, [repository](https://github.com/kcat/openal-soft).

### TOOL-041: FMOD — paid, free below a limit
- **Use it for:** adaptive music and complex sound design with a dedicated editor, in Unity, Unreal and native code.
- **Price:** when checked, the free Indie license covered developers with under $200,000 revenue a year and a development budget under $600,000. Above that revenue, Indie is $2,000 per game; Basic (budget $600,000 to $1.8 million) is $6,000; Premium (over $1.8 million) is $18,000. The project must be registered in your FMOD profile. Ludic did not confirm whether a credit or logo is required; read the EULA.
- **License:** proprietary, not open source.
- **Why paid is allowed here:** for most solo games, engine audio is enough. FMOD earns its place when music must change smoothly with play.
- **Checked:** 2026-12-18, [licensing](https://www.fmod.com/licensing).

### TOOL-042: Wwise — paid, free below a limit
- **Use it for:** the same job as FMOD, with deep Unreal and Unity integration.
- **Price:** when checked, the Indie plan was free for productions with a budget under $250,000. Paid plans started at $8,000. Ludic did not read the full terms (credit requirements, revenue rules); read them before relying on the free plan.
- **License:** proprietary.
- **Checked:** 2026-12-18, [pricing](https://www.audiokinetic.com/en/wwise/pricing/).

### TOOL-043: jsfxr
- **Use it for:** generating retro sound effects (jumps, coins, explosions) in the browser, as files or at runtime.
- **License:** Unlicense (public domain).
- **Alive:** commits in May 2026.
- **Checked:** 2026-12-18, [repository](https://github.com/chr15m/jsfxr).
