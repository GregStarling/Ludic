import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { approveAsset, checkAssets, loadAssets, recordAsset, scanAssets, writeCredits } from "../src/assets.mjs";
import { runCheck } from "../src/evidence.mjs";
import { probeGameProject } from "../src/probe.mjs";
import { initProject, loadState, saveState, updateCriterion } from "../src/state.mjs";
import { passPerformance } from "./measured.mjs";

function project(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ludic-assets-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  initProject(dir, { name: "Tide" });
  const put = (name, text = name) => {
    fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
    fs.writeFileSync(path.join(dir, name), text);
  };
  const page = (name) => fs.readFileSync(path.join(dir, "ludic", name), "utf8");
  const bad = (options) => Object.fromEntries(checkAssets(dir, options).problems.map((p) => [p.asset, p.problems.join("; ")]));
  const record = (name) => loadAssets(dir).assets.find((r) => r.path === name);
  return { dir, put, page, bad, record };
}

const BIN = fileURLToPath(new URL("../bin/ludic.mjs", import.meta.url));
const ludic = (...args) => spawnSync(process.execPath, [BIN, ...args], { encoding: "utf8" });
const DOWNLOADED = { source: "downloaded", author: "Ann", license: "CC-BY-4.0", proof: "https://example.com/song" };

test("the check names exactly the assets with a problem, and the credits list the good one", (t) => {
  const { dir, put, page, bad } = project(t);
  put("art/hero.png");
  put("art/rock.png");
  put("sound/jump.wav");
  recordAsset(dir, ["art/hero.png"], { source: "made", author: "Maya" });
  recordAsset(dir, ["sound/jump.wav"], { source: "downloaded", author: "Sam", proof: "https://example.com/jump" });
  assert.deepEqual(bad(), { "art/rock.png": "it has no record", "sound/jump.wav": "it has no license" });
  const res = writeCredits(dir, "Tide");
  assert.deepEqual([res.listed, res.left_out], [1, ["art/rock.png", "sound/jump.wav"]]);
  assert.match(page("CREDITS.md"), /Not complete.*2 assets left out[\s\S]*## Maya\n\n- art\/hero\.png \(own work\)/);
  assert.doesNotMatch(page("CREDITS.md"), /rock|jump/);
});

test("a scan never guesses: origin and license stay unknown, and a license file is only a hint", (t) => {
  const { dir, put, bad, record } = project(t);
  put("addons/dialogue/plugin.gd", "extends Node");
  put("addons/dialogue/LICENSE.md", "MIT License");
  put("font/round.ttf");
  put("package.json", JSON.stringify({ dependencies: { three: "^0.170.0" } }));
  put("Packages/manifest.json", JSON.stringify({ dependencies: { "com.unity.ugui": "2.0.0", "com.someone.tween": "1.2.0" } }));
  const res = scanAssets(dir);
  assert.deepEqual(res.added.sort(), ["addons/dialogue/", "font/round.ttf", "npm:three", "unity:com.someone.tween"]);
  assert.deepEqual(res.license_files_to_read, [{ asset: "addons/dialogue/", read: "addons/dialogue/LICENSE.md" }]);
  assert.deepEqual([record("addons/dialogue/").source, record("addons/dialogue/").license], ["unknown", "unknown"]);
  assert.match(bad()["font/round.ttf"], /nobody recorded where it came from; it has no license/);
  assert.deepEqual(scanAssets(dir).added, []);

  recordAsset(dir, ["npm:three", "addons/dialogue"], { source: "downloaded", license: "MIT", proof: "package page" });
  assert.deepEqual(Object.keys(bad()), ["font/round.ttf", "unity:com.someone.tween"]);
  put("package.json", JSON.stringify({ dependencies: { three: "^0.171.0" } }));
  put("addons/dialogue/extra.gd", "extends Node");
  assert.match(bad()["npm:three"], /version changed to \^0\.171\.0/);
  assert.match(bad()["addons/dialogue/"], /changed after it was recorded/);
});

test("a person's approval belongs to one exact file", (t) => {
  const { dir, put, bad } = project(t);
  put("art/hero.png");
  put("art/tree.png");
  recordAsset(dir, ["art/**"], { source: "made", author: "Maya" });
  assert.deepEqual(bad(), {});
  assert.equal(Object.keys(bad({ release: true })).length, 2);
  assert.throws(() => approveAsset(dir, ["art/**"], {}), /--observer NAME/);
  approveAsset(dir, ["art/**"], { observer: "Greta" });
  assert.deepEqual(bad({ release: true }), {});

  put("art/hero.png", "changed");
  assert.equal(bad({ release: true })["art/hero.png"], "it changed after it was recorded; nobody approved this version");
  assert.throws(() => approveAsset(dir, ["art/hero.png"], { observer: "Greta" }), /changed after it was recorded/);
  recordAsset(dir, ["art/hero.png"], { human_edits: "New hat" });
  assert.equal(bad({ release: true })["art/hero.png"], "nobody approved this version");
  assert.throws(() => approveAsset(dir, ["art/hero.png"], { observer: "Greta", reject: true }), /--reason/);
  approveAsset(dir, ["art/hero.png"], { observer: "Greta", reject: true, reason: "Wrong hat" });
  assert.match(bad()["art/hero.png"], /Greta rejected it, but it is still in the game/);
});

test("a bought pack is one record, and what it holds needs none of its own", (t) => {
  const { dir, put, bad, record } = project(t);
  put("Assets/Forest/tree.fbx");
  put("Assets/Forest/bark.png");
  put("Assets/own.png");
  recordAsset(dir, ["Assets/Forest/"], { source: "bought", author: "Pine Studio", license: "Asset Store EULA", proof: "receipts/forest.pdf" });
  recordAsset(dir, ["Assets/own.png"], { source: "made" });
  assert.deepEqual(loadAssets(dir).assets.map((r) => r.path), ["Assets/Forest/", "Assets/own.png"]);
  assert.deepEqual(bad(), {});
  put("Assets/Forest/moss.png");
  assert.deepEqual(Object.keys(bad()), ["Assets/Forest/"]);
  assert.equal(record("Assets/Forest/").kind, "folder");
});

test("notices hold the license text, and the disclosure says what AI made", (t) => {
  const { dir, put, page } = project(t);
  put("font/round.ttf");
  put("font/OFL.txt", "SIL Open Font License, full text");
  put("art/a.png");
  put("art/b.png");
  put("ludic-runtime.js", "// bridge");
  recordAsset(dir, ["font/round.ttf"], { source: "downloaded", author: "Ana", license: "OFL-1.1", proof: "font/OFL.txt", license_file: "font/OFL.txt" });
  recordAsset(dir, ["art/a.png", "art/b.png"], { source: "generated", tool: "PaintBot", license: "PaintBot terms" });
  assert.match(checkAssets(dir).problems[0].problems[0], /tool and the model/);
  recordAsset(dir, ["art/**"], { model: "v3", prompt: "a tree", seed: 7 });
  recordAsset(dir, ["art/a.png"], { human_edits: "Repainted the leaves" });
  writeCredits(dir, "Tide");
  assert.match(page("THIRD_PARTY_NOTICES.md"), /## font\/round\.ttf\n\n- By Ana\n- License: OFL-1\.1\n[\s\S]*SIL Open Font License, full text/);
  assert.match(page("THIRD_PARTY_NOTICES.md"), /## Ludic runtime\n\n- License: MIT[\s\S]*Permission is hereby granted/);
  assert.match(page("AI_DISCLOSURE.md"), /- 2 image files made with PaintBot \(v3\)\. A person edited 1 of them afterwards\./);
  assert.doesNotMatch(page("CREDITS.md"), /Not complete/);
});

test("the scan finds where assets are used, also through Unity's IDs", (t) => {
  const { dir, put, record } = project(t);
  put("art/big hero.png");
  put("art/rock.png");
  put("art/unused.png");
  put("index.html", '<img src="art/big%20hero.png"> <style>body { background: url(art/rock.png) }</style>');
  put("Assets/door.fbx");
  put("Assets/door.fbx.meta", "fileFormatVersion: 2\nguid: 0123456789abcdef0123456789abcdef\n");
  put("Assets/House.unity", "m_Mesh: {fileID: 1, guid: 0123456789abcdef0123456789abcdef, type: 3}");
  scanAssets(dir);
  assert.deepEqual(["art/big hero.png", "art/rock.png", "art/unused.png", "Assets/door.fbx"].map((name) => record(name).used_in), [["index.html"], ["index.html"], [], ["Assets/House.unity"]]);
});

test("wrong input changes nothing", (t) => {
  const { dir, put } = project(t);
  put("art/a.png");
  scanAssets(dir);
  const before = fs.readFileSync(path.join(dir, "ludic", "ASSETS.json"), "utf8");
  assert.throws(() => recordAsset(dir, ["art/a.png"], {}), /Say something/);
  assert.throws(() => recordAsset(dir, ["art/a.png"], { source: "found" }), /Unknown source/);
  assert.throws(() => recordAsset(dir, ["nothing.png"], { source: "made" }), /matches no asset/);
  assert.throws(() => recordAsset(dir, ["../"], { source: "made" }), /matches no asset/);
  assert.throws(() => recordAsset(dir, ["art/a.png"], { license_file: "../x" }), /not in this project/);
  assert.equal(fs.readFileSync(path.join(dir, "ludic", "ASSETS.json"), "utf8"), before);
  put("ludic/ASSETS.json", "{ broken");
  assert.throws(() => scanAssets(dir), /not valid JSON.*Nothing was changed/);
  assert.equal(fs.readFileSync(path.join(dir, "ludic", "ASSETS.json"), "utf8"), "{ broken");
});

test("probe lists every oversized file and adds up each kind", (t) => {
  const { dir, put } = project(t);
  const sized = (name, mb) => {
    put(name, "");
    fs.truncateSync(path.join(dir, name), mb * 1024 * 1024);
  };
  for (let i = 0; i < 8; i += 1) sized(`art/big${i}.png`, 6);
  for (const ext of ["psd", "blend", "ktx2", "mp4"]) sized(`raw/a.${ext}`, 40);
  put("art/small.png", "x");
  const { detected, findings } = probeGameProject(dir);
  assert.equal(findings.filter((f) => f.rule === "oversized-asset").length, 12);
  assert.equal(detected.total_asset_bytes, (8 * 6 + 4 * 40) * 1024 * 1024 + 1);
  assert.deepEqual(Object.fromEntries(Object.entries(detected.assets_by_kind).map(([kind, sum]) => [kind, sum.files])), { image: 9, source_art: 2, texture: 1, video: 1 });
});

test("probe knows the common kinds of files", (t) => {
  const { dir, put } = project(t);
  const kinds = { audio: ["aac", "wma", "caf", "xm", "mod", "it"], image: ["avif", "heic", "jxl", "ico"], video: ["m4v", "mpg"], font: ["ttc"] };
  for (const ext of Object.values(kinds).flat()) {
    put(`art/a.${ext}`, "");
    fs.truncateSync(path.join(dir, `art/a.${ext}`), 6 * 1024 * 1024);
  }
  const { detected } = probeGameProject(dir);
  assert.equal(detected.oversized_assets.length, 13);
  for (const [kind, list] of Object.entries(kinds)) assert.equal(detected.assets_by_kind[kind].files, list.length, kind);
});

test("the go.mod of a Go server is not music", async (t) => {
  const { dir, put } = project(t);
  put("server/go.mod", "module tide\n");
  put("music/theme.mod", "x");
  assert.deepEqual(scanAssets(dir).added, ["music/theme.mod"]);
});

test("release blockers include the asset check", async (t) => {
  const { dir, put } = project(t);
  const state = loadState(dir);
  state.lifecycle.current_stage = 9;
  saveState(dir, state);
  put("art/a.png");
  const complete = async () => {
    passPerformance(dir);
    const refs = [];
    for (const [kind, command] of [["accessibility", [process.execPath, "-e", ""]], ["performance", []]]) refs.push((await runCheck(dir, { kind, command })).ref);
    const { ref, record } = await runCheck(dir, { kind: "assets" });
    updateCriterion(dir, 9, "S09-C3", { status: "complete", evidence_type: "automated_technical", summary: "checked", ref: [...refs, ref].join(", ") });
    return record;
  };
  await assert.rejects(complete, /needs a passing assets result written by "ludic run-check --kind assets"/);
  recordAsset(dir, ["art/a.png"], { source: "made" });
  approveAsset(dir, ["art/a.png"], { observer: "Greta" });
  const record = await complete();
  assert.deepEqual([record.passed, record.command, record.report.checked], [true, ["ludic", "assets-check", "--release"], 1]);
  await assert.rejects(runCheck(dir, { kind: "assets", command: ["true"] }), /leave out the command/);
  assert.equal(loadState(dir).stages["9"].criteria.find((c) => c.id === "S09-C3").status, "complete");
});

test("other people's code is reported where it usually lives, and by its notice elsewhere", (t) => {
  const { dir, put, bad } = project(t);
  const others = ["vendor/phaser.js", "public/vendor/cannon.js", "third_party/noise.gd", "addons/phantom.gd", "Assets/Plugins/SimpleJSON.cs"];
  for (const name of others) put(name);
  put("Assets/Plugins/FMOD/fmod.cs");
  put("Assets/Plugins/FMOD/Plugins/x86_64/fmod.dll");
  put("Packages/com.someone.tween/package.json", "{}");
  put("Packages/com.someone.tween/Runtime/Tween.cs");
  put("Packages/com.someone.tween/Plugins/Android/tween.aar");
  put("Packages/manifest.json", JSON.stringify({ dependencies: { "com.someone.tween": "file:com.someone.tween" } }));
  put("lib/howler.js", "/*!\n *  howler.js v2.2.4\n *\n *  (c) 2013-2020, James Simpson of GoldFire Studios\n *  MIT License\n */");
  put("lib/min.js", "/*! tiny | SPDX-License-Identifier: MIT */ let a=1;");
  put("lib/vec.lua", "-- Released under the terms of the zlib\n-- license.");
  put("lib/anim8.lua", 'local anim8 = {\n  _VERSION = "v2.3",\n  _LICENSE = [[\n    Copyright (c) 2011 Enrique Cota\n  ]]\n}');
  put("lib/jquery.js", "/*! jQuery v3.7.1 | (c) OpenJS Foundation and other contributors | jquery.org/license */\n!function(){}");
  // None of these is a reason to ask.
  put("vendor/LICENSE", "MIT License");
  put("vendor/.gitkeep", "");
  put("addons/phantom.gd.uid");
  put("Assets/Plugins/SimpleJSON.cs.meta");
  put("Assets/Plugins/LudicBridge.cs");
  put("Packages/packages-lock.json", "{}");
  put("src/rows.js", 'const rows = [["Font", "Copyright 2020 Someone"]];');
  put("src/plugins/mine.js", "export const a = 1;");
  put("src/credits.js", '// Shows the copyright and the license of each font\nconst text = "Copyright 2020 Someone";');
  put("src/keys.js", "// (a) move\n// (b) jump\n// (c) Dash\n// Fill out your copyright notice here.");
  put("Source/Game.Target.cs", "// Copyright Epic Games, Inc. All Rights Reserved.");
  const found = bad();
  assert.deepEqual(Object.keys(found).sort(), [...others, "Assets/Plugins/FMOD/", "Packages/com.someone.tween/", "lib/howler.js", "lib/min.js", "lib/vec.lua", "lib/anim8.lua", "lib/jquery.js"].sort());
  assert.match(found["lib/howler.js"], /^it has no record; its first lines name James Simpson of GoldFire Studios as the owner/);
  recordAsset(dir, ["vendor/phaser.js"], { source: "downloaded", license: "MIT", proof: "u" });
  assert.equal(bad()["vendor/phaser.js"], undefined);
});

test("a notice with the user's own name is no reason to ask", (t) => {
  const { dir, put, bad } = project(t);
  put("src/a.js", "// Copyright (c) 2026 Maya Lin <maya@example.com>\n// SPDX-License-Identifier: MIT");
  put("src/b.js", "/* Copyright 2026 Maya Lin. Portions by others.\n * Copyright 2019 John Resig */");
  assert.deepEqual(Object.keys(bad()), ["src/a.js", "src/b.js"]);
  put("LICENSE", "MIT License\n\nCopyright (c) 2026 Maya Lin\n");
  assert.deepEqual(Object.keys(bad()), ["src/b.js"]);
  fs.rmSync(path.join(dir, "LICENSE"));
  put("package.json", JSON.stringify({ author: "Maya Lin <maya@example.com>" }));
  assert.deepEqual(Object.keys(bad()), ["src/b.js"]);
  put("package.json", JSON.stringify({ author: "John" }));
  assert.deepEqual(Object.keys(bad()), ["src/a.js", "src/b.js"], "one first name does not stand for everybody called that");
  put("src/c.js", "// Copyright 2026 Maya Lin");
  recordAsset(dir, ["src/a.js"], { source: "made", author: "Maya Lin" });
  assert.deepEqual(Object.keys(bad()), ["src/b.js"]);
});

test("any file can be recorded by name, and names that stand for nothing say why", (t) => {
  const { dir, put, bad, record } = project(t);
  put("src/tween.js", "export const ease = 1;");
  put("data/words.txt");
  put("Art/hero.png");
  put("Art/sub/plain.txt");
  put("scripts/plain.js", "export const b = 1;");
  put("build/out.png");
  put("ludic-runtime.js");
  fs.mkdirSync(path.join(dir, "empty"));
  recordAsset(dir, ["src/tween.js", "data/words.txt"], { source: "downloaded", license: "MIT", proof: "u" });
  assert.deepEqual([record("src/tween.js").kind, record("data/words.txt").kind], ["code", "file"]);
  assert.deepEqual(Object.keys(bad()), ["Art/hero.png"]);
  put("src/tween.js", "changed");
  assert.equal(bad()["src/tween.js"], "it changed after it was recorded");

  recordAsset(dir, ["art/"], { source: "made", author: "Maya" });
  assert.ok(record("Art/"), "recorded as the disk spells it");
  const refuse = (names, reason) => assert.throws(() => recordAsset(dir, names, { source: "made" }), reason);
  refuse(["empty/"], /"empty\/" matches no asset.*empty folders/);
  refuse(["build/**"], /folders that a tool fills, such as build\/.*with the name of one file/);
  refuse(["ludic/ART.md"], /belongs to Ludic/);
  refuse(["ludic-runtime.js"], /belongs to Ludic/);
  refuse(["Art/sub/**"], /The record for Art\/ covers it/);
  refuse(["scripts"], /nothing there that needs a record. To record it anyway, use "ludic asset-record" with the name of one file/);
  refuse(["nothing.png"], /Check the spelling/);
  assert.throws(() => recordAsset(dir, ["Art/"], { source: "made" }), /Nothing was changed, because the records already say this: Art\//);
  assert.throws(() => approveAsset(dir, ["Art/hero.png"], { observer: "Greta" }), /The record for Art\/ covers it/);
  approveAsset(dir, ["Art/"], { observer: "Greta" });
  assert.throws(() => approveAsset(dir, ["Art/"], { observer: "Greta" }), /Greta already approved this/);
});

test("a correction takes back the license that Ludic filled in", (t) => {
  const { dir, put, bad, record } = project(t);
  put("a.wav");
  recordAsset(dir, ["a.wav"], { source: "made" });
  assert.equal(record("a.wav").license, "own work");
  recordAsset(dir, ["a.wav"], { source: "downloaded", proof: "https://example.com/x" });
  assert.equal(bad()["a.wav"], "it has no license");
});

test("an approval ends when a recorded fact changes, and a rejection does not", (t) => {
  const { dir, put, bad, record } = project(t);
  put("a.png");
  recordAsset(dir, ["a.png"], { source: "generated", tool: "T", model: "M", license: "T terms" });
  for (const change of [{ license: "CC-BY-NC-4.0" }, { tool: "U" }, { model: "N" }, { author: "Ann" }, { proof: "https://example.com" }, { source: "downloaded" }]) {
    approveAsset(dir, ["a.png"], { observer: "Greta" });
    assert.deepEqual(recordAsset(dir, ["a.png"], { notes: `before ${Object.keys(change)}` }).approvals_cleared, []);
    assert.deepEqual(bad({ release: true }), {});
    assert.deepEqual(recordAsset(dir, ["a.png"], change).approvals_cleared, ["a.png"]);
    assert.equal(record("a.png").approval, null);
    assert.equal(bad({ release: true })["a.png"], "nobody approved this version");
  }
  approveAsset(dir, ["a.png"], { observer: "Greta" });
  const file = path.join(dir, "ludic", "ASSETS.json");
  fs.writeFileSync(file, fs.readFileSync(file, "utf8").replace("CC-BY-NC-4.0", "CC0-1.0"));
  assert.equal(bad({ release: true })["a.png"], "nobody approved this version", "also when the file is edited by hand");
  approveAsset(dir, ["a.png"], { observer: "Greta", reject: true, reason: "copied from another game" });
  recordAsset(dir, ["a.png"], { license: "MIT" });
  assert.match(bad()["a.png"], /Greta rejected it/);
});

test("placeholders are no license and no proof, and real answers that look odd are", (t) => {
  const { dir, put, bad } = project(t);
  put("a.png");
  for (const word of ["?", "n/a", "N.A.", "none", "TBD", "T.B.D.", "unknown", "not known", "Unknown license", "unknown (asked author)", "unspecified", "No licence", "none found", "to be confirmed", "TODO ask Ann", "placeholder", "idk", "I don't know", "-", "https://..."]) {
    recordAsset(dir, ["a.png"], { source: "downloaded", license: word, proof: word });
    assert.equal(bad()["a.png"], "it has no license; there is no proof of the license", word);
  }
  for (const license of ["The Unlicense", "None of the music may be sold", "No license needed: public domain", "Unknown Worlds EULA", "Text of the mail from Ann", "自作"]) {
    recordAsset(dir, ["a.png"], { license, proof: "mail from Ann" });
    assert.deepEqual(bad(), {}, license);
  }
});

test("records can be inside each other, and no order of recording looks like a change", (t) => {
  const { dir, put, bad, record } = project(t);
  put("Assets/Music/song.ogg");
  put("Assets/Music/hum.ogg");
  put("Assets/hero.png");
  recordAsset(dir, ["Assets/Music/song.ogg"], DOWNLOADED);
  approveAsset(dir, ["Assets/Music/song.ogg"], { observer: "Greta" });
  const song = record("Assets/Music/song.ogg");
  const res = recordAsset(dir, ["Assets/"], { source: "made", author: "Me" });
  assert.deepEqual(res.records_kept_inside, ["Assets/Music/song.ogg"]);
  assert.deepEqual(record("Assets/Music/song.ogg"), song);
  approveAsset(dir, ["Assets/"], { observer: "Greta" });
  assert.deepEqual(bad({ release: true }), {});

  // Taking a part out of an approved folder leaves the rest approved, and the part needs its own approval.
  assert.deepEqual(recordAsset(dir, ["Assets/Music/"], DOWNLOADED).records_kept_inside, ["Assets/Music/song.ogg"]);
  assert.deepEqual(bad({ release: true }), { "Assets/Music/": "nobody approved this version" });
  put("Assets/Music/hum.ogg", "changed");
  assert.deepEqual(Object.keys(bad()), ["Assets/Music/"]);
  put("Assets/hero.png", "changed");
  recordAsset(dir, ["Assets/Music/hum.ogg"], DOWNLOADED);
  assert.match(bad()["Assets/"], /changed after it was recorded/, "a real change is not hidden by recording a part");

  recordAsset(dir, ["Assets/Music/hum.ogg"], { notes: "quiet" });
  assert.throws(() => approveAsset(dir, ["Assets/Music/"], { observer: "Greta" }), /no file of its own/);

  put("Sounds/a.wav");
  recordAsset(dir, ["Sounds/a.wav"], { source: "made" });
  assert.throws(() => recordAsset(dir, ["Sounds/"], { notes: "mixed" }), /Every file in Sounds\/ has a record of its own.*by their own names/);
  assert.deepEqual([record("Sounds/"), record("Sounds/a.wav").notes], [undefined, undefined]);
  assert.equal(recordAsset(dir, ["Sounds"], { notes: "mixed" }).recorded[0].notes, "mixed");
});

test("a plugin inside a plugin is part of it until it gets a record of its own", (t) => {
  const { dir, put, bad, record } = project(t);
  put("addons/foo/plugin.gd");
  put("addons/foo/vendor/bar/bar.gd");
  assert.deepEqual(scanAssets(dir).added, ["addons/foo/"]);
  recordAsset(dir, ["addons/foo/"], { source: "downloaded", license: "MIT", proof: "u" });
  recordAsset(dir, ["addons/foo/vendor/bar/"], { source: "downloaded", author: "Bar", license: "GPL-3.0", proof: "u" });
  assert.equal(record("addons/foo/vendor/bar/").license, "GPL-3.0");
  assert.deepEqual(bad(), {});
  assert.deepEqual(scanAssets(dir).added, []);
});

test("files that the system or an engine adds change nothing", (t) => {
  const { dir, put, bad } = project(t);
  put("addons/dlg/icon.png");
  recordAsset(dir, ["addons/dlg/"], { source: "downloaded", license: "MIT", proof: "u" });
  approveAsset(dir, ["addons/dlg/"], { observer: "Greta" });
  for (const name of [".DS_Store", "Thumbs.db", "desktop.ini", "icon.png.import", "plugin.gd.uid", "Foo.dll.meta"]) put(`addons/dlg/${name}`);
  assert.deepEqual(bad({ release: true }), {});
  put("addons/dlg/new.gd");
  assert.match(bad({ release: true })["addons/dlg/"], /changed after it was recorded/);
});

test("package versions come from the lock file", (t) => {
  const { dir, put, bad, record } = project(t);
  const lock = (version) => put("package-lock.json", JSON.stringify({ packages: { "node_modules/three": { version } } }));
  const unityLock = (hash) => put("Packages/packages-lock.json", JSON.stringify({ dependencies: { "com.someone.tween": { version: "https://example.com/tween.git", hash } } }));
  put("package.json", JSON.stringify({ dependencies: { three: "^0.170.0", tone: "^15.0.0" } }));
  put("Packages/manifest.json", JSON.stringify({ dependencies: { "com.someone.tween": "https://example.com/tween.git" } }));
  lock("0.170.0");
  unityLock("aaa");
  recordAsset(dir, ["npm:*", "unity:*"], { source: "downloaded", license: "MIT", proof: "u" });
  assert.deepEqual([record("npm:three").sha256, record("npm:tone").sha256], ["version:0.170.0", "version:^15.0.0"]);
  assert.deepEqual(bad(), {});
  lock("0.170.9");
  unityLock("bbb");
  assert.deepEqual(bad(), { "npm:three": "the version changed to 0.170.9", "unity:com.someone.tween": "the version changed to https://example.com/tween.git#bbb" });
  put("package-lock.json", "<<<<<<< HEAD");
  assert.throws(() => checkAssets(dir), /package-lock\.json is not valid JSON.*Repair that file/);
});

test("a scan stays quick on a file that is one long line", (t) => {
  const { dir, put, record } = project(t);
  put("tiles.png");
  put("my-tiles.png");
  put("vendor/phaser.js", "// phaser.js");
  put("maps/level1.json", `{"data":[${"12,".repeat(30_000)}0],"image":"tiles.png"}`);
  put("maps/dots.json", "a.png".repeat(2_000));
  put("index.html", '<script src="vendor/phaser.js"></script>');
  const start = process.cpuUsage().user;
  scanAssets(dir);
  assert.ok(process.cpuUsage().user - start < 2_000_000, "took more than 2 seconds of work");
  assert.deepEqual([record("tiles.png").used_in, record("my-tiles.png").used_in, record("vendor/phaser.js").used_in], [["maps/level1.json"], [], ["index.html"]]);
});

test("the check needs a project, names the folders it skipped, and follows links", (t) => {
  const { dir, put, bad } = project(t);
  assert.throws(() => checkAssets(path.join(dir, "nope")), /No Ludic project in .*nope/);
  const empty = fs.mkdtempSync(path.join(os.tmpdir(), "ludic-none-"));
  t.after(() => fs.rmSync(empty, { recursive: true, force: true }));
  const res = ludic("assets-check", "--release", "--dir", empty);
  assert.deepEqual([res.status, res.stdout], [1, ""]);
  put("dist/a.png");
  put("public/build/hero.png");
  fs.writeFileSync(path.join(empty, "real.png"), "x");
  fs.symlinkSync(path.join(empty, "real.png"), path.join(dir, "public", "link.png"));
  assert.deepEqual(checkAssets(dir).skipped_folders, ["dist/"]);
  assert.deepEqual(Object.keys(bad()), ["public/build/hero.png", "public/link.png"]);
});

test("the pages never say nothing was generated or borrowed while assets are left out", (t) => {
  const { dir, put, page } = project(t);
  put("a.png");
  put("b.png");
  put("pack/1.png");
  put("pack/2.png");
  put("pack/3.wav");
  writeCredits(dir, "Tide");
  assert.match(page("AI_DISCLOSURE.md"), /None of the complete records names anything that was generated with AI\. This page cannot say it/);
  assert.match(page("THIRD_PARTY_NOTICES.md"), /None of the complete records names anything made by others/);
  recordAsset(dir, ["a.png"], { source: "generated", tool: "PaintBot", license: "PaintBot terms" });
  recordAsset(dir, ["b.png"], { source: "made" });
  recordAsset(dir, ["pack/"], { source: "generated", tool: "PaintBot", model: "v7", license: "PaintBot terms" });
  writeCredits(dir, "Tide");
  assert.match(page("AI_DISCLOSURE.md"), /not described here because the records are incomplete: a\.png\./);
  assert.match(page("AI_DISCLOSURE.md"), /- 3 files in pack\/ made with PaintBot \(v7\)\. The records show no human edits\./);
  recordAsset(dir, ["a.png", "pack/"], { source: "made" });
  writeCredits(dir, "Tide");
  assert.match(page("AI_DISCLOSURE.md"), /The records list nothing that was generated with AI\./);
});

test("only plain text is copied into the notices", (t) => {
  const { dir, put, page } = project(t);
  put("a.ttf");
  put("b.ttf");
  put("eula.pdf", "%PDF-1.7\nobj\n");
  put("old.txt", Buffer.from("\xa9 2001 Andr\xe9\f", "latin1"));
  recordAsset(dir, ["a.ttf"], { source: "bought", license: "EULA", proof: "r", license_file: "eula.pdf" });
  recordAsset(dir, ["b.ttf"], { source: "bought", license: "EULA", proof: "r", license_file: "old.txt" });
  const res = ludic("credits", "--dir", dir);
  assert.equal(res.status, 0);
  assert.deepEqual(JSON.parse(res.stdout).license_files_not_copied, [{ asset: "a.ttf", license_file: "eula.pdf" }]);
  assert.match(res.stderr, /not plain text: eula\.pdf\. Save the license as a \.txt file/);
  assert.match(page("THIRD_PARTY_NOTICES.md"), /License text: in the file eula\.pdf/);
  assert.doesNotMatch(page("THIRD_PARTY_NOTICES.md"), /%PDF/);
  assert.match(page("THIRD_PARTY_NOTICES.md"), /© 2001 André/);
});

test("the commands say aloud what a person has to know", (t) => {
  const { dir, put } = project(t);
  put("pack/a.png");
  recordAsset(dir, ["pack/a.png"], { source: "made" });
  approveAsset(dir, ["pack/a.png"], { observer: "Greta" });
  assert.match(ludic("asset-record", "pack/a.png", "--license", "MIT", "--dir", dir).stderr, /approval was removed.*pack\/a\.png\. A person has to approve again/);
  put("pack/b.png");
  assert.match(ludic("asset-record", "pack/", "--source", "made", "--dir", dir).stderr, /keep their own records.*pack\/a\.png/);
  const none = ludic("asset-record", "nothing/", "--source", "made", "--dir", dir);
  assert.deepEqual([none.status, none.stdout], [1, ""]);
  assert.match(ludic("help").stdout, /run-check --kind performance\|style\|assets/);
});

test("the dist folder of a copied library is checked, and the output of the game is not", (t) => {
  const { dir, put, bad } = project(t);
  put("lib/three/package.json", "{}");
  put("lib/three/build/three.module.js", "/** @license Copyright 2010-2024 Three.js Authors SPDX-License-Identifier: MIT */");
  put("js/pixi/package.json", JSON.stringify({ exports: { ".": { import: "./dist/pixi.mjs" } } }));
  put("js/pixi/dist/pixi.min.js");
  put("vendor/phaser/package.json", "{}");
  put("vendor/phaser/dist/phaser.js");
  // Output of the game and of its parts.
  put("package.json", JSON.stringify({ main: "dist/main.js" }));
  put("dist/hero.png");
  put("client/package.json", JSON.stringify({ main: "index.js" }));
  put("client/dist/hero.png");
  put("libs/ui/package.json", JSON.stringify({ private: true }));
  put("libs/ui/dist/button.png");
  assert.deepEqual(Object.keys(bad()), ["js/pixi/dist/pixi.min.js", "lib/three/build/three.module.js", "vendor/phaser/"]);
  assert.match(bad()["lib/three/build/three.module.js"], /name Three\.js Authors as the owner/);
  assert.deepEqual(checkAssets(dir).skipped_folders, ["client/dist/", "dist/", "libs/ui/dist/"]);

  recordAsset(dir, ["lib/three/build/three.module.js", "js/pixi/", "vendor/phaser/"], DOWNLOADED);
  approveAsset(dir, ["lib/**", "js/**", "vendor/phaser/"], { observer: "Greta" });
  assert.deepEqual(bad({ release: true }), {});
  put("vendor/phaser/dist/phaser.js", "another version");
  put("js/pixi/dist/pixi.min.js", "another version");
  assert.deepEqual(Object.keys(bad()), ["js/pixi/", "vendor/phaser/"]);
});

test("a file in a folder that Ludic leaves out can be recorded, and is checked from then on", (t) => {
  const { dir, put, bad, record } = project(t);
  put("build/x.png");
  put("build/y.png");
  put("node_modules/pk/a/tree.png");
  put("Library/z.png");
  put("Library/w.png");
  fs.mkdirSync(path.join(dir, "ProjectSettings"));
  fs.mkdirSync(path.join(dir, "public"));
  fs.symlinkSync("../node_modules/pk/a", path.join(dir, "public", "pk"));
  recordAsset(dir, ["build/x.png", "public/pk/", "Library/z.png"], { source: "made" });
  assert.deepEqual([bad(), checkAssets(dir).skipped_folders], [{}, ["build/", "Library/"]], "the rest of a folder is still not looked at");
  put("build/x.png", "changed");
  put("node_modules/pk/a/tree.png", "changed");
  assert.deepEqual(Object.keys(bad()), ["build/x.png", "public/pk/"]);
  recordAsset(dir, ["build/"], { source: "made" });
  assert.deepEqual(checkAssets(dir).skipped_folders, ["Library/"]);
  put("build/y.png", "changed");
  assert.deepEqual(Object.keys(bad()), ["build/", "build/x.png", "public/pk/"]);
  assert.equal(record("build/").kind, "folder");
  recordAsset(dir, ["Library/"], { source: "made" });
  assert.deepEqual(checkAssets(dir).skipped_folders, [], "also when a file in it was recorded first");
  put("Library/w.png", "changed");
  assert.ok(bad()["Library/"]);
});

test("a license line without a name is the user's if the project states the same license", (t) => {
  const { dir, put, bad } = project(t);
  const lines = ["// SPDX-License-Identifier: MIT", "// Licensed under the MIT License. See LICENSE in the project root.", "/** @license MIT */", "# This file is part of Star Farm, released under the MIT license."];
  lines.forEach((line, i) => put(`src/${i}.js`, line));
  put("src/gpl.js", "// SPDX-License-Identifier: GPL-3.0-only");
  put("src/wtf.js", "// License: WTFPL");
  put("src/unknown.js", "// Licensed under the Artistic License 2.0");
  put("src/zero.js", "// SPDX-License-Identifier: 0BSD");
  put("src/reserved.js", "// All rights reserved.");
  put("src/points.js", "// Licensed under the terms in the LICENSE file.");
  put("src/year.js", "// Copyright (c) 2026");
  assert.equal(Object.keys(bad()).length, 11);
  assert.match(bad()["src/0.js"], /not who owns it \(if you wrote it, put this license in the LICENSE file/);
  for (const [name, text] of [["LICENSE", "MIT License\n\nCopyright (c) 2026 Greta Lind"], ["package.json", JSON.stringify({ author: "Greta Lind", license: "MIT" })]]) {
    put(name, text);
    assert.deepEqual(Object.keys(bad()), ["src/gpl.js", "src/unknown.js", "src/wtf.js", "src/zero.js"], name);
    fs.rmSync(path.join(dir, name));
  }
  put("package.json", JSON.stringify({ author: "Greta Lind" }));
  assert.ok(bad()["src/0.js"], "an author alone states no license");
});

test("everyone whom the license file names is an owner, and the message says to put a name there", (t) => {
  const { dir, put, bad } = project(t);
  put("src/a.js", "// Copyright (c) 2026 Tom Berg");
  put("src/b.js", "// Copyright (c) 2026 Greta Lind");
  put("src/c.js", "// Copyright (c) 2026 Tom Berg, Greta Lind and contributors");
  put("src/d.js", "// Copyright (c) 2026 Greta Lind and John Resig");
  assert.match(bad()["src/a.js"], /name Tom Berg as the owner \(if that is you, put this name in the LICENSE file at the top of the project, or in "author" in package\.json/);
  for (const owners of ["Greta Lind, Tom Berg", "Greta Lind & Tom Berg", "Greta Lind and Tom Berg", "Greta Lind <g@example.com>, Tom Berg <t@example.com>", "Greta Lind\nCopyright (c) 2026 Tom Berg"]) {
    put("LICENSE", `MIT License\n\nCopyright (c) 2026 ${owners}\n`);
    assert.deepEqual(Object.keys(bad()), ["src/d.js"], owners);
  }
});

test("comments about buttons, license plates and copyright screens are no notices", (t) => {
  const { dir, put, bad } = project(t);
  const talk = ["/* (C) Crouch, (X) Attack */", "// (C) Crouch", "// Put the lamp under the license plate of the car", "// License: the player buys a fishing license here", "// Draws the copyright 2026 line on the title screen", "// Copyright Screen", "// Copyright text, changed in 2019", "// The available cars show their license plate", "// Fahrer mit license"];
  talk.forEach((line, i) => put(`src/talk${i}.js`, line));
  const notices = { "// Copyright 2015 mrdoob": "mrdoob", "// Copyright John Resig": "John Resig", "// Portions (c) 2019 J. R. Smith. MIT": "J. R. Smith", "// Copyright Facebook, Inc. and its affiliates.": "Facebook, Inc", "// Governed by a BSD-style license": "", "// License: CC-BY 4.0": "", "// This code is under the zlib license": "", "/*! (c) Andrea Giammarchi - ISC */": "Andrea Giammarchi" };
  Object.keys(notices).forEach((line, i) => put(`src/notice${i}.js`, line));
  const found = bad();
  assert.deepEqual(Object.keys(found), Object.keys(notices).map((_, i) => `src/notice${i}.js`));
  Object.values(notices).forEach((owner, i) => assert.ok(found[`src/notice${i}.js`].includes(owner ? `name ${owner} as the owner` : "state a license"), owner));
});

test("a rejected file stays rejected when it gets a record of its own", (t) => {
  const { dir, put, bad } = project(t);
  put("Pack/a.png");
  put("Pack/b.png");
  recordAsset(dir, ["Pack/"], { source: "made" });
  approveAsset(dir, ["Pack/"], { observer: "Greta", reject: true, reason: "copied from another game" });
  assert.match(ludic("asset-record", "Pack/a.png", "--source", "made", "--dir", dir).stderr, /Still rejected, because the files did not change: Pack\/a\.png/);
  const rejected = "Greta rejected it, but it is still in the game";
  assert.deepEqual(bad(), { "Pack/": rejected, "Pack/a.png": rejected });
  approveAsset(dir, ["Pack/a.png"], { observer: "Greta" });
  put("Pack/b.png", "new");
  recordAsset(dir, ["Pack/"], { notes: "redrawn" });
  assert.deepEqual(bad(), {});
});

test("another letter case names the same folder, not more than it", (t) => {
  const { dir, put, record } = project(t);
  put("Pack/a.png");
  put("Pack/special.png");
  recordAsset(dir, ["Pack/special.png"], DOWNLOADED);
  recordAsset(dir, ["pack/"], { source: "made" });
  assert.deepEqual(approveAsset(dir, ["pack/"], { observer: "Greta" }).map((r) => r.path), ["Pack/"]);
  assert.equal(record("Pack/special.png").approval, null);
});

test("the advice after recording a folder never leads to overwriting what is known", (t) => {
  const { dir, put } = project(t);
  put("Assets/hero.png");
  put("Assets/hum.ogg");
  scanAssets(dir);
  put("Assets/song.ogg");
  put("Assets/new.png");
  recordAsset(dir, ["Assets/song.ogg"], DOWNLOADED);
  const { stderr } = ludic("asset-record", "Assets/", "--source", "made", "--author", "Me", "--dir", dir);
  assert.match(stderr, /keep their own records.*Assets\/song\.ogg\.\n/);
  assert.match(stderr, /nobody has said yet where they came from: Assets\/hero\.png, Assets\/hum\.ogg\. Use "ludic asset-record" with their names/);
  assert.doesNotMatch(stderr, /without the \//);
});

test("a compiled library is reported in every folder, also as WebAssembly", (t) => {
  const { dir, put, bad } = project(t);
  for (const name of ["lib/ammo.wasm.js", "lib/box2d.dll", "public/rapier.wasm"]) put(name);
  put("build/mine.wasm");
  assert.deepEqual(Object.keys(bad()), ["lib/ammo.wasm.js", "lib/box2d.dll", "public/rapier.wasm"]);
});

test("a linked folder is followed into a folder that Ludic leaves out, and links in a circle end", (t) => {
  const { dir, put, bad } = project(t);
  put("node_modules/pk/a/tree.png");
  fs.mkdirSync(path.join(dir, "public"));
  fs.symlinkSync("../node_modules/pk/a", path.join(dir, "public/pk"));
  fs.symlinkSync("..", path.join(dir, "public/up"));
  assert.deepEqual(bad(), { "public/pk/tree.png": "it has no record" });
});

test("the release criterion is refused for an asset that came after the saved check", async (t) => {
  const { dir, put } = project(t);
  const state = loadState(dir);
  state.lifecycle.current_stage = 9;
  saveState(dir, state);
  put("a.png");
  recordAsset(dir, ["a.png"], { source: "made", author: "Maya" });
  approveAsset(dir, ["a.png"], { observer: "Maya" });
  passPerformance(dir);
  const refs = [];
  for (const [kind, command] of [["performance", []], ["accessibility", ["true"]], ["assets", []]]) refs.push((await runCheck(dir, { kind, command })).ref);
  const finish = () => updateCriterion(dir, 9, "S09-C3", { status: "complete", evidence_type: "automated_technical", summary: "ok", ref: refs.join(",") });
  put("b.png");
  assert.throws(finish, /asset check does not pass now/);
  fs.rmSync(path.join(dir, "b.png"));
  finish();
});
