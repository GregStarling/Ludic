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
| `/ludic revisit` | Return to an earlier stage with a documented reason |
| `/ludic resume` | Recover context after an interruption or model change via `HANDOFF.md` & `STATE.json` |
| `/ludic backlog` | View or add deferred ideas protected from early scope creep |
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

## Non-Slash Fallback

In environments that do not register `/ludic` (e.g., Cursor rules, Copilot Chat, or plain CLI), write **"Run Ludic: `<intent>`"** or call `node /path/to/Ludic/bin/ludic.mjs <command>` directly.

## Workbench CLI & MCP Commands

| Command | Purpose |
| :--- | :--- |
| `ludic probe --dir <game>` | Read-only engine detection and static game-feel/accessibility/scope probes |
| `ludic scope-check --dir <game>` | Check Stage 1–4 projects for premature production scope creep |
| `ludic scaffold --template web-canvas\|godot\|unity` | Generate a Stage 4 interactive toy with fixed timestep, live tuning, and telemetry |
| `ludic tuning-init` / `tuning-validate` / `tuning-diff` / `tuning-promote` | Manage `ludic/ludic.tuning.json` parameters, A/B variants, and winner promotion |
| `ludic sim <sim.mjs>` | Run seeded bot personas (`random`, `greedy`, `cautious`, `aggressive`, `noop`) and regression diffs |
| `ludic playtest-analyze <bundle.json>` / `playtest-ingest` | Analyze behavioral playtest telemetry and archive/ingest human playtest bundles |
| `ludic studio --dir <game> --port 4173` | Launch local Ludic Studio browser dashboard and live telemetry bridge |
| `ludic mcp` (or `ludic-mcp`) | Run zero-dependency JSON-RPC 2.0 MCP stdio server |
