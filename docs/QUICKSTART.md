# Quick Start

## 1. Start a New Game (`/ludic new`)

With an AI coding agent:
```text
/ludic new
```
Your agent first asks one game you love and one you dislike, and why, and where people will play it. Those answers steer every idea it pitches.

If the place itself is the attraction, try *“I want a beautiful harbor town to explore in a browser. Let me see the water for the first time as I round a corner.”* Ludic can help choose the first playable view and a way to test it. [See the world walkthrough](walkthroughs/04-playable-worlds.md).

Or via CLI in any directory (safe & idempotent; never overwrites existing files):
```bash
node /path/to/Ludic/bin/ludic.mjs init --dir /path/to/my-game --name "Ripple" --genre puzzle
```
This creates a self-contained `ludic/` folder containing `STATE.json` (authoritative mutable state), `VISION.md`, `DESIGN.md`, `ART.md`, `AUDIO.md`, `UI.md`, `STYLE.json`, `DECISIONS.md`, `EXPERIMENTS.md`, `PLAYTESTS.md`, plus generated views (`PROGRESS.md`, `HANDOFF.md`, `BACKLOG.md`, `CONTENT.md`).

For a 48-hour jam or tiny experiment, pass `--scale lightweight`.

## 2. Audit an Existing Game Without Adopting (`/ludic audit`)

Open any existing game project (even with zero docs or Ludic files) and ask:
```text
/ludic audit
```
or in natural language: *"Play this game and tell me why it isn't fun."*

Ludic defaults strictly to **read-only**: it inspects the project, launches and plays when feasible, runs a Ten-Second Audit, scores applicable dimensions via the Ludic Scorecard, and returns prioritized findings (`P0`–`P3`, `Experimental`) without modifying game files or creating `ludic/`.

## 3. Adopt an Existing Game (`/ludic adopt`)

When you want ongoing lifecycle tracking for an existing project, place it at its **demonstrated maturity** (Stages 1–9):
```bash
node /path/to/Ludic/bin/ludic.mjs adopt --dir /path/to/existing-game --stage 5 --name "Existing Game"
```

## 4. Build, Measure and Release (`/ludic ship`)

From the first prototype on, one command builds the game, starts the result and plays it:
```bash
node /path/to/Ludic/bin/ludic.mjs build --dir /path/to/my-game
```
When the game is nearly done, ask *"Get my game ready for itch.io."* Ludic makes a release without its own controls, checks its speed against your limits, and writes the list of what the store asks for. A person uploads and submits. See [Build, measure and release](../handbook/methods/build-and-release.md).

## 5. Learn Without AI

Open [handbook/INDEX.md](../handbook/INDEX.md) or browse [adapters/standalone/README.md](../adapters/standalone/README.md).
