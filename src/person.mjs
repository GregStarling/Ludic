/**
 * Decisions that only a person may make. An agent can run any command, but the commands it runs have no terminal
 * to answer in, and MCP never exposes confirmation tools. People confirm either in Ludic Studio (primary)
 * or in a terminal window (CLI fallback).
 */

import readline from "node:readline/promises";

const NO_TERMINAL =
  "Only a person can do this. Confirm it in Ludic Studio, or run the same command yourself in a terminal window. An agent must ask the person, not answer for them.";
const VALID_VIA = new Set(["terminal", "studio"]);

/**
 * Shows what is being decided and waits until a person types "yes" and their name.
 * Returns { name, at, via }. Functions that need a person take this object as `confirmation`.
 */
export async function askPerson(question, { input = process.stdin, output = process.stderr } = {}) {
  if (!input.isTTY || !output.isTTY) throw new Error(NO_TERMINAL);
  const terminal = readline.createInterface({ input, output });
  try {
    output.write(`${question}\n`);
    if ((await terminal.question('Type "yes" to confirm: ')).trim().toLowerCase() !== "yes") throw new Error("Not confirmed, so nothing was changed.");
    const name = (await terminal.question("Your name or nickname: ")).trim().slice(0, 80);
    if (!name) throw new Error("Not confirmed, so nothing was changed.");
    return { name, at: new Date().toISOString(), via: "terminal" };
  } finally {
    terminal.close();
  }
}

/** Builds a confirmation object after Ludic Studio's browser-human guard verified a real click. */
export function createStudioConfirmation(name, at = new Date().toISOString()) {
  const clean = String(name ?? "").trim().slice(0, 80);
  if (!clean) throw new Error("Please enter your name or nickname to confirm.");
  return { name: clean, at, via: "studio" };
}

/** Throws unless this is a confirmation made by a person in Ludic Studio or a terminal. */
export function requirePerson(confirmation) {
  if (!confirmation?.name || !VALID_VIA.has(confirmation.via) || Number.isNaN(Date.parse(confirmation.at))) throw new Error(NO_TERMINAL);
  return { name: confirmation.name, at: confirmation.at, via: confirmation.via };
}
