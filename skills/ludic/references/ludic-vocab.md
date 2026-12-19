# Playbook: `ludic-vocab` (Prompt Composer, Vocabulary Discovery & Craft Learning)

**Use when:** A creator describes what they want—or what feels wrong—in plain, non-designer English and wants Ludic to produce a sharp, practitioner-termed prompt they can run with `yes` (or paste into any AI); asks *"what is this called?"* or *"teach me the language"*; wants to discover unknown possibilities; or wants to turn an idea into a testable Mechanic Card.

**Read first:** run `ludic taste` and follow what it prints (`LUDIC-M11`).

## Guardrails

- **Read-only until confirmed:** Drafting a prompt, explaining terms, or exploring possibilities NEVER edits game code, installs dependencies, or changes architecture. Only a separate follow-up confirmation from the user (`yes`, `run`, or explicit approval) starts execution.
- **Choose from the index, then open only your picks:** Read `ludic vocab --index` (MCP `ludic_vocab` with `index: true`), one line per entry (about 2k tokens), and choose the 1–3 entries that match the creator's request by meaning, then open each with `ludic vocab --id`. Keyword lookup (`ludic vocab "<words>"`, `ludic prompt`) is a quick first pass but misses feelings and complaints phrased in other words. Never load `handbook/vocabulary/` in bulk (`LUDIC-V00`).
- **Outcome first, terms as leads:** Preserve the user's plain-English goal as the target and frame matched craft terms as *leads to consider*, never feature checklists or rigid mandates. Keep short requests short—do not inflate them into walls of boilerplate or invent magic numbers.
- **Spell entries and loose matches:** When the top entry has *Decisions to make*, ask the creator those questions in plain words before building, and offer its *Versions to try* as playable alternatives rather than picking one silently. When the lookup labels its matches loose (`coverage: "weak"`), treat them as leads only and check the index: if no entry fits, name the technique you would use and say plainly that Ludic's vocabulary does not cover it yet.
- **Respect context & originality:** Auto-pull project context (`genre`, `engine`, `stage`) read-only from `ludic/STATE.json` when present, flag 2D/3D/genre/stage misfits explicitly (`LUDIC-P08`, `LUDIC-M04`), and never copy distinctive third-party IP, characters, assets, or levels. Do not intercept a user's explicit invocation of an external prompt-rewriting skill.

## Procedures (Pick the One Matching the User's Need)

### 1. Plain English → Ready-to-Send Prompt (`/ludic prompt`)
For a place, look or cinematic, use `ludic prompt "<brief>" --json` first. If `scene` is present, use its assignment in place of the vocabulary search in step 1. Check the match by meaning against `ludic prompt --scene list`. Use `--target none` for the creator's own images. Keep one specific visual property, an original action and the check that would reveal a miss. See scene direction (`handbook/methods/scene-direction.md`, `LUDIC-M21`) and visual targets (`handbook/methods/scene-targets.md`, `LUDIC-M22`). Continue with steps 2–5, preserving the creator's requested mode.

1. Choose the entries from `ludic vocab --index` first, then run `ludic prompt "<user's plain-English description>"` (or MCP `ludic_prompt`, passing `--dimension`, `--mode`, or `--dir` when known). Keyword leads are confidently wrong for some feelings and complaints: if they differ from your index picks, open your picks with `--id` and use those, including their decisions, instead.
2. If a single material design choice is genuinely ambiguous and changes the outcome, ask **one** short clarifying question and stop before drafting.
3. Refine the composed prompt cleanly in the user's voice: preserve their outcome, keep the 1–3 strongest practitioner terms as leads, include only the essential context guardrail (especially any 2D/3D/stage misfit caution) and technical-vs.-human verification split, and keep it concise.
4. Present the finished prompt cleanly on its own. Below a blank line (outside the copyable prompt), add:
   `Reply "yes" or "run" to execute this now, tell me what to adjust, or copy it into any AI.`
5. **If the user replies `yes` or `run` in the next turn:** Execute it under Ludic's normal rules—checkpoint first (`ludic checkpoint`), inspect existing code/engine facilities, implement the smallest testable slice with tunable hypotheses, verify technically before/after, and state clearly what still needs hands-on human feel testing (`LUDIC-P13`).

### 2. "What is this mechanic called?" / "I saw an interaction I liked"
1. Choose candidates from `ludic vocab --index`, then open them with `ludic vocab --id VOC-XXX` (a keyword search, `ludic vocab "<description>"` with `--genre`, `--dimension`, `--stage`, is a quick cross-check).
2. Restate the player experience in plain English, present the **2–3 most relevant terms** with what each changes, when it hurts a game, tradeoffs, and epistemic footing (`LUDIC-H02`), and ask at most 2–3 clarifying questions without editing code. When visual framing, timing, or motion feel is hard to picture in text alone, offer to demonstrate 2–3 controlled alternatives cheaply (`LUDIC-M19`) or as tunable variants in a Stage 4 toy.

### 3. "What possibilities am I not thinking of?" / "Help me add depth"
1. Run `ludic vocab --explore --genre <g> --dimension <d> --feeling <f> --stage <s>` (or `--related <VOC-ID>` around an existing core mechanic).
2. Recommend 2–3 high-leverage possibilities adapted to existing verbs (`LUDIC-P04`), explicitly call out inapplicable/premature techniques to skip (`inapplicable_guardrails`), and suggest the cheapest reversible experiment (`LUDIC-M01`).

### 4. "Teach me the craft" / Mechanic Card Specification
1. Retrieve only the target concept via `ludic vocab` and teach in four short beats: plain-English outcome, one small original example, when it makes a game worse + commonly confused terms, and an invitation for the creator to describe their own version.
2. When specifying a mechanic for Stage 3–4, draft a concise **Mechanic Card** (`starter/templates/mechanics-spec.md`) keeping player-facing behavior and acceptance criteria separate from technical implementation options.
