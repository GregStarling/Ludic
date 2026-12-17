import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";
import { runCheck } from "../src/evidence.mjs";
import { adoptProject, checkDrift, initProject, updateCriterion, upgradeProject } from "../src/state.mjs";
import { contrastRatio, parseColor } from "../src/css-values.mjs";
import { checkStyle, comparePalette, isPixelScale, looksLikeNormalMap } from "../src/style.mjs";
import { findTextContrast, findTextSizes, gatherFacts, readSource } from "../src/ui-text.mjs";
import { decideStyle } from "./decided-style.mjs";

const CLI = path.resolve("bin", "ludic.mjs");

function project(t, stage) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ludic-style-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  if (stage) adoptProject(dir, { stage, name: "Tide" });
  else initProject(dir, { name: "Tide" });
  const put = (name, content) => {
    fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
    fs.writeFileSync(path.join(dir, name), content);
  };
  return { dir, put };
}

function png(width, height, colorAt) {
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length, 0);
    body.copy(out, 4);
    out.writeUInt32BE(crc(body), body.length + 4);
    return out;
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(width, 0);
  head.writeUInt32BE(height, 4);
  head.set([8, 6, 0, 0, 0], 8);
  const rows = Buffer.alloc(height * (width * 4 + 1));
  for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) rows.set(colorAt(x, y), y * (width * 4 + 1) + 1 + x * 4);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", head), chunk("IDAT", zlib.deflateSync(rows)), chunk("IEND", Buffer.alloc(0))]);
}
function crc(data) {
  let c = ~0;
  for (const byte of data) {
    c ^= byte;
    for (let i = 0; i < 8; i += 1) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return ~c >>> 0;
}

function wav(level, { rate = 48000, seconds = 1 } = {}) {
  const n = rate * seconds;
  const out = Buffer.alloc(44 + n * 2);
  out.write("RIFF", 0);
  out.writeUInt32LE(36 + n * 2, 4);
  out.write("WAVEfmt ", 8);
  out.writeUInt32LE(16, 16);
  out.writeUInt16LE(1, 20);
  out.writeUInt16LE(1, 22);
  out.writeUInt32LE(rate, 24);
  out.writeUInt32LE(rate * 2, 28);
  out.writeUInt16LE(2, 32);
  out.writeUInt16LE(16, 34);
  out.write("data", 36);
  out.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i += 1) out.writeInt16LE(Math.round(32767 * level * Math.sin((2 * Math.PI * 1000 * i) / rate)), 44 + i * 2);
  return out;
}

const BLUE = [27, 42, 65, 255];
const SAND = [224, 201, 166, 255];
const PINK = [255, 0, 200, 255];

function withoutFfmpeg(t) {
  const before = process.env.LUDIC_FFMPEG;
  process.env.LUDIC_FFMPEG = "off";
  t.after(() => (before === undefined ? delete process.env.LUDIC_FFMPEG : (process.env.LUDIC_FFMPEG = before)));
}

test("a new project gets the direction files, and the check names what is undecided", async (t) => {
  const { dir } = project(t);
  for (const name of ["ART.md", "AUDIO.md", "UI.md", "STYLE.json"]) assert.ok(fs.existsSync(path.join(dir, "ludic", name)), name);
  assert.match(fs.readFileSync(path.join(dir, "ludic", "ART.md"), "utf8"), /# Tide — Art Direction/);
  const res = await checkStyle(dir);
  assert.equal(res.status, "failed");
  for (const name of ["STYLE.json: feelings", "STYLE.json: visual.palette", "STYLE.json: audio.loudness", "STYLE.json: ui.min_text_px"]) assert.ok(res.undecided.includes(name), name);
  assert.ok(res.undecided.some((line) => line.startsWith("ART.md: 5 questions without an answer")));
  decideStyle(dir);
  assert.deepEqual(await checkStyle(dir), { status: "passed", checked: 0, readers: {}, findings: [], undecided: [], unchecked: [], excepted: [], data_textures: [], skipped_folders: [], notes: [] });
});

test("older projects get the direction files when they are upgraded", (t) => {
  const { dir } = project(t);
  const file = path.join(dir, "ludic", "STATE.json");
  const old = { ...JSON.parse(fs.readFileSync(file, "utf8")), schema_version: "1.0.0" };
  delete old.checks;
  delete old.content;
  fs.writeFileSync(file, JSON.stringify(old));
  fs.writeFileSync(path.join(dir, "ludic", "ART.md"), "my own notes");
  for (const name of ["AUDIO.md", "UI.md", "STYLE.json"]) fs.rmSync(path.join(dir, "ludic", name));
  assert.equal(upgradeProject(dir).added_files.length, 3);
  assert.equal(fs.readFileSync(path.join(dir, "ludic", "ART.md"), "utf8"), "my own notes");
  assert.equal(checkDrift(dir).clean, true);
});

test("only the image that leaves the palette is reported", async (t) => {
  const { dir, put } = project(t);
  decideStyle(dir, (s) => Object.assign(s.visual, { palette: ["#1b2a41", "#e0c9a6"], max_image_size: 64 }));
  put("art/fits.png", png(16, 16, (x, y) => (y < 8 ? BLUE : SAND)));
  // One of 64 pixels may differ, and soft edges do not count.
  put("art/spark.png", png(8, 8, (x, y) => (x + y === 0 ? PINK : y === 7 ? [128, 20, 20, 120] : BLUE)));
  put("art/off.png", png(16, 16, (x, y) => (y < 8 ? BLUE : PINK)));
  put("art/off_normal.png", png(16, 16, () => [128, 128, 255, 255]));
  put("art/wide.png", png(65, 2, () => BLUE));
  const res = await checkStyle(dir);
  assert.deepEqual(res.findings.map((f) => [f.rule, f.file]), [["palette", "art/off.png"], ["max_image_size", "art/wide.png"]]);
  assert.match(res.findings[0].found, /^50% fits the palette; most common other color #ff00c8, distance \d/);
  assert.equal(res.checked, 5);

  assert.deepEqual((await checkStyle(dir, ["art/fits.png"])).status, "passed");
  const cli = spawnSync(process.execPath, [CLI, "style-check", "art/off.png", "--dir", dir], { encoding: "utf8" });
  assert.equal(cli.status, 1);
  assert.equal(JSON.parse(cli.stdout).findings[0].file, "art/off.png");
});

test("color distance and pixel scale are measured as described", () => {
  const image = (colors) => ({ width: colors.length, height: 1, rgba: Uint8Array.from(colors.flat()) });
  assert.equal(comparePalette(image([BLUE]), ["#1b2a41"], 0).coverage, 100);
  // Black and white are the two ends of the lightness scale, 100 apart.
  assert.equal(comparePalette(image([[255, 255, 255, 255]]), ["#000000"], 5).worst.distance, 100);
  assert.equal(comparePalette(image([[28, 43, 66, 255]]), ["#1b2a41"], 2).coverage, 100);
  const squares = (n, w) => Uint8Array.from({ length: w * w }, (_, i) => i).reduce((out, i) => {
    const odd = (Math.floor((i % w) / n) + Math.floor(Math.floor(i / w) / n)) % 2;
    out.set(odd ? BLUE : SAND, i * 4);
    return out;
  }, new Uint8Array(w * w * 4));
  assert.equal(isPixelScale({ width: 8, height: 8, rgba: squares(2, 8) }, 2), true);
  assert.equal(isPixelScale({ width: 8, height: 8, rgba: squares(1, 8) }, 2), false);
  assert.equal(isPixelScale({ width: 8, height: 8, rgba: squares(2, 8) }, 3), false);
  assert.equal(Number(contrastRatio([0, 0, 0], [255, 255, 255]).toFixed(2)), 21);
});

test("sounds over the loudness target and text under the smallest size are reported", async (t) => {
  const { dir, put } = project(t);
  decideStyle(dir, (s) => {
    s.audio.loudness = [{ files: "music/**", max_lufs: -30 }, { files: "**", max_lufs: -16 }];
    s.audio.sample_rates = [48000];
    Object.assign(s.ui, { min_text_px: 16, type_scale: [16, 24] });
  });
  put("sfx/quiet.wav", wav(0.1));
  put("sfx/loud.wav", wav(0.8));
  put("sfx/slow.wav", wav(0.1, { rate: 22050 }));
  put("music/theme.wav", wav(0.1));
  put("hud.css", ".score { font-size: 24px }\n.hint {\n  font-size: 11px; color: #777; background: #888;\n}\n");
  const res = await checkStyle(dir);
  assert.deepEqual(res.findings.map((f) => [f.rule, f.file]).sort(), [
    ["loudness", "music/theme.wav"],
    ["loudness", "sfx/loud.wav"],
    ["min_contrast", "hud.css:2"],
    ["min_text_px", "hud.css:3"],
    ["sample_rates", "sfx/slow.wav"],
  ]);
});

/** "2:12" for 12 px in line 2, and "2:?" for a size that a person has to look at. */
const sizes = (ext, text, more = []) => {
  const source = readSource(text, ext);
  return findTextSizes(source, gatherFacts([source, ...more.map(([e, content]) => readSource(content, e))])).map((s) => `${s.line}:${s.px ?? "?"}`);
};
const contrasts = (text, ext = ".css") => findTextContrast(readSource(text, ext));

test("text sizes are found in web, Godot and Unity files", () => {
  assert.deepEqual(sizes(".css", "/* font-size: 3px */\na { font: bold 12px/1.4 Arial }\nb { font-size: 1.5rem }\nc { font-size: 2em }"), ["2:12", "3:24", "4:?"]);
  assert.deepEqual(sizes(".js", 'ctx.font = "italic 14px sans-serif";\nel.style.fontSize = "10px";\nconst s = { fontSize: 18 };'), ["1:14", "2:10", "3:18"]);
  assert.deepEqual(sizes(".tscn", "theme_override_font_sizes/font_size = 10\ntheme_override_colors/font_color = Color(1, 1, 1, 1)"), ["1:10"]);
  assert.deepEqual(sizes(".gd", 'label.add_theme_font_size_override("font_size", 9)'), ["1:9"]);
  assert.deepEqual(sizes(".prefab", "  m_FontData:\n    m_FontSize: 14\n  m_fontSize: 8.5\n  m_fontSizeMin: 2\n  m_FontSize: 0"), ["2:14", "3:8.5"]);
  assert.equal(contrasts("a { color: rgb(0, 0, 0); background-color: #fff }")[0].ratio, 21);
  assert.deepEqual(contrasts("a { border-color: #000; background: #fff }\nb { color: inherit; background: #fff }\nc { color: red; background: none }"), []);
});

test("files that cannot be measured are listed, and an exception needs a reason", async (t) => {
  const { dir, put } = project(t);
  withoutFfmpeg(t);
  decideStyle(dir, (s) => (s.visual.palette = ["#1b2a41"]));
  put("art/broken.png", "not a picture");
  put("Content/Hero.uasset", "binary");
  put("art/guest.png", png(2, 2, () => PINK));
  let res = await checkStyle(dir);
  assert.deepEqual(res.unchecked.map((u) => u.file), ["art/broken.png", "Content/Hero.uasset"]);
  assert.deepEqual(res.findings.map((f) => f.file), ["art/guest.png"]);
  decideStyle(dir, (s) => (s.exceptions = [{ files: "art/guest.png", reason: "" }]));
  await assert.rejects(checkStyle(dir), /every exception needs files and a reason/);
  decideStyle(dir, (s) => (s.exceptions = [{ files: "art/guest.png", reason: "A dream scene" }]));
  res = await checkStyle(dir);
  assert.deepEqual([res.status, res.excepted], ["unchecked", [{ file: "art/guest.png", reason: "A dream scene" }]]);
  assert.ok(res.notes.some((note) => /"exceptions" in ludic\/STYLE.json/.test(note) && note.includes("art/broken.png")));
  // The saved result passes only after a person has looked at what could not be measured.
  assert.equal((await runCheck(dir, { kind: "style" })).record.passed, false);
  decideStyle(dir, (s) => (s.exceptions = [{ files: "**", reason: "Greta looked at all of them" }]));
  assert.equal((await runCheck(dir, { kind: "style" })).record.passed, true);
});

test("a mistake in a rule is reported instead of switching the rule off", async (t) => {
  const { dir } = project(t);
  for (const [part, key, value] of [["visual", "palette", ["blue"]], ["visual", "palette", "blue"], ["audio", "loudness", -16], ["ui", "min_text_px", "16"], ["visual", "pixel_scale", 1.5]]) {
    decideStyle(dir, (s) => (s[part][key] = value));
    await assert.rejects(checkStyle(dir), new RegExp(`${part}\\.${key} must be`));
    decideStyle(dir, (s) => (s[part][key] = "any"));
  }
});

test("the look is finished only with a passing check and a named person's reason", async (t) => {
  const { dir } = project(t, 8);
  const complete = (more) => updateCriterion(dir, 8, "S08-C2", { status: "complete", evidence_type: "document", summary: "Every screen feels like the same calm sea", ...more });
  const before = await runCheck(dir, { kind: "style" });
  assert.equal(before.record.passed, false);
  assert.throws(() => complete({ observer: "Greta", ref: before.ref }), /needs a passing style result/);
  decideStyle(dir);
  const { ref } = await runCheck(dir, { kind: "style" });
  assert.throws(() => complete({ ref }), /needs the name of the person who judged it/);
  assert.throws(() => complete({ observer: "Greta", ref, evidence_type: "ai_design" }), /not an AI's/);
  assert.equal(complete({ observer: "Greta", ref }).criterion.status, "complete");
});

test("a direction file is finished when each question has an answer, below it or in its place", async (t) => {
  const { dir, put } = project(t);
  decideStyle(dir);
  const starter = (name) => fs.readFileSync(path.resolve("starter", "project", name), "utf8");
  const open = async () => (await checkStyle(dir)).undecided;
  const below = starter("ART.md").replace(/^_.+_$/gm, (question) => `${question}\n\nA calm sea.`);
  put("ludic/ART.md", below);
  assert.deepEqual(await open(), []);
  // As an editor that breaks long lines and prefers * would save it.
  put("ludic/ART.md", below.replace(/_/g, "*").replace(/ before /g, "\nbefore ").replace(/\n/g, "\r\n"));
  assert.deepEqual(await open(), []);

  const unfinished = [
    ["", /^ART\.md: 5 questions/],
    [starter("ART.md"), /^ART\.md: 5 questions/],
    [starter("ART.md").replace(/^_.+_$/gm, ""), /^ART\.md: 5 questions/],
    [starter("ART.md").replace(/^_.+_$/gm, "TODO"), /^ART\.md: 5 questions/],
    [starter("ART.md").replace(/^_.+_$/gm, "<!-- later -->\n### Notes\n- "), /^ART\.md: 5 questions/],
    [below.replace(/^## 4\..*$/m, ""), /^ART\.md: 1 question without.*"What the Player Must See First"/],
    [starter("ART.md").replace(/^_(?!Which).+_$/gm, "### Detail\nA calm sea."), /^ART\.md: 1 question without.*"What the Player Must See First"/],
  ];
  for (const [content, expected] of unfinished) {
    put("ludic/ART.md", content);
    const [line, ...others] = await open();
    assert.match(line, expected);
    assert.deepEqual(others, []);
  }
});

test("a sprite named like a normal map is compared with the palette, and real data textures are named", async (t) => {
  const { dir, put } = project(t);
  decideStyle(dir, (s) => (s.visual.palette = ["#1b2a41"]));
  for (const side of ["n", "e"]) put(`art/player_${side}.png`, png(8, 8, () => PINK));
  put("art/sky_n.png", png(8, 8, () => [135, 206, 235, 255]));
  put("art/rock_n.png", png(16, 16, (x) => [128 + 60 * Math.sin(x), 128, 240, 255]));
  put("art/rock_roughness.png", png(8, 8, () => PINK));
  const res = await checkStyle(dir);
  assert.deepEqual(res.findings.map((f) => f.file), ["art/player_e.png", "art/player_n.png", "art/sky_n.png"]);
  assert.match(res.findings[1].found, /named like a normal map, but its pixels do not look like one/);
  assert.deepEqual(res.data_textures, ["art/rock_n.png", "art/rock_roughness.png"]);

  const looks = (...pixel) => looksLikeNormalMap({ rgba: Uint8Array.from({ length: 64 }, (_, i) => pixel[i % 4]) });
  const layouts = { "red and green": [128, 128, 0, 255], "green and alpha": [255, 128, 255, 128], "grey and alpha": [128, 128, 128, 128] };
  for (const [name, pixel] of Object.entries(layouts)) assert.equal(looks(...pixel), true, name);
  for (const pixel of [[128, 128, 128, 255], [0, 0, 0, 255], [255, 255, 255, 255], [0, 0, 0, 0]]) assert.equal(looks(...pixel), false, pixel.join());
});

/** The header of an Aseprite file. */
function aseprite(width, height) {
  const out = Buffer.alloc(128);
  out.writeUInt32LE(128, 0);
  out.writeUInt16LE(0xa5e0, 4);
  out.writeUInt16LE(1, 6);
  out.writeUInt16LE(width, 8);
  out.writeUInt16LE(height, 10);
  return out;
}

/** The header of a Photoshop file. Nothing after it is needed to know the size. */
function psd(width, height, version = 1) {
  const out = Buffer.alloc(40);
  out.write("8BPS");
  out.writeUInt16BE(version, 4);
  out.writeUInt16BE(4, 12);
  out.writeUInt32BE(height, 14);
  out.writeUInt32BE(width, 18);
  out.writeUInt16BE(8, 22);
  out.writeUInt16BE(3, 24);
  return out;
}

test("paint files that ship with the game are checked, and those beside it are not", async (t) => {
  withoutFfmpeg(t);
  const { dir, put } = project(t);
  decideStyle(dir, (s) => Object.assign(s.visual, { palette: ["#1b2a41"], max_image_size: 1024 }));
  put("Assets/Art/Hero.psd", psd(4096, 4096));
  put("Assets/Raw~/Hero.psd", psd(4096, 4096));
  put("web/public/hero.psb", psd(512, 512, 2));
  put("godot/project.godot", "");
  put("godot/hero.aseprite", "");
  put("godot/raw/.gdignore", "");
  put("godot/raw/hero.psd", psd(4096, 4096));
  put("source/hero.psd", psd(4096, 4096));
  let res = await checkStyle(dir);
  assert.deepEqual(res.findings.map((f) => [f.rule, f.file]), [["max_image_size", "Assets/Art/Hero.psd"]]);
  assert.deepEqual(res.unchecked.map((u) => u.file), ["Assets/Art/Hero.psd", "godot/hero.aseprite", "web/public/hero.psb"]);
  for (const name of ["source", "source/hero.psd"]) {
    res = await checkStyle(dir, [name]);
    assert.deepEqual(res.findings.map((f) => f.file), ["source/hero.psd"], name);
  }
});

test("the size of an Aseprite file is checked, and its colors are left to a person", async (t) => {
  const { dir, put } = project(t);
  put("project.godot", "");
  put("art/hero.aseprite", aseprite(4096, 64));
  put("art/tree.ase", aseprite(32, 32));
  put("art/swatches.ase", "ASEF of another program");
  decideStyle(dir, (s) => (s.visual.max_image_size = 1024));
  let res = await checkStyle(dir);
  assert.deepEqual(res.findings.map((f) => [f.rule, f.file, f.found]), [["max_image_size", "art/hero.aseprite", "4096 x 64"]]);
  assert.deepEqual(res.unchecked.map((u) => u.file), ["art/swatches.ase"]);
  decideStyle(dir, (s) => (s.visual.palette = ["#1b2a41"]));
  res = await checkStyle(dir, ["art/tree.ase"]);
  assert.equal(res.status, "unchecked");
  assert.match(res.unchecked[0].reason, /knows the size of Aseprite files, but not their colours/);
});

test("a go.mod file is not treated as music", async (t) => {
  const { dir, put } = project(t);
  decideStyle(dir);
  put("server/go.mod", "module tide\n");
  assert.equal((await checkStyle(dir)).status, "passed");
  put("music/theme.mod", "x");
  assert.deepEqual((await checkStyle(dir)).unchecked.map((u) => u.file), ["music/theme.mod"]);
});

test("the exception that the note suggests clears a folder without anything to measure", async (t) => {
  const { dir, put } = project(t);
  decideStyle(dir);
  put("models/a.glb", "");
  const { status, notes } = await checkStyle(dir, ["models"]);
  assert.equal(status, "unchecked");
  const suggested = JSON.parse(/\{"files".*\}/.exec(notes.join())[0]);
  assert.equal(suggested.files, "models/");
  decideStyle(dir, (s) => (s.exceptions = [suggested]));
  const res = await checkStyle(dir, ["models"]);
  assert.deepEqual([res.status, res.excepted.map((e) => e.file)], ["passed", ["models/"]]);
  // The project's own folder is the same as no name at all.
  assert.deepEqual(await checkStyle(dir, ["."]), await checkStyle(dir));
});

test("what Ludic cannot measure is never called passed or damaged", async (t) => {
  withoutFfmpeg(t);
  const { dir, put } = project(t);
  decideStyle(dir, (s) => (s.visual.palette = ["#1b2a41"]));
  const unknown = ["a.svg", "a.tif", "a.avif", "a.ico", "a.aif", "a.m4a", "a.aac", "a.xm"];
  for (const name of unknown) put(`new/${name}`, "something else");
  put("other/hero.glb", "");
  put("other/notes.txt", "");
  let res = await checkStyle(dir, ["new"]);
  assert.equal(res.status, "unchecked");
  assert.deepEqual(res.unchecked.map((u) => u.file).sort(), unknown.map((name) => `new/${name}`).sort());
  for (const { reason } of res.unchecked) assert.match(reason, /^Ludic cannot measure [A-Z0-9]+ files/);
  put("new/broken.png", "not a picture");
  assert.match((await checkStyle(dir, ["new/broken.png"])).unchecked[0].reason, /damaged/);
  for (const name of ["other", "other/hero.glb", "other/notes.txt"]) {
    res = await checkStyle(dir, [name]);
    assert.deepEqual([res.status, res.unchecked.length], ["unchecked", 1], name);
  }
  const cli = spawnSync(process.execPath, [CLI, "style-check", "new/a.svg", "--dir", dir], { encoding: "utf8" });
  assert.deepEqual([cli.status, JSON.parse(cli.stdout).status], [1, "unchecked"]);
});

test("folders that a tool fills are named, and are checked when somebody names them", async (t) => {
  const { dir, put } = project(t);
  decideStyle(dir, (s) => (s.visual.palette = ["#1b2a41"]));
  put("build/out.png", png(2, 2, () => PINK));
  put("assets/build/hut.png", png(2, 2, () => PINK));
  const files = async (...names) => {
    const res = await checkStyle(dir, names);
    return [res.findings.map((f) => f.file), res.skipped_folders];
  };
  assert.deepEqual(await files(), [["assets/build/hut.png"], ["build/"]]);
  assert.deepEqual(await files("assets", "assets/build/hut.png"), [["assets/build/hut.png"], []]);
  assert.deepEqual(await files("build"), [["build/out.png"], []]);
  assert.deepEqual(await files("build/out.png"), [["build/out.png"], []]);
});

test("a named file needs only the rules about its kind to be decided", async (t) => {
  const { dir, put } = project(t);
  put("art/a.png", png(2, 2, () => BLUE));
  let res = await checkStyle(dir, ["art/a.png"]);
  assert.deepEqual([res.status, res.undecided], ["failed", ["palette", "pixel_scale", "max_image_size"].map((key) => `STYLE.json: visual.${key}`)]);
  decideStyle(dir, (s) => (s.audio.loudness = null));
  res = await checkStyle(dir, ["art/a.png"]);
  assert.equal(res.status, "passed");
});

test("rules with a starting value can be set to any, and null means undecided", async (t) => {
  const { dir, put } = project(t);
  put("art/a.png", png(2, 2, () => PINK));
  const rules = [["visual", "palette_tolerance"], ["visual", "palette_coverage"], ["audio", "max_peak_db"], ["ui", "min_contrast"], ["visual", "data_textures"]];
  for (const [part, key] of rules) {
    decideStyle(dir, (s) => (s[part][key] = null));
    assert.deepEqual((await checkStyle(dir)).undecided, [`STYLE.json: ${part}.${key}`]);
    decideStyle(dir, (s) => (s[part][key] = JSON.parse(fs.readFileSync("starter/project/STYLE.json", "utf8"))[part][key]));
  }
  for (const key of ["palette_tolerance", "palette_coverage"]) {
    decideStyle(dir, (s) => Object.assign(s.visual, { palette: ["#1b2a41"], palette_tolerance: 6, palette_coverage: 95, [key]: "any" }));
    assert.equal((await checkStyle(dir)).status, "passed", key);
  }
});

test("a list with the wrong shape gets a message that names the key", async (t) => {
  const { dir, put } = project(t);
  put("art/a.png", png(2, 2, () => PINK));
  for (const data of ["**/*_n.*", "any", [1]]) {
    decideStyle(dir, (s) => (s.visual.data_textures = data));
    await assert.rejects(checkStyle(dir), /visual\.data_textures must be a list of file patterns/);
  }
  decideStyle(dir, (s) => (s.visual.data_textures = []));
  for (const exceptions of [{ files: "a", reason: "b" }, "art", [{ files: ["a"], reason: "b" }], ["art"]]) {
    decideStyle(dir, (s) => (s.exceptions = exceptions));
    await assert.rejects(checkStyle(dir), /exceptions must be a list, and every exception needs files and a reason/);
  }
});

test("the strictest loudness limit applies, in any order", async (t) => {
  const { dir, put } = project(t);
  put("music/theme.wav", wav(0.4));
  const limits = [{ files: "**", max_lufs: -9 }, { files: "music/**", max_lufs: -24 }];
  for (const loudness of [limits, [...limits].reverse()]) {
    decideStyle(dir, (s) => (s.audio.loudness = loudness));
    assert.deepEqual((await checkStyle(dir)).findings.map((f) => f.wanted), ["at most -24 LUFS (music/**)"]);
  }
});

test("hidden colors in see-through pixels do not break the pixel scale", () => {
  const square = (x, y) => (Math.floor(x / 2) + Math.floor(y / 2)) % 2;
  const image = (hidden) => ({ width: 8, height: 8, rgba: Uint8Array.from({ length: 64 }, (_, i) => i).reduce((out, i) => (out.set(square(i % 8, i >> 3) ? BLUE : hidden(i), i * 4), out), new Uint8Array(256)) });
  assert.equal(isPixelScale(image((i) => [i, 2 * i, 3, 0]), 2), true);
  assert.equal(isPixelScale(image((i) => [i, 2 * i, 3, 9]), 2), false);
});

test("sizes are read in every common way of writing them", () => {
  assert.deepEqual(sizes(".css", ".a{font-size:.5rem} .b{font:.5rem Arial} .c{font-size:12pt}\n.d{font-size:clamp(8px, 1vw, 10px)} .e{font-size:var(--hint)} :root{--hint:9px}\n.f{font-size:var(--none, 7px)}"), ["1:8", "1:16", "2:8", "2:9", "3:7"]);
  assert.deepEqual(sizes(".scss", "$hint: 9px !default;\n.a { .b { font-size: $hint } font-size: #{$hint} }\n.c { font: $weight 8px/1 $family; font-size: $hint * 2 }"), ["2:9", "2:?", "3:8", "3:?"]);
  assert.deepEqual(sizes(".js", 'ctx.font = `${weight} 9px Arial`;\nconst HUD_FONT_SIZE = 8;\nel.style.setProperty("font-size", "7px");\ntext.setFontSize(6);'), ["1:9", "2:8", "3:7", "4:6"]);
  assert.deepEqual(sizes(".tsx", "type P = { fontSize?: number };\nconst A = ({ fontSize = 9 }: P) => <Text fontSize={8} />;"), ["2:9", "2:8"]);
  assert.deepEqual(sizes(".gd", 'var font_size := 9\nvar font_size: int = 8\nfunc show(font_size: int) -> void:\nif font_size == 7: draw_string(font, Vector2(1, 2), "a, b", 0, -1, 6)'), ["1:9", "2:8", "4:6"]);
  assert.deepEqual(sizes(".cs", 'label.AddThemeFontSizeOverride("font_size", 9);\nlabel.style.fontSize = new StyleLength(new Length(8, LengthUnit.Pixel));\nlabel.fontSize = 7f;\nlabel.style.fontSize = new Length(80, LengthUnit.Percent);\nint fontSize; if (fontSize != 4) return;'), ["1:9", "2:8", "3:7", "4:?"]);
  assert.deepEqual(sizes(".unity", "      propertyPath: m_fontSize\n      value: 9\n      propertyPath: m_FontData.m_FontSize\n      value: 8\n"), ["2:9", "4:8"]);
  assert.deepEqual(sizes(".uxml", '<ui:Label style="font-size: 9px;" />\n<Style src="a.uss" />\n<ui:Label style="font-size: 8px;" />'), ["1:9", "3:8"]);
});

test("sizes are found in C# properties, in setFont() and in calls that set a value", () => {
  for (const code of ["[Export] public int FontSize { get; set; } = 9;", "public float HudFontSize\n{\n  get;\n  private set;\n} = 9f;", 'label.Set("theme_override_font_sizes/font_size", 9);']) assert.deepEqual(sizes(".cs", code), ["1:9"], code);
  for (const code of ["text.setFont('9px Arial')", "text.setFont('arcade', 9)", 'el.style.setProperty("font", "9px Arial")', '$(".a").css("font-size", 9)', 'svg.attr("x", f(1)).style("font-size", "9px")']) assert.deepEqual(sizes(".js", code), ["1:9"], code);
  for (const code of ["text.setFont(TITLE)", "text.setFont(size + 'px Arial')", 'el.setAttribute("font-size", size)']) assert.deepEqual(sizes(".js", code), ["1:?"], code);
  for (const code of ['tween.tween_property($A, "theme_override_font_sizes/font_size", 9, 0.5)', "@export var font_size: int = 9: set = resize"]) assert.deepEqual(sizes(".gd", code), ["1:9"], code);
  for (const code of ['doc.setFont("helvetica", "bold")', "class A { setFont(font) { this.setFont(font) } }"]) assert.deepEqual(sizes(".js", code), [], code);
});

test("settings panels, log lines and messages set no text size", () => {
  const messages = {
    ".js": ['gui.add(params, "fontSize", 10, 72);', 'pane.addBinding(P, "fontSize", { min: 8, max: 72 });', 'console.log("fontSize:", hud.fontSize);\nhud.setText("ready");', "console.log(`fontSize: ${x}`)", 'console.log("%cHi", "font-size: 9px")', 'console.log("a; b :)", "font-size: " + x)', 'console.log("hud", { fontSize: hud.fontSize })', 'throw new Error("fontSize: must be a number")', 'toast("font-size: must be a number")', 'toast("fontSize: " + x)', 'console.log("font:", ctx.font); a.textContent = "9px"'],
    ".gd": ['print("font_size: ", x)', 'print("font_size: %d" % x)', 'push_error("font_size: " + str(x))'],
    ".cs": ['Debug.Log("fontSize: " + t.fontSize);', 'Debug.Log($"fontSize: {t.fontSize}");', 'GD.Print("FontSize: ", 9);', 'throw new ArgumentException("font-size: " + x);'],
    ".html": ['<script>console.log("font-size: " + x);\nshow("ready")</script>'],
  };
  for (const [ext, lines] of Object.entries(messages)) for (const line of lines) assert.deepEqual(sizes(ext, line), [], line);
  // A variable in a log line gets no value there.
  assert.deepEqual(sizes(".js", 'console.log("--hint:" + x); a.style.cssText = "font-size: var(--hint)"', [[".css", ":root{--hint:9px}"]]), ["1:9"]);
});

test("styles inside strings are read up to the end of the string", () => {
  for (const code of ['a.style.cssText = "color: red; font-size: 9px; top: 0"', "a.innerHTML = '<b style=\"font-size:9px\">x</b>'", "const theme = '{\"fontSize\": 9}'", "onError(() => { a.fontSize = 9 })", 'showError("Oops", { fontSize: 9 })', "printLabel(0, 0, { fontSize: 9 })", 'console.log("oh no :("), a.style.fontSize = "9px"', 'showError("<b style=\\"font-size:9px\\">no</b>")']) assert.deepEqual(sizes(".js", code), ["1:9"], code);
  for (const code of ['a.style.cssText = "font-size: " + n + "px"', 'a.style.cssText = "font-size: 1" + n + "px"', "a.style.cssText = `font-size: ${n}px`", "b = '<text font-size=\"' + n + '\">'", 'a.style.cssText = "--hint:" + n + "px"; b.style.cssText = "font-size: var(--hint)"', "<p>Don't</p><b style={{fontSize: small}}>can't</b>"]) assert.deepEqual(sizes(".js", code), ["1:?"], code);
  const [{ why }] = findTextSizes(readSource('a.style.cssText = "font-size:" + n + "px";', ".js"));
  assert.equal(why, 'what follows "font-size:" is worked out while the game runs');
});

test("a size that Ludic cannot convert is unchecked, not guessed", () => {
  for (const size of ["1.5em", "5vw", "120%", "small", "calc(1px + 1vw)"]) {
    assert.deepEqual(sizes(".js", `title.style.fontSize = "${size}";`), ["1:?"], size);
    assert.deepEqual(sizes(".css", `a { font-size: ${size} }`), ["1:?"], size);
  }
  for (const code of ["ctx.font = `${size}px Arial`", 'ctx.font = size + "px Arial"', "ctx.font = SMALL", 'el.style.fontSize = size + "px"', 'el.style.fontSize = "1" + digit', "fontSize = small ? 9 : 20", "fontSize *= 2", "fontSize: 0.2"]) assert.deepEqual(sizes(".js", code), ["1:?"], code);
  // None of these sets a text size.
  for (const code of ["this.font = font", 'load({ font: "fonts/a2.woff" })', 'const names = ["font-size", "color"]', 'case "fontSize": return 9', "maxFontSize = 9", 'fontSize = "inherit"', "a.fontSize === 9"]) assert.deepEqual(sizes(".js", code), [], code);
  assert.deepEqual(sizes(".css", "a{font-size:var(--a)} b{--a:clamp(var(--a),1px,2px)}"), ["1:?"]);
  assert.deepEqual(sizes(".css", "a{font-size:var(--a)} b{--a:9px} c{--a:20px}"), ["1:?"]);
});

test("rem follows the size that the project gives to html", () => {
  assert.deepEqual(sizes(".css", "a{font-size:1rem}", [[".css", "html{font-size:62.5%} body{font-size:1.6rem}"]]), ["1:10"]);
  // The size of html is only a base when body has its own. Without one it is the size of plain text.
  assert.deepEqual(sizes(".css", "html{font-size:62.5%}\nbody{font-size:1.6rem}"), ["2:16"]);
  assert.deepEqual(sizes(".css", "html{font-size:9px}"), ["1:9"]);
  assert.deepEqual(sizes(".css", "a{font-size:1rem}", [[".css", "html{font-size:10px} @media print{html{font-size:12px}}"]]), ["1:?"]);
  assert.deepEqual(sizes(".css", "a{font-size:1rem}", [[".js", "document.documentElement.style.fontSize = `${w}px`"]]), ["1:?"]);
});

test("comments are ignored, but not comment signs inside strings", () => {
  assert.deepEqual(sizes(".js", '// ctx.font = "8px Arial";\nctx.font = "20px Arial"; /* fontSize = 7 */'), ["2:20"]);
  assert.deepEqual(sizes(".js", 'const pics = import.meta.glob("./assets/*.png");\nctx.font = "9px Arial";\n/* draw */'), ["2:9"]);
  assert.deepEqual(sizes(".js", "const quote = /[\"'`]/; // fontSize = 3\nconst text = `${open ? `it's` : \"//\"}`; // fontSize = 4\nconst half = a / b; fontSize = 5;"), ["3:5"]);
  assert.deepEqual(sizes(".gd", '# label.font_size = 8\nlabel.text = "#1"; label.font_size = 20'), ["2:20"]);
  assert.deepEqual(sizes(".cs", '// label.fontSize = 8;\nvar path = @"C:\\"; label.fontSize = 20; // fontSize = 7'), ["2:20"]);
  assert.deepEqual(sizes(".scss", "// a { font-size: 8px }\na { background: url(//cdn/x.png); font-size: 20px }"), ["2:20"]);
  assert.deepEqual(sizes(".tscn", "; font_size = 8\nfont_size = 20"), ["2:20"]);
  assert.deepEqual(sizes(".html", '<!-- <b style="font-size:8px"> -->\n<p>Don\'t</p><style>/* a{font-size:7px} */ a{font-size:20px}</style>\n<script>// fontSize = 6\n</script><b style="font-size:21px">'), ["2:20", "4:21"]);
});

test("contrast is found for every way to write a color, or left to a person", () => {
  const ratios = (text) => contrasts(text).map((c) => (c.why ? "?" : Number(c.ratio.toFixed(2))));
  assert.deepEqual(ratios("a{color:white;background:white} b{color:#fff;background:#ffffffff} c{color:rgb(100% 100% 100%);background:hsl(0 0% 100%)}"), [1, 1, 1]);
  assert.deepEqual(ratios("a{color:var(--ink);background:#fff no-repeat} :root{--ink:WHITE}"), [1]);
  // Half see-through black on white looks grey.
  assert.deepEqual(ratios("a{color:rgba(0,0,0,.5);background:#fff}"), [3.98]);
  assert.deepEqual(ratios("a{color:#fff;background:url(a.png)} b{color:#fff;background:rgba(0,0,0,.5)} c{color:var(--none);background:#fff} d{color:lab(50% 1 1);background:#fff}"), ["?", "?", "?", "?"]);
  // A picture covers the background color, whichever of them comes first.
  for (const rule of ["background-color:#000;background-image:linear-gradient(#fff,#eee)", "background:url(a.png);background-color:#000", "background-image:url(a.png)", "background-color:#000;background-image:var(--p)"]) assert.deepEqual(ratios(`a{color:#fff;${rule}}`), ["?"], rule);
  for (const rule of ["background-color:#000;background-image:none", "background-image:url(a.png);background:#000", "background:url(a.png);background-image:none;background-color:#000"]) assert.deepEqual(ratios(`a{color:#fff;${rule}}`), [21], rule);
  assert.deepEqual(parseColor("hsl(120, 100%, 25%)").map(Math.round), [0, 128, 0]);
  assert.deepEqual([parseColor("SlateGrey"), parseColor("blurple")], [[112, 128, 144], null]);
});

test("a person is told about unknown sizes and contrast only when a rule needs them", async (t) => {
  const { dir, put } = project(t);
  put("a.css", "\na { font-size: 2em; color: #fff; background: url(a.png) }\nb { font-size: clamp(16px, 2vw, 24px) }");
  decideStyle(dir, (s) => Object.assign(s.ui, { min_text_px: 16, type_scale: [16, 24] }));
  let res = await checkStyle(dir);
  assert.deepEqual([res.status, res.unchecked.map((u) => u.file)], ["unchecked", ["a.css:2", "a.css:3", "a.css:2"]]);
  assert.ok(res.notes.some((note) => note.includes('"files":"a.css"')));
  decideStyle(dir, (s) => Object.assign(s.ui, { min_text_px: "any", type_scale: "any", min_contrast: "any" }));
  res = await checkStyle(dir);
  assert.equal(res.status, "passed");
});

test("a file of 2 MB on one line is searched in less than a second", () => {
  const long = (text) => text.repeat(Math.ceil((2 * 1024 * 1024) / text.length));
  const files = {
    "a variable with many values": Array.from({ length: 100_000 }, (_, i) => `:root{--x:${i}px}${i % 5 ? "" : "a{font-size:var(--x)}"}`).join(""),
    "an embedded picture": `hero.src = "data:image/png;base64,${long("Ab--3/x+")}"; function draw(){ }`,
    ...Object.fromEntries(["font:", "font-size:", "a{", "/*/", "`${", "url(", "#{", '"', '"\\', "'\\", " ", "--a:1;", "=/[", "<!--", "{", "{}", '"fontSize",', '"fontSize:"+', "setFont(", "log("].map((text) => [text, long(text)])),
  };
  for (const [name, text] of Object.entries(files)) {
    for (const ext of [".html", ".js", ".css", ".scss", ".gd"]) {
      const content = ext === ".html" && name.startsWith("an") ? `<canvas></canvas><script>${text}</script>` : text;
      const started = performance.now();
      const source = readSource(content, ext);
      const facts = gatherFacts([source]);
      findTextSizes(source, facts);
      findTextContrast(source, facts);
      // Other tests run at the same time, so this allows more than a second. Slow patterns took minutes.
      assert.ok(performance.now() - started < 4000, `${name} in ${ext}`);
    }
  }
});

test("brackets that hold nothing take up no room as style rules", () => {
  assert.deepEqual(readSource("{".repeat(1000), ".css").rules, []);
  assert.deepEqual(readSource("a { b { c: d } } e {}", ".scss").rules.map((rule) => rule.selector), ["b"]);
});

test("the help shows how to save a style result", () => {
  const { stdout } = spawnSync(process.execPath, [CLI, "help"], { encoding: "utf8" });
  assert.match(stdout, /run-check --kind performance\|style\|assets/);
});
