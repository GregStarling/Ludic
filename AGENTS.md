# Ludic Repository Agent Instructions

This repository contains the **Ludic** methodology (`ludic.design`):

- `handbook/` — Single authoritative educational reference library (CC BY 4.0).
- `skills/ludic/` — Ludic Director (`/ludic`) skill and on-demand specialist playbooks (MIT).
- `starter/` — Ludic Starter project files, templates, and JSON schemas (MIT).
- `src/` & `bin/` — Zero-dependency Node.js ESM workflow engine, Workbench CLI (`bin/ludic.mjs`), and MCP server (`bin/ludic-mcp.mjs`) (MIT).
- `runtime/` & `studio/` — Drop-in Web/Godot/Unity runtime bridges and local browser Workbench UI (MIT).
- `adapters/` — Environment-specific setup guides and snippets (MIT).
- `docs/` — Quick start, install, command reference, and contrasting walkthroughs.
- `tests/` — Fixtures, behavioral scenarios, and `node --test` verification suites.

## Working Conventions

1. **Zero external dependencies:** Do not add npm dependencies or build steps.
2. **Single source of design truth:** Update `handbook/` first; never duplicate long handbook prose into `skills/ludic/` or `starter/`. Link by path or stable ID (`LUDIC-*`).
3. **Deterministic verification:** Run `npm test` and `npm run verify-handbook` after changes.
4. **Skill hygiene:** Keep `skills/ludic/SKILL.md` under 500 lines, keep all skill references one level deep in `skills/ludic/references/`, include `## Contents` at the top of any reference over 100 lines, and avoid reference-to-reference links.
