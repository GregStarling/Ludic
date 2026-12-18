# Mechanic Interaction Matrix (`LUDIC-P04`)

Map how every verb, element, or unit interacts with every other. Empty rows/columns reveal isolated features that add complexity without emergent depth.

| Element / Verb | Verb / Element A | Verb / Element B | Verb / Element C | Environment / State |
| :--- | :--- | :--- | :--- | :--- |
| **Verb / Element A** | Self-interaction? | | | |
| **Verb / Element B** | | Self-interaction? | | |
| **Verb / Element C** | | | Self-interaction? | |

## Removal Test Summary
- **Mechanic considered for removal:**
- **What collapses if removed?**
- **Keep / Merge / Cut decision:**

## Cross-System Seams & Relationship Tests (`LUDIC-M04`)
List critical subsystem pairings where components could work alone yet fail together, and define one targeted test for each seam:

| System Seam | Potential Conflict / Failure Mode | Targeted Relationship Test |
| :--- | :--- | :--- |
| **Movement ↔ Camera ↔ Geometry ↔ Animation** | _e.g. Tight doorway clips 3rd-person camera or attack animation locks movement too long_ | _Play tight corner + full combo at gameplay speed_ |
| **Combat Timing ↔ Telegraphs ↔ Enemy AI ↔ Recovery** | _e.g. Two enemies overlap unblockable attacks during recovery window_ | _Spawn pair in arena; verify readable escape path_ |
| **Layout ↔ Visibility ↔ Traversal ↔ Objectives** | _e.g. Objective landmark hidden behind foreground clutter_ | _First-time player navigation check without HUD arrows_ |
| **Economy ↔ Progression ↔ Dominant Strategies** | _e.g. Safe starter move outperforms risky upgrades_ | _Run greedy/one-button bot or stress run (`ludic sim`)_ |
| **Story State ↔ Dialogue ↔ Missions ↔ Agency** *(if applicable)* | _e.g. Mission assumes NPC is alive after player exiled them_ | _Exercise branch + save/reload against world-state ledger_ |
