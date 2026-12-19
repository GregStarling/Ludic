# Playbook: `ludic-concept` (Stage 1 — Discovery)

**Use when:** Starting a new game idea (`/ludic new`), reframing a pivot, or handling either a vague one-line spark or an over-detailed 20-page design spec.

**Read first:** run `ludic taste` and follow what it prints (`LUDIC-M11`).

## Procedure

1. Read `handbook/lifecycle/S01-discovery.md` (`LUDIC-S01`) and `handbook/PHILOSOPHY.md` (`LUDIC-H01`). When tackling an unfamiliar craft problem, study established patterns first via `handbook/methods/reference-driven-development.md` (`LUDIC-M15`).
2. **If no `ludic/` folder exists yet:** Start toy-first! Ask at most 1–2 essential questions (core verb/feeling, and where people will play it: phone, web browser, computer, console or VR), initialize minimally with `ludic init` (progressive init keeps deferred production docs out of the way), pick the closest curated starter chassis (`web-canvas`, `web-top-down`, `web-physics-toy`, or `web-tactical-grid`), adapt `rules.mjs` and 3 distinct `A/B/C` variants in `ludic.tuning.json` to match their hook, and open Ludic Studio (`Play` room) for a live Blind Tasting Flight. When the toy needs physics, collisions or vehicles, start from the default library for that platform in `handbook/methods/proven-tools.md` (`LUDIC-M20`) instead of writing them from scratch, and say which one you chose so the creator can opt out. Never pick a tool whose license stops the creator selling their game.
3. **If the user starts with a vague idea:** Extract the core player fantasy/verb, propose 2–3 contrasting interactive directions, identify the riskiest assumption, and put a playable 3-variant greybox toy in their hands quickly.
4. **If the user supplies an unusually detailed specification:** Respect their effort, **do not discard ideas**—instead extract the central riskiest hypothesis, separate Stage 1–4 essentials from Stage 6–8 features (saving late features in `ludic/BACKLOG.md`), and ask which single core loop must prove fun first.
5. **Draft Concept Brief** into `ludic/VISION.md` and update `handoff.riskiest_assumption` in `ludic/STATE.json`. Wait to lock the **Bar for Great** (`LUDIC-M10`) until the Stage 4 toy is ready to graduate into a Stage 5 Core Loop, so happy accidents (`LUDIC-P10`) can emerge first.
6. **Guardrail:** Defer engine boilerplate, menus, accounts, and content pipelines until Stage 4 validates the core interaction (unless the user explicitly overrides).
