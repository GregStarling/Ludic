---
id: LUDIC-V07
title: Vocabulary — Visual Craft, Rendering & Performance
category: vocabulary
license: CC-BY-4.0
stages: [4, 5, 8, 9]
summary: Problem-oriented clusters translating 3D/2D visual craft, lighting, materials, geometry, atmosphere, animation, VFX, and rendering performance terms into context-aware decisions.
---

# Visual Craft, Rendering & Performance (`LUDIC-V07`)

A **problem-oriented** reference translating technical graphics, animation, VFX, world-building, and performance terms into plain English and practical tradeoffs. Synthesized from established graphics craft and the community vocabulary intake (`LUDIC-H02`, Ziwen 2026).

> **Critical guardrail (`LUDIC-P08`):** A visually realistic renderer never rescues weak gameplay, and **2D, stylized, abstract, or mobile games should never be penalized for omitting 3D realism techniques**. Many listed variants inside each cluster are **competing alternatives**—pick the simplest option supported by your engine and target hardware, never the whole menu.

---

### VOC-072: Direct, Motivated & Practical Lighting
- **Layer:** Presentation & Rendering
- **Aliases:** directional light, point light, spot light, rect light, area lights, LTC area lights, IES light profiles, light functions, gobos, cookies, emissive lighting, practical lights, motivated lighting, three-point lighting, rim light, bounce card, fill light, light portals, clustered forward lighting, deferred lighting, tiled lighting, many-light sampling, ReSTIR, MegaLights-style stochastic lighting, light leaking prevention, physically based light units (lux, lumens, candela), Kelvin color temperature, time-of-day lighting
- **Sounds like:** "the scene looks evenly lit and flat", "characters blend into dark backgrounds", "how do I light a room naturally or handle dozens of lamps without tanking FPS?"
- **Plain-English meaning:** Placing purposeful light sources that belong to the world (**motivated / practical lights**), separating actors cleanly from backgrounds (**three-point / rim lighting**), and choosing an appropriate light-culling strategy (**clustered/tiled** vs. specialized stochastic many-light methods) for the hardware.
- **Player outcome:** Guides the player's eye to exits and silhouettes (`VOC-048`, `VOC-063`) and establishes instant mood.
- **Fits best:** 3D environments and lit 2D games once graybox layout and gameplay readability are proven (Stage 5–8).
- **Avoid / counterproductive when:** Unlit/flat stylized 2D games where hand-authored color values read cleaner, or enabling experimental stochastic/many-light pipelines (`ReSTIR`, `MegaLights` — engine/hardware-specific) on modest mobile/web targets when 2–3 baked/key lights suffice.
- **Tradeoffs & risks:** Too many overlapping shadow-casting dynamic lights destroy frame budgets; prefer motivated key light + subtle rim/fill + simple light clustering before specialized pipelines.
- **Related & alternatives:** `VOC-073` (Global Illumination), `VOC-074` (Shadows & AO), `VOC-063` (Visual Hierarchy), `SYM-39`.
- **Applies to:** `dimension: 3d, 2d` | `genres: adventure, stealth, horror, action, rpg, cozy, simulation` | `feelings: curious, tense, relaxed` | `stages: 5, 8, 9`
- **Epistemic tier:** Established craft (lighting composition, deferred/clustered pipelines) + engine-specific/experimental variants (`ReSTIR`, `MegaLights` — verify engine & GPU support).
- **How to evaluate:** Technical: verify GPU frame budget (`ludic perf-check`) and check light leaking across thin walls. Human: inspect grayscale thumbnail readability (`ludic compare`)—does light guide players to key affordances?

### VOC-073: Global Illumination (GI) & Indirect Bounce Lighting
- **Layer:** Technical Implementation & Presentation
- **Aliases:** global illumination (GI), real-time GI, baked GI, lightmaps, light probes, irradiance volumes, DDGI (dynamic diffuse global illumination), radiance cache, surfel GI, voxel GI (VXGI), screen-space GI (SSGI), Lumen-style hybrid GI, multi-bounce indirect light, color bleeding, sky light, skylight occlusion, bent normals, spherical harmonics (SH) lighting, image-based lighting (IBL), HDRI environment lighting
- **Sounds like:** "interiors look artificially lit with pitch-black shadows", "light doesn't bounce off colored walls", "what's the cheapest way to make indoor lighting look natural?"
- **Plain-English meaning:** Simulating light that bounces off surfaces and the sky (**indirect light / color bleeding**) via competing approaches ranging from cheap precomputed **baked lightmaps + light probes / HDRI IBL** to real-time dynamic approximations (**SSGI, DDGI, Lumen-style hybrid GI**).
- **Player outcome:** Interiors and shaded areas feel cohesive, warm, and spatially readable instead of harsh black voids.
- **Fits best:** 3D environments (Stage 8 polish)—using **baked lightmaps + probes / IBL** on mobile/web/static scenes, and dynamic GI only when time-of-day or destructible spaces genuinely require it.
- **Avoid / counterproductive when:** 2D games, flat stylized art, early Stage 1–5 prototypes (`LUDIC-P08`), or forcing heavy real-time GI onto web/mobile hardware where baked GI or simple ambient sky gradients run 5x faster.
- **Tradeoffs & risks:** Competing alternatives—do not stack multiple GI systems! Baked GI is fast at runtime but static and raises memory/build time; SSGI is cheap but fails for off-screen light sources; `Lumen` / `DDGI` / `VXGI` have strict engine and GPU requirements (`SYM-39`).
- **Related & alternatives:** `VOC-072` (Direct Lighting), `VOC-074` (Shadows & AO), `VOC-075` (Reflections & Ray Tracing), `SYM-39`.
- **Applies to:** `dimension: 3d` | `genres: adventure, horror, stealth, simulation, rpg, action` | `feelings: curious, tense, relaxed` | `stages: 8, 9`
- **Epistemic tier:** Established craft (lightmaps, probes, IBL, SH) + engine-specific/hardware-dependent options (`Lumen`, `DDGI`, `VXGI`, `SSGI` — verify engine/platform support).
- **How to evaluate:** Technical: benchmark `p95_ms` and VRAM on weakest target hardware (`ludic perf-check`) comparing baked/IBL vs. dynamic GI (`ludic compare`). Human: check whether shadows feel natural without crushing interactive readability.

### VOC-074: Shadows & Ambient Occlusion (AO)
- **Layer:** Presentation & Technical Implementation
- **Aliases:** shadow maps, cascaded shadow maps (CSM), cascade blending, virtual shadow maps, PCF soft shadows, PCSS (percentage-closer soft shadows), contact shadows, screen-space shadows, distance field shadows, capsule shadows, ray-traced shadows, cloud shadows, shadow bias, slope bias, ambient occlusion (AO), SSAO, HBAO+, GTAO, ray-traced AO (RTAO), distance field AO, baked AO, specular occlusion, micro-shadowing, horizon-based occlusion
- **Sounds like:** "objects seem to float above the ground", "shadows look jagged, detached, or flicker with stripes", "crevices look flat"
- **Plain-English meaning:** Grounding objects visually using directional shadow projections (**shadow maps / CSM / capsule shadows / contact shadows**) and subtle darkening where nearby surfaces block ambient light (**baked AO, SSAO, GTAO, RTAO**).
- **Player outcome:** Players instantly judge where characters, platforms, and props sit in 3D/isometric space—critical for landing jumps (`VOC-003`) and visual grounding (`SYM-08`).
- **Fits best:** 3D games and isometric/top-down 2D games (where even a simple dark blob/capsule shadow beneath a jumping character massively improves depth judgment!).
- **Avoid / counterproductive when:** Enabling multiple overlapping shadow/AO systems simultaneously, cranking AO so dark that scenes look grimy and unreadable, or using expensive ray-traced/virtual shadow maps when simple blob/baked AO + CSM works cleanly.
- **Tradeoffs & risks:** Shadow bias trades *shadow acne* (stripes) against *peter-panning* (detached floating shadows); contact shadows or simple drop-shadows often fix floating objects cheaply (`SYM-39`).
- **Related & alternatives:** `VOC-073` (GI), `VOC-075` (Reflections), `SYM-08`, `SYM-39`.
- **Applies to:** `dimension: 3d, 2d` | `genres: platformer, action, adventure, stealth, simulation, racing, rpg` | `feelings: precise, curious, tense` | `stages: 4, 5, 8, 9`
- **Epistemic tier:** Established craft (shadow maps, CSM, blob/capsule shadows, baked AO, SSAO/GTAO) + hardware/engine-specific options (`Virtual Shadow Maps`, `HBAO+`, `RTAO`).
- **How to evaluate:** Technical: inspect close-up contact frames (`ludic compare`) and `p95_ms` (`ludic perf-check`) across cascades and moving cameras. Human: verify players accurately judge landing spots and object grounding.

### VOC-075: Reflections & Ray / Path Tracing
- **Layer:** Technical Implementation & Rendering
- **Aliases:** screen-space reflections (SSR), Hi-Z SSR, stochastic SSR, reflection probes, reflection captures, box-projected cubemaps, parallax-corrected cubemaps, planar reflections, ray-traced reflections, hybrid reflections, glossy reflections, Fresnel, specular highlights, specular anti-aliasing, hardware ray tracing, ray queries, inline ray tracing, BVH (bounding volume hierarchy), TLAS, BLAS, RTGI, RT shadows, RT translucency, RT caustics, path tracing, denoising, SVGF, temporal denoiser, NRD-style denoising, importance sampling, blue noise sampling
- **Sounds like:** "shiny floors and puddles reflect nothing or clip weirdly at screen edges", "metal looks dull", "should I turn on ray tracing?"
- **Plain-English meaning:** Choosing a reflection strategy matched to scene needs and GPU budget—from cheap **reflection probes / box-projected cubemaps** and **planar mirrors**, to **screen-space reflections (SSR)**, up to hardware **ray/path tracing + temporal denoising**.
- **Player outcome:** Polished surfaces, glass, water, and metals read convincingly and help anchor lighting continuity.
- **Fits best:** 3D games with reflective metals, wet streets, mirrors, or water (Stage 8–9 polish on capable GPUs).
- **Avoid / counterproductive when:** 2D games, matte stylized art, early prototypes, or mobile/browser targets—hardware ray tracing and path tracing carry heavy GPU, BVH memory, and denoiser-ghosting costs and are inappropriate unless target hardware explicitly supports them.
- **Tradeoffs & risks:** SSR misses off-screen objects and glitches near frame edges; reflection probes are cheap and stable for most surfaces; Fresnel and specular AA prevent harsh shimmering on angled edges (`SYM-23`).
- **Related & alternatives:** `VOC-076` (PBR Materials), `VOC-078` (Water), `VOC-081` (Performance Budgets), `SYM-23`.
- **Applies to:** `dimension: 3d` | `genres: racing, adventure, action, simulation, horror` | `feelings: curious, delighted, tense` | `stages: 8, 9`
- **Epistemic tier:** Established craft (cubemaps, planar, SSR, Fresnel) + hardware/engine-specific high-end options (Hardware RT, `SVGF`/`NRD` denoising, Path Tracing — check GPU/API support).
- **How to evaluate:** Technical: compare probe-only vs. SSR/RT on identical camera sweep (`ludic compare`) and measure target-device `p95_ms` (`ludic perf-check`). Human: check for distracting edge clipping or denoiser smearing.

### VOC-076: PBR Materials, Surface Detail, Anti-Tiling & Weathering
- **Layer:** Presentation & Art Craft
- **Aliases:** PBR (physically based rendering), metallic/roughness workflow, albedo, base color, normal maps, detail normal maps, roughness maps, height maps, parallax occlusion mapping (POM), displacement, tessellation, micro-displacement, triplanar mapping, layered materials, material blending, vertex color blending, height-based blending, clear coat, anisotropy, sheen, thin-film iridescence, subsurface scattering (SSS), screen-space SSS, translucency, transmission, multi-scatter energy compensation, GGX / microfacet BRDF, detail textures, texture atlases, trim sheets, tileable textures, texture bombing, anti-tiling, stochastic texturing, decals, deferred decals, mesh decals, wear and tear, edge wear, weathering, grime, dirt masks, curvature maps, wetness, rain puddles, snow accumulation, moss, age layers, procedural materials
- **Sounds like:** "wet stone or metal looks like shiny plastic", "terrain textures repeat in an obvious grid", "materials look flat and pasted on"
- **Plain-English meaning:** Authoring coherent surface light response (**PBR albedo + roughness + metallic + normals**), breaking obvious repetition (**trim sheets, decals, vertex/height blending, triplanar/anti-tiling**), and selectively adding specialized shading (**clear coat, SSS, anisotropy, weathering**) only where close-up play demands it.
- **Player outcome:** Surfaces read immediately as stone, wood, cloth, wet mud, or steel under changing light (`SYM-23`) without distracting repeating seams (`SYM-40`).
- **Fits best:** 3D environments and lit/textured 2D games (Stage 8 art production).
- **Avoid / counterproductive when:** Unlit stylized/pixel-art games (`SYM-24`), Stage 4 grayboxes (`LUDIC-P08`), or stacking POM/tessellation/SSS on distant props players never view closely.
- **Tradeoffs & risks:** Most "plastic" look bugs come from uniform roughness or baked shadows inside albedo (`SYM-23`)—fixing roughness variation and stripping shadows from albedo beats expensive shader layers.
- **Related & alternatives:** `VOC-075` (Reflections), `VOC-077` (Geometry & LOD), `SYM-23`, `SYM-24`, `SYM-40`.
- **Applies to:** `dimension: 3d, 2d` | `genres: adventure, action, rpg, racing, simulation, horror` | `feelings: curious, relaxed, tense` | `stages: 8, 9`
- **Epistemic tier:** Established craft (PBR metallic/roughness, GGX, trim sheets, decals, triplanar) + selective high-cost features (POM, tessellation, SSS — verify shader budget).
- **How to evaluate:** Technical: sweep one moving light across a material swatch (`SYM-23`), check texel density and GPU shader cost (`ludic perf-check`), and inspect play-distance thumbnails (`ludic compare`).

### VOC-077: Geometry, LOD, Culling, Modular Kits & Streaming
- **Layer:** Technical Implementation & Asset Craft
- **Aliases:** level of detail (LOD), HLOD (hierarchical LOD), virtual geometry, Nanite-style geometry, meshlets, cluster culling, GPU-driven rendering, indirect draw, instancing, hierarchical instanced meshes, impostors, octahedral impostors, billboards, mesh simplification, bevel, chamfer edges, weighted normals, smoothing groups, silhouette detail, kitbashing, modular assets, frustum culling, occlusion culling, Hi-Z occlusion, distance culling, streaming, virtual texturing, runtime virtual texturing, mipmapping, texture streaming, retopology, game-ready geometry
- **Sounds like:** "distant trees or buildings pop in suddenly", "my detailed scene runs at 15 FPS", "how do I make varied streets without hand-modeling every building?"
- **Plain-English meaning:** Matching geometric complexity to screen size (**LOD, HLOD, impostors, mipmaps**), skipping unseen work (**frustum/occlusion/distance culling, instancing**), and composing rich spaces cheaply from **modular kits / trim sheets** with readable **beveled silhouettes**.
- **Player outcome:** Smooth frame pacing (`SYM-28`), crisp silhouettes at play distance (`SYM-18`), and seamless world traversal without jarring pop-in (`SYM-40`).
- **Fits best:** 3D games and large 2D/open worlds once gameplay scale is established (Stage 5–8).
- **Avoid / counterproductive when:** Adopting engine-specific virtual geometry (`Nanite`/meshlets) on web/mobile/older GPUs that cannot run it, or spending weeks hand-retopologizing Stage 4 graybox prototypes (`LUDIC-M14`).
- **Tradeoffs & risks:** LOD transitions pop visibly without hysteresis or **dithered LOD transitions** (`VOC-078`); always check triangles, dimensions, and textures with `ludic check-model`.
- **Related & alternatives:** `VOC-081` (Performance & Budgets), `VOC-078` (Foliage & Dithered LOD), `SYM-17`, `SYM-18`, `SYM-40`.
- **Applies to:** `dimension: 3d` | `genres: adventure, action, racing, simulation, rpg, sandbox` | `feelings: curious, relaxed` | `stages: 5, 8, 9`
- **Epistemic tier:** Established craft (LOD, instancing, culling, mipmaps, modular kits) + engine/hardware-specific options (`Nanite`/meshlets, runtime virtual texturing).
- **How to evaluate:** Technical: verify triangle/texture bounds (`ludic check-model`), profile draw calls/GPU (`ludic perf-check`), and capture approach-distance pans for pop-in (`ludic compare`).

### VOC-078: Atmosphere, Sky, Water & Foliage Systems
- **Layer:** Presentation & Environment Craft
- **Aliases:** physical sky atmosphere, Rayleigh scattering, Mie scattering, aerial perspective, height fog, exponential height fog, volumetric fog, froxel fog, god rays, light shafts, crepuscular rays, volumetric clouds, cloud shadows, sky dome, star field, night sky, moonlight, weather system, rain/snow particles, wind system, dust, haze, heat shimmer, FFT ocean, Gerstner waves, water caustics, underwater fog, refraction, foam, shoreline waves, flow maps, depth-based water color, water reflections, wet surfaces, ripples, foliage wind animation, vertex wind, pivot painter, grass instancing, grass interaction, tree impostors, foliage translucency, two-sided foliage shading, leaf backlighting, alpha-to-coverage, dithered LOD transition, procedural scattering, biome rules, ground cover, rocks and debris scattering, terrain blending, landscape layers
- **Sounds like:** "fog looks like a flat gray overlay", "distant mountains lack depth", "water looks flat or boats float awkwardly on waves", "grass kills my framerate"
- **Plain-English meaning:** Communicating environmental depth, mood, and motion—using **aerial perspective / height fog** for distance cues, layered **water** shading (depth color, foam, flow maps, vs. Gerstner/FFT waves), and instanced **foliage** (vertex wind, translucency, dithered LODs).
- **Player outcome:** Rich spatial depth cues (foreground pops cleanly from misty background — `VOC-063`) and responsive, living natural worlds.
- **Fits best:** Outdoor 3D and atmospheric 2D environments (Stage 8 art polish, or earlier when weather/water directly affects mechanics like sailing or visibility).
- **Avoid / counterproductive when:** Adding volumetric clouds, FFT oceans, and interactive grass to a game whose camera never leaves an indoor puzzle board—or driving vehicle/boat pitch from tiny surface ripples instead of broad waves (`SYM-08`).
- **Tradeoffs & risks:** Alpha-blended foliage stacks cause heavy **overdraw** (`VOC-081`); height fog + simple vertex wind + depth-tinted water often achieve stunning stylized results at a tiny fraction of volumetric/FFT cost.
- **Related & alternatives:** `VOC-077` (LOD & Instancing), `VOC-072` (Lighting), `VOC-081` (Overdraw & Budgets), `SYM-08`, `SYM-40`.
- **Applies to:** `dimension: 3d, 2d` | `genres: adventure, simulation, survival, cozy, racing, rpg` | `feelings: curious, relaxed, tense, delighted` | `stages: 5, 8, 9`
- **Epistemic tier:** Established craft (height fog, aerial perspective, vertex wind, flow maps, instancing) + high-cost/specialized methods (volumetric/froxel fog, FFT ocean, Pivot Painter).
- **How to evaluate:** Technical: measure GPU overdraw and `p95_ms` (`ludic perf-check`) with fog/foliage/water toggled; check shoreline contact and boat grounding (`SYM-08`, `ludic compare`).

### VOC-079: Post-Processing, Physical Camera & Anti-Aliasing / Upscaling
- **Layer:** Presentation & Technical Implementation
- **Aliases:** HDR rendering, tone mapping, ACES, filmic tone curve, AgX, color grading, LUTs, auto-exposure, eye adaptation, EV100 exposure, local exposure, bloom, lens flare, anamorphic flare, depth of field (DoF), bokeh, motion blur, per-object motion blur, chromatic aberration, vignette, film grain, lens distortion, sharpening, physical camera (aperture, shutter, ISO), cine camera, focal length, sensor size, white balance, TAA (temporal anti-aliasing), TSR (temporal super resolution), DLSS, FSR, XeSS, MSAA, FXAA, SMAA, temporal reprojection, jitter, motion vectors, dynamic resolution, frame generation
- **Sounds like:** "edges look jagged and shimmer when moving", "bright highlights clip into ugly solid white", "post-processing makes everything blurry or makes the world look like a miniature"
- **Plain-English meaning:** Shaping final rendered pixels cleanly via **HDR tone mapping** (ACES/AgX/Filmic) and subtle **color grading (LUTs)**, plus choosing **one** anti-aliasing or upscaling method suited to the renderer and hardware (**FXAA/SMAA, MSAA, TAA/TSR, DLSS/FSR/XeSS, dynamic resolution**).
- **Player outcome:** Crisp, comfortable image quality with cohesive color mood and minimal edge shimmer.
- **Fits best:** Stage 8–9 visual refinement once lighting and readability are already working.
- **Avoid / counterproductive when:** Stacking heavy bloom, chromatic aberration, vignette, film grain, DoF blur, and motion blur on top of gameplay—often causes miniature-scale distortion (`SYM-14`), eye strain (`VOC-069`), or blurred pixel art (`SYM-24`). Never rely on **frame generation** to hide bad base frame pacing or input latency!
- **Tradeoffs & risks:** AA choices compete: **MSAA** is crisp on forward renderers (weak on deferred); **FXAA/SMAA** are cheap post-passes; **TAA/TSR** smooth sub-pixel shimmer at the cost of motion ghosting; **DLSS/FSR/XeSS** are vendor/engine-specific upscalers. Offer user toggles for motion blur, DoF, and grain (`VOC-069`).
- **Related & alternatives:** `VOC-069` (Reduced Motion), `VOC-063` (Readability), `SYM-14`, `SYM-24`.
- **Applies to:** `dimension: 3d, 2d` | `genres: all` | `feelings: relaxed, curious, tense, precise` | `stages: 8, 9`
- **Epistemic tier:** Established craft (HDR, tone mapping, LUTs, MSAA/FXAA/SMAA/TAA) + vendor/engine-specific technologies (`DLSS`, `FSR`, `XeSS`, `TSR`, Frame Generation — check hardware/SDK support).
- **How to evaluate:** Technical: compare raw vs. graded/AA frames at full motion (`ludic compare`) and check input latency + `p95_ms` (`ludic feel`, `ludic perf-check`). Human: verify zero eye strain, ghosting, or obscured UI.

### VOC-080: Character Animation Systems, Rigging & Physics VFX
- **Layer:** Presentation & Technical Implementation
- **Aliases:** skeletal animation, control rig, inverse kinematics (IK), full-body IK, foot IK, foot placement, motion matching, animation blending, blend spaces, state machines (animation), root motion, motion warping, procedural animation, additive animation, ragdoll, physical animation, physics-based animation, cloth simulation, cloth self-collision, hair/groom, strand hair, facial animation, blend shapes, morph targets, eye shading, skin shading, retargeting, particle systems, GPU particles, Niagara-style VFX, flipbook textures, soft particles, fluid simulation, SPH, Eulerian fluids, smoke/fire simulation, destruction, fracture, soft body, debris, screen-space effects
- **Sounds like:** "the character's feet hover or slide on stairs", "switching between walk and run looks snappy and broken", "I want cloth, destruction, or particles to react dynamically"
- **Plain-English meaning:** Bringing characters and effects to life using appropriate rigging/motion tools (**skeletal blending, blend spaces, foot IK, root motion, retargeting**—up to **motion matching** or **physical animation**) and effects (**flipbooks, soft/GPU particles, fracture/debris**).
- **Player outcome:** Characters stay grounded on slopes (`SYM-09`), transitions read smoothly without dulling controls (`SYM-10`), and effects punctuate impact cleanly.
- **Fits best:** 3D/rigged 2D character games and kinetic action/sandbox effects (Stage 5–8 once graybox controls are proven).
- **Avoid / counterproductive when:** Reaching for **motion matching**, **strand hair**, **cloth self-collision**, or **SPH fluid simulation** when clean blended cycles + simple foot IK or lightweight sprite flipbooks fit the style and hardware 10x better—or letting animation states introduce input delay (`SYM-10`).
- **Tradeoffs & risks:** Test rig retargeting on a neutral mannequin before dressing characters (`SYM-11`); verify soft particles and GPU VFX stay within frame and readability budgets (`VOC-081`).
- **Related & alternatives:** `VOC-062` (Animation Feel Principles), `VOC-024` (Animation Canceling), `SYM-09`, `SYM-10`, `SYM-11`.
- **Applies to:** `dimension: 3d, 2d` | `genres: action, adventure, rpg, platformer, simulation, fighting` | `feelings: powerful, precise, delighted` | `stages: 5, 8, 9`
- **Epistemic tier:** Established craft (skeletal blending, IK, flipbooks, particles, ragdoll) + heavy/engine-specific systems (`Motion Matching`, `Niagara`, `Groom`, `SPH/Eulerian` fluids).
- **How to evaluate:** Technical: confirm `ludic feel` stays within 5% of graybox baseline (`SYM-10`), inspect pre/at/post-contact frames (`SYM-11`, `ludic compare`), and profile CPU/GPU cost (`ludic perf-check`).

### VOC-081: World Building Pipelines & Rendering Performance Budgets
- **Layer:** Technical Implementation & Production
- **Aliases:** world partition, open world streaming, data layers, level instances, landscape sculpting, spline tools, road generation, set dressing, composition, color scripting, scale reference, clutter, props, frame budget, frame rate, frame pacing, GPU profiling, draw call batching, async compute, shader caching, PSO precaching, variable rate shading (VRS), overdraw reduction, memory streaming, bindless rendering, render graph, asset creation, real-world elevation data (SRTM), satellite imagery, reference gathering, Blender automation
- **Sounds like:** "my game stutters on first explosions or when turning the camera", "average FPS looks fine yet it feels choppy", "how do I keep a large scene smooth on target hardware?"
- **Plain-English meaning:** Structuring scenes and production around real hardware limits—measuring **frame pacing (`p95_ms`/`p99_ms`)** via **profiling** before optimizing, eliminating hitches (**shader/PSO precaching**, pooling, **draw call batching**, **overdraw reduction**), and scaling world streaming only when world size genuinely demands it.
- **Player outcome:** Silky, hitch-free play on the weakest supported device rather than choppy spikes disguised by a high average FPS (`SYM-28`).
- **Fits best:** Every shipping game from Stage 5 smoke builds through Stage 9 release (`LUDIC-M08`, `LUDIC-M16`).
- **Avoid / counterproductive when:** Prematurely optimizing Stage 4 toys with custom render graphs or bindless rendering before profiling reveals an actual bottleneck—or authoring giant open-world streaming setups when small loaded zones fit the game cleanly.
- **Tradeoffs & risks:** Measure on representative target hardware (`ludic build --release --capture && ludic perf-check`), not only a high-end dev workstation. Note: real-world geospatial/elevation sources (e.g., SRTM, Sentinel-2) can accelerate faithful geography only after verifying licensing, accuracy, and coverage (`LUDIC-M07`).
- **Related & alternatives:** `VOC-077` (LOD & Culling), `VOC-059` (Fixed Timestep), `LUDIC-M08`, `LUDIC-M14`, `SYM-28`, `SYM-29`.
- **Applies to:** `dimension: 2d, 3d` | `genres: all` | `feelings: precise, relaxed` | `stages: 5, 8, 9`
- **Epistemic tier:** Established craft (profiling, frame budgets, batching, PSO precaching, overdraw) + engine-specific/advanced pipeline tools (`World Partition`, `VRS`, `Bindless`, `Render Graph`).
- **How to evaluate:** Technical: run `ludic build --release --capture` and `ludic perf-check` against `ludic/BUDGET.json` on the target weakest device (`SYM-28`). Human: confirm zero visible stutters on cold launch and first-time effects.
