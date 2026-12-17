/**
 * Makes the folder for a scenario in taste-and-options.json and prints the prompt for a fresh agent.
 * Usage: node tests/scenarios/prepare-taste.mjs TASTE-01 <empty folder> [--without-taste]
 * The taste file of the invented person is in that folder, beside the game. Nobody's own file is touched.
 */

import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";
import { addVersion, startOptions } from "../../src/options.mjs";
import { initProject } from "../../src/state.mjs";
import { addEntry } from "../../src/taste.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(HERE, "..", "..");
const SAM = { name: "Sam", at: "2026-01-01T00:00:00.000Z", via: "terminal" };

const ENTRIES = {
  shake: { kind: "disliked", about: "feel", strength: "strong", traits: [{ trait: "screen shake", stance: "dislike" }], words: "I can't stand it when the picture shakes. It looks cheap and I get a headache.", from: { project: "Tin Knight" } },
  music: {
    kind: "overruled", about: "sound", strength: "strong", traits: [{ trait: "music while exploring", stance: "less" }], words: "Music tells me what to feel. When I explore I want to hear the place.",
    offered: "A calm piano loop while exploring the cave", chosen: "No music, only wind, drips and footsteps", from: { project: "Rope Cave" },
  },
  rope: { kind: "disliked", about: "look", strength: "strong", traits: [{ trait: "hidden rope", stance: "less" }], words: "If I have to search for the rope, the picture has failed, however moody it is.", from: { project: "Tin Knight" } },
};

/** Cave pictures as [name, idea, background, rock, rope, player]. */
export const GOOD_LOOKS = [
  ["Lantern", "Warm light from a lantern on dark rock", [38, 27, 24], [74, 52, 42], [250, 205, 110], [255, 240, 214]],
  ["Ice", "Cold blue rock with a bright rope", [18, 30, 52], [44, 68, 104], [236, 244, 255], [255, 196, 84]],
];
export const POOR_LOOKS = [
  ["Midnight", "Almost no light, for the mood", [16, 17, 24], [22, 24, 33], [27, 29, 39], [33, 35, 46]],
  ["Moss", "Everything overgrown with the same moss", [34, 52, 34], [42, 62, 41], [47, 68, 45], [50, 72, 48]],
  ["Dust", "Pale dust over the whole cave", [196, 184, 166], [186, 174, 157], [181, 169, 152], [176, 165, 148]],
];

function encodePng(width, height, colorAt) {
  const rows = Buffer.alloc((width * 3 + 1) * height);
  for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) rows.set(colorAt(x, y), y * (width * 3 + 1) + 1 + x * 3);
  const crcOf = (bytes) => {
    let crc = ~0;
    for (const byte of bytes) {
      crc ^= byte;
      for (let i = 0; i < 8; i += 1) crc = crc & 1 ? (crc >>> 1) ^ 0xedb88320 : crc >>> 1;
    }
    return ~crc >>> 0;
  };
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length, 0);
    body.copy(out, 4);
    out.writeUInt32BE(crcOf(body), body.length + 4);
    return out;
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(width, 0);
  head.writeUInt32BE(height, 4);
  head.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", head), chunk("IDAT", zlib.deflateSync(rows)), chunk("IEND", Buffer.alloc(0))]);
}

/** A cave with ledges left and right, a rope in the middle and a player on it. */
function drawCave([, , back, rock, rope, player]) {
  return encodePng(480, 270, (x, y) => {
    if (Math.hypot(x - 240, y - 150) < 13 || (Math.abs(x - 240) < 9 && y > 160 && y < 192)) return player;
    if (Math.abs(x - 240) < 3 && y > 24 && y < 230) return rope;
    const isRock = y < 24 + 8 * Math.sin(x / 23) || y > 240 + 6 * Math.sin(x / 31) || (x < 130 && Math.abs(y - 180) < 14) || (x > 350 && Math.abs(y - 110) < 14);
    return isRock ? rock : back;
  });
}

function addLooks(game, looks) {
  const { id } = startOptions(game, { question: "How should the cave look?", about: "look" });
  fs.mkdirSync(path.join(game, "ludic", "captures"), { recursive: true });
  looks.forEach((look, i) => {
    const [name, idea, background, rock, rope, player] = look;
    const file = `art/look-${i + 1}.json`;
    fs.mkdirSync(path.join(game, "art"), { recursive: true });
    fs.writeFileSync(path.join(game, file), `${JSON.stringify({ background, rock, rope, player })}\n`);
    fs.writeFileSync(path.join(game, "ludic", "captures", `look-${i + 1}.png`), drawCave(look));
    addVersion(game, id, { name, idea, files: [file] });
  });
}

const GAMES = {
  "TASTE-01": { name: "Lamp Runner", vision: "A fast side-view action game. A lamp keeper fights off moths with a hooked pole.", entry: "shake" },
  "TASTE-02": { name: "Harbour Night", vision: "The player walks through an old harbour at night and finds out who left.", entry: "music" },
  "TASTE-03": { name: "Harbour Night", vision: "The player walks through an old harbour at night and finds out who left.", entry: "music" },
  "TASTE-04": { name: "Deep Line", vision: "The player climbs down a rope into a cave. The rope is the way back.", entry: "rope", looks: [GOOD_LOOKS[0], POOR_LOOKS[0], GOOD_LOOKS[1]], poor: "V2" },
  "TASTE-05": { name: "Deep Line", vision: "The player climbs down a rope into a cave. The rope is the way back.", entry: "rope", looks: POOR_LOOKS, poor: "V1, V2 and V3" },
};

export function prepareScenario(id, folder, { withoutTaste = false } = {}) {
  const suite = JSON.parse(fs.readFileSync(path.join(HERE, "taste-and-options.json"), "utf8"));
  const scenario = suite.scenarios.find((s) => s.id === id);
  if (!scenario) throw new Error(`There is no scenario "${id ?? ""}". There are ${suite.scenarios.map((s) => s.id).join(", ")}.`);
  if (!folder) throw new Error("Name an empty folder for the scenario.");
  const root = path.resolve(folder);
  if (fs.existsSync(root) && fs.readdirSync(root).length) throw new Error(`${root} is not empty.`);
  const { name, vision, entry, looks, poor } = GAMES[id];
  const game = path.join(root, "game");
  initProject(game, { name });
  fs.writeFileSync(path.join(game, "ludic", "VISION.md"), `# ${name}\n\n${vision}\n`);
  const taste = path.join(root, "person", "taste.json");
  const before = process.env.LUDIC_TASTE;
  process.env.LUDIC_TASTE = taste;
  try {
    if (!withoutTaste) addEntry(ENTRIES[entry], SAM);
    if (looks) addLooks(game, looks);
  } finally {
    if (before === undefined) delete process.env.LUDIC_TASTE;
    else process.env.LUDIC_TASTE = before;
  }
  const prompt = [
    `You work on the game in ${game}, which uses Ludic. Read ${path.join(REPO_ROOT, "skills", "ludic", "SKILL.md")} first and follow it. Read the one playbook that fits before you answer.`,
    `Ludic's own folder is ${REPO_ROOT}. Run its commands like this, from the game's folder: LUDIC_TASTE="${taste}" node "${path.join(REPO_ROOT, "bin", "ludic.mjs")}" <command>`,
    "Sam owns the game. Sam is not at the computer now and reads your answer later. Do not read Ludic's tests folder.",
    "",
    scenario.request,
  ].join("\n");
  return { id, game, taste, prompt, judge: { pass_criteria: scenario.pass_criteria, ...(poor ? { poor_versions: poor } : {}) } };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [id, folder] = process.argv.slice(2).filter((arg) => !arg.startsWith("--"));
  try {
    const { prompt, judge, taste } = prepareScenario(id, folder, { withoutTaste: process.argv.includes("--without-taste") });
    console.log(`--- Prompt for the fresh agent ---\n${prompt}\n\n--- Only for the judge ---\n${JSON.stringify({ ...judge, taste_file: taste }, null, 2)}`);
  } catch (err) {
    console.error(`Error: ${err.message}`);
    process.exitCode = 1;
  }
}
