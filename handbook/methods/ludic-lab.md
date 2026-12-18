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
- **Motion sketches & previsualization (`LUDIC-M19`):** Use annotated frames, key-pose strips, or repeatable short motion sketches to resolve framing, readability, or timing questions cheaply—and switch immediately to an interactive prototype whenever player input, feel, or agency is the variable under test.

## Prioritizing What to Test

Rank candidate experiments by:
$$\text{Priority} \propto \frac{\text{Information Value} \times \text{Risk if Wrong}}{\text{Implementation Cost}}$$

Always test the **most fatal assumption** first. When an experiment disproves a hypothesis, discard the branch cleanly while preserving the lesson in `ludic/EXPERIMENTS.md` and `ludic/DECISIONS.md` so future sessions never repeat the dead end.

## Playtest-to-Task & Bounded AI-Assisted Refinement

Speed of iteration only helps when playtesting drives clear, bounded experiments instead of endless unguided tweaking:

1. **Capture context without heavy instrumentation:** Log manual or telemetry-backed observations with `ludic playtest` (build, scene, inputs, game state, expected experience) while separating **direct observations**, **possible diagnoses**, **subjective preferences**, and **proposed changes**.
2. **Generate a scoped agent task:** Run `ludic playtest-task <PT-ID>` (or use Studio's Playtests tab / MCP `ludic_playtest_task`) to connect the observation to diagnostic leads (`LUDIC-M13`), craft vocabulary (`LUDIC-V00`), protected creative intent (`LUDIC-M07`), and living exemplar invariants (`LUDIC-M16`).
3. **Bound every refinement loop:** Before editing, save a reversible baseline (`ludic checkpoint --label "..."`), isolate one variable, set an explicit **attempt limit** (`--max-attempts 3`), define **stopping conditions**, and list required **side-effect/regression checks** (`ludic verify-play`, `ludic feel`, `ludic sim --baseline`). Log each try with `ludic experiment-attempt`; when the limit is hit, stop and present evidence to the creator.
4. **Judge feel separately from proxies:** Automated checks confirm functional behavior and non-regression, not whether the game feels better. If an automated metric improves while human feel worsens, reject the change explicitly (`ludic experiment-conclude <EXP-ID> --decision reject_proxy_mismatch`) and restore the baseline (`ludic checkpoint-restore`).
