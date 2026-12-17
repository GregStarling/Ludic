import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { writeMcpEntry } from "../src/mcp-config.mjs";

const CLI = path.resolve("bin", "ludic.mjs");

function folder(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ludic-mcp-files-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

const put = (dir, rel, text) => {
  fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
  fs.writeFileSync(path.join(dir, rel), text);
};

test("a Codex config that already names a ludic server in another TOML form is left alone", (t) => {
  const forms = [
    '[mcp_servers]\nludic = { command = "my-ludic", args = [] }\n',
    "[mcp_servers.'ludic']\ncommand = \"my-ludic\"\n",
    '["mcp_servers".ludic]\ncommand = "my-ludic"\n',
    "[ 'mcp_servers' . \"ludic\" ]\ncommand = \"my-ludic\"\n",
    '[mcp_servers]\n"ludic".command = "my-ludic"\n',
    '"mcp_servers"."ludic".command = "my-ludic"\n',
  ];
  for (const text of forms) {
    const dir = folder(t);
    put(dir, ".codex/config.toml", text);
    const res = writeMcpEntry(dir, "codex");
    assert.equal(res.status, "left_alone", text);
    assert.match(res.reason, /server named ludic that Ludic did not write/, text);
    assert.equal(fs.readFileSync(path.join(dir, ".codex/config.toml"), "utf8"), text, text);
  }
  // Other servers, and a ludic key in another table, do not stop Ludic.
  for (const text of ['[mcp_servers.other]\ncommand = "x"\n', '[mcp_servers]\nother = { command = "x" }\n\n[profiles]\nludic = "fast"\n']) {
    const dir = folder(t);
    put(dir, ".codex/config.toml", text);
    assert.equal(writeMcpEntry(dir, "codex").status, "added", text);
  }
});

test("adding and removing Ludic's MCP entry keeps the permissions of the user's config files", { skip: process.platform === "win32" }, (t) => {
  const dir = folder(t);
  put(dir, ".mcp.json", '{"mcpServers":{"mine":{"command":"x","env":{"TOKEN":"t"}}}}\n');
  put(dir, ".codex/config.toml", 'model = "o3"\n');
  const files = [".mcp.json", ".codex/config.toml"].map((rel) => path.join(dir, rel));
  for (const file of files) fs.chmodSync(file, 0o600);
  const mode = (file) => fs.statSync(file).mode & 0o777;
  const env = { ...process.env, HOME: path.join(dir, "home"), LUDIC_TASTE: path.join(dir, "taste.json") };
  const ludic = (...args) => spawnSync(process.execPath, [CLI, ...args, "--dir", dir], { encoding: "utf8", env });

  assert.equal(ludic("install", "--target", "all", "--mcp").status, 0);
  for (const file of files) {
    assert.match(fs.readFileSync(file, "utf8"), /ludic/);
    assert.equal(mode(file), 0o600, file);
  }
  assert.equal(ludic("uninstall").status, 0);
  for (const file of files) {
    assert.doesNotMatch(fs.readFileSync(file, "utf8"), /ludic-mcp/);
    assert.equal(mode(file), 0o600, file);
  }
});
