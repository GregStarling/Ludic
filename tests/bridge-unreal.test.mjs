/**
 * What can be checked of the Unreal bridge without Unreal: its texts, names and fields against the web bridge's,
 * the modules it needs, and that the engine test keeps Epic's uploads off. tests/engines/unreal-game.mjs proves the behaviour in the engine.
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PLUGIN = path.join(REPO, "runtime", "unreal", "LudicBridge");
const SOURCE = path.join(PLUGIN, "Source", "LudicBridge");
const read = (...parts) => fs.readFileSync(path.join(...parts), "utf8");
const filesIn = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? filesIn(path.join(dir, e.name)) : [path.join(dir, e.name)]));
const code = filesIn(SOURCE).filter((f) => /\.(h|cpp)$/.test(f));
const all = code.map((f) => fs.readFileSync(f, "utf8")).join("\n");
const header = read(SOURCE, "Public", "LudicBridgeSubsystem.h");
const web = read(REPO, "runtime", "web", "ludic-runtime.js");

/** The C++ text of a TEXT("...") or a printf format, as plain text. */
const unescape = (text) => JSON.parse(`"${text}"`);

test("the question to the tester has the web prompt's note and answers, and no field for a name", () => {
  const prompt = read(SOURCE, "Private", "LudicTesterPrompt.cpp");
  const player = read(SOURCE, "Private", "LudicPlayer.h");
  const note = unescape(player.match(/TEXT\("(This test version[^"]*)"\)/)[1]).replace("%s", "{code}");
  assert.equal(
    note,
    "This test version records how you play: when you start, act, fail and win, where you pause, what you answer, how smoothly the game runs, and pictures of the game at some of those moments. It does not ask for your name. You are known by a code, {code}, which stays on this device. The people who asked you to test get this data, to improve the game. To have it deleted, give them your code. You can stop at any time by closing the game."
  );
  // The web prompt states the same note, once it has the version with the code.
  const webNote = web.match(/const consentNote = \(code\) =>\s*`([^`]*)`/)?.[1];
  if (webNote) assert.equal(note, webNote.replace("${code}", "{code}"));
  for (const answer of ["I am a person, and that is fine", "Do not record my play", "That was me", "I am someone else", "Why did you play again today?", "I wanted to", "Somebody asked or reminded me", "No answer"]) {
    assert.ok(prompt.includes(`"${answer}"`), `the Unreal prompt has no "${answer}"`);
  }
  // "Not now" was the old answer that recorded anyway.
  assert.doesNotMatch(all, /"Not now"/);
  assert.ok(prompt.includes("This game was played here before, by %s."));
  assert.doesNotMatch(all, /SEditableText|Your name/);
  // A code from the game's seed would be the same for every driven run.
  assert.match(player, /FGuid::NewGuid\(\)/);
  assert.doesNotMatch(player, /FMath::Rand|SRand/);
});

test("play data has the web bridge's events and fields", () => {
  for (const reason of ["first", "player", "auto", "program", "unknown"]) assert.ok(all.includes(`TEXT("${reason}")`), `no reason ${reason}`);
  for (const field of ['\\"reason\\":', '\\"values\\":', '\\"changed\\":{', '\\"from\\":', '\\"to\\":', '\\"by\\":', '\\"visit\\":%d', '\\"days_since_last\\":', '\\"prompted\\":',
    '\\"t_ms\\":%d,\\"label\\":%s,\\"variant\\":%s,\\"state\\":%s', '\\"screenshot_data_url\\":', '\\"no_picture\\":', '\\"snapshot\\":']) {
    assert.ok(all.includes(field), `the plugin never writes ${field}`);
  }
  assert.ok(all.includes('\\"forget\\":true'), "the plugin never asks Studio to delete a session");
  assert.ok(all.includes('TEXT("forgotten")') && all.includes('TEXT("snapshot_saved")'), "the plugin ignores Studio's answers about deleting and pictures");
  assert.ok(all.includes('TEXT("Too many moments at once.")'));
  for (const type of ["tuning_change", "variant_switch", "visit", "tester_confirmed", "tester_prompt_closed"]) assert.ok(all.includes(`TEXT("${type}")`), `no ${type}`);
  // Studio's answer decides what is sent next. A failed send keeps everything.
  const send = read(SOURCE, "Private", "LudicBridgeSubsystem.cpp");
  for (const part of ['TEXT("have")', 'TEXT("send_details")', 'TEXT("ok")', "TryLater("]) assert.ok(send.includes(part), `sending does not use ${part}`);
  assert.doesNotMatch(send, /SentEvents = End;/);
});

test("pictures are made smaller to fit, never larger than Studio takes, and only while somebody asked for one", () => {
  const moments = read(SOURCE, "Private", "LudicMoments.cpp");
  assert.match(moments, /MaxPictureChars = 900000;/);
  assert.match(moments, /data:image\/jpeg;base64,/);
  // Bound only while a picture is wanted, because a bound listener keeps Unreal from saving the game's own screenshots.
  assert.match(moments, /if \(!bShotRequested\)\s*\{\s*\/\/[^\n]*\n\s*ShotHandle = /);
  assert.match(read(SOURCE, "Private", "LudicBridgeSubsystem.cpp"), /StopWaitingForScreenshot\(\);[\s\S]*bClosed = true;/);
});

test("a packaged test version keeps nothing before the answer, and the editor records at once", () => {
  const bridge = read(SOURCE, "Private", "LudicBridgeSubsystem.cpp");
  assert.match(bridge, /#if !WITH_EDITOR[^#]*bAsksFirst = IsRecording\(\) && !bIsBot && !bIsCapture;\s*#endif/);
  assert.match(header, /bool MayKeep\(\) const \{ return !bRefused && \(!bAsksFirst \|\| bIsBot \|\| !ConfirmedAt\.IsEmpty\(\)\); \}/);
  assert.match(bridge, /if \(!MayKeep\(\)\) \{ return; \}/);
  assert.match(bridge, /if \(MayKeep\(\) && \(bSavePlaytestAtEnd/);
  assert.match(bridge, /if \(IsRelease\(\) \|\| !MayKeep\(\)\) \{ return FString\(\); \}/);
});

test("a release build asks nobody, sends nothing, saves nothing and takes no pictures", () => {
  const bridge = read(SOURCE, "Private", "LudicBridgeSubsystem.cpp");
  assert.match(bridge, /if \(IsRelease\(\)\) \{ bSyncToStudio = bSavePlaytestAtEnd = bVariantKeys = bAskTester = false; \}/);
  assert.match(bridge, /void ULudicBridgeSubsystem::AskTester\(\)\s*\{\s*if \(IsRelease\(\)/);
  assert.match(read(SOURCE, "Private", "LudicMoments.cpp"), /IsRelease\(\)/);
});

test("a drive step can wait for the end of an attempt", () => {
  const run = read(SOURCE, "Private", "LudicRun.cpp") + read(SOURCE, "Private", "LudicRun.h");
  assert.match(run, /IsSame\(Event, TEXT\("end"\)\)\) \{ return IsSame\(Type, TEXT\("attempt_win"\)\) \|\| IsSame\(Type, TEXT\("attempt_fail"\)\)/);
  assert.match(run, /AtEventName = EndName\(Event\)/);
});

test("every function of the bridge is declared once in its class, and the starter names one that exists", () => {
  const defined = [...new Set([...all.matchAll(/ULudicBridgeSubsystem::(\w+)\(/g)].map((m) => m[1]))];
  for (const name of defined) assert.match(header, new RegExp(`\\b${name}\\(`), `${name} is not declared`);
  assert.match(header, /UFUNCTION\(BlueprintCallable, Category = "Ludic"\)\s*void NotePlayerRestart\(\);/);
  assert.match(read(REPO, "src", "scaffold.mjs"), /call NotePlayerRestart\(\) first/);
  for (const name of ["ExportPlaytestBundle(const FString& Tester", "AskTester()", "TrackEvent(const FString& Type", "ApplyVariant(const FString& Variant)", "DriveFile(", "RunUntil("]) {
    assert.ok(header.includes(name), `the public ${name} is gone`);
  }
  for (const file of code) {
    // Without strings, characters and comments, whose braces are text.
    const text = fs.readFileSync(file, "utf8").replace(/"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'|\/\/[^\n]*|\/\*[\s\S]*?\*\//g, "");
    assert.equal((text.match(/\{/g) ?? []).length, (text.match(/\}/g) ?? []).length, `${path.basename(file)} has unbalanced braces`);
  }
});

test("the plugin never turns on Epic's crash or usage uploads, and the engine test keeps them off in every run", () => {
  assert.doesNotMatch(all, /bSendUnattendedBugReports|bSendUsageData|CrashReportClient|bAgreeToCrashUpload|AnalyticsET/);
  const engineTest = read(REPO, "tests", "engines", "unreal-game.mjs");
  const runs = engineTest.split("\n").filter((l) => /\brun\((?!program, args)/.test(l) && !/function run\(|return resolve\(run\(/.test(l));
  const argLists = engineTest.match(/const args = \[[^\]]*\]/g) ?? [];
  assert.ok(runs.length >= 10, `found only ${runs.length} runs`);
  for (const line of runs) {
    if (/run\(build,/.test(line)) continue; // compiling starts no game
    if (/run\([^,]+, args,/.test(line)) continue; // checked below
    assert.match(line, /QUIET_RUN|NO_UPLOADS|\.\.\.shown/, line.trim());
  }
  for (const shown of engineTest.match(/const shown = \[[^\]]*\]/g)) assert.match(shown, /NO_UPLOADS/);
  for (const list of argLists) assert.match(list, /QUIET_RUN|NO_UPLOADS/, list);
});

/** Engine headers that the plugin includes, and the modules that hold them. */
function moduleOf(engineSource, include) {
  const found = [];
  for (const top of ["Runtime", "Developer"]) {
    const stack = [path.join(engineSource, top)];
    while (stack.length) {
      const dir = stack.pop();
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        if (!entry.isDirectory() || ["Private", "Internal", "ThirdParty", "Tests"].includes(entry.name)) continue;
        const full = path.join(dir, entry.name);
        if (["Public", "Classes"].includes(entry.name)) {
          if (fs.existsSync(path.join(full, include))) found.push(path.basename(dir));
        } else stack.push(full);
      }
    }
  }
  return found;
}

test("Build.cs names the module of every engine header that the plugin includes", (t) => {
  const engine = [process.env.LUDIC_UNREAL, "/Users/Shared/Epic Games/UE_5.8"].find((e) => e && fs.existsSync(path.join(e, "Engine", "Source", "Runtime")));
  if (!engine) return t.skip("Unreal's source headers are not installed here");
  const build = read(SOURCE, "LudicBridge.Build.cs");
  const listed = new Set([...build.matchAll(/"(\w+)"/g)].map((m) => m[1]));
  const own = new Set(code.map((f) => path.basename(f)));
  const includes = new Set([...all.matchAll(/#include "([^"]+)"/g)].map((m) => m[1]).filter((i) => !own.has(path.basename(i)) && !i.endsWith(".generated.h")));
  for (const include of includes) {
    const modules = moduleOf(path.join(engine, "Engine", "Source"), include);
    assert.ok(modules.length, `${include} is in no public folder of the engine`);
    assert.ok(modules.some((m) => listed.has(m)), `${include} is in ${modules.join(" or ")}, which Build.cs does not name`);
  }
});
