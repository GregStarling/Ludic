import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { installLudic, uninstallLudic } from "../src/install.mjs";
import { checkMcpServer } from "../src/mcp-config.mjs";

const CLI = path.resolve("bin", "ludic.mjs");
const CONFIGS = [".mcp.json", ".cursor/mcp.json", ".agents/mcp_config.json", ".codex/config.toml"];

function project(t) {
  const work = fs.mkdtempSync(path.join(os.tmpdir(), "ludic-mcp-"));
  t.after(() => fs.rmSync(work, { recursive: true, force: true }));
  const game = path.join(work, "game");
  fs.mkdirSync(game);
  const env = { ...process.env, HOME: path.join(work, "home"), LUDIC_TASTE: path.join(work, "taste.json") };
  const ludic = (...args) => spawnSync(process.execPath, [CLI, ...args, "--dir", game], { encoding: "utf8", env });
  return { work, game, ludic, read: (file) => fs.readFileSync(path.join(game, file), "utf8"), has: (file) => fs.existsSync(path.join(game, file)) };
}

test("install --mcp registers the server for every tool, checks that it answers, and uninstall removes it", (t) => {
  const { work, game, ludic, read, has } = project(t);
  const res = ludic("install", "--target", "all", "--mcp");
  assert.equal(res.status, 0, res.stderr);
  for (const file of CONFIGS) assert.ok(has(file), file);
  for (const file of CONFIGS.filter((name) => name.endsWith(".json"))) assert.ok(JSON.parse(read(file)).mcpServers.ludic.args[0].endsWith(".ludic/bin/ludic-mcp.mjs"), file);
  assert.match(read(".codex/config.toml"), /^\[mcp_servers\.ludic\]\ncommand = "node"\nargs = \["\.ludic\/bin\/ludic-mcp\.mjs"\]$/m);

  const out = JSON.parse(res.stdout);
  for (const entry of out) {
    assert.equal(entry.mcp.check.ok, true, entry.target);
    assert.ok(entry.mcp.check.tools > 5, entry.target);
    assert.ok(entry.mcp.next_step, entry.target);
  }
  assert.match(res.stderr, /MCP: created \.mcp\.json\. The server answered and offers \d+ tools\./);
  assert.match(res.stderr, /Trust this folder/);
  // Where the documentation does not say which folder a server starts in, the output says so.
  for (const entry of out) assert.equal(Boolean(entry.mcp.unconfirmed), ["antigravity", "codex", "copilot"].includes(entry.target), entry.target);
  for (const file of CONFIGS) {
    const text = read(file);
    assert.ok(!text.includes(work) && !text.includes(os.homedir()) && !text.includes(path.resolve(".")), file);
  }

  // Each file starts the server the way its agent would, so the check is run on what was written.
  for (const tool of ["claude", "cursor", "antigravity", "codex", "copilot"]) assert.equal(checkMcpServer(game, tool).ok, true, tool);

  const gone = ludic("uninstall");
  assert.equal(gone.status, 0, gone.stderr);
  for (const file of CONFIGS) assert.equal(has(file), false, file);
});

test("without --mcp, install writes no config and says how to turn it on; upgrade keeps an entry that is there", (t) => {
  const { game, ludic, read, has } = project(t);
  const plain = ludic("install", "--target", "claude");
  assert.equal(plain.status, 0, plain.stderr);
  assert.match(plain.stderr, /^Ludic's MCP tools are not connected\. To connect them, run install again with --mcp\.$/m);
  for (const file of CONFIGS) assert.equal(has(file), false, file);

  ludic("install", "--target", "claude", "--mcp");
  const entry = JSON.parse(read(".mcp.json"));
  entry.mcpServers.ludic.args = ["old/.ludic/bin/ludic-mcp.mjs"];
  fs.writeFileSync(path.join(game, ".mcp.json"), JSON.stringify(entry));
  const up = ludic("upgrade");
  assert.equal(up.status, 0, up.stderr);
  assert.doesNotMatch(up.stderr, /not connected/);
  assert.deepEqual(JSON.parse(read(".mcp.json")).mcpServers.ludic.args, ["${CLAUDE_PROJECT_DIR:-.}/.ludic/bin/ludic-mcp.mjs"]);
  assert.equal(JSON.parse(up.stdout)[0].mcp.check.ok, true);
});

test("other servers and settings in a config survive install and uninstall", (t) => {
  const { game, read } = project(t);
  const mine = '{\n\t"mcpServers": {\n\t\t"other": {\n\t\t\t"command": "x"\n\t\t}\n\t},\n\t"keep": [1, 2]\n}\n';
  const toml = 'model = "a"\n\n[mcp_servers.other]\ncommand = "y"\n';
  fs.writeFileSync(path.join(game, ".mcp.json"), mine);
  fs.mkdirSync(path.join(game, ".codex"));
  fs.writeFileSync(path.join(game, ".codex", "config.toml"), toml);

  const res = installLudic({ target: ["claude", "codex"], projectDir: game, homeDir: path.join(game, "..", "home"), mcp: true });
  assert.deepEqual(res.map((entry) => entry.mcp.status), ["added", "added"]);
  const merged = JSON.parse(read(".mcp.json"));
  assert.deepEqual(merged.mcpServers.other, { command: "x" });
  assert.deepEqual(merged.keep, [1, 2]);
  assert.match(read(".mcp.json"), /^\t"mcpServers"/m);
  assert.ok(read(".codex/config.toml").startsWith(toml));

  uninstallLudic({ projectDir: game, homeDir: path.join(game, "..", "home") });
  // The JSON is written again with the file's own indent, so only the layout of short arrays may change.
  assert.deepEqual(JSON.parse(read(".mcp.json")), JSON.parse(mine));
  assert.match(read(".mcp.json"), /^\t"keep"/m);
  assert.equal(read(".codex/config.toml"), toml);
});

test("a config that cannot be read, or a ludic server that is not Ludic's, is left alone with the text to add", (t) => {
  const { game, read, ludic } = project(t);
  const broken = '{ // my servers\n  "mcpServers": {}\n}\n';
  const theirs = JSON.stringify({ mcpServers: { ludic: { command: "my-own-ludic" } } });
  const inline = 'mcp_servers = { other = { command = "z" } }\n';
  fs.mkdirSync(path.join(game, ".cursor"));
  fs.writeFileSync(path.join(game, ".cursor", "mcp.json"), broken);
  fs.writeFileSync(path.join(game, ".mcp.json"), theirs);
  fs.mkdirSync(path.join(game, ".codex"));
  fs.writeFileSync(path.join(game, ".codex", "config.toml"), inline);

  const res = ludic("install", "--target", "all", "--mcp");
  assert.equal(res.status, 0, res.stderr);
  const out = Object.fromEntries(JSON.parse(res.stdout).map((entry) => [entry.target, entry.mcp]));
  for (const tool of ["cursor", "claude", "copilot", "codex"]) assert.equal(out[tool].status, "left_alone", tool);
  assert.match(out.cursor.reason, /could not be read as JSON[\s\S]*Add this yourself:\n\{\n  "mcpServers"[\s\S]*\$\{workspaceFolder\}\/\.ludic\/bin\/ludic-mcp\.mjs/);
  assert.match(out.claude.reason, /server named "ludic" that Ludic did not write/);
  assert.match(out.codex.reason, /inline table[\s\S]*\[mcp_servers\.ludic\]/);
  assert.match(res.stderr, /MCP: \.cursor\/mcp\.json could not be read as JSON/);
  assert.equal(out.antigravity.check.ok, true);

  ludic("uninstall");
  assert.equal(read(".cursor/mcp.json"), broken);
  assert.equal(read(".mcp.json"), theirs);
  assert.equal(read(".codex/config.toml"), inline);
});

test("Claude Code and Copilot share .mcp.json, so removing one keeps the entry for the other", (t) => {
  const { game, read, has } = project(t);
  const homeDir = path.join(game, "..", "home");
  installLudic({ target: ["claude", "copilot"], projectDir: game, homeDir, mcp: true });
  const [claude] = uninstallLudic({ target: "claude", projectDir: game, homeDir });
  assert.ok(claude.actions.includes("kept MCP entry, because copilot uses it -> .mcp.json"));
  assert.ok(JSON.parse(read(".mcp.json")).mcpServers.ludic);
  uninstallLudic({ target: "copilot", projectDir: game, homeDir });
  assert.equal(has(".mcp.json"), false);
});

test("the check says why a server did not answer", (t) => {
  const { game } = project(t);
  installLudic({ target: "claude", projectDir: game, homeDir: path.join(game, "..", "home"), mcp: true });
  fs.rmSync(path.join(game, ".ludic", "src", "mcp.mjs"));
  const res = checkMcpServer(game, "claude");
  assert.equal(res.ok, false);
  assert.match(res.reason, /did not list its tools \(exit code 1: .*incomplete/);
});

test("a user install prints what to add and never edits the agent's own files", (t) => {
  const { work } = project(t);
  const homeDir = path.join(work, "home");
  const res = installLudic({ target: ["claude", "cursor", "codex"], scope: "user", homeDir, mcp: true });
  assert.match(res[0].mcp.add_yourself, /^Run: claude mcp add-json --scope user ludic '\{"type":"stdio","command":"node","args":\[".*\/home\/\.ludic\/bin\/ludic-mcp\.mjs"\]\}'$/);
  assert.match(res[2].mcp.add_yourself, /^Add to ~\/\.codex\/config\.toml:\n\[mcp_servers\.ludic\]/);
  assert.equal(res[0].mcp.check.ok, true);
  for (const file of [".mcp.json", ".claude.json", ".cursor/mcp.json", ".codex/config.toml"]) assert.equal(fs.existsSync(path.join(homeDir, file)), false, file);
  const quiet = installLudic({ target: "claude", scope: "user", homeDir });
  assert.match(quiet[0].mcp_hint, /run install again with --mcp/);
  assert.equal(quiet[0].mcp, undefined);
});

test("the server of a project copy works on that project wherever the agent starts it", (t) => {
  const { game, ludic, work } = project(t);
  ludic("init", "--name", "Far Away");
  ludic("install", "--target", "claude");
  const input = [
    { jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "t", version: "1" } } },
    { jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "ludic_status", arguments: {} } },
  ].map((m) => JSON.stringify(m)).join("\n") + "\n";
  const res = spawnSync(process.execPath, [path.join(game, ".ludic", "bin", "ludic-mcp.mjs")], { cwd: work, input, encoding: "utf8" });
  const reply = res.stdout.split("\n").filter(Boolean).map((line) => JSON.parse(line)).find((m) => m.id === 2);
  assert.match(JSON.stringify(reply.result), /Far Away/);
});
