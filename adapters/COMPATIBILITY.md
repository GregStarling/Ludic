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

## MCP configs

`ludic install --mcp` writes these files. Each format was checked against the agent's documentation on 2026-12-17.

| Environment | Project file | User level (printed, never edited) | Source |
| :--- | :--- | :--- | :--- |
| **Claude Code** | `.mcp.json`, `mcpServers`, `${VAR:-default}` expanded | `claude mcp add-json --scope user` | [Claude Code: MCP](https://code.claude.com/docs/en/mcp) |
| **GitHub Copilot (VS Code)** | `.mcp.json` at the workspace root, `mcpServers`, `${VAR:-default}` expanded. `.vscode/mcp.json` is the older, deprecated form | VS Code's MCP settings (**unconfirmed**: no fixed user file is documented) | [VS Code: MCP configuration reference](https://code.visualstudio.com/docs/agents/reference/mcp-configuration) |
| **Cursor** | `.cursor/mcp.json`, `mcpServers`, `${workspaceFolder}` expanded | `~/.cursor/mcp.json` | `cursor.com/docs/context/mcp`, which now redirects to [docs.grok.com/build/agents-window/mcp](https://docs.grok.com/build/agents-window/mcp) under the name Grok Build |
| **Antigravity** | `.agents/mcp_config.json`, `mcpServers`. No variables documented, and the start folder is not stated: **unconfirmed** that a relative path works | `~/.gemini/config/mcp_config.json` (pages differ; use "View raw config") | [Antigravity: MCP](https://antigravity.google/docs/mcp) |
| **Codex** | `.codex/config.toml`, `[mcp_servers.ludic]`, read in trusted projects only. The start folder is not stated: **unconfirmed** that a relative path works | `~/.codex/config.toml` | [Codex: MCP](https://developers.openai.com/codex/mcp), which redirects to learn.chatgpt.com |
