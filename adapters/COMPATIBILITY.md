# Compatibility & Installation Matrix

Ludic starts with universal Markdown (`handbook/`, `starter/`) and deterministic Node.js ESM (`>=18`) tooling (`bin/ludic.mjs`), paired with lightweight adapters for major AI coding environments.

| Environment | Support Mode | Invocation Syntax | Install Scope & Target | Verification Status |
| :--- | :--- | :--- | :--- | :--- |
| **Antigravity** | Native skill (`SKILL.md` + `references/`) | `/ludic` or natural language | `.agents/skills/ludic` (`--target antigravity`) | **Linted & install-tested** in this repo; live Antigravity runtime invocation documented |
| **Claude Code** | Native skill + `CLAUDE.md` pointer | `/ludic` or natural language | `.claude/skills/ludic` + marked `CLAUDE.md` block (`--target claude`) | **Install-tested** in temp fixtures; live `claude` session triggering not run in this environment |
| **Codex** | Native skill + `AGENTS.md` pointer | `$ludic` or `"Run Ludic: ..."` | `.codex/skills/ludic` + marked `AGENTS.md` block (`--target codex`) | **Install-tested** in temp fixtures; live Codex session triggering not run |
| **Cursor** | Adapter rule (`.cursor/rules/ludic.mdc`) + skill copy | `"Run Ludic: ..."` or natural language | `.cursor/rules/ludic.mdc` + `.agents/skills/ludic` (`--target cursor`) | **Install-tested** in temp fixtures; live Cursor IDE invocation not run |
| **GitHub Copilot** | Adapter instructions (`.github/copilot-instructions.md`) | `"Run Ludic: ..."` or natural language | Marked block in `.github/copilot-instructions.md` (`--target copilot`) | **Install-tested** in temp fixtures; live Copilot Chat invocation not run |
| **No AI (Human-only)** | Native Markdown + optional CLI | Read `handbook/INDEX.md` & `starter/`; run `ludic` CLI | Any OS / editor (`adapters/standalone/README.md`) | **CLI & Markdown verified** directly |
