# Blind inventory: ludic-100x

Recorded by a fresh reviewer before it saw the checklist. It was given the request, the repo and the 106 raw findings.

## Distinct gaps (119, split more finely than the checklist)

1. No MCP tools to launch, see, drive or read a running game (raw 1, 40). From MCP alone an agent can start a game, send input, set a parameter, read live state and telemetry, and receive a screenshot as image content.
2. No command channel from Studio to the running game (raw 2, 40, 42). A tuning or variant change saved in Studio reaches an already open game within a second, without a reload.
3. Studio sliders edit defaults that the active variant hides (raw 3, 42). With variant A active, saving moveSpeed in Studio changes what the game's getParam returns, and the UI shows which layer supplies each value.
4. CLI and MCP sims never load ludic.tuning.json (raw 4, 20, 48, 67, 73, 91). The sim loads the tuning file by default, accepts a variant and overrides in both CLI and MCP, prints the resolved values, and a wrecked tuning file fails the saved baseline.
5. The scaffolded sim and game are two separate rule sets (raw 5, 19, 48, 73, 91). game.js and sim.mjs import one pure step module at the same timestep, and a parity test gives the same outcome for the same inputs in both.
6. The sim does not report tuning parameters it never reads (raw 21, 73). Sim output lists every declared parameter the module did not read, and the stock scaffold reports none that affect simulated play.
7. Godot and Unity scaffolds have no headless sim (raw 48). Each engine scaffold has a documented headless sim entry that uses that project's rules and tuning file.
8. Automatic restarts are counted as voluntary replay (raw 6, 22, 46, 59). Every attempt_start records what triggered it, and one death followed by no input gives a voluntary replay rate of 0.
9. Wins and unfinished attempts distort retry time and completion rate (raw 22, 46). Retry time is measured only from a failure to the player's next input, and a single win followed by quitting reports 100% completion.
10. Studio discards the source field and relabels bot sessions as human (raw 7, 23, 47). An event posted with source bot stays bot in GET /api/telemetry, and an ingested live bundle containing it creates no playtest record.
11. Runtimes default to source human, so agent play looks like a person (raw 24). Sessions start as unverified in all three runtimes, automation is marked bot, and human needs an explicit tester action.
12. Human-only criteria accept self-declared evidence (raw 25, 100). Completing a human_only criterion requires a reference to an existing human playtest record or file plus a step only a person performs.
13. Criteria can be completed for stages not yet reached (raw 100). On a Stage 1 project, completing S04-C4 or S07-C2 is refused.
14. One low-weight human-scored dimension unlocks STRONG_CANDIDATE (raw 25). The scorecard shows the share of weight backed by human evidence and withholds STRONG_CANDIDATE below a stated minimum.
15. Stage 8 and most Stage 9 criteria complete with no evidence (raw 74). Completing any criterion needs an evidence type, summary and resolvable reference, and the performance, accessibility and regression criteria need a tool-generated result.
16. Web toy never records input and replay is not wired (raw 8, 32, 44). A recorded winning run in the scaffold replays to the same end state, and a CLI command can rerun it against another variant.
17. Godot and Unity have no input record and replay (raw 32, 44). Both bridges record and replay the same trace format, or the handbook stops listing replay for them.
18. Snapshots are never triggered, saved to disk or shown (raw 9, 40, 75). Fail, win and hesitation each write a PNG and state JSON with a session ID under the project, visible in Studio and still there after a restart.
19. No visual regression check (raw 75). A command compares named checkpoints with approved baseline images and exits non-zero when a region changes beyond tolerance.
20. Godot and Unity bridges cannot capture a frame or game state (raw 40, 75). Both bridges write the same snapshot format as the web runtime.
21. No playbook explains how an agent actually plays the game (raw 10). A skill reference gives working steps to start Studio, send input, read state, change a parameter, capture and compare, and says what counts as observed.
22. The game loop cannot be paused, stepped, seeded, reset or fast-forwarded (raw 11). The runtime defines a loop contract that the web scaffold implements, and stepping N frames from a seed gives identical state twice.
23. Values tuned in the game HUD cannot be saved (raw 12, 41). The HUD can save current values as a variant in the tuning file, and they survive a reload.
24. Parameter changes and resolved values are missing from telemetry (raw 12, 31, 41). setParam logs a change event, and every attempt_start and exported bundle carries the resolved values or their hash.
25. Blind A/B reveals the active variant (raw 13, 26, 45). During a blind test the variant name, highlight, parameter values and variant hotkeys are hidden until the vote.
26. The first blind A/B slot order is always the same (raw 13, 26, 45). Slot order for the first test after a page load varies between sessions, independent of the gameplay seed, and is logged.
27. Playtest metrics are not split by variant (raw 31). The analyzer reports attempts, completion, retry and replay per variant with counts.
28. A winner is declared from a single vote (raw 26, 31). The analyzer says there is too little data below a stated sample size and shows uncertainty before naming a winner.
29. Telemetry and large snapshots fail silently (raw 14, 75). The game shows whether Studio is connected, retries buffered events, and reports or downscales payloads over the 2 MB limit instead of dropping them.
30. Live Studio sessions exist only in memory (raw 9, 47). Live events are appended to disk as they arrive, survive a Studio restart and can be ingested from the Studio page.
31. Godot and Unity never export a playtest bundle (raw 47). Both scaffolds export a bundle on quit or by a documented control, and it passes playtest-analyze.
32. Sims run inside the MCP process and return stale or corrupting output (raw 15, 35). Each sim runs in a child process with a timeout, so edited imports take effect, console output never reaches the protocol stream and endless loops are killed.
33. Sim crash reports cannot be reproduced (raw 35). The first failure reports seed, persona, step, last actions, stack and a one-line command that reproduces it.
34. Runtime errors in the game are never captured (raw 16). An uncaught error in a running toy appears in telemetry with a message, stack and game state.
35. Frame time and other runtime performance are never sampled (raw 16, 76). All three bridges report p50, p95 and p99 frame time, long frames, load time and memory where the platform exposes it.
36. Input delay is never measured (raw 16, 67). A repeatable measurement reports frames or milliseconds from input to first visible state change.
37. No performance budget file or pass/fail enforcement (raw 76). A per-platform budget file exists with a schema, and a perf command exits non-zero on a breach or baseline regression and names the worst moment.
38. Unity bridge never loads parameter or variant values (raw 17, 37). GetParam returns values from the JSON file and differs between variants A and B, proven by a test, or Unity tuning is labelled a stub.
39. Install does not register or explain the MCP server (raw 18, 104). An opt-in install step writes each supported agent's MCP config, the docs explain it per agent, and a self-check confirms tools/list answers.
40. Docs and playbooks use ludic commands that install does not provide (raw 18, 97). Every command in an installed playbook runs as written from a freshly installed project.
41. No headless driver for the actual web game (raw 33). A command runs the unmodified scaffolded game.js on a virtual clock with scripted or search input and emits bundles labelled bot.
42. No measurement of feel against a saved baseline (raw 67). A command reports apex time, stop distance, freeze frames and retry time from the real build and fails when they drift from an approved baseline.
43. No parameter sweep or variant comparison (raw 4, 34, 48). A command varies parameters within their declared bounds and reports sensitivity, impossible regions and all variants side by side.
44. Bot personas depend on undocumented hints or English action names (raw 27). A search-based bot plays without labels, score and risk hints are documented, and the report warns when personas behave the same.
45. Dominant-strategy check measures one button's share (raw 28, 68). The check compares strategies and repeated sequences and removes each option in turn, and it flags the two-button exploit that passes today.
46. A plain sim run passes an unwinnable game (raw 29, 101). A game no persona can win exits non-zero by default, with an explicit opt-out for games without a win state.
47. Soft locks in self-timed sims are recorded as losses (raw 29). Internal time limits are a separate outcome, and lack of state progress is flagged in the scaffolded sim.
48. Baseline gate accepts a win-rate collapse in difficulty (raw 30). A win-rate rise outside a declared target band fails the gate even when run length and flags do not change.
49. Baseline gate compares runs with different settings (raw 30). Comparison is refused when seed, run count, step limit, personas or config hash differ.
50. Hesitation events lose their location (raw 36). Hesitations with coordinates are grouped by place, as deaths already are.
51. First-action and attempt counts include unbound keys and key repeat (raw 36). Only bound game inputs count, held R produces one restart, and first contact is reported separately from later attempts.
52. Godot scaffold has nothing to stand on, see or win (raw 38, 98). The generated project opens to a visible player on solid ground with a gap, goal, fail and win events, proven by a headless Godot run.
53. Unity scaffold has no scene, bootstrap or project files (raw 39, 98). The generated project opens and plays without manual wiring, or is labelled experimental until a batchmode run proves it.
54. Godot and Unity have no live tuning HUD, reload, setter or blind mode (raw 43, 45). Both engines can change a value while running, pick up file edits, save back and run a blind comparison, or the handbook claim is narrowed.
55. Probe reports missing jump forgiveness on code that has it (raw 49, 94). The coyote and buffer rule matches camelCase and snake_case names, and all three scaffolds probe with zero false findings in a test.
56. Probe misses frame-rate-dependent movement in common engine code (raw 49). Fixtures for Godot _process(delta), Unity Translate and Unreal Tick movement without delta scaling are all flagged.
57. Probe counts scene and project files but never reads them (raw 49). The probe flags missing floors, colliders, input actions and unattached scripts in Godot and Unity scene files.
58. Tuning commands and engine runtimes use different file locations (raw 50). The CLI and Studio resolve the file each engine's runtime reads, and check reports duplicate tuning files.
59. No touch or gamepad input, and activity tracking counts only keys (raw 51). The web toy is playable by touch and gamepad, every runtime counts any bound device as activity, and Unity supports its current Input System.
60. The tuning panel covers the game and takes its keys (raw 51, 97). At 800 px and phone widths the panel does not cover the player, gap or goal, and arrow keys move the player after a slider is used.
61. No command runs, tests or captures an engine project headlessly (raw 52). A command finds the installed engine, runs the project with scripted input and returns compile errors, end state, timings and captures as JSON.
62. No Unreal runtime, scaffold or probe rules (raw 53). An Unreal project can load the tuning file and emit the shared telemetry format, or the docs state that Unreal is unsupported.
63. No 3D starter or 3D tuning parameters (raw 53). At least one first- or third-person scaffold exists with camera parameters in world units.
64. Opening the web toy from disk hangs on Loading (raw 54, 97). Opening index.html from file:// either plays or shows the command needed to serve it.
65. Scaffold prints files but no next step (raw 54, 97). Scaffold output gives the exact command and URL to play the toy, and the generated folder contains run instructions.
66. No shareable tester build (raw 54). One command produces a single-file or zipped web build that a non-developer can open and that can return a bundle.
67. No feel recipes with starting values (raw 55). Per-verb cards give scale-free starting ranges, symptom-to-parameter guidance and a source or confidence label.
68. Unsupported genres silently receive generic movement sliders (raw 56). tuning-init warns on an unsupported genre, and presets exist for every genre the scorecard supports.
69. No genre playbooks, and init ignores genre (raw 56, 57). Choosing a genre loads a playbook covering its promise, first numbers, failure patterns, cheapest toy and what to measure.
70. No measured reference-game teardowns (raw 58). A teardown library with values and how each was obtained exists, and audit compare points to it.
71. Retry-speed thresholds disagree across handbook, probe and telemetry (raw 60). One shared threshold table feeds all three, and a 1.9 second retry is no longer reported as fast.
72. No combat, enemy or encounter guidance or toy (raw 61). A playbook covers attack timing, attacker limits, enemy roles and wave composition, paired with a one-room combat scaffold.
73. No camera recipes, parameters or scrolling scaffold (raw 62). Guidance and tunable parameters cover lag, look-ahead, dead zone and framing per view type, shown in a scrolling toy.
74. No economy or progression method (raw 63). The balance playbook includes sources, sinks, pacing and named failure shapes, plus a sim view of resources and purchases over time.
75. Scorecard has no calibrated examples or required rationale (raw 64). Scored real games anchor the scale, each dimension needs a reason and evidence pointer, and low-confidence AI scores are discounted.
76. Shipped variants change many parameters with no stated intent (raw 65). Each variant has a name and intended feel, derived values are shown, and a follow-up can isolate one parameter group.
77. Starter jump lacks variable height, heavier fall, fall cap and landing feedback (raw 66). All scaffolds show these behaviours, with tests for tap versus held jump height and a comment explaining each choice.
78. The win beat is erased by an immediate reset (raw 46, 66). On a win the configured hitstop plays before the run resets, and the toy waits for player input to restart.
79. Level design has no worked examples or layout checks (raw 69). Annotated example levels exist as data, and a linter checks spacing against real jump range and the order in which ideas are introduced.
80. No onboarding design playbook (raw 70). A first-minutes playbook gives a beat sheet, verb order, hint escalation and measurable targets, and audit onboarding uses it.
81. No narrative design playbook (raw 70). A playbook covers branch cost, consequence, dialogue pacing and a one-scene toy.
82. Handbook principles have no evidence tier and contain uncited statistics (raw 71). Every principle and number has a tier, source or opinion label, and verify-handbook fails on unlabelled statistics.
83. The developer's taste is not recorded across projects (raw 72). A portable taste file stores liked, disliked and rejected examples with reasons, is updated from votes, and is read by the playbooks.
84. Framework pages may repeat knowledge the model already has (judgment call) (raw 72). The owner has decided whether to trim framework pages to the decisions they change, and the decision is recorded.
85. No art direction file (raw 77). init creates an art direction document and a machine-readable style file, and the production playbook requires reading both before asset work.
86. No audio direction (raw 77). A project artefact defines sound palette, music intent, mix priorities, loudness target and reference sounds.
87. No UI direction (raw 77). A project artefact defines type scale, HUD hierarchy, component states and minimum text size and contrast.
88. New images and sounds are never checked against style and technical rules (raw 77, 87). A command checks palette, dimensions, naming, compression, audio format and loudness against project rules and fails on violations.
89. No asset manifest with origin, licence, prompt and approval (raw 78). A schema-validated manifest records path, hash, source, tool, prompt, licence, edits, approval status and use for every asset.
90. No check for unrecorded, unlicensed or unapproved assets (raw 78). A command fails when an asset is missing from the manifest, changed since recording, lacks a licence or is unapproved in a release build.
91. No generated credits, third-party notices or AI-content disclosure (raw 78, 89). Credits and store disclosure text are generated from the manifest and included in release readiness.
92. Probe misses common asset formats and stops at five files (raw 87). Source art, GPU textures, video, fonts and compressed audio are counted, and every oversized file is reported.
93. Concurrent commands lose project records (raw 79). Twenty parallel writes keep all twenty records, and an interrupted write never leaves unreadable state.
94. No task record with owner, branch and file scope (raw 80). Tasks can be claimed and closed with dependencies and acceptance checks, and each workstream has its own handoff with editable open questions.
95. MCP server cannot write project records (raw 80). MCP tools can record decisions, experiments, criteria, backlog items and handoffs under the same evidence rules as the CLI.
96. No production content inventory, milestones or cut line (raw 81). Stage 8 starts with a frozen content list with status and priority, and scope-check reports additions and remaining work against it.
97. Backlog items cannot be updated, closed, promoted or cut (raw 82). Existing items can change status and priority, untitled items are rejected, and items due at a stage appear when it begins.
98. Revisiting a stage leaves old evidence valid (raw 83). Revisit marks affected criteria for re-verification, and advance is blocked until new evidence exists.
99. Evidence is not tied to a build (raw 84). Bundles, sims, scorecards and criteria carry commit, dirty flag, build and tuning hash, and stale evidence produces a warning.
100. No release mode removes developer controls (raw 85). A release build bakes in promoted values, has no tuning panel, variant hotkeys or localhost sync, and a check fails if any remain.
101. No save system pattern, migration or compatibility test (raw 86). A versioned save module handles interrupted writes and migration, and saves from every released build load in the current one.
102. No build or export command for the game (raw 52, 88). One command produces a numbered release artefact for web, Godot and Unity, or gives a clear error when the engine is missing.
103. No CI template for game projects (raw 88). Scaffold can add a workflow that builds, boots the build, runs the checks and stores the artefact.
104. No platform or store release profiles (raw 89). Dated profiles for Steam, itch, iOS, Android and web list assets, lead times, technical rules, ratings and disclosures, and readiness loads only the chosen ones.
105. Localisation is deferred and never picked up (raw 89). Stage 8 has a string-externalisation step and a pseudo-localisation check for missing or overflowing text.
106. Lightweight scale drops performance, persistence and release review (raw 89). A lightweight project that is going to be released still receives a minimum performance, save and release check.
107. A project can never be marked released (raw 90). A release command requires Stage 9 criteria, records version, build and known issues, and changes project status.
108. Nothing covers crashes, feedback or patches after launch (raw 90). Post-release reports can be imported, grouped and linked to fixes, and each patch reruns the release checks.
109. No real game made or improved with Ludic (raw 92). The repo links a playable game with its real state folder, agent transcript, human playtest bundle and before/after audit.
110. No harness or results for live agent scenarios (raw 93). The 12 live or hybrid scenarios run against a real agent with dated results by agent and model, including a run without Ludic.
111. Installed playbooks cite paths missing from the user's project (raw 95). Every handbook and starter path cited in an installed skill resolves, checked by an install test that also reads inline-code paths.
112. Project installs hard-code one machine's path (raw 96). A committed project install works from a second clone location, and a stale pointer gives a clear repair message.
113. Quick Start never reaches a playable toy (raw 97). Following only the Quick Start on a clean machine ends with the toy open and a slider changing its feel.
114. Runtime bridges are never executed by a test (raw 99). Tests load the web runtime, change a parameter and round-trip a bundle, and the Godot and Unity bridges run in their engines or are marked untested.
115. The Ludic repo has no CI (raw 88, 99). Every push runs npm test, verify-handbook and the available runtime tests.
116. Handoff risk, hypothesis and next action ignore recorded results (raw 102). A failed experiment changes the recommended next action in HANDOFF.md, and the DEV-05 test asserts it.
117. Walkthrough output can drift from the CLI (raw 103). Walkthrough commands and weights are run by the test suite, and the Ripple weights total 100.
118. Recorded stage is never compared with what has been built (raw 105). Check warns when a Stage 1 project contains a playable build and offers adoption at a later stage or a logged skip.
119. Published context cost omits real project state (raw 106). The measurement covers generated projects at several ages, including status, handoff and the raw state that resume and MCP status load.

## What the four named problems must cover

### No art direction file

- init and adopt create a human-readable art direction document and a machine-readable style file, and check reports them when missing or still blank.
- The visual rules cover palette, value and contrast, shape language, pixel density or texel scale, line weight, lighting, animation style, approved references and banned looks.
- Each rule links to the target feelings and pillars already held in VISION.md.
- UI direction covers type scale, HUD hierarchy, component states and readability limits.
- Audio direction covers sound palette, music intent, mix priorities and loudness, because no template covers audio either.
- The production and prototype playbooks tell the agent to load the style file before any asset work.
- A zero-dependency command checks new assets against the measurable rules and reports every violation.
- Subjective fit stays with a person: candidates are compared in the running game and the approval or rejection reason is recorded.
- S08-C2 cannot be completed without the style file, a passing check and the recorded approval.

### No asset and licence tracking

- A schema-validated manifest has one entry per asset: path, hash, type, origin, author or tool and model, prompt and references, licence and proof, edits, approval status and where it is used.
- It covers bought, commissioned, open-licence, self-made and AI-generated assets, plus fonts, music, code libraries and plugins.
- A check finds unrecorded files, changed hashes, missing files, unknown or incompatible licences and placeholders still in use.
- Existing projects can be scanned to create entries marked unknown, with no guessed licences.
- The asset scan covers source art, GPU textures, video, fonts and compressed audio, and does not stop at five files.
- Credits, third-party notices and AI-content disclosure text are generated from the manifest.
- The release check blocks unapproved or unlicensed assets, and the release readiness template has an item for it.

### No performance measurement

- A budget file sets per-platform targets for p95 and p99 frame time, load time, memory, build size and, where available, draw calls.
- The web, Godot and Unity bridges sample frame time and long frames, and mark metrics a platform cannot supply as unavailable.
- Input delay is measured, because the playbooks warn that final animation can damage it.
- Uncaught errors are captured with context so stability is measured too.
- Runs use a repeatable input script or replay and record build, device and settings.
- A command compares results with both the budget and a saved baseline, exits non-zero on a breach and names the worst moment.
- Measurements come from a release build on the weakest target device as well as the development machine.
- S08-C1 and S09-C3 accept only a saved performance result, including for lightweight projects that will be released.
- /ludic audit performance uses the measurement instead of code reading alone.

### No build and store pipeline

- One command produces a numbered build for web, Godot and Unity, and says clearly when an engine or export template is missing.
- The built artefact is started and checked, so success means more than a finished export.
- Release mode removes the tuning panel, variant hotkeys and localhost sync and bakes in the promoted values.
- A CI template for the game runs build, smoke, sim, performance, asset and visual checks and stores the artefact.
- Every build carries commit, version and tuning hash, and evidence points to it.
- Dated store profiles for Steam, itch, iOS, Android and web cover store art, text, trailers, lead times, signing, ratings, privacy and AI disclosure.
- Uploading and submitting stay human-approved steps, with credentials never stored by Ludic.
- Save compatibility is tested against earlier released builds.
- Localisation readiness is checked before store text and UI are final.
- A release command records version, known issues and baselines, changes project status, and leads into a patch and feedback loop.
- The skill routes release requests to this path instead of excluding release shipping.

## Gaps all 106 findings missed

- M1 No version-control or rollback practice for agent edits. Evidence: git grep -nPi for git, commit, rollback, revert or undo in handbook/, skills/, docs/ and starter/ finds only the clone and pull commands in docs/INSTALL.md and one 'Build / Commit' field in starter/templates/playtest-plan.md:4. commands-and-routing.md describes /ludic improve as baseline, single fix, exercise, compare, with no step for undoing a fix that made the game worse. The scaffold entries write no .gitignore. Findings 79, 80 and 84 mention branches or commit stamps, but none raises this. Why: An agent changes many files quickly, so a solo developer needs a known-good playable checkpoint before each change and a simple way back when the fun is lost.
- M2 Accessibility has a gate and an audit topic but almost no tooling. Evidence: S08-C3 asks for baseline accessibility 'implemented and verified' (handbook/lifecycle/S08-production.md:34), and docs/COMMANDS.md offers /ludic audit accessibility. The only accessibility rule in src/probe.mjs is screen shake (lines 352-366). Outside guidance prose, no code covers remapping, subtitles, contrast, text size or hold-to-toggle; the web scaffold handles reduced motion only (src/scaffold.mjs:161). Among the 106 findings only 74 mentions accessibility, and only as a gate without evidence. Why: The agent is asked to verify something the repo gives it no way to implement or test, and retrofitting remapping or text scaling late is expensive.
- M3 Upgrading Ludic does not migrate existing projects. Evidence: bin/ludic.mjs:308-309 runs 'upgrade' as an alias of 'install', which only recopies the skill and instruction block. In src/state.mjs, validateState checks that schema_version and ludic_version exist (lines 125-126) but never compares them, and loadState parses any version. A search for 'migrat' across the repo returns nothing. No finding covers this; 86 concerns the game's own saves. Why: Closing this checklist will add fields for assets, budgets, tasks and evidence, so existing projects need a safe path to the new format.
- M4 Studio accepts writes from any web page and serves every project file. Evidence: In src/studio.mjs, lines 143-148 only add CORS headers for localhost; no request is refused for its Origin or Host. readBody parses JSON without checking the content type, and POST /api/tuning, /api/tuning/promote, /api/matrix and /api/playtests/ingest write to disk. /game/ serves any file under the project directory, with no exclusion for .env or .git, and --host can bind beyond localhost (bin/ludic.mjs:419). Established by reading, not by an attack test. Why: While Studio is open, another site could alter tuning or insert playtest records, and using --host to test on a phone exposes the whole project folder to the network.
- M5 The exit survey is supported in code but never shown to a player. Evidence: runtime/web/ludic-runtime.js:311-314 and 335 accept an exitSurvey, and src/telemetry.mjs:125-131 analyses confusedBy, wouldReplay and notes. The overlay's Export button calls downloadBundle() with no survey (line 490). The only other uses are the event list in runtime/README.md:16 and a test fixture, and the Godot and Unity bridges have no survey code. Finding 22 uses a survey value in its test but does not report that nothing collects one. Why: The player's own answer about confusion and replaying is the most direct evidence available, and it would expose misleading telemetry, yet it can never be collected by default.
- M6 No consent or privacy guidance for playtest data. Evidence: git grep for consent, privacy, personal data or anonymi finds one hit, the 'Tester Profile (anonymized)' label in starter/templates/playtest-observation.md:5. Tester names and free-text notes go into bundles (src/telemetry.mjs:41 and 125-131) and are archived in ludic/playtests/ inside the project. No finding mentions consent or privacy. Why: A solo developer could commit testers' names and comments to a public repo, and stores ask for a privacy declaration when a released game sends data.
- M7 The skill tells agents not to use Ludic for release shipping. Evidence: The description in skills/ludic/SKILL.md:9-10 ends 'Do not use for ... release shipping', while the same file routes Stage 9 release readiness to ludic-polish.md. A search of all findings for 'release shipping' returns nothing. Why: Agents choose skills from that description, so a new build and store pipeline would be skipped when the user asks to ship unless this line changes.
- M8 Adopting an existing game does not read the game. Evidence: detectEngine is called only inside src/probe.mjs (line 246) and tests. The adopt command passes through user flags (bin/ludic.mjs:154-164), createInitialState falls back to 'unspecified' for engine, platform and genre (src/state.mjs:56-58), and VISION.md and DESIGN.md are written from blank templates. Earlier stages become 'imported' on the supplied stage number alone. Finding 105 covers later mismatch between stage and code, not adoption. Why: A developer bringing an existing game gets empty documents, so the agent starts without the engine, verbs, parameters or assets it could have found itself.
- M9 No engine-version record or version-specific coding guidance. Evidence: src/probe.mjs:104 checks only that Unity's ProjectVersion.txt exists and never reads it, and Godot is hard-coded as 'godot-4' (line 115). The generated project.godot declares no engine feature version (src/scaffold.mjs:383). A search for engine version, API docs, deprecated or version-specific finds nothing in the repo, and no skill reference covers engine code conventions. Why: Engine APIs change between versions, and an agent that does not know the installed version can write code that looks right but fails to compile or behaves differently.

## Merge warnings

- 4, 20 and 73 (tuning file never passed to the sim) are not the same as 5 and 19 (sim and game use different rules) or 21 (unread parameters go unreported). Passing the tuning file would still leave the sim playing a different game. 48, 67 and 91 contain parts of more than one of these.
- 7 and 23 (Studio drops the source label), 24 (runtimes default to human), and 25 and 100 (gates accept self-declared evidence) are three separate holes. Fixing one still lets bot or invented evidence through the others.
- 74 is not a duplicate of 25 and 100. It concerns criteria that are not human_only and can be completed with no evidence at all.
- 25 also holds a scorecard defect, where one weight-5 dimension unlocks STRONG_CANDIDATE. A stricter criterion gate does not fix it.
- 2, 3 and 41 all look like 'sliders do not work' but are different: no live channel, the wrong value layer edited, and in-game values not saved. 42 combines the first two.
- 12 and 31 cover logging parameter changes, while 41 is mainly about saving them. Saving to file does not make past attempts interpretable.
- 13, 26 and 45 each contain two defects: the variant is visible, and the first slot order is fixed. The skeptic limited the order defect to the first blind test after each page load. 26 adds a third defect, naming a winner from one vote.
- 6, 22, 46 and 59 share the voluntary replay defect, but 22 and 46 also cover retry time and completion rate, and 46 covers the erased win hitstop that 66 reports.
- 16 and 76 overlap on sampling only. 16 also needs error capture and input delay; 76 also needs budgets, a baseline and a failing exit code.
- 29 and 101 (an unwinnable game passes a plain run) are not 30 (the baseline gate accepts a win-rate rise and mismatched settings). Per the skeptic, the unwinnable case already fails when a baseline is used.
- 15 and 35 share the child-process fix for stale imports, but 35's missing reproduction details need separate work.
- 33 (drive the real game headlessly) and 67 (measure feel against a baseline) are related. The driver is a prerequisite and does not supply the measurements or thresholds.
- 9, 40 and 75 share snapshot capture, but visual regression, engine capture and MCP image return each need their own fix and test.
- 8, 32 and 44 agree on the web toy. 44 also covers Godot and Unity, which wiring the web scaffold does not close.
- 52, 88 and 99 all mention running engines. They are an agent run-and-test command, a game export and CI path, and tests of Ludic's own bridges.
- 38 and 39 are separate engine scaffolds with separate tests, although 98 reports them together. 43 is about live tuning and would remain after both scaffolds are playable.
- 17 and 37 are duplicates of each other, but not of 43. Unity loading its values once would still not be live tuning.
- 49 holds three probe defects. Only the jump-forgiveness part duplicates 94.
- 18 and 104 (MCP not registered), 95 (cited files do not resolve) and 96 (machine-specific path) are all install problems with different fixes and tests.
- 54 and 97 overlap on the blocked file:// page and missing next step. 97 also needs a Quick Start rewrite, and 54 also asks for a build testers can open.
- 56 (presets and silent fallback) and 57 (no genre playbooks) are code and knowledge gaps respectively.
- 77 covers art, audio and UI. One visual style file would not close the audio and UI parts.
- 78 and 87 both concern assets, but 78 is origin and rights while 87 is technical format and size coverage.
- 81 (production scope and content list) and 82 (backlog items cannot change) need different data and tests. The skeptic notes that scope-check stopping after Stage 4 is documented behaviour, so 81 is a missing capability, not a bug.
- 83 (revisit keeps old evidence) and 84 (evidence has no build identity) are linked, but build stamps alone do not reopen criteria.
- 85 should be worded for each engine: on web, omitting mountOverlay already removes the panel, while the hotkeys in Godot and Unity are unconditional.
- 86 concerns the game's player saves. It is separate from 79, parallel writes to STATE.json, and from the missed gap about migrating Ludic project files.
- 89 contains store profiles, localisation and the lightweight-scale omission. 90 contains release status and post-launch work. None of these closes another.
- 72 is marked a judgment call. The missing taste record is factual, but whether framework pages repeat known material is opinion and needs the owner's decision.
