# Playbook: `ludic-concept` (Stage 1 — Discovery)

**Use when:** Starting a new game idea (`/ludic new`), reframing a pivot, or handling either a vague one-line spark or an over-detailed 20-page design spec.

**Read first:** run `ludic taste` and follow what it prints (`LUDIC-M11`). If it says "Not ready to pitch", ask its two questions before anything else, save each answer with `ludic taste-add --game TITLE`, and tell the creator their answers count as taste once they confirm them. No pitches, directions or builds until it says "Ready to pitch" (`LUDIC-S01`, Required Inputs), unless the creator declines to answer.

## Procedure

1. Read `handbook/lifecycle/S01-discovery.md` (`LUDIC-S01`) and `handbook/PHILOSOPHY.md` (`LUDIC-H01`). When tackling an unfamiliar craft problem, study established patterns first via `handbook/methods/reference-driven-development.md` (`LUDIC-M15`).
2. **If no `ludic/` folder exists yet:** After taste, ask only for missing essentials such as the core action or feeling and where people will play. Pick a first toy that tests the actual hook.
   - When the world is the appeal, use scene direction (`handbook/methods/scene-direction.md`, `LUDIC-M21`) and `ludic prompt "<brief>" --scene world --json`. Describe one action, a reveal and what changes on the way back. For a new spatial browser game, once taste and platform are settled and the build is authorized, use `ludic init --progressive --platform browser --engine web` and the web bridge (`runtime/README.md`) with the intended 3D renderer. Try three compositions on that route.
   - For a browser game that fits a 2D starter, run `ludic new --platform browser --template ...` with `web-canvas`, `web-top-down`, `web-physics-toy` or `web-tactical-grid`. Adapt `rules.mjs` and three distinct `A/B/C` variants in `ludic.tuning.json`. Open Ludic Studio's Play room for a live Blind Tasting Flight.
   - Use the platform defaults for rendering, physics, collisions or vehicles in Proven Tools (`handbook/methods/proven-tools.md`, `LUDIC-M20`). Name the choices for opt-out. Protect commercial use.
3. **If the user starts with a vague idea or asks for pitches:** Once `ludic taste` says "Ready to pitch", extract the core player fantasy/verb, propose 2–3 contrasting interactive directions built from the games they love and away from the ones they dislike, identify the riskiest assumption, and put a playable 3-variant toy with the decisive visual cues in their hands quickly.
4. **If the user supplies an unusually detailed specification:** Respect their effort, **do not discard ideas**—instead extract the central riskiest hypothesis, separate Stage 1–4 essentials from Stage 6–8 features (saving late features in `ludic/BACKLOG.md`), and ask which single core loop must prove fun first.
5. **Draft Concept Brief** into `ludic/VISION.md` and update `handoff.riskiest_assumption` in `ludic/STATE.json`. Wait to lock the **Bar for Great** (`LUDIC-M10`) until the Stage 4 toy is ready to graduate into a Stage 5 Core Loop, so happy accidents (`LUDIC-P10`) can emerge first.
6. **Guardrail:** Defer engine boilerplate, menus, accounts, and content pipelines until Stage 4 validates the core interaction (unless the user explicitly overrides).
