# Mechanics Specification (Stage 3 • `LUDIC-S03`)

## Primary & Secondary Verbs
- **Primary verbs (used every 10 seconds):**
- **Secondary verbs (tactical / situational):**

## Next-Ten-Seconds Specification (`LUDIC-P02`)
- **Immediate goal:**
- **Available choices & tradeoffs:**
- **Input mapping:**
- **Camera / viewport information:**
- **Consequence feedback:**

## Three Cs (`LUDIC-F01`)
- **Character / Avatar:**
- **Camera / Interface:**
- **Controls & Input Economy:**

## Failure, Recovery & Retry (`LUDIC-P05`)
- **Failure triggers:**
- **Causal telegraph & feedback:**
- **Time-to-retry target:**

## Smallest Viable Stage 4 Toy (`LUDIC-P03`)
- **Included:**
- **Explicitly deferred:**

---

## Mechanic Card (Behavior Before Implementation • `LUDIC-V00`)

Repeat one card per core or newly proposed mechanic. Keep **player-facing behavior** separate from **technical implementation** so novices can review the experience cleanly and agents can pick the simplest engine facility.

- **Mechanic / Plain-English Intent:** _What should this accomplish or make the player feel?_
- **Player Action & Input:** _What does the player physically do, and what can they see?_
- **Eligible Target & Preconditions:** _What can it affect, and when is it allowed or blocked?_
- **State Behavior & Timing:** _What changes, and is it instant, held, delayed, interruptible, or window-based? (Describe feel qualitatively before guessing numbers.)_
- **Cost, Consequence & Feedback:** _What is spent or risked, and how does the player tell it is possible, underway, successful, or blocked?_
- **Interactions & Edge Cases:** _How does it interact with other verbs/rules? What happens on rapid repeat, cancel, moving target, pause, or restart?_
- **Tunable Hypotheses:** _Which 2–4 values stay exposed in `ludic.tuning.json` for side-by-side comparison?_
- **Unresolved Decisions & Out of Scope:** _What still needs testing, and what is explicitly NOT built yet?_
- **Acceptance Criteria:**
  - *Behavior test (technical):* _Observable, deterministic pass/fail conditions._
  - *Human evidence (playtest):* _What real players must experience or understand to judge whether it worked._
- **Candidate Implementation Options (Decoupled):** _Existing engine facilities first; simplest reversible approach._
