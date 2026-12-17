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

- **Mechanics:** The rules, verbs and data that you write.
- **Dynamics:** The behavior that emerges when players and mechanics interact.
- **Aesthetics:** The emotional response (sensation, fantasy, narrative, challenge, fellowship, discovery, expression, submission).

You can write only **Mechanics**, while players feel **Aesthetics** first. So choose the **Aesthetics** in Stage 2 ([Experience Design](../lifecycle/S02-experience-design.md)), and in Stage 3 ([Mechanics Design](../lifecycle/S03-mechanics-design.md)) the fewest **Mechanics** whose **Dynamics** lead there.

**Limitations:** MDA says little about controller response and linear story pacing. Use [`LUDIC-F02`](fun-lenses-feel-chemistry.md) and [`LUDIC-P06`](../principles/P06-emotional-rhythm.md) for those.

## 2. The Three Cs (Character, Camera, Controls)

*Epistemic status: Practitioner heuristic widely used across 3D/2D action, platformer, and simulation studios.*

1. **Character (or Avatar/Entity):** How the player's presence takes up space, signals intent and conveys weight.
2. **Camera (or Viewport/Interface):** What the player can perceive when a decision is required.
3. **Controls (Input Mapping & Response):** How input becomes action without fighting the player's mental model.

**Genre adaptation:** In a tactics or narrative game, "Character" is the controllable unit, cursor or conversational stance, "Camera" is board readability and UI hierarchy, and "Controls" is input economy (clicks, hotkeys, undo).

## 3. Systems-Driven Design

*Epistemic status: Practitioner heuristic.*

Prefer consistent rules (physics, heat, noise, sightlines, economy) to a script for each encounter ([`LUDIC-P04`](../principles/P04-mechanic-interactions.md)), **provided** that players can predict the edge cases.
