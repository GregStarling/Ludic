# Commands and Natural-Language Routing

## Contents

- [Slash Commands](#slash-commands)
- [Natural-Language Intent Mapping](#natural-language-intent-mapping)
- [Non-Slash Fallback](#non-slash-fallback)

## Slash Commands

| Command | Action & Specialist Reference |
| :--- | :--- |
| `/ludic` | Inspect `ludic/STATE.json` (or project files), check drift, recommend next action. |
| `/ludic new` | Open `ludic-concept`. Settle taste and platform first. Use `ludic new --platform browser` for a matching 2D starter. Use `ludic init` for a custom 3D browser world or another platform. Preserve existing work. |
| `/ludic adopt` | Assess demonstrated maturity (Stages 1–9), run `ludic adopt --stage N`, preserve all existing files. |
| `/ludic status` | Run `ludic status` and report criteria, evidence gaps, risks, and deferred backlog. |
| `/ludic next` | Identify highest-value next action within current stage scope and execute if authorized. |
| `/ludic checklist` | Inspect active stage checklist against `ludic/STATE.json` and `handbook/lifecycle/S0X-*.md`. |
| `/ludic evaluate` | Score applicable dimensions via `ludic scorecard`, separate evidence tracks, surface overrides. |
| `/ludic experiment` | Read `ludic-experiment` + `LUDIC-M01`, design hypothesis & variants, log via `ludic experiment`. |
| `/ludic critique` | Read `ludic-critique` + `LUDIC-M03`, run independent 8-question review (fresh subagent if supported). |
| `/ludic playtest` | Read `ludic-playtest` + `LUDIC-P11`, plan silent test or log observations via `ludic playtest`. |
| `/ludic advance` | Run `ludic advance`; block if required criteria lack evidence unless user explicitly overrides. |
| `/ludic revisit` | Run `ludic revisit --stage N --reason "..."`, tell the user which criteria were reopened, and update `HANDOFF.md`. Use `--keep` only for criteria that the user says still hold. |
| `/ludic resume` | Read `ludic/STATE.json`, `ludic/HANDOFF.md`, and run `ludic check` to recover interrupted context. |
| `/ludic backlog` | Review `ludic/BACKLOG.md`, log ideas via `ludic backlog`, and promote, cut or finish them via `ludic backlog-update`. |
| `/ludic handoff` | Update `ludic/STATE.json` handoff fields via `ludic handoff` and `ludic render`. |
| `/ludic audit` / `full` | Read `ludic-audit` + `LUDIC-M04`, run comprehensive read-only review. |
| `/ludic audit quick` | Read `ludic-audit`, produce quick assessment (max 5 findings, max 3 improvements, 1 key question). |
| `/ludic audit compare` | Read `ludic-audit`, compare against genre references, principles, or prior build. |
| `/ludic audit regression` | Run `ludic audit-diff <baseline> <current>` and report fixed, persisting, regressed, new items. |
| `/ludic audit <topic>` | Focused read-only audit on `mechanics`, `feel`, `balance`, `progression`, `onboarding`, `visuals`, `accessibility`, or `performance`. |
| `/ludic gaps` | Summarize prioritized audit findings (`P0`–`P3`, `Experimental`) and missing opportunities. |
| `/ludic improve` | Only after user authorization: baseline → single coherent fix → exercise game → compare against baseline. |
| `/ludic ship` | Read `ludic-release` + `LUDIC-M08`: release build, checks on the finished files, store list. Never submits. |
| `/ludic bar` | Read `ludic-playtest` + `LUDIC-M10`, run `ludic bar` and do the next step it names with the user. A person confirms results and overrides. |
| `/ludic taste` | Read `LUDIC-M11`, run `ludic taste`, and note what the user likes, dislikes or overrules with `ludic taste-add`. They confirm it in their own terminal. |
| `/ludic diagnose` | Read `ludic-diagnose` + `LUDIC-M13`, run `ludic diagnose "<symptom>"` to map complaints to causes and cheap `$0` experiments. |
| `/ludic prompt` | Read `ludic-vocab` + `LUDIC-V00`, run `ludic prompt "<plain English>"` to compose a concise, practitioner-termed prompt ready to copy or execute on `yes`/`run`. |
| `/ludic world` | Read `ludic-world`. Help the creator choose what the player will see and do. Use `ludic prompt "<brief>" --scene world --json` for a draft. Respect the requested scope of planning, review or building. |
| `/ludic vocab` / `/ludic learn` | Read `ludic-vocab` + `LUDIC-V00`, run `ludic vocab` to translate plain English to craft terms, explore possibilities, teach concepts, or draft Mechanic Cards (read-only). |
| `/ludic verify` | Read `ludic-play` + `LUDIC-M09`, run `ludic verify-play` to test reproducible start, input divergence, and failure recovery. |
| `/ludic compare` | Read `LUDIC-M17` / `LUDIC-M19`, run `ludic compare` to generate matched 2..N before/after captures or frame-sequence motion sketches with `compare.html`. |
| `/ludic sketch` | Read `ludic-sketch` + `LUDIC-M19`, choose the cheapest valid visual/motion sketch (or switch to a playable toy when feel is tested), compare controlled alternatives, or plan an optional cutscene/trailer. |
| `/ludic spend` | Read `LUDIC-M18`, run `ludic spend` or `ludic spend-plan` (`$0` default cap; only a person raises it via `ludic spend-cap`). |

## Natural-Language Intent Mapping

- *“I want a beautiful world in the browser”* or *“Help me get this look into my game”* → `/ludic world`. Start with what the player can discover on one real route. For a prompt alone keep it read-only.
- *“My town looks like boxes”* or *“Why does my world feel empty?”* → `/ludic world` in diagnosis mode. Inspect the player's view and propose a matched experiment before any authorized changes.

- *"Play this game and tell me why it isn't fun"* → `/ludic audit` (try launching & playing first; state clearly if direct play is unavailable).
- *"What am I missing?"* / *"What would an experienced game designer change?"* → `/ludic audit` + `/ludic gaps`.
- *"What's the highest-impact improvement?"* → `/ludic gaps` sorted by impact-to-effort.
- *"What should I remove?"* → `/ludic critique` + removal recommendations in `LUDIC-M03`/`LUDIC-M04`.
- *"Where does it become repetitive?"* → `/ludic audit progression` + Ten-Second Audit (`LUDIC-P02`, `LUDIC-P06`).
- *"How could I create more depth without adding complexity?"* → `ludic-depth` (`LUDIC-P04`, `LUDIC-F05`).
- *"Review this against the Ludic Handbook"* → `/ludic audit`.
- *"Turn these findings into a roadmap"* → Prioritized roadmap from findings, or `/ludic improve` if implementation is requested.
- *"Compare this version against the previous audit"* → `/ludic audit regression`.
- *"Ship my game"* / *"Get it ready for Steam"* / *"Make a build I can send to testers"* → `/ludic ship`.
- *"Is it fast enough?"* / *"Why does it stutter?"* → `/ludic audit performance`.
- *"What does my game collect about players?"* / *"Do I need a privacy note?"* → `/ludic ship` (`release-check`, then a person runs `privacy-declare`).
- *"Is my game great?"* / *"Is it better than `<game>`?"* → `/ludic bar`. Only players can answer this, never a score.
- *"I don't like this"* / *"I prefer the other one"* / *"Remember that I hate this"* → `/ludic taste`.
- *"Show me some options"* → several versions with `ludic options-new`, only the best shown (`LUDIC-M11`).
- *"Something feels off"* / *"My jump feels floaty"* / *"It looks like a miniature"* → `/ludic diagnose` (`LUDIC-M13`).
- *"Turn this into a prompt for the AI"* / *"Help me describe this mechanic so the AI can build it"* → `/ludic prompt` (`LUDIC-V00`).
- *"What is this mechanic called?"* / *"I want jumping to feel forgiving"* / *"Teach me about game mechanics"* / *"What possibilities am I not thinking of?"* → `/ludic vocab` (`LUDIC-V00`).
- *"Is this actually playable or faked?"* / *"Walk past test"* → `/ludic verify` (`ludic verify-play`, `LUDIC-M09`).
- *"Compare before and after"* / *"Show both takes side by side"* → `/ludic compare` (`ludic compare`, `LUDIC-M17`).
- *"Show me what you mean"* / *"Sketch three camera options"* / *"Compare boss attack wind-up timings"* / *"Plan a cutscene or trailer"* → `/ludic sketch` (`LUDIC-M19`).
- *"How much will generating assets cost?"* → `/ludic spend` (`ludic spend-plan`, `LUDIC-M18`).

## Non-Slash Fallback

In environments without slash-command registration (Cursor rules, GitHub Copilot, Codex CLI without `$ludic`, or plain terminal): tell the user they can say **"Run Ludic: `<intent>`"** (e.g., *"Run Ludic: audit this game"*) or invoke the CLI directly via `node <ludic-root>/bin/ludic.mjs <command>`.
