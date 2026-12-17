/**
 * What can be checked of the Unity bridge without Unity. tests/engines/unity.mjs proves the rest in the real engine.
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { scaffoldToy, UNITY_BRIDGE_FILES } from "../src/scaffold.mjs";
import { BRIDGE_FILES } from "../src/build-unity.mjs";
import { isLudicFile } from "../src/places.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const UNITY = path.join(REPO, "runtime", "unity");
const read = (file) => fs.readFileSync(path.join(UNITY, file), "utf8");
const bridge = () => UNITY_BRIDGE_FILES.map(read).join("\n");
/** The text of a C# method or property, from its name to the next member at the same depth. */
const member = (text, start) => {
  const at = text.indexOf(start);
  assert.ok(at >= 0, `${start} is missing`);
  return text.slice(at, text.indexOf("\n        }\n", at) + 10);
};

const CONSENT =
  "This test version records how you play: when you start, act, fail and win, where you pause, what you answer, how smoothly the game runs, and pictures of the game at some of those moments. It does not ask for your name. You are known by a code, {code}, which stays on this device. The people who asked you to test get this data, to improve the game. To have it deleted, give them your code. You can stop at any time by closing the game.";

test("every file of the bridge is copied, required by the build and known as Ludic's", (t) => {
  const onDisk = fs.readdirSync(UNITY).filter((f) => f.endsWith(".cs")).sort();
  assert.deepEqual(UNITY_BRIDGE_FILES, onDisk);
  assert.deepEqual([...BRIDGE_FILES].sort(), onDisk);
  for (const file of onDisk) assert.ok(isLudicFile(`Assets/Scripts/${file}`), file);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ludic-unity-bridge-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  scaffoldToy(dir, { template: "unity", name: "Bridge test" });
  for (const file of onDisk) assert.equal(fs.readFileSync(path.join(dir, "Assets", "Scripts", file), "utf8"), read(file));
});

test("attempts say why they started, and never claim the player by guessing", () => {
  const code = bridge();
  const track = member(code, "public void TrackEvent(");
  assert.match(track, /_startingLevel \? "program" : _attempts == 1 \? "first" : "unknown"/);
  assert.match(track, /"\\"values\\":" \+ ValuesJson/);
  assert.match(code, /ByPlayer = "player", ByItself = "auto"/);
  // While Ludic starts the level, also in the frames of a new scene.
  assert.match(member(code, "private IEnumerator StartLevel("), /_startingLevel = true;[\s\S]*yield return null;\s*yield return null;[\s\S]*finally[\s\S]*_startingLevel = false;/);
  // An attempt held back by the tester question keeps its reason.
  assert.match(code, /_heldStart = eventType == "attempt_start" \? extra : null/);
});

test("the starter says who restarted: the player, the toy itself or Ludic", (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ludic-unity-toy-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  scaffoldToy(dir, { template: "unity", name: "Toy" });
  const toy = fs.readFileSync(path.join(dir, "Assets", "Scripts", "ToyController.cs"), "utf8");
  assert.match(toy, /RestartPressed[^\n]*Restart\(LudicBridge\.ByPlayer\)/);
  assert.match(toy, /_restartTimer >= RestartAfterSec\) Restart\(LudicBridge\.ByItself\)/);
  assert.match(toy, /private void ResetRun\(int seed\) => Restart\(null\);/);
  // The failure is reported while the player can still be seen: the camera shows y from -2.5.
  assert.match(toy, /FailY = -1f/);
  assert.match(toy, /TrackEvent\("attempt_fail", "\\"cause\\":\\"pit\\""\)/);
});

test("tuning changes are collected for 400 ms and recorded only when the value really changed", () => {
  const code = bridge();
  assert.match(code, /ChangeWaitSec = 0\.4f/);
  const set = member(code, "public void SetParam(string key, float value, string by)");
  assert.match(set, /if \(has && before == next\) return;/);
  assert.match(member(code, "private void NoteChanges()"), /if \(has \? k\.Value == to : k\.Value == null\) continue;/);
  assert.match(code, /NoteChange\(v\.Key, has \? current : \(float\?\)null, "file"\)/);
});

test("the tester question asks for no name and shows the same consent as every engine", () => {
  const code = read("LudicBridge.Tester.cs");
  assert.ok(code.includes(JSON.stringify(CONSENT)), "the consent text differs");
  for (const text of ["Who is playing?", "I am a person, and that is fine", "Do not record my play", "That was me", "I am someone else", "Why did you play again today?", "I wanted to", "Somebody asked or reminded me", "No answer", "This game was played here before, by "])
    assert.ok(code.includes(`"${text}`), text);
  assert.doesNotMatch(bridge(), /TextField|_draftName/);
  assert.match(code, /CodeLetters = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ"/);
  assert.match(code, /"ludic\.player:" \+ _gameName/);
  assert.match(code, /RandomNumberGenerator/);
  assert.match(code, /TrackEvent\("visit", "\\"visit\\":" \+ player\.Days\.Count \+ ",\\"days_since_last\\":" \+ since \+ ",\\"prompted\\":"/);
  // The name that a script passes is never saved.
  assert.doesNotMatch(member(bridge(), "public string ExportPlaytestBundle("), /= testerName/);
});

test("play data goes out from where Studio stopped, and nothing is dropped", () => {
  const code = read("LudicBridge.Studio.cs");
  assert.match(code, /\.Append\(",\\"from\\":"\)\.Append\(from\)/);
  assert.match(code, /",\\"events\\":\["/);
  assert.match(code, /",\\"tuning\\":\["/);
  assert.match(code, /_eventsSent = Mathf\.Clamp\(have, 0, _eventJsons\.Count\)/);
  assert.match(code, /send_details/);
  assert.doesNotMatch(bridge(), /_outbox|Dequeue\(\);\s*\n\s*_outbox/);
  assert.match(read("LudicBridge.cs"), /private void OnApplicationQuit\(\)[\s\S]*ExportPlaytestBundle\(\)/);
  for (const state of ["connecting", "connected", "waiting", "refused"]) assert.ok(code.includes(`"${state}"`), state);
});

test("pictures are made smaller until they fit, and a game without graphics says why there is none", () => {
  const code = read("LudicBridge.Studio.cs");
  assert.match(code, /MaxPictureChars = 900000/);
  assert.match(code, /pixels = Half\(pixels, w, h\)/);
  assert.match(code, /GraphicsDeviceType\.Null/);
  assert.match(code, /",\\"screenshot_data_url\\":null,\\"no_picture\\":"/);
  assert.match(code, /AsyncGPUReadback\.Request/);
  assert.match(code, /data:image\/jpeg;base64,/);
  const track = member(bridge(), "public void TrackEvent(");
  assert.match(track, /"attempt_win" \? "win" : eventType == "attempt_fail" \? "fail" : eventType == "hesitation" \? "hesitation"/);
  assert.match(track, /\(ConnectionState == "connected" \|\| ConnectionState == "connecting" \|\| IsWaitingForAnswer\)\) TakePicture/);
});

test("a recording has the same keys as the web's, and a replay stays out of the session", () => {
  const code = read("LudicBridge.Replay.cs");
  const keys = [...member(code, "private string FinishRecording()").matchAll(/"\\"([a-z_]+)\\":/g)].map((m) => m[1]);
  assert.deepEqual(keys, ["schema_version", "kind", "game", "source", "seed", "variant", "values", "steps", "outcomes", "end_state", "tuning_changed", "restarted", "build"]);
  assert.doesNotMatch(member(code, "private IEnumerator BeginRecording("), /MarkAsBot|StartDriving/);
  assert.doesNotMatch(member(code, "public Coroutine Replay("), /MarkAsBot|StartDriving/);
  assert.match(member(bridge(), "public void TrackEvent("), /if \(_rehearsal != null\)[\s\S]*?return;/);
  assert.match(code, /Math\.Round\(Convert\.ToDouble\(number, CultureInfo\.InvariantCulture\), 4\)/);
  assert.match(code, /"ludic-replay-comparison"/);
  for (const name of ["-ludicRecord", "-ludicReplay", "-ludicVariant"]) assert.ok(read("LudicBridge.Drive.cs").includes(`"${name.slice(1)}"`), name);
});

test('a drive step may wait for "end", the first win or failure', () => {
  const code = read("LudicBridge.Drive.cs");
  assert.match(code, /name == "end" \? new\[\] \{ "attempt_win", "attempt_fail" \}/);
  assert.match(code, /Finish\(PlanStep\.Said\(_eventSeen\), true, _atEvent\)/);
});

test("a release build does none of this", () => {
  const code = bridge();
  for (const start of ["public Coroutine StartRecording(", "public Coroutine Replay(", "public Coroutine CompareReplay(", "public void AskTester()", "public string ExportPlaytestBundle("])
    assert.match(member(code, start), /IsRelease/, start);
  assert.match(code, /private bool CanSend => syncToStudio && !string\.IsNullOrEmpty\(bridgeUrl\) && !IsRelease && /);
  assert.match(member(code, "private void OnApplicationQuit()"), /IsRelease/);
  assert.match(member(code, "private void PlayFromCommandLine()"), /_isCapture \|\| IsRelease \? null : Argument\("ludicReplay"\)/);
});

test("a run that Ludic starts sends to Studio only when -ludicStudio names one", () => {
  const drive = fs.readFileSync(path.join(UNITY, "LudicBridge.Drive.cs"), "utf8");
  const main = fs.readFileSync(path.join(UNITY, "LudicBridge.cs"), "utf8");
  // In Awake, before the first message goes out.
  const awake = main.slice(main.indexOf("private void Awake()"), main.indexOf("if (HasNews) RequestSend();"));
  assert.match(awake, /IsRelease \? null : Argument\("ludicStudio"\)/);
  assert.match(awake, /else if \(!Application\.isEditor && !string\.IsNullOrEmpty\(Argument\("ludicResult"\)\)\) syncToStudio = false;/);
  assert.match(drive, /yield return LetStudioCatchUp\(\);[\s\S]*yield return LetStudioCatchUp\(\);/);
});

test("builds for testers may send to Studio's http address, and the setting is put back", () => {
  const build = fs.readFileSync(path.join(UNITY, "Editor", "LudicBuild.cs"), "utf8");
  assert.match(build, /if \(!isRelease\) PlayerSettings\.insecureHttpOption = InsecureHttpOption\.AlwaysAllowed;/);
  assert.match(build, /finally\s*\{\s*PlayerSettings\.insecureHttpOption = http;/);
});

test("consent: the editor records at once, a build waits for the answer, and a refusal keeps nothing", () => {
  const all = bridge();
  const main = read("LudicBridge.cs");
  // At the start of Awake, before the first event can go out.
  const awake = main.slice(main.indexOf("private void Awake()"), main.indexOf("StartMeasuring();"));
  assert.match(awake, /if \(askTester && !Application\.isEditor && string\.IsNullOrEmpty\(Argument\("ludicResult"\)\)\) AskTester\(\);/);
  assert.doesNotMatch(all, /"Not now"/);
  assert.match(all, /private bool IsWaitingForAnswer => _askingTester && !Application\.isEditor;/);
  assert.match(all, /private bool CanSend => [^;]*!_notRecorded && !IsWaitingForAnswer;/);
  // Nothing on disk before the answer or after a refusal.
  assert.match(member(main, "public string ExportPlaytestBundle("), /if \(IsRelease \|\| _notRecorded \|\| IsWaitingForAnswer\) return null;/);
  assert.match(member(main, "private void OnApplicationQuit()"), /_notRecorded \|\| IsWaitingForAnswer\) return;/);
  const refuse = member(read("LudicBridge.Tester.cs"), "private void DoNotRecord()");
  for (const part of [/_eventJsons\.Clear\(\)/, /_pictures\.Clear\(\)/, /_recording = null;/, /File\.Delete\(file\)/, /_forgetDue = /])
    assert.match(refuse, part);
  assert.match(all, /"\{\\"session_id\\":" \+ LudicJson\.Quote\(_sessionId\) \+ ",\\"forget\\":true\}"/);
  assert.match(all, /reply\.TryGetValue\("forgotten"/);
});

test("only a new press of the game's own keys is the player acting", () => {
  const main = read("LudicBridge.cs");
  assert.match(main, /if \(LudicInput\.PlayPressed\) MarkInputActivity\(\);/);
  assert.match(main, /IsLudicKey\(KeyCode key\) => key == KeyCode\.F8 \|\| key == KeyCode\.Alpha1/);
  assert.match(main, /IsLudicKey\(Key key\) => key == Key\.F8 \|\| key == Key\.Digit1/);
  assert.match(main, /allKeys\.Any\(k => k != null && k\.wasPressedThisFrame && !IsLudicKey\(k\.keyCode\)\)/);
});

test("a restart while recording starts the recording again, and the recording says so", () => {
  const all = bridge();
  assert.match(all, /if \(eventType == "attempt_start" && _recording != null && !_recordAtLevelStart\) RestartRecording\(\);/);
  assert.match(member(read("LudicBridge.Replay.cs"), "private void RestartRecording()"), /Restarted = true/);
  assert.match(all, /if \(made\.Restarted\) fields\.Add\("\\"restarted\\":true"\);/);
  assert.match(all, /Frame = _frame - _recording\.FirstFrame/);
});

test("pictures: too many lose only the picture, a picture waits until Studio saved it, and objects become text", () => {
  const studio = read("LudicBridge.Studio.cs");
  assert.match(studio, /private const string TooManyMoments = "Too many moments at once\.";/);
  assert.match(member(studio, "private void TakeFinishedPictures()"), /DropPicture\(snapshot, TooManyMoments\)/);
  assert.doesNotMatch(member(studio, "private void TakeFinishedPictures()"), /RemoveAt/);
  assert.match(studio, /reply\.TryGetValue\("snapshot_saved", out object s\) && s is bool isSaved && isSaved/);
  assert.match(studio, /if \(picture != null && saved && _pictures\.Count > 0/);
  assert.match(read("LudicBridge.cs"), /TextOnlyFields = \{ "cause", "zone", "state", "chosen_variant" \}/);
});

test("an error in a driven step ends that step and says where", () => {
  const drive = read("LudicBridge.Drive.cs");
  assert.match(drive, /\["ended_by"\] = "error",\s*\["error"\] = new Dictionary<string, object> \{ \["message"\] = message, \["where"\] = where \}/);
  assert.match(drive, /_run\?\.Stop\(text, where\);/);
});
