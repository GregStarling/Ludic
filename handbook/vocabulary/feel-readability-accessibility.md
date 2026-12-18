---
id: LUDIC-V06
title: Vocabulary — Feel, Readability, Audio & Accessibility
category: vocabulary
license: CC-BY-4.0
stages: [3, 4, 5, 6, 7, 8, 9]
summary: Decision-oriented concepts for game feel, animation principles, visual hierarchy, HUD vs. diegetic UI, onboarding, inclusive accessibility, and spatial/adaptive audio.
---

# Feel, Readability, Audio & Accessibility (`LUDIC-V06`)

How players perceive state, feel crisp feedback, learn rules without text walls, hear alive spaces, and play comfortably regardless of hardware or access needs (`LUDIC-F02`, `LUDIC-F03`, `LUDIC-F07`, `LUDIC-P08`).

---

### VOC-061: Juice, Responsiveness & Feedback Hierarchy
- **Layer:** Presentation & Feel
- **Aliases:** action acknowledgment, immediate feedback, feedback hierarchy, screen shake, camera impulse, screen shake layers, visual effects (VFX), particles, trails, motion cues, haptics, rumble
- **Sounds like:** "pressing a button doesn't feel like it does anything", "everything looks polished but feels boring to interact with", "I want hits to feel dramatic without overwhelming the screen", "the camera shake should make this chase feel more intense"
- **Plain-English meaning:** Layering prompt, proportionate visual, audio, motion, and tactile feedback onto player actions—ranked so critical gameplay state stays crystal clear even with decorative effects disabled.
- **Player outcome:** Every interaction feels tactile, responsive, and unmistakable within 1–2 frames.
- **Fits best:** Every interactive game—from minimalist 2D puzzles to kinetic 3D action.
- **Avoid / counterproductive when:** Adding particles, flashes, and screen shake to disguise a boring core verb (`LUDIC-P03`), obscuring hazards under visual noise (`SYM-22`), or shipping mandatory shake/flashes with no reduced-motion toggle (`VOC-069`).
- **Tradeoffs & risks:** Always separate *diagnostic clarity* (did it register? what changed?) from *decorative intensity*—essential information must survive when shake, bloom, or haptics are turned off.
- **Related & alternatives:** `VOC-017` (Hit Stop & Impact), `VOC-062` (Motion Principles), `VOC-069` (Reduced Motion), `LUDIC-P08`.
- **Applies to:** `dimension: 2d, 3d` | `genres: all` | `feelings: powerful, delighted, precise, relaxed` | `stages: 4, 5, 8, 9`
- **Epistemic tier:** Practitioner heuristic (Swink, *Game Feel*; Nijman, *The Art of Screenshake*; Jonasson & Purho; `LUDIC-F02`, `LUDIC-M15`).
- **How to evaluate:** Technical: measure `input_to_motion` (`ludic feel`) and inspect frame-by-frame clarity with effects on and reduced (`ludic compare`). Human: check whether actions feel alive without visual fatigue.

### VOC-062: Animation Feel Principles (Anticipation, Follow-Through, Squash & Stretch, Easing)
- **Layer:** Presentation & Feel
- **Aliases:** squash and stretch, anticipation, follow-through, easing, easing curves, overshoot, settle, secondary motion, animation state, state transition, perceived weight, heft
- **Sounds like:** "I want movement and objects to feel more alive", "I want the character to feel heavier without making the controls frustrating", "UI panels and jumps look stiff and robotic", "everything starts and stops linearly"
- **Plain-English meaning:** Applying classic motion curves (**easing**, **overshoot/settle**, **squash and stretch**, **anticipation**, **follow-through**, and **secondary motion**) so motion communicates mass, elasticity, and intent.
- **Player outcome:** Even simple geometric shapes feel expressive, readable, and physically convincing (`LUDIC-P08`).
- **Fits best:** Platformers, puzzles, UI feedback, action games, cozy toys, and stylized 2D/3D characters.
- **Avoid / counterproductive when:** Adding long visual anticipation frames *before* player movement begins (creates sluggish input lag — `SYM-10`), or distorting character shape so far that collision boundaries become misleading.
- **Tradeoffs & risks:** Put anticipation on *enemies* (for fair telegraphs) and put snappy response + follow-through on *player inputs*; tune easing curves side by side (`ludic compare`).
- **Related & alternatives:** `VOC-061` (Juice), `VOC-019` (Telegraphs), `VOC-078` (Character Rigging & Animation), `SYM-07`, `SYM-10`.
- **Applies to:** `dimension: 2d, 3d` | `genres: all` | `feelings: delighted, powerful, relaxed, precise` | `stages: 4, 5, 8`
- **Epistemic tier:** Established craft (classic animation principles adapted to interactive real-time feel; `LUDIC-F02`).
- **How to evaluate:** Technical: verify `input_to_motion` did not regress (`ludic feel`) and inspect pre-contact/contact/post-contact frames (`ludic compare`). Human: verify motion communicates weight cleanly.

### VOC-063: Affordances, Signifiers, Visual Hierarchy & Silhouette Readability
- **Layer:** Presentation & Information Design
- **Aliases:** affordance, signifier, interactable highlight, figure-ground separation, visual hierarchy, silhouette readability, value hierarchy, color budget, readable state, failure feedback
- **Sounds like:** "players don't know which things can be interacted with", "the scene is messy and I can't tell hazards from the background", "players know they failed but not why"
- **Plain-English meaning:** Designing shapes, value contrast, and cues (**signifiers**) so players immediately recognize what is usable (**affordance**), what is dangerous, and what belongs to the background.
- **Player outcome:** Players read the screen effortlessly in motion without hunting for tooltips or guessing which doors open.
- **Fits best:** Every visual game across all genres and art styles.
- **Avoid / counterproductive when:** Giving decorative background clutter the same peak contrast and silhouette sharpness as interactive actors or hazards (`SYM-22`).
- **Tradeoffs & risks:** Check silhouettes in grayscale thumbnails (`ludic compare` / `ludic style-check`)—if foreground and background blend in grayscale, color alone won't save readability (`VOC-068`).
- **Related & alternatives:** `VOC-048` (Landmarks & Leading Lines), `VOC-064` (HUD & Diegetic UI), `VOC-068` (Redundant Cues), `SYM-16`, `SYM-22`.
- **Applies to:** `dimension: 2d, 3d` | `genres: all` | `feelings: precise, clever, curious, relaxed` | `stages: 3, 4, 5, 8, 9`
- **Epistemic tier:** Established research & craft (Norman affordances/signifiers; visual hierarchy; `LUDIC-M13` `SYM-22`).
- **How to evaluate:** Technical: run `ludic style-check` (`min_contrast`) and inspect 160 px grayscale thumbnails (`ludic compare`). Human: ask unguided testers what they think is clickable or dangerous on first glance.

### VOC-064: HUD, Diegetic UI, Contextual Help & Progressive Disclosure
- **Layer:** Presentation & Interface
- **Aliases:** heads-up display (HUD), UI feedback, affordance cue, diegetic UI, non-diegetic UI, tooltip, contextual help, progressive disclosure, cognitive load, notification fatigue, visual clutter
- **Sounds like:** "there is too much information on screen", "players ignore the health bar in the corner", "I want status shown naturally in the game world"
- **Plain-English meaning:** Showing only the information required for the *current* decision (**progressive disclosure**), choosing between clear on-screen panels (**non-diegetic HUD**) and in-world displays (**diegetic UI**), and preventing **notification fatigue**.
- **Player outcome:** Low mental clutter (`LUDIC-F03`), fast situational awareness, and legible prompts across all screen sizes and input devices.
- **Fits best:** Every genre—especially strategy, management, RPGs, survival, and real-time action.
- **Avoid / counterproductive when:** Forcing illegible **diegetic UI** (tiny tilted gauges in dark corners) purely for immersion when a clean HUD readout is far clearer, or dumping 12 meters on screen in minute one (`SYM-27`).
- **Tradeoffs & risks:** Place urgent cues near the player's focal point; ensure text meets readable scale and contrast (`ludic style-check` `min_text_px`, `min_contrast`).
- **Related & alternatives:** `VOC-063` (Visual Hierarchy), `VOC-065` (Onboarding & Scaffolding), `VOC-068` (Captions & Redundant Cues), `SYM-27`.
- **Applies to:** `dimension: 2d, 3d` | `genres: all` | `feelings: relaxed, strategic, precise, clever` | `stages: 3, 5, 8, 9`
- **Epistemic tier:** Established research & craft (Sweller, *Cognitive Load*, `LUDIC-F03`; XAGs, `LUDIC-F07`).
- **How to evaluate:** Technical: verify `min_text_px` and `>=4.5:1` contrast (`ludic style-check`) across target resolutions. Human: watch silent playtests (`LUDIC-P11`) to see which indicators players actually notice or miss.

### VOC-065: Onboarding, Interactive Tutorialization, Scaffolding & Pacing
- **Layer:** Learning & Pacing
- **Aliases:** tutorialization, environmental tutorial, scaffolding, skill check, mastery check, learning curve, difficulty curve, difficulty spike, adaptive difficulty, pacing, emotional arc, flow
- **Sounds like:** "new players need a giant instruction screen", "players understand the start then give up later", "I want levels to teach rules through play instead of walls of text"
- **Plain-English meaning:** Introducing one mechanic at a time in a safe space (**scaffolding** / Kishōtenketsu), letting players practice and combine rules before testing mastery, and alternating intensity with breathing room (**pacing** / **emotional arc**).
- **Player outcome:** First-time players grasp core verbs within seconds (`SYM-19`) and build confidence smoothly without abrupt walls.
- **Fits best:** Every game intended for players beyond its creator.
- **Avoid / counterproductive when:** Treating "flow" as mandatory constant challenge (breaks horror, cozy, or reflective games — `LUDIC-F03`), or hiding opaque adaptive difficulty that secretly rigs outcomes when players expect fair mastery.
- **Tradeoffs & risks:** Pure wordless tutorials take careful level staging; for rule-rich strategy/management games, pair interactive safe practice with short contextual tooltips.
- **Related & alternatives:** `VOC-064` (Progressive Disclosure), `VOC-066` (Assist Modes), `LUDIC-F03`, `LUDIC-F05`, `LUDIC-P06`, `SYM-19`.
- **Applies to:** `dimension: 2d, 3d` | `genres: all` | `feelings: clever, relaxed, tense, powerful` | `stages: 5, 6, 7, 8, 9`
- **Epistemic tier:** Established research & practitioner heuristic (Sweller cognitive load; Hayashida Kishōtenketsu; Csikszentmihalyi Flow—with explicit genre boundaries in `LUDIC-F03`).
- **How to evaluate:** Technical: measure time-to-first-meaningful-action and verify safe opening room (`ludic verify-play`). Human: silent 5-minute onboarding test with a fresh player (`LUDIC-P11`), logging every hesitation >3 seconds.

### VOC-066: Assist Modes, Timing Assistance & Adjustable Challenge
- **Layer:** Accessibility & Rules
- **Aliases:** assist mode, adjustable timing window, game speed, invincibility toggle, accessibility options, difficulty presets, pause, suspend
- **Sounds like:** "I want players to adjust timing without removing the rest of the game", "some players love the puzzle/story but get stuck on fast reflexes"
- **Plain-English meaning:** Offering transparent, player-controlled sliders or toggles for independent challenge axes (game speed, timing windows, damage, navigation help, pause/save anywhere) rather than one blunt "easy/hard" switch.
- **Player outcome:** Preserves the creator's intended challenge by default while welcoming players with diverse motor, sensory, or cognitive needs (`LUDIC-F07`).
- **Fits best:** Action, platformers, rhythm, puzzles with timers, narrative games, and single-player campaigns.
- **Avoid / counterproductive when:** Shaming players for enabling assist options (never lock endings or use patronizing labels) or enabling hidden assists without player consent in competitive multiplayer.
- **Tradeoffs & risks:** Separating *thinking/exploration* from *execution speed* lets many more people experience your core design without diluting the default balance.
- **Related & alternatives:** `VOC-067` (Remapping & Hold/Toggle), `VOC-068` (Redundant Cues), `VOC-069` (Reduced Motion), `LUDIC-F07`, `SYM-38`.
- **Applies to:** `dimension: 2d, 3d` | `genres: all` | `feelings: precise, relaxed, clever, connected` | `stages: 5, 8, 9`
- **Epistemic tier:** Practitioner standard (Game Accessibility Guidelines; AbleGamers APX; Microsoft XAGs; `LUDIC-F07`).
- **How to evaluate:** Technical: verify each assist setting functions cleanly without soft-locking state or breaking saves. Human: test with players across varied skill and motor needs.

### VOC-067: Input Remapping & Hold/Toggle Alternatives
- **Layer:** Accessibility & Controls
- **Aliases:** key remapping, button rebinding, control scheme, touch target sizing, hold/toggle alternative, single-stick mode, one-handed controls
- **Sounds like:** "the game is hard to play on controller or touch", "holding sprint or aim continuously hurts players' hands"
- **Plain-English meaning:** Letting players reassign inputs cleanly, sizing touch targets generously, and providing toggle alternatives to continuous button holds or rapid mashing.
- **Player outcome:** Comfortable, fatigue-free play across keyboards, controllers, adaptive devices, and touchscreens.
- **Fits best:** Every interactive game (`LUDIC-F07`).
- **Avoid / counterproductive when:** Hardcoding raw key names into gameplay logic or tutorial prompts instead of referencing abstract action bindings (`VOC-005`).
- **Tradeoffs & risks:** Abstracting inputs to named actions (`jump`, `interact`, `dash`) from Stage 4 makes remapping, prompt icons, and hold/toggle support cheap later.
- **Related & alternatives:** `VOC-005` (Input Mapping), `VOC-066` (Assist Modes), `LUDIC-F07`, `SYM-38`.
- **Applies to:** `dimension: 2d, 3d` | `genres: all` | `feelings: precise, relaxed` | `stages: 4, 8, 9`
- **Epistemic tier:** Practitioner standard (Game Accessibility Guidelines Basic; XAGs; `LUDIC-F07`).
- **How to evaluate:** Technical: test remapped keys/buttons across gameplay *and* menus, plus hold vs. toggle modes. Human: check comfort over a 15-minute play session.

### VOC-068: Redundant Cues, Color Accessibility & Captions
- **Layer:** Accessibility & Readability
- **Aliases:** colorblind support, color accessibility, contrast, pattern cues, shape cues, captions, subtitles, non-speech audio captions, visual sound cues
- **Sounds like:** "some people can't tell red and green teams or tiles apart", "players miss audio-only warnings when muted"
- **Plain-English meaning:** Communicating every essential state, team, hazard, or sound event across **at least two perceivable channels** (color + shape/pattern/label, audio + visual cue/caption).
- **Player outcome:** The game stays completely readable under color-vision differences, noisy rooms, muted audio, or hearing loss—and becomes clearer for *all* players.
- **Fits best:** Every game (especially matching puzzles, tactics, stealth, action, and narrative).
- **Avoid / counterproductive when:** Relying on post-process colorblind screen filters as an excuse for indistinct color-only design—distinct silhouettes, symbols, and high contrast work better natively.
- **Tradeoffs & risks:** Check contrast pairs via `ludic style-check` and test playing a full round with sound muted and screenshots in grayscale (`SYM-22`, `SYM-38`).
- **Related & alternatives:** `VOC-063` (Visual Hierarchy), `VOC-064` (HUD), `LUDIC-F07`, `SYM-38`.
- **Applies to:** `dimension: 2d, 3d` | `genres: all` | `feelings: clever, precise, relaxed, connected` | `stages: 4, 5, 8, 9`
- **Epistemic tier:** Practitioner standard (Game Accessibility Guidelines; WCAG contrast; XAGs; `LUDIC-F07`).
- **How to evaluate:** Technical: run `ludic style-check` for contrast and text scale; verify gameplay with audio muted and grayscale viewer (`ludic compare`). Human: test readability with color-vision simulation and diverse testers.

### VOC-069: Reduced Motion & Sensory Intensity Controls
- **Layer:** Accessibility & Presentation
- **Aliases:** reduced motion, screen shake toggle, flash reduction, motion blur toggle, head-bob toggle, haptics toggle, comfort settings
- **Sounds like:** "dramatic camera effects make some players dizzy or give them headaches", "I want big hits without hurting sensitive eyes"
- **Plain-English meaning:** Giving players explicit controls to reduce or disable camera shake, rapid flashes, motion blur, head-bob, and strong rumble while preserving every gameplay-critical cue.
- **Player outcome:** Broadens comfort and prevents motion sickness or photosensitive discomfort without gutting visual style for others.
- **Fits best:** Action, first-person/3D camera games, fast platformers, shooters, and flashy VFX games.
- **Avoid / counterproductive when:** Making reduced motion break gameplay readability because the disabled flash/shake was the *only* indicator of taking damage (`VOC-068`).
- **Tradeoffs & risks:** Wire screen shake, blur, and flash scaling through one central comfort config early so toggles stay clean and complete.
- **Related & alternatives:** `VOC-011` (Camera Damping), `VOC-061` (Feedback Hierarchy), `LUDIC-F07`, `SYM-15`, `SYM-38`.
- **Applies to:** `dimension: 2d, 3d` | `genres: action, shooter, platformer, adventure, racing, rhythm` | `feelings: powerful, relaxed, precise` | `stages: 4, 8, 9`
- **Epistemic tier:** Practitioner standard (Game Accessibility Guidelines; XAGs; `LUDIC-F07`).
- **How to evaluate:** Technical: toggle reduced motion ON and confirm zero unexpected shake/blur/flashes while all hit/hazard cues remain legible. Human: verify comfort during rapid motion and combat.

### VOC-070: Spatial Audio, Acoustic Occlusion, Reverb Zones & Foley Variation
- **Layer:** Presentation & Audio Craft
- **Aliases:** sound cue, spatial audio, HRTF, audio occlusion, audio obstruction, reverb zones, convolution reverb, ambisonics, procedural audio, footstep surface detection, Doppler effect, ambient soundscapes, loudness normalization (LUFS)
- **Sounds like:** "every sound exists yet the scene feels dead or robotic", "I want players to hear which direction a sound came from or whether a room is enclosed"
- **Plain-English meaning:** Giving audio believable physical presence—distance attenuation, directional panning (**spatial audio / HRTF**), muffled walls (**occlusion/obstruction**), room acoustics (**reverb zones**), surface-aware footsteps, and pitch/sample micro-variation.
- **Player outcome:** Spaces feel inhabited and legible; players can sense nearby threats, materials, and room size by ear.
- **Fits best:** Stealth, horror, 3D exploration, action, simulation, and immersive atmospheric games.
- **Avoid / counterproductive when:** Running heavy real-time **convolution reverb** or full **ambisonics** on budget mobile/web games when simple distance attenuation + lightweight zone EQ + 3–4 randomized foley samples achieve 90% of the feel at a fraction of CPU cost (`SYM-25`).
- **Tradeoffs & risks:** Never make critical gameplay cues *audio-only* (`VOC-068`); trim leading silence so contact sounds trigger on frame 0 (`SYM-25`) and gate repeated sounds on state transitions (`SYM-26`).
- **Related & alternatives:** `VOC-071` (Adaptive Music & Dynamic Mixing), `VOC-068` (Captions), `SYM-25`, `SYM-26`.
- **Applies to:** `dimension: 2d, 3d` | `genres: stealth, adventure, action, horror, simulation, cozy, racing` | `feelings: curious, tense, relaxed, powerful` | `stages: 5, 8, 9`
- **Epistemic tier:** Established craft (game audio engineering; HRTF/convolution/ambisonics are specialized 3D audio options—verify engine support & CPU budget).
- **How to evaluate:** Technical: verify frame-0 alignment, voice limits, and LUFS loudness (`ludic style-check`, `SYM-25`–`SYM-26`). Human: test indoor/outdoor transitions with music muted, then verify playability with all audio muted.

### VOC-071: Adaptive Music & Dynamic Mixing
- **Layer:** Presentation & Emotional Pacing
- **Aliases:** dynamic music, vertical layering, horizontal re-sequencing, dynamic mixing, audio ducking, headroom, silence
- **Sounds like:** "I want the music to react smoothly when danger rises or calms down", "music drowns out important hit or warning sounds"
- **Plain-English meaning:** Shaping music in response to gameplay state (adding/removing stems or transitioning sections cleanly) and prioritizing the mix (**dynamic mixing / ducking**) so critical gameplay cues always cut through.
- **Player outcome:** Deepens emotional pacing (`LUDIC-P06`) while keeping audio readable during chaotic moments.
- **Fits best:** Action, stealth, adventure, boss fights, rhythm, cozy, and narrative games.
- **Avoid / counterproductive when:** Constant wall-to-wall loud music kills tension and hides spatial foley (`SYM-25`)—intentional silence is often more powerful than another stem.
- **Tradeoffs & risks:** Start with simple 2-state crossfades (calm vs. tense) and clean SFX ducking before building elaborate interactive music graphs.
- **Related & alternatives:** `VOC-070` (Spatial Audio), `LUDIC-P06` (Emotional Rhythm), `LUDIC-M07`, `SYM-25`.
- **Applies to:** `dimension: 2d, 3d` | `genres: all` | `feelings: tense, powerful, relaxed, connected, curious` | `stages: 5, 8, 9`
- **Epistemic tier:** Established craft.
- **How to evaluate:** Technical: verify seamless loop boundaries, mix headroom, and ducking during peak SFX bursts (`ludic style-check`). Human: check whether players feel mood transitions naturally without losing key sound cues.
