---
id: LUDIC-M06
title: Ludic Workbench — Live Tuning, Probes, Simulation & Telemetry
category: method
license: CC-BY-4.0
stages: [4, 5, 6, 7, 8, 9]
summary: Operational toolchain connecting Ludic design discipline to live game runtimes, headless bots, static engine probes, and human playtest bundles.
---

# Ludic Workbench (`LUDIC-M06`)

Ludic Workbench turns methodology guidance into runnable, zero-dependency engineering tools while keeping `human_only` validation strictly protected (`LUDIC-P13`).

## Workbench Modules

| Module | CLI / MCP | Purpose |
| :--- | :--- | :--- |
| **Live Tuning & A/B Lab** | `ludic tuning-init`, `ludic tuning-diff`, `ludic tuning-promote` | Declarative `ludic.tuning.json` sliders, A/B/C variants, blind A/B testing, and winner promotion into `DECISIONS.md`. |
| **Runtime Bridges** | `runtime/web`, `runtime/godot`, `runtime/unity` | Drop-in SDKs for live HUD tuning, procedural SFX (`ludic-sfx.js`), deterministic input replay, and behavioral telemetry. |
| **Behavioral Telemetry** | `ludic playtest-analyze`, `ludic playtest-ingest` | Computes median first-action, retry friction, hesitation spikes, death hotspots, and voluntary replay rates. Non-human (`bot`) bundles never satisfy `human_only` gates. |
| **Headless Bot Simulator** | `ludic sim <sim-module.mjs>` | Runs `random`, `greedy`, `cautious`, `aggressive`, and `noop` bots to catch crashes, soft-locks, impossible loops, and dominant strategies before human playtests. |
| **Engine & Scope Probes** | `ludic probe`, `ludic scope-check` | Read-only static inspection for Web, Godot, and Unity (missing delta-time, instant-snap motion, slow retries, unclamped shake, oversized assets, Stage 1–4 scope creep). |
| **Stage 4 Scaffolds** | `ludic scaffold --template ...` | Generates self-contained `web-canvas`, `godot`, or `unity` greybox prototypes with fixed timesteps and live tuning. |
| **Local Studio & MCP** | `ludic studio`, `ludic-mcp` | Local browser dashboard (`127.0.0.1:4173`) and stdio JSON-RPC 2.0 MCP server. |
