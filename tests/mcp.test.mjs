import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { handleMcpRequest, MCP_TOOLS } from "../src/mcp.mjs";
import { initProject } from "../src/state.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..");

test("MCP server supports initialize, tools/list, tools/call, and handbook resources", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ludic-mcp-"));
  try {
    initProject(dir, { name: "MCP Game", genre: "puzzle" });

    const initRes = await handleMcpRequest({ jsonrpc: "2.0", id: 1, method: "initialize" });
    assert.equal(initRes.result.serverInfo.name, "ludic-workbench");

    const listRes = await handleMcpRequest({ jsonrpc: "2.0", id: 2, method: "tools/list" });
    assert.equal(listRes.result.tools.length, MCP_TOOLS.length);

    const statusRes = await handleMcpRequest({
      jsonrpc: "2.0",
      id: 3,
      method: "tools/call",
      params: { name: "ludic_status", arguments: { dir } },
    });
    assert.equal(statusRes.result.structuredContent.state.project.name, "MCP Game");

    const probeRes = await handleMcpRequest({
      jsonrpc: "2.0",
      id: 4,
      method: "tools/call",
      params: {
        name: "ludic_probe",
        arguments: { dir: path.join(REPO_ROOT, "tests", "fixtures", "existing-undocumented-game") },
      },
    });
    assert.ok(probeRes.result.structuredContent.findings.length >= 2);

    const lookupRes = await handleMcpRequest({
      jsonrpc: "2.0",
      id: 5,
      method: "tools/call",
      params: { name: "ludic_handbook_lookup", arguments: { id: "LUDIC-M06" } },
    });
    assert.equal(lookupRes.result.structuredContent.id, "LUDIC-M06");

    const resRead = await handleMcpRequest({
      jsonrpc: "2.0",
      id: 6,
      method: "resources/read",
      params: { uri: "ludic://handbook/LUDIC-M06" },
    });
    assert.ok(resRead.result.contents[0].text.includes("Ludic Workbench"));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
