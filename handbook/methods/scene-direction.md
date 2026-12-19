---
id: LUDIC-M21
title: Directing a 3D scene from a playable view
category: method
license: CC-BY-4.0
stages: [1, 2, 3, 4, 5, 6, 7, 8, 9]
summary: Turn a visual reference into a location brief, a repeatable camera or play test and a bounded sequence of revisions.
---

# Directing a 3D scene from a playable view

A ferry disappears behind a warehouse. For two seconds the player can still see its wake between the pilings. When they run to the end of the pier, does the boat emerge in the right place? That question sets a scale, a sightline, a timing constraint and a test. “Cinematic harbor” leaves all four undecided.

Use the [visual targets and prompt recipes](scene-targets.md) to pick one property worth borrowing. Keep the creator's subject, tone, constraints, camera freedom and player decision. A film can teach composition. Only a controllable build can show whether a player can find the pier.

This is Ludic's adaptation of [Movez's course and illustrated case studies](https://x.com/0xMovez/status/2133949526553567667). The nine sections follow its production sequence. Tool names, settings, timings and costs below describe those examples. Check actual availability, permissions and behavior locally. The course mentions a 36-task Highwater log and introduces a verbatim effects prompt, but the supplied and live article omit both. The silk flags, playable and cinematic outputs, and the effects technique are documented. The missing text is left open.

## Help a creator who says “I want a beautiful world”

Start where a player would stand. If the creator already gave you a place, a feeling, a reference or an action, use it. If one decision would change the entire experience, ask one ordinary question such as “What do you want to do when you reach the water?” Offer a concrete suggestion they can change. Leave renderer vocabulary to the builder.

**Show the idea in two sentences.** “You can hear the ferry before you see it. Run along a fish market at dawn and catch a glimpse through the shutters just as the last gangplank lifts.” Name what the player can try, what they will see and how you will know the idea works. For an existing game, show the actual weakest view and preserve the recognisable parts of the place.

### Make one short route worth revisiting

1. **Find the promise.** Is the pleasure in speed, solitude, discovery, vertigo or a busy place going about its day? Pick a reference property that supports that promise. For a supplied image, describe the visual evidence first. A search match in [the atlas](scene-targets.md) is only a suggestion. The creator's own reference takes priority.
2. **Draw the walk in three views.** From the start, a foreground edge frames a destination. At a turn or crest, the player discovers a new relationship between the two. On the way back, a sound, shadow, track or opened route records what happened. Let a player take a wrong turn. Can they recover by looking around?
3. **Give the place a reason to exist.** Decide what people make, move, store or repair here. For the fish market, a cart needs an unbroken slope to the quay. Its wheels polish two tracks, stalls leave the tracks clear, meltwater finds a drain and gulls follow the last delivery. Each detail has a cause and a location. Keep quiet stretches where movement or a decision must read.
4. **Compose at three distances.** First establish the skyline and value masses at thumbnail size. Give the street an irregular rhythm of setbacks, openings, signs, roof heights and a memorable break in that rhythm. At arm's length make one object reward inspection with thickness, joinery, a contact shadow and wear. Anchor scale with a person, doorway or railing. Carry one shape or color between distances.
5. **Make the world react.** Choose one moving system the player can affect or anticipate. A ferry occludes the low sun, the market roof cools, its wake lifts the stepside floats and a loose chain taps after it passes. Connect image, sound and consequence to the same event. Give a visual cue for an important sound.
6. **Test the promise early.** Block distances and collision cheaply, then bring the decisive stretch up to the intended look immediately when that is the risk or request. Preserve the rest as cheap geometry. Compare three genuinely different compositions in the working view under [taste and options](taste.md). For example, test concealment through stalls, a high overlook and a waterline approach. Inspect each, reject weak versions with reasons and recommend one or none. A player can then steer with “I want to feel closer to the water.” Keep that test separate from any later matched lighting or material change.
7. **Know when to extend it.** Walk, stop, turn halfway, approach the edges, watch the event, miss it and recover. Show a playable link with controls, a player-height image and what remains weak. Ask for direction in terms of the experience. Preserve the chosen visual rule, the rejected idea and why in the existing vision, direction or slice record when authorized. A second district should change what the player does while keeping the same world coherent.

### Can you tell what you found?

When someone describes a journey, keep the verbs in order. “Wander through narrow streets, discover little shops and eventually reach the harbor” gives you three separate things to prove. A picture of the destination answers only the last one. Let the creator supply the event. Borrow a composition from a reference without importing its plot.

Walk the route by input. Save the approach, a discovery at arm's length and the arrival. Keep a turn back in the run. If the creator wants to wander, take the other fork too. Check that each position is reachable before judging the view there. Moving the camera inside a wall can make a perfectly good street seem broken. Reaching the end can hide a broken interaction halfway there.

**Cover the labels.** Compare neighboring places at walking height. Could you switch their signs and leave the scene just as plausible? If so, change what the player can see or do there. A baker needs space for hot trays and a floured counter. A bookseller can wheel a cart under cover when it rains. Approach from both sides and check which shop responds when you look at it. Replay the weakest stop with the original camera and inputs after the change. State what still takes a human judgment.

### A browser is a real delivery target

Use the actual game camera, input and renderer from the first spatial test. A flat arena can test jump timing but cannot establish the feeling of rounding a corner and seeing the sea. Keep an existing stack. For a new 3D browser project, [Ludic's rendering catalog](../tools/rendering-effects.md) starts with Three.js. The four web toy scaffolds cover different 2D interactions. Use `ludic init` and an appropriate 3D scene with the web bridge when none fits. An intentional 2D or 2.5D world deserves the same staging in its own medium.

Build outward from the route. Reuse modular pieces with varied proportions and meaningful clusters. Instance repeated elements, batch by region, cull hidden groups, simplify distant silhouettes and reserve dynamic shadows and reflections for what changes. Bake stable lighting where useful. At a fast turn check missing geometry, shimmer and visible detail transitions. Measure first useful frame, bytes, frame times and stalls on a representative run. Test keyboard, touch where promised, resize, narrow windows and the real browser after a fresh load.

Under pressure, reduce distant detail, reflection resolution or shadow range one change at a time. Keep the landmark, near contact, input response, light contrast and route legible. Compare the weakest device and any fallback at the same place and speed. Note unsupported hardware honestly. If only a reference image exists, invite approval of a **direction**. If the build runs, put the player in it.

| Issue | What the creator says | Competing explanations | First experiment | Test before keeping it |
| --- | --- | --- | --- | --- |
| boxes | It looks like boxes | Repeated massing or missing depth at human scale | Recess one doorway deeply enough to cast a shadow. | Hide the textures. Can you still identify the entrance from the turn? |
| empty | It feels empty | Nothing anticipates the player or nothing changes after they pass | Stage one arrival that leaves a trace along the route. | Wait, move closer, return. Does the event still make sense? |
| plastic | Everything looks plastic | Identical surface response or highlights baked into color | Place a handled edge, a wet recess and a dry face under one moving light. | Do highlights move and differ where the history predicts? |
| lost | I get lost in the detail | Competing contrast or an occluded destination | Quiet the surroundings without moving the landmark. | Test the turn at speed, in grayscale and without a waypoint. |
| reverse | It looks good only in the screenshot | Missing reverse geometry or parallax tied to one viewpoint | Step sideways at the reveal and inspect the back of the nearest obstruction. | Back up and take the wrong route with the actual controls. |
| stutter | It stutters when I turn | Cold loading or excessive visible work | Repeat one fast turn before and after the assets are warm. | Report stalls as well as typical frame times. |
| flat | It looks flat | Similar values across distances or a weak silhouette | Overlap one dark foreground shape with a lighter middle plane. | Compare small grayscale frames. Can you separate the route and destination? |
| repetition | It all looks the same | A uniform skyline or evenly spaced detail | Break one run of roofs with a working yard that explains the gap. | Identify the same corner from both directions with signs hidden. |

## 1. Give the person directing the scene a way to see it

One lead owns the brief, scene integration, camera and evidence. Separate the work of building geometry, staging interaction, sourcing assets and reviewing a take. One person or agent can do all four in sequence. A second opinion is useful when it can see the result and has permission to see the material.

Inventory only what the job needs. Record the working command, version, output and any missing capability.

- **Browser.** Check the local server, capture browser and actual graphics backend. A visible Chromium tab and automated Chromium can expose different adapters. Try a tiny lit object, seek to a time, read the resulting pixels and open the capture at native size. Playwright is one possible driver.
- **Film.** Test the encoder, audio mux and probe on a short sample. Verify that the reviewer can both see and hear it. Keep a list of frames ready for cheap previews.
- **Editors.** Find the installed editor, automation bridge and Python runner if needed. Query a known selection and confirm it in a viewport. Save a separate working copy before running scripts in a live file. Check the add-on's safety controls and restrict access to the intended project.
- **Optional tools.** The article uses persistent execution for long runs, a game toolkit for Three.js, R3F, Rapier and glTF, and specialist [town](https://github.com/amirmushichge/anime-game-builder), [loop](https://github.com/amirmushichge/blender-cinematic-loops) and [rigging](https://github.com/MengTo/Skills) skills. Inspect what is installed, reload if needed and confirm the named capability. A draft grants no permission to install software, upload work, hire compute, delegate or spend.

The [studio workshop](https://github.com/0xCodez/astra-3d-studio) illustrates a useful progression. Check the tool inventory, generate an editable brief and a calibration object without a model call, open the local study, then capture the same instant with different passes. Its `doctor`, `brief`, `dev` and `render` scripts belong to that workshop. Try one principle at a time.

| Study | Question for the first review |
| --- | --- |
| Field lens, Cycles to GLB | Do the recess, knurl and optical coating survive export at the working distance? |
| Opal lamp, browser | Can the falloff on the tabletop explain where the bulb is? |
| Station bell, Web Audio | Do contact, rotation, attack, decay and stereo position agree after a seek? |
| Silk standards, arena | Do fasteners hold while folds lag gusts and settle without cutting through the pole? |
| Brass gallery, editor | Can a fresh project rebuild the scale, camera and light from the same plan? |

## 2. Choose the output before the renderer

Honor the active project, deployment surface and [tool policy](proven-tools.md). Estimate the cost of a **revision** by changing one thing, launching, capturing, checking and reverting. The article's six routes solve different problems.

| Need | Route in the examples | First disqualifying test |
| --- | --- | --- |
| Portable real-time play | Three.js with a supported WebGPU/TSL or WebGL 2 path, static folder or bundled HTML | Start from a clean target browser. Check the weakest device, shader support, assets and input. |
| Special lighting in a walkable browser room | Camera and buffers in Three.js, custom GLSL and a shared offline C++ bake | Change the source color and rebake. Does the occluded receiver respond? Does it survive a reverse view? |
| Dense geometry, rigging or an authored shot | Scripted Blender layers, fast previews, Cycles or GLB handoff | Check editable parts and the imported pivot, materials and scale. |
| Moving people and a large navigable level | Existing real-time editor, Unreal in the course | Traverse the hardest contact or streaming boundary while measuring frame time. |
| Very short edit and replay cycles | A deterministic runtime such as the Rust-based Talos example | Time the same task locally including restarts and capture. Treat reported speed and token savings as hypotheses. |
| A fixed film with a bespoke look | Engine-free C++ and optional GPU tracing | Render the hardest moving second and estimate full export time from it. |

The Windows dragon example used C# and Direct3D. A desktop measurement says little about the same scene on a phone. A small HTML entry file says little about total bytes transferred. Keep the existing Unity, Godot or other pipeline when it meets the goal.

### When a hybrid renderer earns its cost

The abandoned terminal study starts with an original appearance target and a clean-room constraint. Respect the permitted sources. Use one seeded description for meshes, collision, spatial batches, worker-scattered debris and the offline baker. Share units, transforms, normals, UVs, material IDs and a revision key. Invalidate stale lighting when geometry or albedo changes.

Separate slow diffuse irradiance and directional volume probes from moving sunlight, shadows, view-dependent reflections and exposure. The example budgeted 768 samples per texel and five diffuse bounces using a bounding volume hierarchy (BVH). Begin with a small patch. Check light leaks, seams and double counting before increasing samples. Compare filtered shadows, contact occlusion, ray-marched shafts and planar reflections in isolation. Check micro-normal detail and dampness at grazing angles. Watch for temporal ghosts, exposure pumping, bloom clipping and color shifts across SDR and optional HDR outputs. A flashlight can hide a broken environment.

The article separates a native 4K image goal from a 1080p speed goal and a 20-second trailer. Measure each on its own terms, including device, resolution, quality tier, frame times and stalls. Keep the bake command, offline tests and asset pipeline with the project.

## 3. Establish a repeatable take

1. Prove the capture path on a cube or a scale reference. Open a local view, save six numbered stills, make a short export and reopen it. If a tool cannot see the target surface, report the gap before promising visual review.
2. Use one simulation clock for motion, cameras and sound. Seed random streams independently. Seek by evaluating the pose at time `t` or restoring a checkpoint and advancing fixed ticks. Rewind, reload and seek twice to check agreement. A URL such as `?t=1.5&pass=clay` only works when the scene implements it.
3. For games, store build, initial state, seeds, inputs, tick rate, camera pose and field of view per tick. Keep cosmetic weather separate. Compare the first divergent state before comparing pixels. Use the same viewport, exposure, quality settings, warm-up and input sequence. Identify the single variable allowed to differ.
4. Pick six revealing instants. The course uses 0, 5, 12, 20, 30 and 40 seconds for a long take. For shorter work, select valid frame indices around anticipation, contact, consequence and recovery. Never request a frame past the end. Save `proof/01/`, `proof/02/` and a short log with the command and the prior good revision.
5. Inspect **angles** as well as **times**. Check the player's decision, a close contact, the reverse, the ugliest credible angle and a continuous mistake through recovery. Add a narrow phone view when relevant. Shrink to roughly 160 pixels, then check grayscale, native detail and full-speed action. See [matched comparison](visual-comparison.md).
6. For offline export, step by frame number. Where appropriate sample within the shutter interval for motion blur. Keep physics and audio on their own fixed clocks. Mux synchronized sound, probe streams and watch the encoded file. Fix failed shots, check the joins and retain the better pass. Offline frame production cannot establish interactive performance.

## 4. Write a location brief

Start with a place you can stand, an event that changes it and a reason to look back. Research the relevant construction, plants, weather, street furniture or optics. Distinguish what a reference shows from what you infer. Give the builder freedom to choose techniques unless the creator specified them.

| Part | What belongs in the brief | Example in an original ferry repair shed |
| --- | --- | --- |
| Setting and event | Specific time, scale, one action and its aftermath | At ebb tide a mechanic releases the cradle. The hull slides clear and damp rails remain. |
| Material history | Where weight, hands, grit or water act | The chain polishes the bollard's throat. Salt collects above the reach of spray. |
| Light | Direction, color, obstruction, receiver and second surface | A low slit of sun strikes the hull. The ceiling loses a warm stripe as it leaves. |
| Camera and experience | Where the observer stands, can move and needs to decide | Walk under the winch, duck past a beam and turn toward the empty rails. Keep the escape path readable. |
| Workflow and clock | First reviewable result, controls for comparison, stopping point | Share the walkable bay before adding a second. Compare the passing hull and empty berth from the same mark. End with the agreed work budget. |

In a ruined vaulted nave, trace the load from rib to pier, then show one root lifting paving along a joint. Moss favors damp ledges. Colored shards scatter light onto wet stone while pollen and leaves react to the opening. In a lane drying after rain, place drains at the low edge, cables between real supports, number plates and planters at hand height. Compare cool sky in the pools to warm lamps across rough asphalt as headlights round the bend. These are hypotheses to check against references.

Use real depth where the observer can move. Test parallax, reflections, contact, overhead clearance and the back of the set. Match camera height, lens, exposure and subtle inertia to the intended observer. Give players a way to reduce bob, shake and distortion. A painted style can still have coherent space, silhouette and forces.

### When a team is authorized

Agree on dimensions, axes, pivots, attachment points, material slots, file boundaries and one test view first. A sample contract is metres, +Y up, +Z facing forward and a table at y = 0. Convert at the engine boundary. The lead owns the brief, integration, camera and capture. Geometry returns one named group, finish owns named surfaces, lighting supplies eye, target and field of view, motion supplies a repeatable `pose(subject, seconds)`, and QA measures and records issues with frame paths.

For a street, the alternative split is rendering and light, architecture, props, textures, camera movement, a tester who only walks and reports, and an independent critic. Keep writes disjoint. A ten-minute planning window and half-hour integrations are examples for a long run. Each owner returns a still. The lead checks the same five views and assigns each failure back to its owner. A solo run can use the same ownership boundaries.

## 5. Give direction during the run

Separate **running time** of a shot, **working time** for a revision, **compute cost**, **model usage** and **supplier credits**. Put any agreed work limit on the last line. Reserve time for export and review. Offer the first walkable link or blockout stills early, then inspect native-resolution close views before the expensive final pass. Pause for a decision when the brief requests a checkpoint. Otherwise iterate within scope.

Useful interventions isolate one cause.

- Lock camera and exposure. Change a blue patch of sunlit floor to red, recompute indirect light and look only at a shaded wall with the floor out of view. Check an unchanged patch alongside it. A global tint fails.
- Try a colder body camera with a little curvature at the edge. Keep one neutral take. Check a fast turn for nausea and a straight doorpost for excessive distortion.
- Leave everything except the stone piers alone. Compare the load-bearing edge, damp base and chipped corners at the same distance. Remove any uniform damage pattern.

Give a fresh reviewer a minute of representative play or the available shorter clip. Ask for up to ten failures in impact order. Each needs a timestamp, visible or audible symptom, expected physical or stylistic behavior and effect on the viewer or player. Keep diagnosis separate from observation. The reviewer reports, the owner fixes up to the five most consequential issues, and the lead reruns matched takes. Model review can miss both a bad input feel and a broken soundtrack. Record what went unseen or unheard.

The course reports six rounds in three hours on one job, nearly twenty in five on another, and 68 prompts over 23 hours with two restarts for traversal. Other examples span minutes to days, a quarter of one percent to most of a weekly allowance, and over $150 of supplier use on one project. Even the quoted plan prices vary. These are anecdotes with different workloads and hardware. Track actual usage, failed experiments and time per accepted change. Stop when time runs out, the goal passes or the next change needs a new decision.

## 6. Inspect shape before finish

In Blender, keep rerunnable, seeded `bpy` layers for terrain, structures, props, people, lights and camera. Start clean in a disposable file. Rebuild twice to catch duplicate objects or hidden dependencies. After each layer, save wide, eye-level and close previews around 960 pixels wide using a fast viewport or Eevee. Use one scene, camera and frame throughout.

| Pass | Check before proceeding |
| --- | --- |
| Wireframe | Measure scale and clearance. Check pivots, contacts, unintended intersections, duplicate faces, holes and floating objects. |
| Neutral clay | Squint at the silhouette, negative space, key direction, shadows, planes and the route through the composition. |
| Final | Vary wear by use, preserve highlights and dark detail, inspect moving reflections and compare against the clay. Reopen the editable scene and verify GLB assets in the receiving engine. |

For a loop, test at low resolution. Render samples 0 through N, compare positions, velocities, lighting and sound across the seam, and encode frames 0 through N−1. The course's 73 samples yield 72 distinct frames. Its separate six-second idea at 24 fps needs 145 samples for 144 output frames. Check aspect and action in the vertical crop. Deliver the editable scene, clean film and any requested wireframe reveal. Estimate Cycles cost from one representative frame before considering external compute.

## 7. Treat a supplied asset as a candidate

Start with controllable construction. Identify where a face, fold, effect or sound still fails at the intended distance. Prefer original or cleared material. Respect a code-only constraint even if a supplier could be faster. The article's [eight routes](https://x.com/0xMovez/article/2133949526553567667/media/2133940102401331200) illustrate different handoffs.

| Route in the article | What to retain and verify |
| --- | --- |
| fal | Route a specific image, motion guide, mesh or sound request. Track the provider, model, input rights and charge of each attempt. |
| Tripo | Compare likeness (H3.5 in the example) with editable quad topology (Smart Mesh P2). Test Humanoid rig, bone mapping, in-place GLB, feet, joints and grip in the actual viewer. The example targets a 65-bone Mixamo rig. |
| Image generation | Use an original appearance study, surface or decal. Add scale-dependent wear in the scene. Inspect tiling, orientation and lighting baked into color. |
| Seedream to Tripo | Produce an isolated, evenly lit prop view. Recover dimensions from known measures, check the unseen side and integrate at the right scale. |
| LTX video to effects | Cut a short flame against black into frames, check alpha edges, drive a local light from brightness and verify that nearby objects respond in time. Remove black fringes and inspect the loop. |
| Music and sound | Compare licensed or approved Suno or ElevenLabs output with procedural sound. Tie stereo position, pitch, engine vibration, impact and tail to the event clock. Check the mix on small speakers and with critical cues muted. |
| Higgsfield | Inspect the returned GLB or editable scene after a picture-to-mesh or layout study. Reject fused detail, open holes and baked highlights. A single retry with a clearer view still needs budget. |
| Tripo via fal to Blender | Use a dense study for proportion. Rebuild controllable parts, name pivots and material slots, then compare the imported moving silhouette. The aircraft example turns a 168,518-triangle study into 26 separately modeled parts. |

Keep paired clay and finished asset stills at working scale. Check the camera path after import. Under [generation controls](generation-cost-controls.md), paid generation starts at $0. Check `ludic spend-plan`, cache hits, remaining authorization, reservation and settlement. Respect any stricter per-step approvals. Record origin, license, transformations and human approval with [asset production](asset-production.md). Check upload permission independently. A reference is no license to redistribute a scene, mesh or soundtrack.

## 8. Verify editor work in the viewport

The article's Unreal example uses an experimental editor bridge. Check the actual version, available toolsets and project first. In that example the editor registered toolsets after restart, displayed `http://127.0.0.1:8000/mcp` and could generate a project client configuration. Confirm the endpoint and port locally. Keep an unauthenticated bridge on loopback. Inspect existing config before a write. Serialize calls to the editor and recheck selection after a reconnect.

1. Match a known selected actor to the visible viewport. Block the route with simple geometry. Capture player start, a high wide and a close contact. Log frame, game, draw and GPU timing where available (for example `stat unit`). Honor a requested stop for notes.
2. Direct changes in physical terms. Lower the observer, wet one pavement patch or thin the haze. Capture again. Use actor, Blueprint, material, scatter, effects, audio, profiling and test tools only where available.
3. Check imported geometry, collision and detail transitions. Nanite, PCG, Niagara, MetaSounds, MetaHuman and Game Animation Sample locomotion are case choices. For a grasp, entry or seat transition inspect the hand and foot placement through the entire action. Record live play separately from any Sequencer flythrough, such as the course's 30-second cut.
4. A second route plans a small scene in Python and runs an editor commandlet in a fresh content project. Rebuild a one-metre clock under an arch from primitives with three rectangular lights and a 30 mm camera. Verify the exported GLB. Confirm web export, source build and mobile renderer constraints on the intended device before committing to that route.

## 9. Direct an offline film

For an authored sequence, choose an emotional beat and the shot where it is most likely to fail. A wheel enters a reflected pool of light, stops, then the light returns. A twelve-second study needs convincing moving occlusion before it needs a long establishing shot. In a longer film let a recurring color or sound carry the viewer across changes of scale, location and time.

- **Find a look.** The course points to [Peter Gostev's style library](https://github.com/petergpt/cpp-3d-styles) and [viewer](https://cpp-3d-styles.petergostev.chatgpt.site). Search by visible behavior, shortlist up to three, recommend one and inspect its recipe and implementation. In the cited workflow `styles.py find`, `code` and `extract` narrow the catalog to one editable study. A chosen ID skips the search. Verify current terms and local commands before reuse. Preserve attribution and build an original shot.
- **Control the render.** If the brief calls for a custom renderer, the example uses C++17, a BVH, a sample budget, a single timeline, grouped look parameters and fixed seeds. Compare unfiltered output with depth- and normal-guided filtering of indirect light. Protect fine edges and direct detail. Inspect motion for shimmer. Keep the wire, clay and finished frames aligned.
- **Learn from scale.** The harbor account describes offline Metal rendering, 20.6 million triangles, 48 samples per pixel, a 36-tap spatial filter over indirect light, rough reflections and haze, and 14 synthesized sound layers. A later street view reused the same world at 36.6 million triangles. The lesson is the ability to revisit the same geometry from a new height. Counts alone give no quality guarantee.
- **Finish and report.** Review picture separately from sound and then together. Flag any missing review. Rerender only failed shots and recheck adjoining cuts. Deliver the encoded film, editable sources, build and render commands, measured triangle count and seconds per frame where available, plus the three least convincing frames and why. Follow [motion sketching](motion-sketching.md) and the [play evidence](playing-the-game.md).

## First session

For an illustrative two-hour session, allow 20 minutes for capability checks, 15 for the cube and encoder, ten for five location ideas and five to write one brief. Spend the remaining 70 minutes on a single event. Review framing about 15–20 minutes into that work, rank the strongest giveaways, revise the most harmful one and reserve the last part for a verified export or playable handoff. If the scene slips, shrink the setting. Carry a proven prop or route into a larger build only after the [vertical slice](vertical-slice.md) holds up.
