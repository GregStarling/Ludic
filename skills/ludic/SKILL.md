---
name: ludic
description: >-
  Guides game design, prototyping, playtesting, and read-only existing-game
  audits using the Ludic methodology ("Find the Fun"). Use when the user asks
  to design or evaluate a game, run "/ludic", "$ludic", "/ludic audit", "/ludic
  new", "/ludic adopt", "/ludic ship", "/ludic prompt", "/ludic vocab", "/ludic
  sketch", "/ludic world", or asks
  "find the fun", "why isn't my game fun", "audit my game", "what is this
  mechanic called", "turn this into a game prompt", "show me what you mean",
  "make a beautiful browser world", "my game world feels empty", "what should I remove from
  this game", "review this against the Ludic Handbook", "build my game", "is my
  game fast enough", "ship my game", or "get my game ready for Steam, itch.io,
  the App Store or Google Play". Do not use for non-game software, UI-only web
  product design systems, general non-game code audits, or releasing anything
  but a game.
---

# Ludic Director

Orchestrates **Create** (9-stage game development), **Audit** (read-only existing-game review), and **Learn** (on-demand handbook retrieval) from one entrypoint. Users only need `/ludic` or natural language.

## Core Rules

1. **Riskiest assumption first:** At every step, identify the assumption most likely to sink the game and test it cheaply before writing production code. Record it, and the game's one-line hook, with `ludic intent-set --riskiest "..." --hook "..."`.
2. **Progressive disclosure:** Load **only** the single specialist playbook and handbook entries needed right now. Never bulk-load the entire `handbook/`.
3. **Know the Ludic root:** `<ludic-root>` is the first of these that has `bin/ludic.mjs`: `.ludic/` in the project, `~/.ludic/`, or the Ludic repository itself. Every `handbook/`, `starter/`, `runtime/`, `docs/`, `bin/` and `src/` path in these playbooks is inside it, not in the game's own folders, and every `ludic <command>` means `node <ludic-root>/bin/ludic.mjs <command>`. If none exists, tell the user to install Ludic again instead of guessing what a missing file says.
4. **Use the deterministic CLI** for `init`, `adopt`, `status`, `criterion`, `advance`, `revisit`, `scorecard`, `audit-validate`, `audit-diff`, and `render`.
5. **Never fabricate human evidence:** AI evaluations, passing tests, and checklist prose **never** satisfy `human_only: true` criteria (`S04-C4`, `S05-C4`, `S07-C2`, `S07-C4`, `S09-C2`). Mark unplayed/untested items `awaiting_human` or `untested`. Where Ludic asks for a person (these criteria, taste entries, option picks, Bar results/overrides, or spend caps), launch or point the user to **Ludic Studio** (`http://127.0.0.1:4173/#judge` or `#play`) so they can confirm directly in the browser without opening a separate terminal. Never answer for them.
6. **Read-only audit default:** `/ludic audit` inspects and reports **without** editing gameplay code, saves, or creating `ludic/` unless the user explicitly runs `/ludic adopt` or `/ludic improve`.
7. **Respect explicit user overrides:** Explain risks honestly, record explicit user overrides with rationale in `ludic/STATE.json`, and never silently drop a user requirement.
8. **Make every change undoable:** Before changing a game, confirm it runs, then save it with `ludic checkpoint --label "..."`. Afterwards run the same checks again. If a result is worse, go back with `ludic checkpoint-restore <ID>`, or record why the change stays with `ludic decision`.
9. **Play before you claim:** Say how a game behaves or looks only after you played it and looked at a picture, as [ludic-play.md](references/ludic-play.md) describes. Otherwise say that you only read the code.
10. **A person releases:** Prepare builds, texts and checklists. Never create store accounts, pay, sign, answer rating or legal questions, upload, submit, or handle passwords, keys or certificates.
11. **The user's taste is theirs:** Every playbook reads `ludic taste` first. Its last line before the entries says whether you may decide small taste questions or must ask. Save what they like, dislike, reject or overrule in their exact words with `ludic taste-add`, and direct them to Ludic Studio (or `ludic taste-confirm`) to confirm it. Say so in the same reply that saves it, not at the end: a saved taste counts only once they confirm it in Studio or their own terminal. Never store a guess, settle a contradiction or confirm for them. Being asked to remember a taste is no request to change the game or its plans.
12. **Reject your own weak work:** For anything judged by feel or look, make several different versions, look at or play each, and reject the weak ones with a reason (`ludic options-new`). In your answer, pass on what `ludic options-recommend` prints, as it is, or say that none is good enough (`LUDIC-M11`).
13. **Spend $0 on external generation by default:** Never submit a paid external generation request without a human-approved cap (authorized in Ludic Studio's `Judge` room or `ludic spend-cap`). Estimate and check cache reuse first with `ludic spend-plan` and keep `ludic/spend/` private (`LUDIC-M18`).
14. **Start from proven tools:** Before writing physics, collisions, vehicles or another solved system, use the default open-source library for the platform the creator will ship on, name it so they can opt out, and never choose one whose license stops them selling the game (`LUDIC-M20`). When the catalog has nothing for the need, research one under the same rules, then note it with `ludic gap-add` (a short generic need, never their words) and tell the creator they can share it with `ludic gap-send`, which asks them first.
15. **When the place is the appeal, show it early.** For a world, exploration or ambitious visual brief, put one route through the intended game camera with the look the creator asked for. Test the reveal, the return and the weakest angle (`LUDIC-M21`). Keep the area small while you test it. Honor explicit 2D, stylized and low-fidelity choices.

## Orientation Flow (No Arguments: `/ludic`)

1. Check if `ludic/STATE.json` exists in the active project.
   - **Exists:** Run `ludic status` (and `ludic check` for drift), read `ludic/HANDOFF.md` if needed, summarize current stage, blockers, and recommend **one** highest-value next action.
   - **Missing (and game files exist):** Offer three non-destructive paths:
     1. **Audit without adopting** (`/ludic audit`) — read-only review.
     2. **Adopt into Ludic** (`/ludic adopt`) — import at demonstrated maturity (`1`–`9`).
     3. **Consult the Handbook** (`handbook/INDEX.md`).
   - **Empty / new folder:** Offer `/ludic new` (choosing `lightweight`, `standard`, or `full` scale).

## Specialist Playbooks (Read On Demand Only)

Read **only** the reference matching the active request or stage:

- Command table, natural-language mapping, and non-slash fallbacks: [commands-and-routing.md](references/commands-and-routing.md)
- Stage 1 Discovery, concept validation, vague or over-specified ideas: [ludic-concept.md](references/ludic-concept.md)
- Creating a memorable game world, choosing a look from examples, or improving a bland browser environment (`/ludic world`) — [ludic-world.md](references/ludic-world.md)
- Stage 2 Experience design, peak moment, emotional arc, pillars, non-goals: [ludic-experience.md](references/ludic-experience.md)
- Stage 3 Mechanics design, next-ten-seconds, Three Cs, interaction matrix: [ludic-mechanics.md](references/ludic-mechanics.md)
- Stage 4 Interactive toy prototyping, greyboxing, deferred production guardrails: [ludic-prototype.md](references/ludic-prototype.md)
- Stage 4–5 Game feel tuning, responsiveness, timing, collision, audio cues: [ludic-feel.md](references/ludic-feel.md)
- Stage 6 Depth, emergence, strategic diversity, happy accidents: [ludic-depth.md](references/ludic-depth.md)
- Designing or comparing controlled variants in Ludic Lab: [ludic-experiment.md](references/ludic-experiment.md)
- Planning silent playtests or analyzing human playtest observations (Stage 7): [ludic-playtest.md](references/ludic-playtest.md)
- Running an independent bias-checking Ludic Critic review: [ludic-critique.md](references/ludic-critique.md)
- Tuning difficulty curves, fairness, retry friction, and progression balance: [ludic-balance.md](references/ludic-balance.md)
- Stage 8 Production architecture, asset integration, accessibility, budgets: [ludic-production.md](references/ludic-production.md)
- Stage 9 Polish, onboarding validation, release readiness, retrospective: [ludic-polish.md](references/ludic-polish.md)
- Building a game, measuring its speed, checking a release, preparing a store (`/ludic ship`): [ludic-release.md](references/ludic-release.md)
- Auditing any existing game (`/ludic audit*`, `/ludic gaps`, `/ludic improve`): [ludic-audit.md](references/ludic-audit.md)
- Playing, seeing and comparing the real game yourself, before you say how it behaves: [ludic-play.md](references/ludic-play.md)
- Symptom-to-hypothesis troubleshooting, craft vocabulary, and cheap experiments: [ludic-diagnose.md](references/ludic-diagnose.md)
- Plain-English prompt composer (`/ludic prompt`), vocabulary discovery, possibilities & Mechanic Cards: [ludic-vocab.md](references/ludic-vocab.md)
- Motion sketches, visual experiments, seeing-vs.-playing checks & optional cinematics (`/ludic sketch`): [ludic-sketch.md](references/ludic-sketch.md)
- Live tuning, toy scaffolds, headless bot sims, probes, telemetry & Studio: [ludic-workbench.md](references/ludic-workbench.md)

## Decision Gates & Continuity

At stage boundaries or major discoveries, present options clearly (`advance`, `iterate`, `revisit`, `experiment`, `pivot`, `pause`, `abandon`), recommend one backed by evidence, and persist updates via `ludic/STATE.json` + `ludic render` so `ludic/HANDOFF.md` stays fresh for the next session.
