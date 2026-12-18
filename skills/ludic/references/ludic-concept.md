# Playbook: `ludic-concept` (Stage 1 — Discovery)

**Use when:** Starting a new game idea (`/ludic new`), reframing a pivot, or handling either a vague one-line spark or an over-detailed 20-page design spec.

**Read first:** run `ludic taste` and follow what it prints (`LUDIC-M11`).

## Procedure

1. Read `handbook/lifecycle/S01-discovery.md` (`LUDIC-S01`) and `handbook/PHILOSOPHY.md` (`LUDIC-H01`). When tackling an unfamiliar craft problem, study established patterns first via `handbook/methods/reference-driven-development.md` (`LUDIC-M15`).
2. **If no `ludic/` folder exists yet:** Ask lightweight clarifying questions only if essential (scale: `lightweight` vs `standard`, target platform/engine if known), then initialize safely with `ludic init` (never overwrite existing files).
3. **If the user starts with a vague idea:** Extract the core player fantasy/verb, propose 2–3 contrasting directions, identify the riskiest assumption, and propose a 15-minute paper/sketch test.
4. **If the user supplies an unusually detailed specification:** Respect their effort, **do not discard ideas**—instead extract the central riskiest hypothesis, separate Stage 1–4 essentials from Stage 6–8 features (saving late features in `ludic/BACKLOG.md`), and ask which single core loop must prove fun first.
5. **Draft Concept Brief** using `starter/templates/concept-brief.md` into `ludic/VISION.md` and update `handoff.riskiest_assumption` in `ludic/STATE.json`. Ask who exactly the game is for and which published game these people would play instead. Both go into the bar for great (`LUDIC-M10`) before Stage 4.
6. **Guardrail:** Defer engine boilerplate, menus, accounts, and content pipelines until Stage 4 validates the core interaction (unless the user explicitly overrides).
