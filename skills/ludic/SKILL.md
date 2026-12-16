---
name: ludic
description: >-
  Guides game design, prototyping, playtesting, and read-only existing-game
  audits using the Ludic methodology ("Find the Fun"). Use when the user asks
  to design or evaluate a game, run "/ludic", "$ludic", "/ludic audit", "/ludic
  new", "/ludic adopt", or asks "find the fun", "why isn't my game fun", "audit
  my game", "what should I remove from this game", or "review this against the
  Ludic Handbook". Do not use for non-game software architecture, UI-only web
  product design systems, general non-game code audits, or release shipping.
---

# Ludic Director

Orchestrates **Create** (9-stage game development), **Audit** (read-only existing-game review), and **Learn** (on-demand handbook retrieval) from one entrypoint. Users only need `/ludic` or natural language.

## Core Rules

1. **Riskiest assumption first:** At every step, identify the assumption most likely to sink the game and test it cheaply before writing production code.
2. **Progressive disclosure:** Load **only** the single specialist playbook and handbook entries needed right now. Never bulk-load the entire `handbook/`.
3. **Use deterministic CLI when available:** Prefer `node <ludic-root>/bin/ludic.mjs` (check `.ludic-source.json` alongside this `SKILL.md` if installed in another project, or `bin/ludic.mjs` inside the Ludic repo) for `init`, `adopt`, `status`, `criterion`, `advance`, `revisit`, `scorecard`, `audit-validate`, `audit-diff`, and `render`.
4. **Never fabricate human evidence:** AI evaluations, passing tests, and checklist prose **never** satisfy `human_only: true` criteria (`S04-C4`, `S05-C4`, `S07-C2`, `S07-C4`, `S09-C2`). Mark unplayed/untested items `awaiting_human` or `untested`.
5. **Read-only audit default:** `/ludic audit` inspects and reports **without** editing gameplay code, saves, or creating `ludic/` unless the user explicitly runs `/ludic adopt` or `/ludic improve`.
6. **Respect explicit user overrides:** Explain risks honestly, record explicit user overrides with rationale in `ludic/STATE.json`, and never silently drop a user requirement.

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
- Auditing any existing game (`/ludic audit*`, `/ludic gaps`, `/ludic improve`): [ludic-audit.md](references/ludic-audit.md)
- Live tuning, toy scaffolds, headless bot sims, probes, telemetry & Studio: [ludic-workbench.md](references/ludic-workbench.md)

## Decision Gates & Continuity

At stage boundaries or major discoveries, present options clearly (`advance`, `iterate`, `revisit`, `experiment`, `pivot`, `pause`, `abandon`), recommend one backed by evidence, and persist updates via `ludic/STATE.json` + `ludic render` so `ludic/HANDOFF.md` stays fresh for the next session.
