# Playbook: `ludic-workbench` (Runtime, Lab, Sim, Telemetry & Studio)

**Use when:** Scaffolding a Stage 4 toy, wiring live `ludic.tuning.json` sliders, running headless balance simulations, probing existing games, ingesting playtest telemetry bundles, or launching `ludic studio`.

## Quick Commands

- **Read-only audit probe:** `ludic probe --dir <game>` (also runs `scope-check` for Stages 1–4).
- **Stage 4 toy starter:** `ludic scaffold --template web-canvas|godot|unity --dir <dir> --name "..."`
- **Live tuning & variants:** `ludic tuning-init` → `ludic tuning-validate` → `ludic tuning-diff --a default --b A` → `ludic tuning-promote --variant A`
- **Headless bot sim & CI regression:** `ludic sim <sim.mjs> --runs 50 --baseline <base.json> --out <cur.json>`
- **Playtest telemetry:** `ludic playtest-analyze <bundle.json>` and `ludic playtest-ingest <bundle.json> --observer "..."`
- **Local Studio & MCP:** `ludic studio --dir <game> --port 4173` and `ludic-mcp`

## Guardrails

1. Read `handbook/methods/ludic-workbench.md` (`LUDIC-M06`) when first wiring runtime bridges or telemetry.
2. Never treat `source: "bot"` telemetry or `ludic sim` runs as `human_only` playtest evidence.
3. Keep `ludic probe` strictly read-only on non-adopted codebases.
