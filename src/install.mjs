/**
 * Safe, idempotent installer / upgrader / uninstaller for Ludic across AI coding environments.
 * Never overwrites user-authored AGENTS.md, CLAUDE.md, or copilot-instructions.md content:
 * wraps Ludic's block in <!-- LUDIC:START --> / <!-- LUDIC:END --> markers.
 * Replaces and removes only files that Ludic made. .ludic/installed.json lists them, and the tools they are for.
 */

import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { checkMcpServer, checkUserMcpServer, hasMcpEntry, mcpFileOf, mcpNextStep, mcpUnconfirmed, removeMcpEntry, userMcpSnippet, writeMcpEntry } from "./mcp-config.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..");

const MARKER_START = "<!-- LUDIC:START -->";
const MARKER_END = "<!-- LUDIC:END -->";

/** Ludic's own copy inside a project or home folder. Playbooks and commands find everything here. */
const TOOLKIT = ".ludic";
const TOOLKIT_PARTS = [
  "adapters", "bin", "docs", "handbook", "runtime", "skills", "src", "starter", "studio",
  "LICENSE-CC-BY-4.0", "LICENSE-MIT", "LICENSE.md", "README.md", "VERSION", "package.json",
  // runtime/README.md links to these.
  "tests/engines/results",
];
const RECORD = "installed.json";
const SKILL = "skills/ludic/";
/** Older versions saved the path of one person's copy of Ludic in this file. */
const OLD_POINTER = ".ludic-source.json";

export const INSTALL_TARGETS = ["antigravity", "claude", "codex", "cursor", "copilot"];

const slashed = (file) => file.split(path.sep).join("/");
const readText = (file) => (fs.existsSync(file) ? fs.readFileSync(file, "utf8") : "");
const isLink = (file) => Boolean(fs.lstatSync(file, { throwIfNoEntry: false })?.isSymbolicLink());
const realPath = (file) => (fs.existsSync(file) ? fs.realpathSync(file) : file);

/** Every file below a folder. macOS adds .DS_Store by itself, so it is nobody's file. */
function listFiles(dir, base = dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return listFiles(full, base);
    return entry.name === ".DS_Store" ? [] : [slashed(path.relative(base, full))];
  });
}

/** Every file that this copy of Ludic installs. */
function shippedFiles() {
  const isOurs = (file) => !file.split("/").some((part) => part.startsWith(".") || part === "__pycache__");
  const listed = readRecord(REPO_ROOT)?.files;
  return listed || TOOLKIT_PARTS.flatMap((part) => {
    const full = path.join(REPO_ROOT, part);
    return fs.statSync(full).isDirectory() ? listFiles(full).filter(isOurs).map((file) => `${part}/${file}`) : [part];
  }).sort();
}

/** What Ludic installed in this folder and for which tools, or null when that is not known. */
function readRecord(toolkit) {
  let record;
  try {
    record = JSON.parse(fs.readFileSync(path.join(toolkit, RECORD), "utf8"));
  } catch {
    return null;
  }
  if (!Array.isArray(record?.tools) || !Array.isArray(record.files)) return null;
  // A downloaded project could list files anywhere on the computer, so only paths inside the folder count.
  const isInside = (file) => typeof file === "string" && path.posix.normalize(file) === file && !/^\.\.?(\/|$)|^\/|[\\:]/.test(file);
  return { tools: INSTALL_TARGETS.filter((tool) => record.tools.includes(tool)), files: record.files.filter(isInside) };
}

/** Holds no path from this computer and no date, so it stays the same for everyone on a team. */
function writeRecord(toolkit, { tools, files }) {
  const about = "What Ludic installed here and for which tools. Upgrade and uninstall need it, so keep it with the project.";
  fs.writeFileSync(path.join(toolkit, RECORD), JSON.stringify({ about, tools, files }, null, 2) + "\n", "utf8");
}

/** Recognises an incomplete copy too, so that installing again can repair it. */
function isToolkit(dir) {
  try {
    if (JSON.parse(fs.readFileSync(path.join(dir, "package.json"), "utf8")).name === "ludic") return true;
  } catch {
    // Look at the other files.
  }
  return [RECORD, "bin/ludic.mjs", "handbook/INDEX.md", "src/install.mjs", "skills/ludic/SKILL.md"].some((file) => fs.existsSync(path.join(dir, file)));
}

/** The taste file may be there before Ludic is installed for the user, and stays when it is removed. */
const holdsOnlyTaste = (dir) => !isLink(dir) && fs.existsSync(dir) && listFiles(dir).every((file) => /^(\.?taste\.json)/.test(file));

/** Someone may have a skill or rule of their own with the same name, so the name alone proves nothing. */
function isLudicSkill(dir) {
  if (isLink(dir)) return false;
  const skill = path.join(dir, "SKILL.md");
  return fs.existsSync(skill) ? /^# Ludic Director\s*$/m.test(readText(skill)) : fs.existsSync(path.join(dir, "references", "commands-and-routing.md"));
}
const isLudicRule = (file) => !isLink(file) && /^# Ludic Adapter for Cursor\s*$/m.test(readText(file));

/** Stops before anything is written if that would replace something that Ludic did not make. */
function checkPlace(dir, files, isOwn, wasMade) {
  const stop = (what, why) => {
    throw new Error(`${what} ${why}. Move or rename it, then try again. Nothing was installed.`);
  };
  if (isLink(dir)) stop(dir, "is a link, and Ludic does not write through links");
  if (!fs.existsSync(dir)) return;
  if (!isOwn) stop(dir, "exists but was not made by Ludic");
  for (const { from, to } of files) {
    const file = path.join(dir, to);
    const found = fs.lstatSync(file, { throwIfNoEntry: false });
    if (!found || wasMade(to)) continue;
    if (!found.isFile() || !fs.readFileSync(file).equals(fs.readFileSync(path.join(REPO_ROOT, from)))) stop(file, "was not made by Ludic, which needs that name");
  }
}

function copyFiles(files, dir) {
  for (const { from, to } of files) {
    const dest = path.join(dir, to);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(path.join(REPO_ROOT, from), dest);
  }
}

/** Deletes these files, then the folders that became empty. Returns the files that remain, which are not Ludic's. */
function removeFiles(root, files) {
  const realRoot = fs.realpathSync(root);
  for (const name of files) {
    const file = path.join(root, name);
    const dir = path.dirname(file);
    // A folder in between may be a link to somewhere else.
    if (!fs.existsSync(dir) || fs.realpathSync(dir) !== path.join(realRoot, path.dirname(name))) continue;
    if (fs.lstatSync(file, { throwIfNoEntry: false })?.isFile()) fs.rmSync(file);
  }
  const removeEmpty = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) if (entry.isDirectory()) removeEmpty(path.join(dir, entry.name));
    if (fs.readdirSync(dir).every((name) => name === ".DS_Store")) fs.rmSync(dir, { recursive: true });
  };
  removeEmpty(root);
  return fs.existsSync(root) ? listFiles(root) : [];
}

const some = (names) => (names.length > 3 ? `${names.slice(0, 3).join(", ")} and ${names.length - 3} more` : names.join(", "));

/** Names files that Git would leave out, because a teammate's clone would then be incomplete. */
function describeIgnored(baseDir, places) {
  const files = places.flatMap(({ dir, files: names }) => names.map((name) => (name ? `${dir}/${name}` : dir)));
  const git = (args, input) => spawnSync("git", args, { cwd: baseDir, input, maxBuffer: 64 * 1024 * 1024 });
  const res = git(["check-ignore", "--verbose", "--stdin", "-z"], files.join("\0"));
  if (res.status !== 0) return undefined;
  const fields = res.stdout.toString().split("\0");
  const rules = new Map();
  const ignored = [];
  const up = git(["rev-parse", "--show-cdup"]).stdout.toString().trim();
  for (let i = 0; i + 3 < fields.length; i += 4) {
    const [source, line, pattern, file] = fields.slice(i, i + 4);
    // Git also reports files that a later rule brings back.
    if (pattern.startsWith("!")) continue;
    const rule = `"${pattern}" in ${path.isAbsolute(source) ? source : up + source}, line ${line}`;
    rules.set(rule, [...(rules.get(rule) || []), file]);
    ignored.push(file);
  }
  if (!ignored.length) return undefined;
  const add = places.map((p) => p.dir).filter((dir) => ignored.some((file) => file === dir || file.startsWith(`${dir}/`)));
  return (
    `Git leaves out ${ignored.length} of Ludic's files, so Ludic would not work in other copies of this project. ` +
    [...rules].map(([rule, names]) => `The rule ${rule}, ignores ${some(names)}.`).join(" ") +
    ` To include them, run this in the project folder: git add --force -- ${add.join(" ")}`
  );
}

/** Copies this version of Ludic into .ludic, replacing an older copy only once the new one is complete. Returns other files that it kept. */
function installToolkit(dest, files, before, tools) {
  const exists = fs.existsSync(dest);
  if (exists && fs.realpathSync(dest) === fs.realpathSync(REPO_ROOT)) {
    if (before) writeRecord(dest, { tools, files: before.files });
    return [];
  }
  const made = new Set([...(before?.files || files), RECORD]);
  const kept = exists ? listFiles(dest).filter((file) => !made.has(file)) : [];
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  const fresh = fs.mkdtempSync(path.join(path.dirname(dest), `${TOOLKIT}-new-`));
  try {
    copyFiles(files.map((file) => ({ from: file, to: file })), fresh);
    writeRecord(fresh, { tools, files });
    fs.chmodSync(fresh, 0o755);
    const old = `${fresh}-old`;
    if (exists) fs.renameSync(dest, old);
    try {
      fs.renameSync(fresh, dest);
    } catch (err) {
      if (fs.existsSync(old)) fs.renameSync(old, dest);
      throw err;
    }
    try {
      for (const file of kept) {
        fs.mkdirSync(path.dirname(path.join(dest, file)), { recursive: true });
        fs.renameSync(path.join(old, file), path.join(dest, file));
      }
    } catch (err) {
      throw new Error(`The new version is installed, but some files that are not Ludic's are still in ${old}. Move them yourself. (${err.message})`);
    }
    try {
      fs.rmSync(old, { recursive: true, force: true });
    } catch (err) {
      throw new Error(`The new version is installed, but the old one could not be deleted completely. Delete ${old} yourself. (${err.message})`);
    }
  } catch (err) {
    fs.rmSync(fresh, { recursive: true, force: true });
    throw err;
  }
  return kept;
}

/**
 * Ludic's block of text in a file that belongs to the user. The markers count only when they are alone on their line,
 * and the heading tells the block from an example that the user wrote about the markers.
 */
const BLOCK = new RegExp(`^${MARKER_START}[ \\t]*\\r?\\n## Ludic Game Design Methodology(?:(?!^${MARKER_START}[ \\t]*$)[\\s\\S])*?^${MARKER_END}(?=[ \\t]*$)`, "gm");
const hasBlock = (filePath) => readText(filePath).search(BLOCK) !== -1;

/** These files are edited as bytes, so that text in any encoding comes back exactly as it was. */
const readBytes = (filePath) => fs.readFileSync(filePath, "latin1");
const writeBytes = (filePath, text) => fs.writeFileSync(filePath, text, "latin1");

function upsertMarkedBlock(filePath, blockBody) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const exists = fs.existsSync(filePath);
  const existing = exists ? readBytes(filePath) : "";
  const eol = existing.includes("\r\n") ? "\r\n" : "\n";
  const lines = [MARKER_START, ...blockBody.trim().split("\n"), MARKER_END];
  const marked = Buffer.from(lines.join(eol), "utf8").toString("latin1");
  if (!exists) {
    writeBytes(filePath, marked + eol);
    return "created";
  }
  if (hasBlock(filePath)) {
    writeBytes(filePath, existing.replace(BLOCK, () => marked));
    return "updated";
  }
  // One line break before and one after, which removeMarkedBlock takes away again.
  writeBytes(filePath, existing + eol + marked + eol);
  return "appended";
}

function removeMarkedBlock(filePath) {
  if (!fs.existsSync(filePath)) return "absent";
  if (!hasBlock(filePath)) return "not_present";
  const existing = readBytes(filePath);
  const rest = existing.replace(new RegExp(`(?:\\r?\\n)?${BLOCK.source}[ \\t]*(?:\\r?\\n)?`, "gm"), "");
  // Ludic made this file itself if nothing comes before its block.
  if (!rest && existing.startsWith(MARKER_START)) {
    fs.rmSync(filePath);
    return "deleted_empty_file";
  }
  writeBytes(filePath, rest);
  return "removed_block";
}

function getAgentsSnippet(ludicSkillRelPath) {
  const version = fs.readFileSync(path.join(REPO_ROOT, "VERSION"), "utf8").trim();
  return [
    `## Ludic Game Design Methodology (v${version})`,
    "",
    `- **Command / Skill:** \`/ludic\` (or \`$ludic\`) — see \`${ludicSkillRelPath}\``,
    `- **Natural language triggers:** "find the fun", "audit my game", "why isn't my game fun", "start a new game project with Ludic"`,
    `- **Commands and handbook:** in \`${TOOLKIT}/\`. For example: \`node ${TOOLKIT}/bin/ludic.mjs status\``,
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

/** Everything Ludic itself puts in a project, apart from blocks of text in the user's own files. */
export const INSTALLED_PATHS = [
  TOOLKIT,
  ...new Set(
    INSTALL_TARGETS.flatMap((target) => {
      const dest = resolveInstallDestinations(target, "project", "", "");
      return [dest.skillDir, dest.ruleFile].filter(Boolean).map((p) => p.split(path.sep).join("/"));
    })
  ),
];

export function checkInstallOptions({ target, scope }) {
  for (const name of [target].flat()) {
    if (name !== undefined && name !== "all" && !INSTALL_TARGETS.includes(name)) {
      throw new Error(`Invalid install target "${name}". Valid: ${INSTALL_TARGETS.join(", ")}, all`);
    }
  }
  if (!["project", "user"].includes(scope)) {
    throw new Error(`Invalid scope "${scope}". Expected "project" or "user".`);
  }
}

/** Where everything is for one project or home folder. */
function openInstall({ scope = "project", projectDir = process.cwd(), homeDir = os.homedir() }) {
  const baseDir = scope === "project" ? path.resolve(projectDir) : homeDir;
  const toolkit = path.join(baseDir, TOOLKIT);
  return {
    scope,
    baseDir,
    toolkit,
    record: isLink(toolkit) ? null : readRecord(toolkit),
    destOf: (tool) => resolveInstallDestinations(tool, scope, baseDir, homeDir),
  };
}

/** Whether the files of one tool are there. */
function isPresent({ destOf }, tool) {
  const dest = destOf(tool);
  if (dest.ruleFile) return isLudicRule(dest.ruleFile);
  if (tool === "copilot" && dest.instructionFile) return hasBlock(dest.instructionFile);
  return isLudicSkill(dest.skillDir);
}

/** The tools that Ludic is installed for. Antigravity has no file of its own, so only the record tells it from Cursor and Copilot. */
function installedTools(install) {
  const { record, destOf } = install;
  const found = INSTALL_TARGETS.filter((tool) => isPresent(install, tool));
  const isShared = found.some((tool) => tool !== "antigravity" && destOf(tool).skillDir === destOf("antigravity").skillDir);
  return INSTALL_TARGETS.filter((tool) => record?.tools.includes(tool) || (found.includes(tool) && !(record && isShared && tool === "antigravity")));
}

/** Which Ludic installs already exist, so an upgrade does not add new ones. */
export function findInstalledTargets(options = {}) {
  return installedTools(openInstall(options));
}

/** `target` is one tool, a list of tools, or "all". */
/**
 * `mcp: true` registers the MCP server for each tool and checks that it answers. Without it, entries that are
 * already there are refreshed, so an upgrade keeps them.
 */
export function installLudic({ target = "antigravity", scope = "project", projectDir, homeDir, mcp } = {}) {
  checkInstallOptions({ target, scope });
  const install = openInstall({ scope, projectDir, homeDir });
  const { toolkit, record, destOf, baseDir } = install;
  const requested = target === "all" ? INSTALL_TARGETS : [target].flat();
  const tools = INSTALL_TARGETS.filter((tool) => requested.includes(tool) || installedTools(install).includes(tool));
  // All tools use the same .ludic, so the ones that are already there move to this version too.
  const toWrite = [...requested, ...tools.filter((tool) => !requested.includes(tool) && isPresent(install, tool))];

  const files = shippedFiles();
  const skillFiles = files.filter((file) => file.startsWith(SKILL)).map((from) => ({ from, to: from.slice(SKILL.length) }));
  const wasMade = (file) => !record || record.files.includes(file);

  if (!fs.existsSync(toolkit) || fs.realpathSync(toolkit) !== fs.realpathSync(REPO_ROOT)) {
    if (fs.existsSync(path.join(toolkit, ".git"))) throw new Error(`${toolkit} is a Git repository of its own. Update it with "git pull", then install from there. Nothing was installed.`);
    checkPlace(toolkit, files.map((file) => ({ from: file, to: file })), isToolkit(toolkit) || holdsOnlyTaste(toolkit), wasMade);
  }
  for (const { skillDir, ruleFile } of toWrite.map(destOf)) {
    // A folder without a SKILL.md is nobody's skill, so Ludic may add its own.
    const isOurs = isLudicSkill(skillDir);
    checkPlace(skillDir, skillFiles, isOurs || !fs.existsSync(path.join(skillDir, "SKILL.md")), (file) => isOurs && wasMade(SKILL + file));
    if (ruleFile) checkPlace(ruleFile, [], isLudicRule(ruleFile), () => true);
  }

  const kept = installToolkit(toolkit, files, record, tools);
  const outdated = (record?.files || []).filter((file) => file.startsWith(SKILL) && !files.includes(file)).map((file) => file.slice(SKILL.length));
  const results = toWrite.map((tool) => {
    const dest = destOf(tool);
    const entry = { target: tool, scope, toolkit, actions: [] };
    if (fs.existsSync(dest.skillDir)) removeFiles(dest.skillDir, [...outdated, OLD_POINTER]);
    copyFiles(skillFiles, dest.skillDir);
    entry.actions.push(`installed skill -> ${dest.skillDir}`);
    if (dest.ruleFile) {
      fs.mkdirSync(path.dirname(dest.ruleFile), { recursive: true });
      fs.copyFileSync(path.join(REPO_ROOT, "adapters", "cursor", "ludic.mdc"), dest.ruleFile);
      entry.actions.push(`installed rule -> ${dest.ruleFile}`);
    }
    if (dest.instructionFile) {
      const status = upsertMarkedBlock(dest.instructionFile, getAgentsSnippet(dest.skillRef));
      entry.actions.push(`${status} marked block -> ${dest.instructionFile}`);
    }
    return entry;
  });
  connectMcp(results, { scope, baseDir, toolkit, mcp });
  if (kept.length) results[0].actions.push(`kept files that are not Ludic's -> ${toolkit}: ${some(kept)}`);

  if (scope === "project") {
    const dests = toWrite.map(destOf);
    const inProject = (file) => slashed(path.relative(baseDir, file));
    const skillDirs = [...new Set(dests.map((dest) => inProject(dest.skillDir)))];
    const warning = describeIgnored(baseDir, [
      { dir: TOOLKIT, files: [...files, RECORD] },
      ...skillDirs.map((dir) => ({ dir, files: skillFiles.map((file) => file.to) })),
      ...dests.filter((dest) => dest.ruleFile).map((dest) => ({ dir: inProject(dest.ruleFile), files: [""] })),
    ]);
    if (warning) results[0].warning = warning;
  }
  return results;
}

/** Registers the MCP server where each tool reads it, once per file, and checks that it answers. */
function connectMcp(results, { scope, baseDir, toolkit, mcp }) {
  if (scope === "user") {
    if (!mcp) {
      if (results.length) results[0].mcp_hint = "Ludic's MCP tools are not connected. To see what to add to your tool, run install again with --mcp.";
      return;
    }
    const check = checkUserMcpServer(baseDir, toolkit);
    for (const entry of results) entry.mcp = { status: "not_written", add_yourself: userMcpSnippet(entry.target, toolkit), check };
    return;
  }
  const done = new Map();
  for (const entry of results) {
    const tool = entry.target;
    if (!mcp && !hasMcpEntry(baseDir, tool)) continue;
    const file = mcpFileOf(tool);
    if (!done.has(file)) {
      const written = writeMcpEntry(baseDir, tool);
      if (written.status !== "left_alone") written.check = checkMcpServer(baseDir, tool);
      done.set(file, written);
    }
    entry.mcp = { ...done.get(file), next_step: mcpNextStep(tool) };
    if (mcpUnconfirmed(tool)) entry.mcp.unconfirmed = mcpUnconfirmed(tool);
  }
  if (results.length && !results.some((entry) => entry.mcp)) results[0].mcp_hint = 'Ludic\'s MCP tools are not connected. To connect them, run install again with --mcp.';
}

/** Without a target, removes Ludic for every tool it is installed for. */
export function uninstallLudic({ target, scope = "project", projectDir, homeDir } = {}) {
  checkInstallOptions({ target, scope });
  const install = openInstall({ scope, projectDir, homeDir });
  const { toolkit, record, destOf } = install;
  const installed = installedTools(install);
  const targets = target === "all" ? INSTALL_TARGETS : target ? [target].flat() : installed;
  const others = installed.filter((tool) => !targets.includes(tool));
  const files = record?.files || shippedFiles();
  const skillFiles = [...files.filter((file) => file.startsWith(SKILL)).map((file) => file.slice(SKILL.length)), OLD_POINTER];

  /** Deletes what Ludic made in a folder, and says what it did. */
  const clear = (what, dir, names) => {
    const left = removeFiles(dir, names);
    return left.length ? `removed ${what}, but left files that are not Ludic's -> ${dir}: ${some(left)}` : `removed ${what} -> ${dir}`;
  };
  const notOurs = (file) => `left alone, because Ludic did not make it -> ${file}`;

  const results = targets.map((tool) => {
    const dest = destOf(tool);
    const entry = { target: tool, scope, actions: [] };
    // Some tools share one skill folder, so it stays while another of them still uses it.
    const user = others.find((other) => realPath(destOf(other).skillDir) === realPath(dest.skillDir));
    if (fs.existsSync(dest.skillDir)) {
      if (user) {
        const reason = record ? `${user} uses it` : `${user} may use it. If not, run "ludic uninstall --target ${user}"`;
        entry.actions.push(`kept skill, because ${reason} -> ${dest.skillDir}`);
      } else entry.actions.push(isLudicSkill(dest.skillDir) ? clear("skill", dest.skillDir, skillFiles) : notOurs(dest.skillDir));
    }
    if (dest.ruleFile && fs.existsSync(dest.ruleFile)) {
      const isOurs = isLudicRule(dest.ruleFile);
      if (isOurs) fs.rmSync(dest.ruleFile);
      entry.actions.push(isOurs ? `removed rule -> ${dest.ruleFile}` : notOurs(dest.ruleFile));
    }
    if (dest.instructionFile) {
      const res = removeMarkedBlock(dest.instructionFile);
      entry.actions.push(`${res} -> ${dest.instructionFile}`);
    }
    if (scope === "project") {
      // Claude Code and Copilot read the same .mcp.json.
      const sharer = others.find((other) => mcpFileOf(other) === mcpFileOf(tool));
      if (sharer && hasMcpEntry(install.baseDir, tool)) entry.actions.push(`kept MCP entry, because ${sharer} uses it -> ${mcpFileOf(tool)}`);
      else {
        const removed = removeMcpEntry(install.baseDir, tool);
        if (removed) entry.actions.push(removed);
      }
    }
    return entry;
  });

  if (others.length) {
    if (record) writeRecord(toolkit, { tools: others, files: record.files });
  } else if (fs.existsSync(toolkit) && isToolkit(toolkit)) {
    // A link or a clone was put here by the user. A copy without a list cannot tell its own files from others.
    const isTheirs = isLink(toolkit) || fs.existsSync(path.join(toolkit, ".git")) || (!record && fs.realpathSync(toolkit) === fs.realpathSync(REPO_ROOT));
    results.push({ scope, actions: [isTheirs ? notOurs(toolkit) : clear("toolkit", toolkit, [...files, RECORD])] });
  }
  return results;
}
