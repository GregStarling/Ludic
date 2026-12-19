# Ludic

> **The craft of making games worth playing.** ([ludic.design](https://ludic.design))  
> **Guiding philosophy:** *Find the Fun.*

Ludic is a free, independently maintained game design and development methodology for solo creators, studios, and AI coding agents. It requires no accounts, subscriptions, telemetry, or proprietary backend, and imposes zero restrictions on private or commercial games.

## Core Directive

> **At every stage, identify the most important assumption that could make this game unsuccessful, then find the cheapest possible way to test it.**

## Four Interconnected Components

| Component | License | Responsibility |
| :--- | :--- | :--- |
| **[Ludic Handbook](handbook/INDEX.md)** | [CC BY 4.0](LICENSE-CC-BY-4.0) | Modular, primary-sourced game design reference library usable standalone or on demand |
| **[Ludic Director](skills/ludic/SKILL.md)** | [MIT](LICENSE-MIT) | Primary `/ludic` skill routing stages, audits, experiments, critiques, and continuity |
| **[Ludic Workbench](handbook/methods/ludic-workbench.md)** | [MIT](LICENSE-MIT) | **The Playtable** ([Studio](studio/index.html) 3-room `Play / Watch / Judge` workbench in Daylight & Warm Darkroom), live `ludic.tuning.json` overlay, Web/Godot/Unity/Unreal [runtime bridges](runtime/README.md), headless bot sim, read-only `ludic xray` & probes, [builds, speed and release checks](handbook/methods/build-and-release.md), and `ludic mcp` |
| **[Ludic Starter](starter/project/STATE.template.json)** | [MIT](LICENSE-MIT) | Safe project initialization, templates, and deterministic state/scorecard CLI (`bin/ludic.mjs`) |

## Three Ways to Use Ludic

1. **Create:** Guide a new game from Discovery through Release (`9` non-linear stages, `lightweight` to `full` scale).
2. **Audit:** Run `/ludic audit` on any existing game—read-only, without modifying code or requiring Ludic adoption.
3. **Learn:** Read the [Ludic Handbook](handbook/INDEX.md) directly—zero AI agent required.

## Quick Start

- **Quick Start Guide:** [docs/QUICKSTART.md](docs/QUICKSTART.md)
- **Install, Upgrade & Remove:** [docs/INSTALL.md](docs/INSTALL.md)
- **Commands & Natural Language:** [docs/COMMANDS.md](docs/COMMANDS.md)
- **Example Walkthroughs:**
  - [Ripple (short-session touch sensory puzzle)](docs/walkthroughs/01-ripple-sensory-puzzle.md)
  - [Ashfall Protocol (tactical & narrative game)](docs/walkthroughs/02-ashfall-tactical-narrative.md)
  - [Motion Sketches, Controlled Comparisons & Seeing vs. Playing](docs/walkthroughs/03-motion-sketches-and-comparisons.md)
  - [Build a beautiful browser world from one playable street](docs/walkthroughs/04-playable-worlds.md)
- **Compatibility Matrix:** [adapters/COMPATIBILITY.md](adapters/COMPATIBILITY.md)
- **Licensing Details:** [LICENSE.md](LICENSE.md)
