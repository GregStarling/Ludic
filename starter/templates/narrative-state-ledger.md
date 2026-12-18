# Optional Narrative & World-State Ledger

> **Optional template:** Skip entirely for arcade, pure puzzle, sandbox, or systemic games that do not track story state, character knowledge, or persistent narrative consequences. Use it only when your game has story events, missions, characters, or player choices that must stay consistent across scenes.

## 1. Canonical World-State Facts & Persistent Consequences

Record facts that have happened and consequences that later scenes, dialogues, or missions must never contradict.

| Fact / Event ID | Trigger / Choice | What Changed in the World | Persistent Consequence (Must Hold Later) | Affected Scenes / Systems |
| :--- | :--- | :--- | :--- | :--- |
| `WORLD-01` | _e.g. Player flooded the lower bridge_ | _Bridge is impassable on foot_ | _NPCs cannot reference crossing it dry; ferry route unlocks_ | _Town square, Harbor mission, Act 2 dialog_ |

## 2. Character Knowledge Boundaries

Track who knows what—and when they learned it—to prevent omniscient NPCs or sudden amnesia.

| Character / Faction | Knows Initially | Learns When (Prerequisite Event) | Must NOT Know Before Prerequisite |
| :--- | :--- | :--- | :--- |
| _e.g. Harbor Master_ | _Lantern oil is scarce_ | _Only after `WORLD-01` or player report_ | _Cannot accuse player of flooding the bridge before news arrives_ |

## 3. Prerequisites, Reachability & State-Transition Invariants

- **Required prerequisites before milestone:** _List which state flags/events must be true before a mission or scene unlocks._
- **Impossible / contradictory states to forbid:** _e.g. An NPC cannot be simultaneously dead/exiled and handing out a later quest._
- **Guaranteed reachability:** _Confirm every intended story milestone remains reachable without erasing meaningful player agency._

## 4. Approved Voice, Tone & Negative Examples

| Character / Narrator | Approved Voice Example ("Sounds Like") | Negative Example ("Never Sounds Like") | Purposeful Departures / Restraints |
| :--- | :--- | :--- | :--- |
| _e.g. Watchman_ | _"Oil's thin tonight. Keep your wick low."_ | _"Welcome, adventurer! Check your quest log for 3 objectives!"_ | _Never explains lore unprompted; speaks in short warnings_ |

## 5. Branching or Procedural Narrative Guardrails (If Used)

- [ ] Generated or branched variations honor every canonical fact in Section 1 and knowledge boundary in Section 2.
- [ ] Consequential choices visibly persist across save/reload and subsequent scenes (`SYM-34`, `VOC-051`).
- [ ] Convergent paths (foldback) preserve distinct memory/acknowledgment rather than silently resetting player choices.
- [ ] Dynamic dialogue or procedural missions are used only where they strengthen the intended experience—not as a substitute for authored writing.
