# Installation, Upgrade, and Removal

Ludic requires **Node.js >= 18** for the deterministic CLI (`bin/ludic.mjs`) and **zero external packages** (`npm install` is unnecessary). Blender, Unity, Godot and Unreal are only needed for the commands that use them. Markdown files in `handbook/` and `starter/` require no runtime at all.

## Install

Clone or download the Ludic repository once:
```bash
git clone https://github.com/GregStarling/Ludic.git
```

Install the `/ludic` skill or adapter into a game project (or user home directory):
```bash
# Antigravity (project-local .agents/skills/ludic)
node /path/to/Ludic/bin/ludic.mjs install --target antigravity --scope project --dir /path/to/game

# Claude Code, Codex, Cursor, Copilot, or all
node /path/to/Ludic/bin/ludic.mjs install --target all --scope project --dir /path/to/game

# User-global install (available across workspaces)
node /path/to/Ludic/bin/ludic.mjs install --target antigravity --scope user
```

A project install puts everything the skill needs in `.ludic/` (about 1 MB). Commit that folder with the skill: it holds no path from your computer, so it works for everyone on the team. Run commands from the game folder with `node .ludic/bin/ludic.mjs <command>`. A user install uses `~/.ludic/`.

If Git ignores some of these files, Ludic would not work for a teammate. `install` and `upgrade` then print a `warning` that names the rule, the file and line it is in, and the `git add --force` command that includes the files anyway. A copy that is already incomplete says which files are missing and how to repair it.

**What Ludic touches:**
- In shared files (`AGENTS.md`, `CLAUDE.md`, `.github/copilot-instructions.md`), Ludic writes only inside `<!-- LUDIC:START -->` ... `<!-- LUDIC:END -->` markers. Everything else stays exactly as it was, and uninstalling gives you back the original file.
- `.ludic/installed.json` lists the files that Ludic installed and the tools they are for. Upgrading and removing only touch those files. Notes or files that you add beside them are kept, and the output names them. Edits inside Ludic's own files are replaced by the next upgrade.
- If you already have a skill or rule named `ludic` that is not this one, or the place is a link, Ludic stops and installs nothing. Move or rename yours first.

## Connect the MCP tools

Add `--mcp` to `install` so the agent can call Ludic's tools (status, simulations, tuning) directly:
```bash
node /path/to/Ludic/bin/ludic.mjs install --target all --mcp --dir /path/to/game
```

Ludic adds one server named `ludic` to each tool's project config, next to the servers already there:

| Tool | File | Started with |
| :--- | :--- | :--- |
| Claude Code, Copilot (VS Code) | `.mcp.json` | `node ${CLAUDE_PROJECT_DIR:-.}/.ludic/bin/ludic-mcp.mjs` |
| Cursor | `.cursor/mcp.json` | `node ${workspaceFolder}/.ludic/bin/ludic-mcp.mjs` |
| Antigravity | `.agents/mcp_config.json` | `node .ludic/bin/ludic-mcp.mjs` |
| Codex | `.codex/config.toml` (trusted projects only) | `node .ludic/bin/ludic-mcp.mjs` |

Install then starts the server the way each file says, asks for its tools and prints how many it offers, or why it did not answer. It also prints the step left in each tool, such as approving the server in Claude Code or trusting the folder in Codex. The files hold no path from your computer, so commit them with `.ludic/`. Antigravity's and Codex's documentation do not say which folder they start a server in. Their entries work when the agent starts it in the project folder.

- A file that is not valid JSON (for example one with comments), a `ludic` server that Ludic did not write, or a Codex file that defines `mcp_servers` inline is left unchanged. Install prints the text to add yourself.
- `upgrade` refreshes the entries that are there. Without `--mcp`, `install` writes no config and prints one line saying how to turn it on.
- `uninstall` removes only Ludic's entry, and the file only when that entry was all it held. A JSON file is written again with its own indent, so its settings come back unchanged but short lists may be spread over several lines. Claude Code and Copilot share `.mcp.json`, so the entry stays until both are removed.
- With `--scope user`, Ludic does not edit your agent's own settings in your home folder. It prints the exact text or command to add.

Sources for each format are listed in [adapters/COMPATIBILITY.md](../adapters/COMPATIBILITY.md#mcp-configs).

## Upgrade

Pull the latest `Ludic` repository, then run `upgrade`. It finds the tools you installed Ludic for, so `--target` is not needed. If the game's records use an older format, `upgrade` converts them and keeps the original in `ludic/backups/`. Ludic refuses records from a newer version and leaves them unchanged:
```bash
git -C /path/to/Ludic pull --ff-only
node /path/to/Ludic/bin/ludic.mjs upgrade --dir /path/to/game
```

## Uninstall

Removes Ludic's skill, Cursor rule and marked instruction block, and `.ludic/` with the last tool. Your game files and the `ludic/` project documents stay:
```bash
# From every tool it is installed for
node /path/to/Ludic/bin/ludic.mjs uninstall --dir /path/to/game

# From one tool
node /path/to/Ludic/bin/ludic.mjs uninstall --target cursor --dir /path/to/game
```

Antigravity, Cursor and Copilot share the folder `.agents/skills/ludic`, so it stays until the last of them is removed. Installs from before `installed.json` existed do not show whether Antigravity uses that folder. Ludic then keeps it and tells you how to remove it.
