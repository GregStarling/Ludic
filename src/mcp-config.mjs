/**
 * Registers Ludic's MCP server in each agent's project config, removes only Ludic's own entry again,
 * and checks that the server answers the way the config starts it.
 * File names and formats come from each agent's documentation, cited in adapters/COMPATIBILITY.md.
 */

import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { writeFileAtomic } from "./store.mjs";

const NAME = "ludic";
const SERVER = ".ludic/bin/ludic-mcp.mjs";
const TOML_START = "# LUDIC:START Ludic's MCP server. \"ludic install --mcp\" writes this block and \"ludic uninstall\" removes it.";
const TOML_END = "# LUDIC:END";

/** Where each agent reads a project's MCP servers, and how it starts Ludic's. */
const PROJECT = {
  // Claude Code reads ${VAR:-default}; Copilot reads the same file and form, and has no CLAUDE_PROJECT_DIR, so "." is used.
  claude: { file: ".mcp.json", args: [`\${CLAUDE_PROJECT_DIR:-.}/${SERVER}`], env: (dir) => ({ CLAUDE_PROJECT_DIR: dir }), next: "Start Claude Code in this folder and approve the \"ludic\" server when it asks, or run /mcp." },
  copilot: {
    file: ".mcp.json",
    args: [`\${CLAUDE_PROJECT_DIR:-.}/${SERVER}`],
    env: () => ({}),
    next: "In VS Code, check that Copilot lists the \"ludic\" server and start it if it is stopped.",
    unconfirmed: "VS Code's documentation does not say which folder a server from .mcp.json starts in. This entry works when it starts in the project folder.",
  },
  cursor: { file: ".cursor/mcp.json", args: [`\${workspaceFolder}/${SERVER}`], env: () => ({}), next: "In Cursor, check that the \"ludic\" server is listed and turned on in its MCP settings." },
  antigravity: {
    file: ".agents/mcp_config.json",
    args: [SERVER],
    // Its documented example has no "type".
    plain: true,
    env: () => ({}),
    next: "In Antigravity, check that the \"ludic\" server is listed under Manage MCP Servers.",
    unconfirmed: "Antigravity's documentation does not say which folder a server starts in. This entry works when the agent starts it in the project folder.",
  },
  codex: {
    file: ".codex/config.toml",
    args: [SERVER],
    env: () => ({}),
    next: "Codex reads .codex/config.toml only in a trusted project. Trust this folder when Codex asks, then check with /mcp.",
    unconfirmed: "Codex's documentation does not say which folder a server starts in. This entry works when Codex starts it in the project folder.",
  },
};

/** Where each agent keeps its own user-level servers. Ludic never edits these, it prints what to add. */
const USER = {
  claude: (entry) => `Run: claude mcp add-json --scope user ${NAME} '${JSON.stringify(entry)}'`,
  cursor: (entry) => `Add to "mcpServers" in ~/.cursor/mcp.json:\n${JSON.stringify({ [NAME]: entry }, null, 2)}`,
  copilot: (entry) =>
    `Unconfirmed: VS Code's documentation describes user servers through its MCP settings without one fixed file. Add this server there:\n${JSON.stringify({ [NAME]: entry }, null, 2)}`,
  antigravity: (entry) =>
    `Add to "mcpServers" in Antigravity's global mcp_config.json (Manage MCP Servers > View raw config; the documentation names ~/.gemini/config/mcp_config.json):\n${JSON.stringify({ [NAME]: entry }, null, 2)}`,
  codex: (entry) => `Add to ~/.codex/config.toml:\n${tomlBlock(entry.args, false)}`,
};

const entryOf = (args, plain = false) => ({ ...(plain ? {} : { type: "stdio" }), command: "node", args });
const isOurs = (entry) => Array.isArray(entry?.args) && entry.args.some((arg) => typeof arg === "string" && arg.replaceAll("\\", "/").endsWith(SERVER));
const isLink = (file) => Boolean(fs.lstatSync(file, { throwIfNoEntry: false })?.isSymbolicLink());
const tomlString = (text) => JSON.stringify(text);
function tomlBlock(args, marked = true) {
  const table = [`[mcp_servers.${NAME}]`, `command = "node"`, `args = [${args.map(tomlString).join(", ")}]`];
  return (marked ? [TOML_START, ...table, TOML_END] : table).join("\n");
}

export const mcpFileOf = (tool) => PROJECT[tool].file;

/** The text a person can paste by hand when Ludic cannot write the file. */
export function mcpSnippet(tool) {
  const { file, args, plain } = PROJECT[tool];
  return file.endsWith(".toml") ? tomlBlock(args) : JSON.stringify({ mcpServers: { [NAME]: entryOf(args, plain) } }, null, 2);
}

/** Replaces the file in one step and keeps its permissions, because such files often hold other servers' tokens. */
function writeAtomic(file, text) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  writeFileAtomic(file, text);
}

/** Reads a JSON config, or says why Ludic leaves it alone. */
function readJson(file) {
  if (isLink(file)) return { why: "is a link, and Ludic does not write through links" };
  if (!fs.existsSync(file)) return { data: {}, text: "" };
  const text = fs.readFileSync(file, "utf8");
  if (!text.trim()) return { data: {}, text };
  let data;
  try {
    data = JSON.parse(text);
  } catch (err) {
    return { why: `could not be read as JSON (${err.message})` };
  }
  if (!data || typeof data !== "object" || Array.isArray(data)) return { why: "does not hold a JSON object" };
  if (data.mcpServers !== undefined && (!data.mcpServers || typeof data.mcpServers !== "object" || Array.isArray(data.mcpServers))) return { why: '"mcpServers" is not an object' };
  return { data, text };
}

function formatJson(data, before) {
  const indent = before.match(/^[ \t]+(?=")/m)?.[0] || 2;
  const eol = before.includes("\r\n") ? "\r\n" : "\n";
  return JSON.stringify(data, null, indent).replace(/\n/g, eol) + eol;
}

const TOML_BLOCK = /(?:\r?\n)?^# LUDIC:START[^\n]*\r?\n[\s\S]*?^# LUDIC:END[ \t]*(?:\r?\n|$)/m;

/** A dotted TOML key at the start of `text`, such as mcp_servers."ludic", as its parts and the text after it. */
function tomlKey(text) {
  const part = /\s*(?:"((?:[^"\\]|\\.)*)"|'([^']*)'|([A-Za-z0-9_-]+))\s*/y;
  const parts = [];
  for (let at = 0; ; at += 1) {
    part.lastIndex = at;
    const m = part.exec(text);
    if (!m) return null;
    parts.push(m[1] ?? m[2] ?? m[3]);
    at = part.lastIndex;
    if (text[at] !== ".") return { parts, rest: text.slice(at) };
  }
}

/** Whether a TOML file defines a server named ludic, or all servers inline, outside Ludic's block. Any quoting counts. */
function tomlConflict(text) {
  let table = [];
  for (const line of text.replace(TOML_BLOCK, "\n").split(/\r?\n/)) {
    const header = line.match(/^\s*\[{1,2}(.*)$/);
    const key = tomlKey(header ? header[1] : line);
    if (!key) continue;
    if (header && /^\]/.test(key.rest)) table = key.parts;
    else if (header || !/^=/.test(key.rest)) continue;
    const full = header ? table : [...table, ...key.parts];
    if (full[0] !== "mcp_servers") continue;
    if (full.length === 1 && !header) return '"mcp_servers" is written as one inline table';
    if (full[1] === NAME) return "already has a server named ludic that Ludic did not write";
  }
  return null;
}

/** Adds or refreshes Ludic's entry. Returns what happened, and the text to paste when the file is left alone. */
export function writeMcpEntry(projectDir, tool) {
  const { file: rel, args, plain } = PROJECT[tool];
  const file = path.join(projectDir, rel);
  const leftAlone = (why) => ({ file: rel, status: "left_alone", reason: `${rel} ${why}, so Ludic left it unchanged. Add this yourself:\n${mcpSnippet(tool)}` });
  if (rel.endsWith(".toml")) {
    if (isLink(file)) return leftAlone("is a link, and Ludic does not write through links");
    const text = fs.existsSync(file) ? fs.readFileSync(file, "utf8") : "";
    const conflict = tomlConflict(text);
    if (conflict) return leftAlone(conflict);
    const had = TOML_BLOCK.test(text);
    const rest = text.replace(TOML_BLOCK, "");
    const eol = text.includes("\r\n") ? "\r\n" : "\n";
    const block = tomlBlock(args).replace(/\n/g, eol);
    writeAtomic(file, rest ? `${rest.replace(/(\r?\n)*$/, "")}${eol}${eol}${block}${eol}` : `${block}${eol}`);
    return { file: rel, status: had ? "updated" : text ? "added" : "created" };
  }
  const { data, text, why } = readJson(file);
  if (why) return leftAlone(why);
  const current = data.mcpServers?.[NAME];
  if (current !== undefined && !isOurs(current)) return leftAlone('already has a server named "ludic" that Ludic did not write');
  data.mcpServers = { ...(data.mcpServers || {}), [NAME]: entryOf(args, plain) };
  writeAtomic(file, formatJson(data, text));
  return { file: rel, status: current ? "updated" : text ? "added" : "created" };
}

/** Whether the project config holds Ludic's own entry. */
export function hasMcpEntry(projectDir, tool) {
  const file = path.join(projectDir, PROJECT[tool].file);
  if (!fs.existsSync(file) || isLink(file)) return false;
  if (file.endsWith(".toml")) return TOML_BLOCK.test(fs.readFileSync(file, "utf8"));
  const { data } = readJson(file);
  return isOurs(data?.mcpServers?.[NAME]);
}

/** Removes Ludic's entry only, and the file too when Ludic's entry was all it held. */
export function removeMcpEntry(projectDir, tool) {
  const rel = PROJECT[tool].file;
  const file = path.join(projectDir, rel);
  if (!hasMcpEntry(projectDir, tool)) return null;
  if (rel.endsWith(".toml")) {
    const rest = fs.readFileSync(file, "utf8").replace(TOML_BLOCK, "");
    if (!rest.trim()) {
      fs.rmSync(file);
      return `removed MCP entry and the file, which held nothing else -> ${rel}`;
    }
    writeAtomic(file, rest.replace(/(\r?\n)*$/, "") + (rest.includes("\r\n") ? "\r\n" : "\n"));
    return `removed MCP entry -> ${rel}`;
  }
  const { data, text } = readJson(file);
  delete data.mcpServers[NAME];
  if (!Object.keys(data.mcpServers).length) delete data.mcpServers;
  if (!Object.keys(data).length) {
    fs.rmSync(file);
    return `removed MCP entry and the file, which held nothing else -> ${rel}`;
  }
  writeAtomic(file, formatJson(data, text));
  return `removed MCP entry -> ${rel}`;
}

/** Reads the entry back from the file and fills in what the agent would fill in. */
function launchOf(projectDir, tool) {
  const { file: rel, env } = PROJECT[tool];
  const vars = { ...process.env, ...env(projectDir) };
  let command;
  let args;
  if (rel.endsWith(".toml")) {
    const block = fs.readFileSync(path.join(projectDir, rel), "utf8").match(TOML_BLOCK)?.[0] || "";
    command = JSON.parse(block.match(/^command = (.*)$/m)[1]);
    args = JSON.parse(block.match(/^args = (.*)$/m)[1]);
  } else {
    ({ command, args } = JSON.parse(fs.readFileSync(path.join(projectDir, rel), "utf8")).mcpServers[NAME]);
  }
  const expand = (text) =>
    text
      .replace(/\$\{workspaceFolder\}/g, projectDir)
      .replace(/\$\{([A-Za-z_][A-Za-z0-9_]*)(?::-([^}]*))?\}/g, (_, name, fallback) => vars[name] || fallback || "");
  return { command: expand(command), args: args.map(expand), env: vars };
}

/** Starts the server as the config says, asks for its tools, and reports how many it offers or why it did not answer. */
export function checkMcpServer(projectDir, tool, options) {
  try {
    return askForTools(projectDir, launchOf(projectDir, tool), options);
  } catch (err) {
    return { ok: false, reason: `The entry in ${PROJECT[tool].file} could not be read back (${err.message}).` };
  }
}

/** The same check for the server of a user install, started the way the printed snippet starts it. */
export function checkUserMcpServer(homeDir, toolkit, options) {
  return askForTools(homeDir, { command: "node", args: [path.join(toolkit, "bin", "ludic-mcp.mjs")], env: process.env }, options);
}

function askForTools(cwd, launch, { timeoutMs = 20000 } = {}) {
  const message = (id, method, params) => JSON.stringify({ jsonrpc: "2.0", ...(id ? { id } : {}), method, ...(params ? { params } : {}) });
  const input = [
    message(1, "initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "ludic-install-check", version: "1" } }),
    message(0, "notifications/initialized"),
    message(2, "tools/list"),
  ].join("\n") + "\n";
  // The command is "node", so the check uses the Node that runs Ludic when no other is on the path.
  const command = launch.command === "node" ? process.execPath : launch.command;
  const res = spawnSync(command, launch.args, { cwd, env: launch.env, input, encoding: "utf8", timeout: timeoutMs });
  const lines = (res.stderr || "").trim().split("\n");
  const said = (lines.find((line) => /error/i.test(line)) || lines.at(-1) || "").trim();
  if (res.error) return { ok: false, reason: res.error.code === "ETIMEDOUT" ? `The server did not answer within ${timeoutMs / 1000} seconds.` : `The server could not start (${res.error.message}).` };
  const replies = (res.stdout || "").split("\n").flatMap((line) => {
    try {
      return [JSON.parse(line)];
    } catch {
      return [];
    }
  });
  const tools = replies.find((reply) => reply.id === 2)?.result?.tools;
  if (!Array.isArray(tools)) return { ok: false, reason: `The server did not list its tools (exit code ${res.status}${said ? `: ${said}` : ""}).` };
  return { ok: true, tools: tools.length };
}

/** For a user install: the exact text to add to the agent's own config, which Ludic does not edit. */
export function userMcpSnippet(tool, toolkit) {
  return USER[tool](entryOf([path.join(toolkit, "bin", "ludic-mcp.mjs")], PROJECT[tool].plain));
}

export const mcpNextStep = (tool) => PROJECT[tool].next;
export const mcpUnconfirmed = (tool) => PROJECT[tool].unconfirmed;
