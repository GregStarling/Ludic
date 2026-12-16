/**
 * Safe, idempotent installer / upgrader / uninstaller for Ludic across AI coding environments.
 * Never overwrites user-authored AGENTS.md, CLAUDE.md, or copilot-instructions.md content:
 * wraps Ludic's block in <!-- LUDIC:START --> / <!-- LUDIC:END --> markers.
 */

import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..");

const MARKER_START = "<!-- LUDIC:START -->";
const MARKER_END = "<!-- LUDIC:END -->";

export const INSTALL_TARGETS = ["antigravity", "claude", "codex", "cursor", "copilot"];

function copyDirRecursive(src, dest) {
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, entry.name);
    const d = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      copyDirRecursive(s, d);
    } else if (entry.isFile()) {
      fs.copyFileSync(s, d);
    }
  }
}

function removeDirIfExists(dir) {
  if (fs.existsSync(dir)) {
    fs.rmSync(dir, { recursive: true, force: true });
    return true;
  }
  return false;
}

function upsertMarkedBlock(filePath, blockBody) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const marked = `${MARKER_START}\n${blockBody.trim()}\n${MARKER_END}`;
  if (!fs.existsSync(filePath)) {
    fs.writeFileSync(filePath, marked + "\n", "utf8");
    return "created";
  }
  const existing = fs.readFileSync(filePath, "utf8");
  const startIdx = existing.indexOf(MARKER_START);
  const endIdx = existing.indexOf(MARKER_END);
  if (startIdx !== -1 && endIdx !== -1 && endIdx >= startIdx) {
    const before = existing.slice(0, startIdx).trimEnd();
    const after = existing.slice(endIdx + MARKER_END.length).trimStart();
    const parts = [before, marked, after].filter(Boolean);
    fs.writeFileSync(filePath, parts.join("\n\n") + "\n", "utf8");
    return "updated";
  }
  const sep = existing.endsWith("\n") ? "\n" : "\n\n";
  fs.writeFileSync(filePath, existing + sep + marked + "\n", "utf8");
  return "appended";
}

function removeMarkedBlock(filePath) {
  if (!fs.existsSync(filePath)) return "absent";
  const existing = fs.readFileSync(filePath, "utf8");
  const startIdx = existing.indexOf(MARKER_START);
  const endIdx = existing.indexOf(MARKER_END);
  if (startIdx === -1 || endIdx === -1 || endIdx < startIdx) return "not_present";
  const before = existing.slice(0, startIdx).trimEnd();
  const after = existing.slice(endIdx + MARKER_END.length).trimStart();
  const combined = [before, after].filter(Boolean).join("\n\n");
  if (!combined) {
    fs.rmSync(filePath);
    return "deleted_empty_file";
  }
  fs.writeFileSync(filePath, combined + "\n", "utf8");
  return "removed_block";
}

function getAgentsSnippet(ludicSkillRelPath) {
  const version = fs.readFileSync(path.join(REPO_ROOT, "VERSION"), "utf8").trim();
  return [
    `## Ludic Game Design Methodology (v${version})`,
    "",
    `- **Command / Skill:** \`/ludic\` (or \`$ludic\`) — see \`${ludicSkillRelPath}\``,
    `- **Natural language triggers:** "find the fun", "audit my game", "why isn't my game fun", "start a new game project with Ludic"`,
    `- **CLI helper (if installed in Ludic repo):** \`node ${path.join(REPO_ROOT, "bin", "ludic.mjs")} status\``,
    `- **Rule:** Never mark \`human_only\` playtest/enjoyment criteria complete without recorded human observation, and keep standalone \`/ludic audit\` read-only.`,
  ].join("\n");
}

function resolveInstallDestinations(target, scope, baseDir, homeDir) {
  if (scope === "project") {
    switch (target) {
      case "antigravity":
        return { skillDir: path.join(baseDir, ".agents", "skills", "ludic") };
      case "claude":
        return {
          skillDir: path.join(baseDir, ".claude", "skills", "ludic"),
          instructionFile: path.join(baseDir, "CLAUDE.md"),
          skillRef: ".claude/skills/ludic/SKILL.md",
        };
      case "codex":
        return {
          skillDir: path.join(baseDir, ".codex", "skills", "ludic"),
          instructionFile: path.join(baseDir, "AGENTS.md"),
          skillRef: ".codex/skills/ludic/SKILL.md",
        };
      case "cursor":
        return {
          ruleFile: path.join(baseDir, ".cursor", "rules", "ludic.mdc"),
          skillDir: path.join(baseDir, ".agents", "skills", "ludic"),
        };
      case "copilot":
        return {
          instructionFile: path.join(baseDir, ".github", "copilot-instructions.md"),
          skillDir: path.join(baseDir, ".agents", "skills", "ludic"),
          skillRef: ".agents/skills/ludic/SKILL.md",
        };
      default:
        throw new Error(`Unsupported target "${target}".`);
    }
  }
  // scope === "user"
  switch (target) {
    case "antigravity":
      return { skillDir: path.join(homeDir, ".agents", "skills", "ludic") };
    case "claude":
      return { skillDir: path.join(homeDir, ".claude", "skills", "ludic") };
    case "codex":
      return { skillDir: path.join(homeDir, ".codex", "skills", "ludic") };
    case "cursor":
      return { skillDir: path.join(homeDir, ".cursor", "skills", "ludic") };
    case "copilot":
      return { skillDir: path.join(homeDir, ".copilot", "skills", "ludic") };
    default:
      throw new Error(`Unsupported target "${target}".`);
  }
}

export function getMcpConfigSnippet() {
  return {
    mcpServers: {
      ludic: {
        command: "node",
        args: [path.join(REPO_ROOT, "bin", "ludic-mcp.mjs")],
      },
    },
  };
}

export function installLudic({ target = "antigravity", scope = "project", projectDir = process.cwd(), homeDir = os.homedir() } = {}) {
  const targets = target === "all" ? INSTALL_TARGETS : [target];
  for (const t of targets) {
    if (!INSTALL_TARGETS.includes(t)) {
      throw new Error(`Invalid install target "${t}". Valid: ${INSTALL_TARGETS.join(", ")}, all`);
    }
  }
  if (!["project", "user"].includes(scope)) {
    throw new Error(`Invalid scope "${scope}". Expected "project" or "user".`);
  }

  const skillSrc = path.join(REPO_ROOT, "skills", "ludic");
  const cursorRuleSrc = path.join(REPO_ROOT, "adapters", "cursor", "ludic.mdc");
  const results = [];

  for (const t of targets) {
    const dest = resolveInstallDestinations(t, scope, path.resolve(projectDir), homeDir);
    const entry = { target: t, scope, actions: [] };

    if (dest.skillDir) {
      copyDirRecursive(skillSrc, dest.skillDir);
      // Also store Ludic root pointer so installed skill knows where handbook/CLI live
      fs.writeFileSync(
        path.join(dest.skillDir, ".ludic-source.json"),
        JSON.stringify({ ludic_repo: REPO_ROOT, version: fs.readFileSync(path.join(REPO_ROOT, "VERSION"), "utf8").trim() }, null, 2) + "\n",
        "utf8"
      );
      entry.actions.push(`installed skill -> ${dest.skillDir}`);
    }
    if (dest.ruleFile && fs.existsSync(cursorRuleSrc)) {
      fs.mkdirSync(path.dirname(dest.ruleFile), { recursive: true });
      fs.copyFileSync(cursorRuleSrc, dest.ruleFile);
      entry.actions.push(`installed rule -> ${dest.ruleFile}`);
    }
    if (dest.instructionFile) {
      const status = upsertMarkedBlock(dest.instructionFile, getAgentsSnippet(dest.skillRef));
      entry.actions.push(`${status} marked block -> ${dest.instructionFile}`);
    }
    entry.mcp_config = getMcpConfigSnippet();
    results.push(entry);
  }
  return results;
}

export function uninstallLudic({ target = "antigravity", scope = "project", projectDir = process.cwd(), homeDir = os.homedir() } = {}) {
  const targets = target === "all" ? INSTALL_TARGETS : [target];
  const results = [];
  for (const t of targets) {
    const dest = resolveInstallDestinations(t, scope, path.resolve(projectDir), homeDir);
    const entry = { target: t, scope, actions: [] };
    if (dest.skillDir && removeDirIfExists(dest.skillDir)) {
      entry.actions.push(`removed skill -> ${dest.skillDir}`);
    }
    if (dest.ruleFile && fs.existsSync(dest.ruleFile)) {
      fs.rmSync(dest.ruleFile);
      entry.actions.push(`removed rule -> ${dest.ruleFile}`);
    }
    if (dest.instructionFile) {
      const res = removeMarkedBlock(dest.instructionFile);
      entry.actions.push(`${res} -> ${dest.instructionFile}`);
    }
    results.push(entry);
  }
  return results;
}
