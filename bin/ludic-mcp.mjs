#!/usr/bin/env node
/**
 * Ludic MCP Server binary (stdio JSON-RPC 2.0).
 */

import { startMcpStdioServer } from "../src/mcp.mjs";

startMcpStdioServer({ projectDir: process.cwd() });
