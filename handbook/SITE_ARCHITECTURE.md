---
id: LUDIC-H03
title: Content Architecture for ludic.design
category: architecture
license: CC-BY-4.0
stages: [1, 2, 3, 4, 5, 6, 7, 8, 9]
summary: Single-source-of-truth content contract enabling ludic.design, AI skills, and standalone downloads from handbook/.
---

# Content Architecture (`ludic.design`)

The `handbook/` directory is the **single authoritative source** for all Ludic design knowledge. Website construction and deployment are outside this repository's runtime tooling, so the Markdown corpus is structured for direct static-site ingestion without duplicating text.

## Authoritative Source Contract

Every Markdown file under `handbook/` uses YAML frontmatter with:

```yaml
---
id: LUDIC-P03
title: Build a Toy Before Building a Game
category: principle   # overview | philosophy | sources | architecture | framework | principle | lifecycle | method | vocabulary
license: CC-BY-4.0
stages: [3, 4]        # applicable lifecycle stages 1..9
summary: One-sentence description for search indexes and progressive disclosure.
---
```

## Multi-Channel Reuse from One Source

| Consumer | How It Reads `handbook/` |
| :--- | :--- |
| **ludic.design static site** | Parses frontmatter (`id`, `title`, `category`, `stages`, `summary`) to build navigation trees, stage filters, and client-side search indexes. |
| **Human standalone reader** | Browses `handbook/INDEX.md` and clicks standard relative Markdown links—zero tooling required. |
| **AI agent (`/ludic`)** | Loads `skills/ludic/SKILL.md` + one specialist playbook, then reads only the exact `LUDIC-*` handbook entry needed for the active decision. |
| **Downloadable checklists & rubrics** | Bundles `starter/templates/` (MIT) with cross-referenced `LUDIC-*` IDs pointing back to `handbook/` (CC BY 4.0). |

## URL Mapping Convention for `ludic.design`

- `handbook/INDEX.md` → `/`
- `handbook/PHILOSOPHY.md` → `/philosophy`
- `handbook/frameworks/<slug>.md` → `/frameworks/<slug>`
- `handbook/principles/<slug>.md` → `/principles/<slug>`
- `handbook/lifecycle/<slug>.md` → `/lifecycle/<slug>`
- `handbook/methods/<slug>.md` → `/methods/<slug>`
- `handbook/vocabulary/<slug>.md` → `/vocabulary/<slug>`
- Stable ID redirect support: `/id/LUDIC-P03` → `/principles/P03-toy-before-game`
