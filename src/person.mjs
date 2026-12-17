/**
 * Decisions that only a person may make. An agent can run any command, but the commands it runs have no terminal
 * to answer in. Like the question in the game, this is a question and not a lock.
 */

import readline from "node:readline/promises";

const NO_TERMINAL =
  "Only a person can do this. Run the same command yourself in a terminal window. An agent must ask the person, not answer for them.";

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

/** Throws unless this is a confirmation that askPerson() made. Studio cannot make one, because any program can send it a request. */
export function requirePerson(confirmation) {
  if (!confirmation?.name || confirmation.via !== "terminal" || Number.isNaN(Date.parse(confirmation.at))) throw new Error(NO_TERMINAL);
  return { name: confirmation.name, at: confirmation.at, via: confirmation.via };
}
