---
id: LUDIC-M01
title: Ludic Lab — Hypothesis-Driven Experimentation
category: method
license: CC-BY-4.0
stages: [1, 3, 4, 5, 6, 7, 8, 9]
summary: First-class experimentation framework for testing risky assumptions cheaply and comparing variants without duplicating projects.
---

# Ludic Lab (`LUDIC-M01`)

Ludic treats experiments as first-class artifacts. Instead of arguing in the abstract or cloning an entire codebase for every idea, test the riskiest assumption using the cheapest discriminating variant.

## Experiment Record Structure

Every meaningful experiment uses [experiment-record.md](../../starter/templates/experiment-record.md) and logs summary metadata in `ludic/STATE.json`:

| Area | Required Fields |
| :--- | :--- |
| **Purpose** | Unique ID (`EXP-001`), hypothesis, underlying assumption, reason for testing, expected player behavior |
| **Design** | Independent variable, controlled variables, variants (A/B/C), evaluation method, **pre-set success criteria**, implementation cost |
| **Evidence** | Observations, results, limitations, confidence |
| **Decision** | Decision (`adopt` / `iterate` / `reject` / `pivot`), learning, follow-up experiment |

## Cheap Comparison Techniques

- **Configuration-driven tuning:** Expose movement curves, timings, cooldowns, and camera damping in a JSON/debug panel.
- **Feature flags & variant toggles:** Switch between Variant A and B inside one sandbox build with a hotkey.
- **Deterministic seeds & input replays:** Replay identical encounters or physics sequences after tuning changes.
- **Isolated scenario rooms & simulation harnesses:** Test economy balance or combat diversity in headless scripts or single-room fixtures before building full levels.
- **Symptom diagnosis & matched comparisons:** Narrow vague complaints with [`LUDIC-M13`](diagnostic-field-guide.md) (`ludic diagnose`) and capture side-by-side before/after evidence with [`LUDIC-M17`](visual-comparison.md) (`ludic compare`).

## Prioritizing What to Test

Rank candidate experiments by:
$$\text{Priority} \propto \frac{\text{Information Value} \times \text{Risk if Wrong}}{\text{Implementation Cost}}$$

Always test the **most fatal assumption** first. When an experiment disproves a hypothesis, discard the branch cleanly while preserving the lesson in `ludic/EXPERIMENTS.md` and `ludic/DECISIONS.md` so future sessions never repeat the dead end.
