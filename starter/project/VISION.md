# {{GAME_NAME}} — Vision

- **Genre:** {{GENRE}}
- **Platform:** {{PLATFORM}}
- **Engine:** {{ENGINE}}
- **Created:** {{DATE}}

## 1. Concept & Target Audience
- **One-line hook:** _What makes this game worth trying?_
- **Intended player:** _Who is this for, and what session length fits their life?_
- **Comparable games & differentiation:** _What references apply, and how is this distinct?_

## 2. Peak Experience Moment (`LUDIC-P01`)
_Describe the single most memorable 30-second moment that will make a player love this game._

_The bar for great (`LUDIC-M10`) holds this moment, the player and the published game to measure up to, with the results that count. Write it with `ludic bar-set` before Stage 4. `ludic bar` shows how._

## 3. Target Emotions & Feel (`LUDIC-P07`)
- **Primary feelings:** _e.g. "Tense, fragile relief after planning a tight escape" (avoid vague words like "fun" or "exciting")_
- **Mechanical & sensory enforcement:** _e.g. "Lantern oil drains steadily and takes 1.8s to refill; footsteps echo in tight halls"_
- **Anti-feelings (what it must never feel like):** _e.g. "Effortless power fantasy, frantic arcade spam, checklist chores"_

## 4. Design Pillars & Protected Commitments (3–5)
_Mark what is **protected** (must survive iteration—including deliberate friction or unusual controls), **negotiable** (free to tune), or **unresolved** (open to explore). Never protect bugs or inaccessible behavior. Save structured intent with `ludic intent-set` / `ludic intent-add` so AI prompts and handoffs preserve it._
1. _e.g. [Protected / Intentional Departure] Deliberate 1.8s lantern refill creates vulnerability (not an input bug; still cancels cleanly on dodge)._
2. _e.g. [Protected / Pillar] Every tool solves both traversal and puzzle problems._
3. _e.g. [Negotiable] Enemy patrol speed and room count can flex based on playtests._

## 5. Explicit Non-Goals (What This Game Must NOT Become)
- _e.g. No minimap or glowing GPS line; players navigate by landmarks and sound._
- _e.g. No randomized loot rarity tiers or daily login rewards._
