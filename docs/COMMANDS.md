# Command Reference

`/ludic` is the sole command prefix in Ludic. Every slash command also works through plain English.

## Interactive Skill Commands

| Command | Purpose |
| :--- | :--- |
| `/ludic` | Inspect `STATE.json` (or existing game files) and recommend the single best next action |
| `/ludic new` | Start a new game with Ludic Starter (`ludic/`) |
| `/ludic adopt` | Import an existing game at its demonstrated maturity (Stage 1–9) |
| `/ludic status` | Show current stage, criteria progress, evidence gaps, unresolved risk, and backlog |
| `/ludic next` | Identify and carry out the next action within authorized stage scope |
| `/ludic checklist` | Review the active stage's checklist and evidence rules |
| `/ludic evaluate` | Score the game with the 10-dimension Ludic Scorecard |
| `/ludic experiment` | Design, compare, or log a Ludic Lab experiment |
| `/ludic critique` | Run the 8-question independent Ludic Critic review |
| `/ludic playtest` | Plan a silent playtest or log human observations |
| `/ludic advance` | Attempt stage transition (blocks if required or `human_only` evidence is missing) |
| `/ludic revisit` | Return to an earlier stage with a documented reason. Criteria there and later are open again |
| `/ludic resume` | Recover context after an interruption or model change via `HANDOFF.md` & `STATE.json` |
| `/ludic backlog` | View, add, promote, cut or finish deferred ideas |
| `/ludic handoff` | Refresh `HANDOFF.md` for a fresh session |
| `/ludic audit` or `/ludic audit full` | Run a comprehensive read-only review of an existing game |
| `/ludic audit quick` | Lightweight review (<= 5 findings, <= 3 improvements, 1 key question) |
| `/ludic audit compare` | Compare against reference games, principles, or prior versions |
| `/ludic audit regression` | Diff current findings/scores against a baseline audit |
| `/ludic audit mechanics` | Focused audit of loop, verbs, rules, and choices |
| `/ludic audit feel` | Focused audit of responsiveness, input, timing, and feedback |
| `/ludic audit balance` | Focused audit of difficulty, fairness, and retry friction |
| `/ludic audit progression` | Focused audit of mastery, variety, and replayability |
| `/ludic audit onboarding` | Focused audit of first-minute comprehension and discoverability |
| `/ludic audit visuals` | Focused audit of readability, hierarchy, and visual feedback |
| `/ludic audit accessibility` | Focused audit of inclusive access barriers and options |
| `/ludic audit performance` | Focused audit of frame pacing, latency, and stability |
| `/ludic gaps` | Summarize prioritized findings (`P0`–`P3`, `Experimental`) and missed opportunities |
| `/ludic improve` | Plan and apply authorized fixes sequentially against a baseline |
| `/ludic ship` | Prepare a release: build it, check the finished files, and list what the store needs. A person submits |
| `/ludic bar` | Write the bar for great, test it with players, and see whether the game passed |
| `/ludic taste` | Show what you like and dislike in games, and record more of it in your own words |
| `/ludic diagnose` | Map a plain-English complaint to craft vocabulary, root causes, and cheap `$0` experiments (`LUDIC-M13`) |
| `/ludic prompt` | Turn plain-English intent into a concise, practitioner-termed AI prompt ready to copy or execute on `yes`/`run` (`LUDIC-V00`) |
| `/ludic world` | Describe a place or show a reference. Get help choosing one playable route, improving its appearance or diagnosing a weak view. [Walkthrough](walkthroughs/04-playable-worlds.md) |
| `/ludic vocab` / `/ludic learn` | Translate plain-English intent into craft vocabulary, discover tailored possibilities, learn tradeoffs, or draft a Mechanic Card (`LUDIC-V00`) |
| `/ludic verify` | Prove reproducible starts, divergent input outcomes, and recovery on the real game (`LUDIC-M09`) |
| `/ludic compare` | Capture matched 2..N takes or motion-sketch sequences and state deltas into a synchronized HTML viewer (`LUDIC-M17`, `LUDIC-M19`) |
| `/ludic sketch` | Choose the cheapest valid visual/motion sketch (or playable toy), compare controlled alternatives, or plan an optional cutscene/trailer (`LUDIC-M19`) |
| `/ludic spend` | Track `$0`-default AI generation budgets, pre-flight estimates, and cache hits (`LUDIC-M18`) |

## Natural-Language Equivalents

- *"Play this game and tell me why it isn't fun"* → `/ludic audit`
- *"What am I missing?"* / *"What would an experienced game designer change?"* → `/ludic audit` + `/ludic gaps`
- *"What's the highest-impact improvement?"* → `/ludic gaps`
- *"What should I remove?"* → `/ludic critique`
- *"Where does it become repetitive?"* → `/ludic audit progression`
- *"How could I create more depth without adding complexity?"* → `ludic-depth` (`LUDIC-P04`)
- *"Review this against the Ludic Handbook"* → `/ludic audit`
- *"Turn these findings into a roadmap"* → `/ludic gaps` roadmap
- *"Compare this version against the previous audit"* → `/ludic audit regression`
- *"Get my game ready for Steam"* / *"Ship this game"* → `/ludic ship`
- *"My jump feels floaty"* / *"Something looks wrong"* → `/ludic diagnose`
- *"Turn this into a prompt to build"* / *"Describe this in game-dev terms for the AI"* → `/ludic prompt`
- *“Give my browser world a sense of place”* or *“My harbor looks like boxes”* → `/ludic world`
- *"What is this mechanic called?"* / *"What possibilities am I not thinking of?"* / *"Teach me game design terms"* → `/ludic vocab`
- *"Prove this is genuinely playable, not faked"* → `/ludic verify`
- *"Show before and after side by side"* → `/ludic compare`
- *"Show me what you mean"* / *"Sketch three camera options"* / *"Plan a cutscene or trailer"* → `/ludic sketch`

## Non-Slash Fallback

In environments that do not register `/ludic` (e.g., Cursor rules, Copilot Chat, or plain CLI), write **"Run Ludic: `<intent>`"** or call `node /path/to/Ludic/bin/ludic.mjs <command>` directly.

## Playtable Quick Start (Porcelain CLI)

| Command | Purpose |
| :--- | :--- |
| `ludic new --platform browser [--taste-declined "reason"] [--dir .] [--name "..."] [--template web-3d\|web-canvas\|web-top-down\|web-physics-toy\|web-tactical-grid\|web-racing\|web-platformer\|web-top-down-3d] [--studio]` | Toy-first start: progressive Stage-4 init + curated 3-variant starter kit ready for a Blind Tasting Flight. Without `--template` it is `web-3d`: three.js and Rapier, copied into `vendor/` with their licences (`LUDIC-M20`). `web-racing`, `web-platformer` and `web-top-down-3d` are 3D genre starters on the same libraries ([why](../handbook/methods/proven-tools.md#browser-genre-starters)). Refuses until the taste file names one game the creator loves and one they dislike (or they decline, recorded as their decision), and until they say where people will play it |
| `ludic xray [--dir .] [--live] [--studio]` | Strictly read-only X-Ray of any existing game folder (writes zero files to the target repo) |
| `ludic open [--dir .] [--port 4173]` | Launch **The Playtable** (Ludic Studio) in Daylight Studio mode with Warm Darkroom toggle and Studio-native human confirmations |
| `ludic share [--dir .]` | Prepare a tester build for human playtesting |
| `ludic ship [--dir .] [--store steam\|itch\|ios\|android\|web]` | Build a release, run release checks, and prepare optional store checklists |

## Workbench CLI & MCP Commands

| Command | Purpose |
| :--- | :--- |
| `ludic probe --dir <game>` | Read-only engine detection and static game-feel/accessibility/scope probes |
| `ludic slice [--name TEXT] [--kind KIND] [--keep-consistent TEXT] [--vary TEXT] [--rejected "idea => why"] [--ref PATH]` | Show or define the 4-axis vertical slice / living exemplar reference (`playability`, `feel`, `style`, `performance`, invariants, variation axes, anti-examples; `LUDIC-M16`) |
| `ludic intent` / `intent-set` / `intent-add` / `intent-update <ID>` / `intent-check <TEXT>` | Preserve project creative intent (hook and riskiest assumption with `intent-set --hook TEXT --riskiest TEXT`, target player experience, protected commitments, intentional departures/friction, negotiable/unresolved areas, non-goals) and surface tradeoff conflicts before changing protected choices (`LUDIC-M07`) |
| `ludic scope-check --dir <game>` | In Stages 1–4, find production work that is too early. In Stages 5–9, find features and files that are not on the content list, and show what is finished and what is left |
| `ludic content --title TEXT --tier must\|should --path <file or folder>` / `content-update <ID>` | List what the game will contain. Repeat `--path` for several places. Use `--status done` or `--tier cut` later |
| `ludic content-freeze` | Freeze the list in a project that was already in production. Entering Stage 8 does this by itself |
| `ludic backlog --title TEXT --priority high\|normal\|low --target-stage N` / `backlog-update <ID> --status promoted\|done\|cut` | Set an idea aside, and later say what became of it. `advance` shows the ideas that were waiting for the new stage |
| `ludic revisit --stage N --reason TEXT [--keep ID,ID --observer NAME]` | Go back. Finished criteria from that stage on are reopened, and their old evidence is kept as history. Criteria that rested on a test or a playtest then need a new one: a result from `ludic run-check`, or a playtest, experiment, scorecard or audit baseline saved since. Other files and decisions do not count as a test. A design or document may be cited again after somebody has read it again. `--keep` names criteria that a person says still hold |
| `ludic scaffold --template web-canvas\|web-top-down\|web-physics-toy\|web-tactical-grid\|web-3d\|web-racing\|web-platformer\|web-top-down-3d\|godot\|unity` | Generate a Stage 4 interactive toy with fixed timestep, 3 live `A/B/C` variants, and telemetry |
| `ludic scaffold --template unreal-third-person\|unreal-first-person` | Make a 3D Unreal project with live tuning and telemetry from your installed Unreal Engine 5. Finds the engine by itself, or use `--unreal <folder>` or `LUDIC_UNREAL` |
| `ludic build [--release] [--capture]` | Make a numbered build in `ludic-builds/`, start it and let it play `ludic/drive.json`. Without `--release` it is for testers. `--capture` also measures it. Use `--number` in CI, where the list of earlier builds is missing. Use `--from dist` for a web game with its own build step. Finds Unity, Unreal and Godot by itself, or use `LUDIC_UNITY`, `LUDIC_UNREAL` or `LUDIC_GODOT`. [How it works](../handbook/methods/build-and-release.md#builds) |
| `ludic perf-check [<capture>] [--baseline <older capture>]` | Compare the newest measured release build with `ludic/BUDGET.json`, or with an older run |
| `ludic release-check <folder>` | Look in a finished build for tuning controls, other variants and addresses on your own computer |
| `ludic store-ready --store steam\|itch\|ios\|android\|web` | Write what the store asks for into `ludic/release/`, with the official page and the date it was read. A person submits |
| `ludic privacy-declare --collects TEXT --sent-to TEXT --delete TEXT` | A person records what the released game collects about players, where it goes and how to delete it, in `ludic/PRIVACY.json`. `release-check` asks for it when a release can send or save player data. [Why](../handbook/methods/play-data.md#testers-privacy) |
| `ludic build-stamp` | Only for a build that `ludic build` cannot make, such as one for a phone: run it right before, so play data names the game version |
| `ludic checkpoint --label TEXT` / `checkpoint-list` / `checkpoint-restore <ID>` | Save the whole game, and go back to it. Needs Git, and leaves your branch and staged files alone. `ludic new` starts Git when the folder has none and saves the first checkpoint, "untouched scaffold" |
| `ludic tuning-init` / `tuning-validate` / `tuning-diff` / `tuning-promote` | Manage the parameters, A/B variants and winner promotion in `ludic.tuning.json`. For 3D games in centimetres, use `--genre third-person` or `first-person`. [Where it lives](../handbook/methods/ludic-workbench.md#where-the-tuning-file-lives) depends on the engine |
| `ludic export-model <file.blend> --target unity\|unreal\|godot\|web --out <folder>` | Export a Blender model with the settings and file type that engine needs. Finds Blender by itself, or use `--blender <path>` or `LUDIC_BLENDER` |
| `ludic check-model <file> --max-triangles N --max-size METRES --max-texture PIXELS` | Find faults in an `.fbx`, `.glb`, `.gltf` or `.blend` model. The limits are optional. The status is `unchecked`, not `passed`, when Ludic could not read or compare part of it, and for a `.blend` when Blender is missing |
| `ludic sim <sim.mjs>` | Run seeded bot personas (`random`, `greedy`, `cautious`, `aggressive`, `noop`) and regression diffs. Uses the project's tuning file and active variant, or `--variant B` or `--set jumpVelocity=400` |
| `ludic playtest-analyze <bundle.json> [--genre TEXT]` / `playtest-ingest` | Analyze genre-aware behavioral playtest telemetry and archive/ingest human playtest bundles |
| `ludic playtest-task [<PT-ID>] [--findings TEXT] [--max-attempts N]` | Turn a logged playtest note or plain-English observation into a concrete, intent-checked, bounded AI agent task (`LUDIC-M01`) |
| `ludic experiment-attempt <EXP-ID>` / `experiment-conclude <EXP-ID>` | Log bounded refinement attempts (enforcing `--max-attempts`) and conclude (`keep`, `revert`, or `reject_proxy_mismatch`) while updating linked playtests (`LUDIC-M01`) |
| `ludic playtest-confirm <PT-ID>` | A person who watched confirms a note made with `ludic playtest`. Only then does a scorecard count it as human evidence. [Why](../handbook/methods/ludic-scorecard.md) |
| `ludic criterion --stage N --id ID --status complete --evidence-type TYPE --summary TEXT --ref FILE\|ID` | Complete a criterion. The ref must be a file in the project or a saved record such as `DEC-001`; separate several with commas |
| `ludic criterion --stage N --id ID --status waived\|inapplicable --summary REASON --observer NAME` | Leave a criterion out. The name is the person who decided it |
| `ludic run-check --kind accessibility\|regression\|playability -- <command>` | Run your own test command and save a result. `S08-C3`, `S08-C4` and `S09-C3` accept nothing else |
| `ludic run-check --kind performance\|style\|assets\|playability` | Run Ludic's own check and save the result. It counts only when the status is `passed`. `S08-C1` needs `performance`, `S08-C2` needs `style`, and `S09-C3` needs `performance` and `assets` |
| `ludic style-check [<file or folder>...]` | Compare images, sounds and text sizes with `ludic/STYLE.json`. Name a file to check it before it goes into the game. The status is `unchecked`, not `passed`, when Ludic could not measure everything. [What it covers](../handbook/methods/creative-direction.md#what-a-program-can-check) |
| `ludic assets-scan` / `asset-record <file>... --source TYPE [--gen-id GEN-001] --license TEXT ...` / `asset-approve <file>... --observer NAME` | Record where each asset came from, who may use it and who approved it (`--gen-id` links non-sensitive provider/model provenance from `ludic/spend/ledger.json`). A name can be a pattern such as `"music/**"`. A folder that ends in `/` becomes one record, and parts with their own record keep it. Changing the file or its origin, license or proof removes the approval |
| `ludic assets-check [--release]` / `credits` | Report missing records, changed files and missing licenses, and name the folders that were skipped. Write the credits, third-party notices and AI disclosure. [How it works](../handbook/methods/creative-direction.md) |
| `ludic upgrade --dir <game>` | Update whichever Ludic skills are installed and convert older project records, with a backup in `ludic/backups/` |
| `ludic uninstall [--target <tool>] --dir <game>` | Remove Ludic from one tool, or from every tool it is installed for. Your game and its `ludic/` records stay |
| `ludic install --target <tool> --mcp --dir <game>` | Also add Ludic's MCP server to each tool's project config, then start it and report how many tools it offers. `upgrade` keeps the entry and `uninstall` removes only Ludic's own. [Details](INSTALL.md#connect-the-mcp-tools) |
| `ludic play [--steps FILE\|'[...]'] [--set name=number]` | Play the real web game step by step and save a picture and the state after each step. Always counts as play by a bot. [How it works](../handbook/methods/playing-the-game.md) |
| `ludic play-bots` | Let bots play the real web game. Fails when it reports an error, with the inputs that lead there, or when no bot can win. Bots that the game gives `runGame({ bots })` play too, and finish long levels that the search cannot (`LUDIC-M09`) |
| `ludic feel [--save]` | Measure how the real web game answers to inputs, and fail when that changed since the last `--save` |
| `ludic replay <recording.json> [--variant B]` | Repeat a recorded run, or see what another variant changes in it |
| `ludic diagnose [<query>] [--discipline TEXT] [--id SYM-XX]` | Search the Diagnostic Field Guide (`LUDIC-M13`) by symptom, discipline, or ID |
| `ludic prompt "<plain English>" [--genre TEXT] [--dimension 2d\|3d] [--stage N] [--engine TEXT] [--platform TEXT] [--mode auto\|build\|diagnose\|audit\|learn] [--dir .] [--json]` | Draft a read-only prompt using project context. Clear world briefs include art direction and a test in the game camera. Other requests use craft vocabulary. |
| `ludic prompt --scene list` / `ludic prompt "<brief>" --scene KEY [--target KEY[,KEY]] [--minutes N]` | Browse [visual targets and recipes](../handbook/methods/scene-targets.md), specify an assignment such as `world`, or use `off` for vocabulary only. Set `--target none` for your own reference. Minutes limit work time. The same options work with `ludic vocab --prompt`. |
| `ludic vocab [<query>] [--id VOC-XXX] [--domain TEXT] [--genre TEXT] [--dimension 2d\|3d] [--feeling TEXT] [--stage N] [--related VOC-XXX] [--explore] [--index] [--prompt]` | Search or explore the Game Design & Craft Vocabulary (`LUDIC-V00`–`V07`), surface tradeoffs, flag inapplicable techniques, print a one-line-per-entry index for an agent to choose from (`--index`), or compose a prompt (`--prompt`) |
| `ludic gap-add --need TEXT [--platform browser\|phone\|computer\|console\|vr\|any] [--kind tool\|spell] [--found NAME --found-url URL --found-license TEXT]` | Note something the proven-tools catalog (`LUDIC-M20`) or the spellbook could not answer, as a short generic need. Kept on this computer (`~/.ludic/gaps.json`) |
| `ludic gaps [--all]` / `ludic gap-drop <GAP-ID>` | List or drop noted gaps |
| `ludic gap-send <GAP-ID> [--no-open]` | Shows exactly what would be sent and asks the person in their own terminal, every time; on a yes, opens a pre-filled request on Ludic's GitHub that they submit themselves |
| `ludic rule-add --words TEXT [--check FILE#TEST]` | Record one rule the creator stated about how the game must behave, in their exact words, in `ludic/RULES.json`. Without the creator at a terminal it waits for them to confirm. [How it works](../handbook/methods/creator-rules.md) (`LUDIC-M23`) |
| `ludic rule-confirm [<RULE-ID>]` / `rule-change <RULE-ID> --words TEXT` / `rule-remove <RULE-ID>` | Only the creator, in their own terminal: confirm the words are theirs, change them, or remove a rule. Old words stay in the rule's history. A rule still waiting can be dropped without asking |
| `ludic rule-link <RULE-ID> --check FILE[#TEST NAME]` | Tie a rule to a node test in the game. The earlier check stays in the history |
| `ludic rules [--all]` / `ludic rules-check [<RULE-ID>...] [--timeout SECONDS]` | List the rules with their last result, or run every check with `node --test`. Fails when a confirmed rule's test fails, is skipped or no longer exists; reports rules without a test as `unchecked`. `ludic check` runs them too when `ludic/RULES.json` exists. MCP: `ludic_rules`, `ludic_rule_add`, `ludic_rule_link`, `ludic_rules_check` |
| `ludic verify-play [--spec FILE\|JSON] [--seed N]` | Verify reproducible start, intended vs. alternative input divergence, and failure recovery (`LUDIC-M09`) |
| `ludic compare [--steps FILE\|JSON] [--takes FILE\|JSON] [--set-b k=v] \| [--before IMG --after IMG]` | Capture matched 2..N takes, compare two images, or compare multi-frame motion sketches into a synchronized `compare.html` viewer (`LUDIC-M17`, `LUDIC-M19`) |
| `ludic spend` / `spend-cap` / `spend-plan` / `spend-reserve` / `spend-settle` | `$0`-default AI generation cost controls with human terminal cap authorization, SHA-256 input caching, and timeout locking (`LUDIC-M18`) |
| `ludic studio --dir <game> --port 4173` | Launch local Ludic Studio browser dashboard and live telemetry bridge |
| `ludic studio --game-origin http://localhost:5173` | Also accept play data from a game running on its own address |
| `ludic studio --serve .ext --serve path` | Also serve a file type, file or folder that Studio refused. Repeat it for each one |
| `ludic studio --game-port 21000` | Choose the port of the game. Without it, each project gets its own port, and the game keeps its saves |
| `ludic studio --shared-state` | Allow a `STATE.json` that is a link to a file outside the project |
| `ludic studio --host 0.0.0.0 --allow-remote` | Let other devices open Studio with a private token. Traffic is not encrypted, so use a trusted network |
| `ludic taste [--about TOPIC] [--all]` | Print your taste, strongest and newest first, and whether the agent may decide small taste questions. The file is private and covers all your games: `~/.ludic/taste.json`, or the file that `LUDIC_TASTE` names. [How it works](../handbook/methods/taste.md) |
| `ludic taste-add --kind liked\|disliked\|rejected-build\|overruled ...` / `taste-confirm` / `taste-edit` / `taste-remove` | Save what you said, in your words. What an agent adds counts only after you confirm it in your own terminal. A contradiction stops the saving until you say which one holds |
| `ludic taste-votes [--me PLAYER_ID]` | Add your blind votes from saved play data. Say once which player ID is yours. An older vote never replaces a newer entry, and only the newest vote about the same two versions counts |
| `ludic taste-test --pairs N --agent NAME [--compare]` / `taste-pair` / `taste-guess` / `taste-pick` | Test whether an agent can predict your choice. The bar and all pairs are fixed first, and each guess is locked before you pick |
| `ludic options-new` / `options-add` / `options-look` / `options-reject` / `options-recommend` / `options-choose` / `options` | Keep several versions in `ludic/options/`, with what the agent saw, what it rejected and why. Only one that was looked at can be recommended, or `none`. `options-recommend` prints a short answer to pass on as it is |
| `ludic mcp` (or `ludic-mcp`) | Run zero-dependency JSON-RPC 2.0 MCP stdio server |
| `ludic bar` | Show the bar for great, its tests and the next step. [How it works](../handbook/methods/great-game-bar.md) |
| `ludic bar-set --audience TEXT --peak TEXT --words "a, b, c, d" --against GAME --rewards none\|TEXT --comparison NUMBERS --returns NUMBERS --moment NUMBERS` | Write the bar before Stage 5 (Toy → Loop graduation), in Ludic Studio (`Judge`) or CLI. Numbers look like `"12 players, 15 minutes, pass 7, stop 3"`. To change it later, give what is new and a `--reason`. Earlier results keep the bar they were made for |
| `ludic bar-test [comparison\|returns\|moment] [--reason TEXT]` | Start the tests with players. The numbers are fixed from then on. After a change or stop, testing the same game again needs a `--reason`, and a person confirms it |
| `ludic bar-player <ID> --keeps ours\|theirs\|neither --why TEXT --knew yes\|no --knows-maker no --minutes N` / `bar-player <ID> --class match\|miss\|unclear` | Save one player's answer after the comparison, or correct how an answer about the remembered moment was read |
| `ludic bar-forget <TESTER-CODE>` | Take a tester's code out of the bar's tests and results, when the tester asked to be deleted. The numbers stay |
| `ludic bar-result comparison\|returns\|moment` | End a test and record pass, change, stop or inconclusive. A person confirms it in Ludic Studio (`Judge`) or a terminal window |
| `ludic bar-override --reason TEXT` | A person decides to go on against the bar. The reason stays visible |
