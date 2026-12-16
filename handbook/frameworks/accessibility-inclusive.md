---
id: LUDIC-F07
title: Accessibility and Inclusive Game Design
category: framework
license: CC-BY-4.0
stages: [2, 3, 5, 8, 9]
summary: Removing unintentional barriers using Game Accessibility Guidelines, Xbox Accessibility Guidelines, and AbleGamers APX.
---

# Accessibility and Inclusive Design

*Epistemic status: Practitioner standards (Game Accessibility Guidelines, Microsoft Xbox Accessibility Guidelines, AbleGamers APX).*

Accessibility is not a late-stage compliance checkbox—decisions made in Stage 3 (input model, timing windows, contrast, text size, audio cues) determine how cleanly a game can welcome diverse players without breaking its core challenge.

## Three Complementary References

1. **Game Accessibility Guidelines ([gameaccessibilityguidelines.com](https://gameaccessibilityguidelines.com/)):** Organizes practical steps into **Basic**, **Intermediate**, and **Advanced** tiers across Motor, Cognitive, Vision, Hearing, and Speech.
2. **Xbox Accessibility Guidelines (XAGs):** Concrete, testable engineering targets (minimum readable font scales, color-contrast ratios, full control remapping, subtitle formatting, toggle vs. hold options, haptic intensity controls).
3. **AbleGamers APX ([accessible.games](https://accessible.games/)):** Separates **Access** (can the player perceive state and physically execute inputs?) from **Challenge** (cognitive/skill puzzles intended by the designer).

## High-Leverage Baseline Practices

- **Redundant signaling:** Never rely on color alone or audio alone for critical gameplay state (pair color + shape/icon + sound/caption).
- **Input flexibility:** Support full remapping, hold-to-toggle options, and sensitivity tuning.
- **Readable defaults:** Legible UI typography, high-contrast interactive elements, and optional screen-shake / motion reduction.
- **Separate difficulty from access:** Allow players to tune timing forgiveness or input assistance without insulting or spoiling the core experience.
