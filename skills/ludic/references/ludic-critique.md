# Playbook: `ludic-critique` (Ludic Critic)

**Use when:** Running `/ludic critique`, asking *"What should I remove?"*, checking for creator/AI confirmation bias, or evaluating whether a direction is worth continuing.

**Read first:** run `ludic taste` and follow what it prints (`LUDIC-M11`).

## Procedure

1. Read `handbook/methods/ludic-critic.md` (`LUDIC-M03`).
2. **Isolate context where possible:** If your host environment supports spawning an independent fresh-context reviewer/subagent, pass **only**:
   - `ludic/VISION.md` (intended experience & non-goals)
   - `ludic/DESIGN.md` and actual build/code
   - Recorded playtest/experiment evidence
   - **Omit** optimistic chat history or creator rationalizations.
3. **Answer all 8 Critic questions explicitly** using `starter/templates/design-critique.md`:
   1. Weakest part / why players might quit
   2. Unsupported assumptions / alternative explanations
   3. What to remove / complexity vs. depth
   4. Extrinsic rewards masking weak play
   5. Creator or AI enthusiasm bias
   6. Choices conflicting with intended emotion
   7. Cheapest experiment to invalidate direction
   8. Worth continuing? (`proceed` / `simplify` / `redesign` / `pivot` / `abandon`)
4. **Fairness rule:** Preserve real strengths; never invent flaws just to sound critical.
