---
id: LUDIC-F01
title: MDA, Three Cs, and Systems-Driven Design
category: framework
license: CC-BY-4.0
stages: [2, 3, 4, 5]
summary: Connecting designer-built Mechanics, emergent Dynamics, and player-felt Aesthetics with Character, Camera, and Controls.
---

# MDA, Three Cs, and Systems-Driven Design

## 1. Mechanics, Dynamics, Aesthetics (MDA)

*Epistemic status: Formal design framework (Hunicke, LeBlanc, & Zubek, 2004).*

- **Mechanics:** The concrete rules, verbs, data structures, and algorithms you write in code.
- **Dynamics:** The runtime behaviors and strategies that emerge when players and mechanics interact over time.
- **Aesthetics:** The desirable emotional responses evoked in the player (e.g., sensation, challenge, discovery, fellowship, submission, narrative, fantasy, expression).

**Design direction vs. player direction:** Designers write **Mechanics** to produce **Dynamics** that evoke **Aesthetics**, whereas players experience **Aesthetics** first and infer **Mechanics** backward. In Stage 2 ([Experience Design](../lifecycle/S02-experience-design.md)), start from **Aesthetics**; in Stage 3 ([Mechanics Design](../lifecycle/S03-mechanics-design.md)), ask which minimal **Mechanics** generate the right **Dynamics**.

**Limitations:** MDA can under-specify tactile controller response and linear narrative pacing; pair it with Game Feel ([`LUDIC-F02`](fun-lenses-feel-chemistry.md)) and Emotional Rhythm ([`LUDIC-P06`](../principles/P06-emotional-rhythm.md)).

## 2. The Three Cs (Character, Camera, Controls)

*Epistemic status: Practitioner heuristic widely used across 3D/2D action, platformer, and simulation studios.*

1. **Character (or Avatar/Entity):** How the player's presence occupies space, signals intent, animates state changes, and conveys weight.
2. **Camera (or Viewport/Interface):** What the player can perceive at the exact moment a decision is required.
3. **Controls (Input Mapping & Response):** How physical input translates into action without fighting the player's mental model.

**Genre adaptation:** In a turn-based tactics or narrative game, "Character" becomes the player's controllable unit/cursor or conversational stance, "Camera" becomes board readability and UI hierarchy, and "Controls" becomes input economy (clicks, hotkeys, undo clarity).

## 3. Systems-Driven Design

*Epistemic status: Practitioner heuristic.*

Instead of scripting every encounter by hand, build consistent rules (physics, heat, noise, sightlines, economy) that interact reliably across the game world. Systems-driven design maximizes replayability and emergence ([`LUDIC-P04`](../principles/P04-mechanic-interactions.md)), **provided** edge cases remain legible and predictable to the player.
