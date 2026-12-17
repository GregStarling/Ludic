#!/usr/bin/env node
/** Ludic MCP Server binary (stdio JSON-RPC 2.0). */

import "./check-copy.mjs";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

// A copy in <project>/.ludic serves that project, whatever folder the agent starts it in.
const toolkit = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const owner = path.dirname(toolkit);
const home = fs.existsSync(os.homedir()) ? fs.realpathSync(os.homedir()) : os.homedir();
const projectDir = path.basename(toolkit) === ".ludic" && owner !== home ? owner : process.cwd();

const { startMcpStdioServer } = await import("../src/mcp.mjs");
startMcpStdioServer({ projectDir });
