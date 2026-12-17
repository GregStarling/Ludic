/**
 * Testers' privacy: testers are known by generated IDs, never by name, and a release that can send or save
 * player data needs a person to declare what it collects. Handbook: LUDIC-M12, Testers' privacy.
 */

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { requirePerson } from "./person.mjs";
import { keepOutOfGit } from "./private-folders.mjs";
import { assertRecordsWritable, getLudicDir } from "./state.mjs";
import { withProjectLock, writeFileAtomic, writeJsonAtomic } from "./store.mjs";

/** Letters and digits that are hard to mistake for each other, as in the IDs that the games make. */
const ID_LETTERS = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
export const isTesterId = (value) => typeof value === "string" && /^P-[0-9A-Z]{4,12}$/.test(value);

export const FREE_TEXT_NOTE = "Answers that testers typed are kept as they wrote them, so they may contain names or other personal details.";

/** The project's own secret for turning names into IDs. It stays in ludic/playtests, which Git leaves out. */
function testerKey(projectDir) {
  const file = path.join(keepOutOfGit(projectDir, "playtests"), ".tester-key");
  if (!fs.existsSync(file)) writeFileAtomic(file, crypto.randomBytes(32).toString("hex") + "\n");
  return fs.readFileSync(file, "utf8").trim();
}

/** The same name always gets the same ID in one project, and the ID cannot be turned back into the name without the key. */
function idFor(key, name) {
  const bytes = crypto.createHmac("sha256", key).update(name.trim().toLowerCase()).digest();
  return `P-${[...bytes.subarray(0, 6)].map((b) => ID_LETTERS[b % ID_LETTERS.length]).join("")}`;
}

/** A copy of the bundle in which every tester name is a generated ID. `replaced` counts the different names. */
export function withTesterIds(projectDir, bundle) {
  const copy = structuredClone(bundle);
  const names = new Set();
  let key = null;
  const swap = (value) => {
    if (typeof value !== "string" || !value.trim() || isTesterId(value)) return value;
    key ??= testerKey(projectDir);
    names.add(value.trim().toLowerCase());
    return idFor(key, value);
  };
  for (const session of copy.sessions || []) {
    if (!session || typeof session !== "object") continue;
    session.tester = swap(session.tester);
    for (const event of Array.isArray(session.events) ? session.events : []) {
      if (event && typeof event === "object" && "tester" in event) event.tester = swap(event.tester);
    }
  }
  return { bundle: copy, replaced: names.size };
}

/** The ID for one name that an older game sent. An ID stays as it is. */
export const testerIdFor = (projectDir, name) => withTesterIds(projectDir, { sessions: [{ tester: name }] }).bundle.sessions[0].tester;

const PRIVACY_FILE = "PRIVACY.json";
const FIELDS = {
  collects: "what the released game collects or saves about players",
  sent_to: "where it goes: who receives it, or that it stays on the player's device",
  how_to_delete: "how a player can have it deleted",
};
const filled = (value) => typeof value === "string" && value.trim() !== "";

export const privacyPath = (projectDir) => path.join(getLudicDir(projectDir), PRIVACY_FILE);

/** The project's privacy declaration, or why it is not usable. */
export function readPrivacyDeclaration(projectDir) {
  const file = privacyPath(projectDir);
  if (!fs.existsSync(file)) return { declaration: null, problem: `there is no ludic/${PRIVACY_FILE}` };
  let declaration;
  try {
    declaration = JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    return { declaration: null, problem: `ludic/${PRIVACY_FILE} cannot be read` };
  }
  const missing = Object.keys(FIELDS).filter((name) => !filled(declaration?.[name]));
  if (!filled(declaration?.declared_by)) missing.push("declared_by");
  if (missing.length) return { declaration: null, problem: `ludic/${PRIVACY_FILE} does not say ${missing.join(", ")}` };
  try {
    requirePerson({ name: declaration.declared_by, at: declaration.declared_at, via: declaration.via });
  } catch {
    return { declaration: null, problem: `no person confirmed ludic/${PRIVACY_FILE} in a terminal` };
  }
  return { declaration, problem: null };
}

/** Records what a release collects about players. Only a person can declare it. */
export function declarePrivacy(projectDir, answers = {}, confirmation) {
  checkPrivacyAnswers(answers);
  const person = requirePerson(confirmation);
  const dir = path.resolve(projectDir || ".");
  return withProjectLock(dir, () => {
    assertRecordsWritable(dir);
    const declaration = {
      schema_version: "1.0.0",
      ...Object.fromEntries(Object.keys(FIELDS).map((name) => [name, answers[name].trim()])),
      declared_by: person.name,
      declared_at: person.at,
      via: person.via,
    };
    fs.mkdirSync(getLudicDir(dir), { recursive: true });
    writeJsonAtomic(privacyPath(dir), declaration);
    return { file: `ludic/${PRIVACY_FILE}`, declaration };
  });
}

/** Throws unless every answer is there, so nobody is asked to confirm half a declaration. */
export function checkPrivacyAnswers(answers = {}) {
  const missing = Object.entries(FIELDS).filter(([name]) => !filled(answers[name]));
  if (missing.length) throw new Error(`A privacy declaration needs ${missing.map(([, what]) => what).join("; ")}. Give them with --collects, --sent-to and --delete.`);
}

/** The question a person answers before the declaration is saved. */
export function privacyQuestion(answers) {
  return [
    "You are declaring what the released game does with player data:",
    ...Object.entries(FIELDS).map(([name, what]) => `- ${what}: ${answers[name] ?? "(missing)"}`),
    "Players and stores rely on this being true.",
  ].join("\n");
}
