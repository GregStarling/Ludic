/**
 * What can be checked of the Godot bridge without Godot. Godot itself is in "npm run test:godot" (tests/engines/godot.mjs).
 * The script is read as text, so these tests catch slips in names and form, not in behaviour.
 */

import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { scaffoldToy } from "../src/scaffold.mjs";
import { resolveVariantValues } from "../src/tuning.mjs";
import { TUNING_GENRE_PRESETS } from "../src/tuning.mjs";
import {
  SCREEN_HEIGHT, attemptProblems, commandLineProblems, consentFor, consentProblems, deliveryProblems, endProblems, oddValueProblems, pictureProblems, playProblems, privacyProblems,
  replayProblems, tuningProblems, webRecordingKeys,
} from "./engines/godot-checks.mjs";

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const BRIDGE = fs.readFileSync(path.join(ROOT, "runtime", "godot", "LudicBridge.gd"), "utf8");
const ENGINE_TEST = fs.readFileSync(path.join(ROOT, "tests", "engines", "godot", "LudicEngineTest.gd"), "utf8");

function tempDir(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ludic-bridge-godot-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

function starterPlayer(t) {
  const dir = tempDir(t);
  scaffoldToy(dir, { template: "godot", name: "G" });
  return { dir, text: fs.readFileSync(path.join(dir, "scripts", "ToyPlayer.gd"), "utf8") };
}

/** Lines of code without the text inside strings, so that names in messages do not count. */
const codeOf = (source) => source.replace(/"""[\s\S]*?"""/g, '""').split("\n").map((line) => line.replace(/"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'/g, '""').replace(/#.*$/, ""));

/** Mistakes that would stop Godot from loading the script, the whole autoload with it. */
function formProblems(source) {
  const lines = codeOf(source);
  const problems = [];
  const declared = new Set();
  for (const line of lines) {
    for (const m of line.matchAll(/\b(?:var|const|func|signal)\s+(\w+)/g)) declared.add(m[1]);
    for (const m of line.matchAll(/\bfor\s+(\w+)\s+in\b/g)) declared.add(m[1]);
    const params = /\bfunc\s*\w*\s*\(([^)]*)\)/.exec(line);
    if (params) for (const p of params[1].split(",")) if (p.trim()) declared.add(p.trim().split(/[\s:=]/)[0]);
  }
  lines.forEach((line, i) => {
    const where = `line ${i + 1}`;
    if (/^ +\S/.test(line) || /^\t* +\t/.test(line)) problems.push(`${where} is indented with spaces`);
    for (const m of line.matchAll(/(?<![\w.$])(_[a-z]\w*)\b/g)) if (!declared.has(m[1])) problems.push(`${where} uses ${m[1]}, which is never declared`);
    const inferred = /\bvar\s+\w+\s*:=\s*(.+)$/.exec(line)?.[1].trim();
    if (inferred && (/^[\w.]+\[[^\]]*\]$/.test(inferred) || /\.get\([^()]*\)$/.test(inferred) || /^JSON\.parse_string/.test(inferred) || /\.(back|front|pop_front|pop_back)\(\)$/.test(inferred))) {
      problems.push(`${where} infers a type from a value that has none: ${inferred}`);
    }
    // A line that opens a block must be followed by a deeper one. One-line lambdas end in "return ...".
    if (/^\s*(if|elif|else|for|while|func|match)\b.*:$/.test(line) || /^\s*"[^"]*":$/.test(line)) {
      const next = lines.slice(i + 1).find((l) => l.trim());
      const depth = (l) => /^\t*/.exec(l)[0].length;
      if (next !== undefined && depth(next) <= depth(line)) problems.push(`${where} opens a block that is empty`);
    }
  });
  const text = lines.join("\n");
  for (const [open, close] of [["(", ")"], ["[", "]"], ["{", "}"]]) {
    if (text.split(open).length !== text.split(close).length) problems.push(`${open} and ${close} are not balanced`);
  }
  return problems;
}

test("the Godot bridge and the engine test script have no slips of form that would stop Godot from loading them", () => {
  assert.deepEqual(formProblems(BRIDGE), []);
  assert.deepEqual(formProblems(ENGINE_TEST.replace(/LudicBridge\.\w+/g, "LudicBridge")), []);
  // The checker itself notices such slips.
  assert.match(formProblems("func a() -> void:\n    pass\n").join(), /spaces/);
  assert.match(formProblems("func a() -> void:\n\t_missing()\n").join(), /_missing/);
  assert.match(formProblems("func a(d: Dictionary) -> void:\n\tvar x := d.get(\"k\")\n").join(), /infers/);
  assert.match(formProblems("func a() -> void:\n\tif true:\n\tpass\n").join(), /empty/);
});

test("every public name of the Godot bridge still exists, and the new ones are there", () => {
  const names = [
    "play_source", "mark_as_bot", "ask_tester", "is_asking_tester", "is_release", "load_tuning", "get_param", "apply_variant", "mark_input_activity", "track_event",
    "export_playtest_bundle", "pause", "resume", "state", "step", "run_until", "reset", "drive",
    "set_param", "track_attempt_start", "restart_after", "get_connection", "capture_snapshot", "start_recording", "stop_recording", "replay", "compare_replay",
  ];
  for (const name of names) assert.match(BRIDGE, new RegExp(`^func ${name}\\(`, "m"), name);
  for (const name of ["drive_done", "drive_input", "reset_requested"]) assert.match(BRIDGE, new RegExp(`^signal ${name}\\(`, "m"));
  for (const name of ["tuning_path", "bridge_url", "sync_to_studio", "hesitation_threshold_sec", "ask_tester_at_start", "drive_actions"]) assert.match(BRIDGE, new RegExp(`^@export var ${name}\\b`, "m"));
  assert.match(BRIDGE, /^const MAX_WAITING := 500$/m);
  // Calls that take engine frames have to be awaited.
  for (const name of ["step", "run_until", "reset", "drive", "replay", "compare_replay"]) {
    const body = BRIDGE.slice(BRIDGE.indexOf(`func ${name}(`)).split(/\nfunc /)[0];
    assert.match(body, /\bawait\b/, `${name} does not wait`);
  }
});

test("a Godot attempt says why it started and with which values", () => {
  const body = BRIDGE.slice(BRIDGE.indexOf("func track_event(")).split(/\nfunc /)[0];
  assert.match(body, /evt\["reason"\] = "first" if _attempts == 1 else "unknown"/);
  assert.match(body, /evt\["values"\] = values\.duplicate\(\)/);
  // A drive's reset and the bridge's own timer name themselves for the next start, however late it comes.
  assert.match(BRIDGE.slice(BRIDGE.indexOf("func _start_run(")), /_next_reason = "program"/);
  assert.match(BRIDGE.slice(BRIDGE.indexOf("func _count_down_restart(")).split(/\nfunc /)[0], /_next_reason = "auto"/);
  assert.match(BRIDGE.slice(BRIDGE.indexOf("func _close_prompt(")).split(/\nfunc /)[0], /_reason_after_answer = ""/);
});

const bodyOf = (name) => BRIDGE.slice(BRIDGE.indexOf(`func ${name}(`)).split(/\nfunc /)[0];

test("the Godot bridge keeps nothing outside the editor before the tester agreed, and forgets a refusal", () => {
  assert.match(bodyOf("_may_keep"), /not _refused and \(_is_editor or _is_bot or _confirmed_at != null\)/);
  assert.match(BRIDGE, /if ask_tester_at_start and not _is_editor:/);
  assert.match(bodyOf("_send_next"), /not _may_keep\(\)/);
  assert.match(bodyOf("_save_at_end"), /if _may_keep\(\):/);
  assert.match(bodyOf("_measure"), /_connection != "connected" and _may_keep\(\)/);
  const refuse = bodyOf("_refuse_play_data");
  for (const part of [/_refused = true/, /events\.clear\(\)/, /_pictures\.clear\(\)/, /DirAccess\.remove_absolute/, /_forget_due = _has_sent/]) assert.match(refuse, part);
  assert.match(bodyOf("_send_next"), /"forget": true/);
  assert.match(bodyOf("_on_sent"), /answer\.get\("forgotten", false\) == true/);
  // The jump key must not agree: the focus rests on the title, not on an answer.
  assert.match(bodyOf("_show_prompt"), /title\.grab_focus\(\)/);
  assert.doesNotMatch(bodyOf("_show_prompt"), /first\.grab_focus/);
});

test("the Godot bridge counts only new presses as acting, and not the key that restarted the level", () => {
  const input = bodyOf("_input");
  assert.match(input, /Engine\.get_process_frames\(\) != _started_in_frame/);
  assert.match(input, /mark_input_activity\(\)/);
  assert.doesNotMatch(bodyOf("_unhandled_input"), /mark_input_activity/);
  assert.match(bodyOf("_is_new_press"), /InputEventJoypadMotion/);
  assert.match(bodyOf("track_event"), /_restart_in_steps = 0\n\t\t_started_in_frame = Engine\.get_process_frames\(\)/);
  assert.doesNotMatch(bodyOf("_process"), /mark_input_activity/);
});

test("the Godot bridge turns INF and NaN into null and objects in plain fields into text", () => {
  assert.match(bodyOf("_clean"), /not is_finite\(value\)/);
  assert.match(bodyOf("_send_next"), /JSON\.stringify\(_clean\(body\)\)/);
  assert.match(bodyOf("_write_json"), /JSON\.stringify\(_clean\(data\)/);
  assert.match(bodyOf("set_param"), /not is_finite\(value\)/);
  assert.match(BRIDGE, /^const PLAIN_FIELDS := \["cause", "zone", "state", "chosen_variant"\]$/m);
});

test("the Godot bridge checks drive files as the web bridge does", () => {
  const plan = bodyOf("_plan_problem");
  for (const text of ["has both frames and until", "must be a number", "seed must be a whole number from 0 to 2147483647", "schema_version must be"]) assert.ok(plan.includes(text), text);
  assert.match(BRIDGE, /^func run_until\(condition, max_frames: int = 3600,/m);
  assert.match(BRIDGE, /^func reset\(seed_value: int = -1\)/m);
  assert.match(bodyOf("_play_step"), /given if given is Dictionary else \{\}/);
});

test("the Godot bridge restores what a replay changed, and refuses variants that do not exist", () => {
  const rehearse = bodyOf("_rehearse");
  assert.match(rehearse, /_flush_changes\(\)/);
  assert.match(rehearse, /active_variant = before\["variant"\]/);
  assert.match(rehearse, /_driver_paused = before\["driver_paused"\]/);
  assert.match(BRIDGE, /^func apply_variant\(variant_name: String, by: String = "game"\) -> bool:/m);
  assert.match(bodyOf("apply_variant"), /not _has_variant\(variant_name\)/);
  assert.match(bodyOf("_begin_recording"), /_recording\.get\("ticks_before"/);
  assert.match(bodyOf("restart_after"), /Engine\.physics_ticks_per_second/);
  assert.match(bodyOf("_begin_again"), /_recording\["restarted"\] = true/);
  assert.doesNotMatch(BRIDGE, /window_is_focused/);
});

test("the Godot starter restarts as the player with R or a jump after a win, and by the bridge's timer after a fall", (t) => {
  const { text } = starterPlayer(t);
  assert.match(text, /KEY_R[^\n]*\n\t\t_restart\("player"\)/);
  assert.match(text, /if won:\n\t\tif jump_pressed:\n\t\t\t_restart\("player"\)/);
  assert.match(text, /LudicBridge\.restart_after\(/);
  assert.match(text, /func _on_reset_requested\(_seed_value: int\) -> void:\n\t_restart\(""\)/);
  assert.deepEqual(formProblems(text), []);
});

/** The starter's rules, close enough to Godot's to check the level: a box of 32 by 48 on two blocks of ground. */
function playToy(values, plan) {
  const ground = [[0, 470], [570, 1152]];
  const top = 424;
  const p = { x: 120, y: 400, vx: 0, vy: 0, floor: false, coyote: 0, buffer: 0, jumpHeld: false };
  const dt = 1 / 60;
  const toward = (from, to, by) => (Math.abs(to - from) <= by ? to : from + Math.sign(to - from) * by);
  const overGround = (x) => ground.some(([a, b]) => x + 16 > a && x - 16 < b);
  const steps = [];
  for (const step of plan) {
    let frames = 0;
    for (;;) {
      if (step.frames !== undefined ? frames >= step.frames : frames >= (step.max_frames ?? 600)) break;
      if (step.until?.at_least !== undefined && p.x >= step.until.at_least) break;
      frames += 1;
      const { move = 0, jump = 0 } = step.inputs;
      const pressed = jump > 0 && !p.jumpHeld;
      p.jumpHeld = jump > 0;
      if (p.floor) p.coyote = values.coyoteTimeMs / 1000;
      else {
        p.coyote = Math.max(0, p.coyote - dt);
        p.vy += values.gravity * dt;
      }
      p.buffer = pressed ? values.jumpBufferMs / 1000 : Math.max(0, p.buffer - dt);
      if (p.buffer > 0 && p.coyote > 0) Object.assign(p, { vy: -values.jumpVelocity, coyote: 0, buffer: 0 });
      p.vx = toward(p.vx, move * values.moveSpeed, (move ? values.acceleration : values.deceleration) * dt);
      const nextX = p.x + p.vx * dt;
      // The side of the far block stops a box that is lower than its top.
      p.x = p.y + 24 > top + 0.01 && nextX + 16 > 570 && p.x + 16 <= 570 ? 570 - 16 : nextX;
      p.y += p.vy * dt;
      p.floor = false;
      if (p.vy >= 0 && p.y + 24 >= top && p.y + 24 - p.vy * dt <= top + 0.01 && overGround(p.x)) Object.assign(p, { y: top - 24, vy: 0, floor: true });
      if (p.y > 560) return { ended: "fail", x: p.x, y: p.y, steps };
      if (p.x >= 900) return { ended: "win", x: p.x, y: p.y, steps };
    }
    steps.push(frames);
  }
  return { ended: "none", x: p.x, y: p.y, steps };
}

test("the Godot starter's level is won by its drive file with every variant, and a fall ends on the screen", (t) => {
  const { dir } = starterPlayer(t);
  const drive = JSON.parse(fs.readFileSync(path.join(dir, "ludic", "drive.json"), "utf8"));
  const config = TUNING_GENRE_PRESETS.action;
  for (const variant of ["default", "A", "B", "C"]) {
    assert.equal(playToy(resolveVariantValues(config, variant), drive.steps).ended, "win", variant);
    const fall = playToy(resolveVariantValues(config, variant), [{ until: "end", max_frames: 600, inputs: { move: 1 } }]);
    assert.equal(fall.ended, "fail", variant);
    assert.ok(fall.y + 24 < SCREEN_HEIGHT, `with ${variant} the player falls out of sight`);
  }
});

test("the Godot prompt shows the note with the player's code, and keeps no name", () => {
  const consent = /^const CONSENT := "(.*)"$/m.exec(BRIDGE)?.[1];
  assert.equal(consent?.replace("%s", "P-ABC234"), consentFor("P-ABC234"));
  assert.doesNotMatch(BRIDGE, /LineEdit|Your name/);
  for (const answer of ["I am a person, and that is fine", "Do not record my play", "That was me", "I am someone else", "Why did you play again today?", "I wanted to", "Somebody asked or reminded me", "No answer"]) {
    assert.ok(BRIDGE.includes(`"${answer}"`), answer);
  }
  assert.match(BRIDGE, /track_event\("visit", \{"visit": player\["days"\]\.size\(\), "days_since_last": since, "prompted": prompted\}\)/);
  // A new code before the note, because the note names it.
  assert.match(BRIDGE.slice(BRIDGE.indexOf("func _ask_new(")).split(/\nfunc /)[0], /_new_player\(\)[\s\S]*CONSENT % player\["id"\]/);
});

test("the Godot bridge sends from the first event that Studio lacks, saves at the end, and names no local address in its code", () => {
  const send = BRIDGE.slice(BRIDGE.indexOf("func _body(")).split(/\nfunc /)[0];
  assert.match(send, /"from": _events_sent/);
  assert.match(send, /events\.slice\(_events_sent, _events_sent \+ MAX_WAITING\)/);
  assert.match(send, /body\["tuning"\] = _tuning_used\.slice\(_tuning_sent\)/);
  assert.doesNotMatch(BRIDGE, /_outbox/);
  assert.match(BRIDGE, /what == NOTIFICATION_WM_CLOSE_REQUEST/);
  assert.match(BRIDGE.slice(BRIDGE.indexOf("func _exit_tree(")).split(/\nfunc /)[0], /_save_at_end\(\)/);
  assert.doesNotMatch(BRIDGE, /\/\/(localhost|127\.0\.0\.1)/);
  assert.match(BRIDGE, /^const MAX_PICTURE_CHARS := 900000$/m);
  assert.match(BRIDGE, /without graphics/);
});

const GOOD = {
  events: [
    { type: "attempt_start", reason: "first", values: { moveSpeed: 340 } },
    { type: "tuning_change", changed: { moveSpeed: { from: 340, to: 310 } }, by: "game" },
    { type: "tuning_change", changed: { moveSpeed: { from: 310, to: 340 } }, by: "game" },
    { type: "first_action", t_ms: 5000 },
    { type: "attempt_start", reason: "player", t_ms: 5000, values: { moveSpeed: 340 } },
    { type: "first_action", t_ms: 5210 },
    { type: "attempt_fail" },
    { type: "retry_start", attempt: 3 },
    { type: "attempt_start", reason: "program", values: { moveSpeed: 340 } },
    { type: "attempt_start", reason: "auto", values: { moveSpeed: 340 } },
  ],
};

test("each check of the Godot engine test passes good results and notices a missing feature", () => {
  const { events } = GOOD;
  assert.deepEqual(attemptProblems(events), []);
  assert.notDeepEqual(attemptProblems(events.map((e) => (e.reason === "auto" ? { ...e, reason: "player" } : e))), []);
  assert.notDeepEqual(attemptProblems(events.map((e) => ({ ...e, values: undefined }))), []);
  assert.notDeepEqual(attemptProblems(events.filter((e) => e.type !== "retry_start")), []);
  // The R key as the first action of the attempt it started, or a gamepad button that did not count.
  assert.notDeepEqual(attemptProblems(events.map((e) => (e.t_ms === 5210 ? { ...e, t_ms: 5000 } : e))), []);
  assert.notDeepEqual(attemptProblems(events.filter((e) => e.t_ms !== 5210)), []);

  assert.deepEqual(tuningProblems(events, 340), []);
  assert.notDeepEqual(tuningProblems([...events, { type: "tuning_change", changed: { moveSpeed: { from: 300, to: 310 } }, by: "game" }], 340), []);
  assert.notDeepEqual(tuningProblems(events.filter((e) => e.type !== "tuning_change"), 340), []);

  const code = "P-ABC234";
  const first = { tester: code, source: "human", prompt: ["Who is playing?", consentFor(code)], events: [{ type: "visit", visit: 1, days_since_last: null, prompted: null }] };
  const returning = { tester: code, prompt: [consentFor(code), `This game was played here before, by ${code}.`], question: ["Who is playing?", "Why did you play again today?"], events: [{ type: "visit", visit: 2, days_since_last: 1, prompted: "own" }] };
  const bundle = { sessions: [{ tester: code, tester_confirmed_at: "2026-12-17T10:00:00Z", events: [{ type: "a", t_ms: 1 }, { type: "b", t_ms: 2 }] }] };
  assert.deepEqual(privacyProblems(first, returning, bundle), []);
  assert.notDeepEqual(privacyProblems({ ...first, tester: "Greg" }, returning, bundle), []);
  assert.notDeepEqual(privacyProblems({ ...first, prompt: ["Who is playing?"] }, returning, bundle), []);
  assert.notDeepEqual(privacyProblems(first, { ...returning, events: [{ type: "visit", visit: 2, days_since_last: 1, prompted: null }] }, bundle), []);

  const counts = Array.from({ length: 60 }, (_, i) => ({ type: "test_count", t_ms: 10 + i, count: i + 1 }));
  const saved = { sessions: [{ events: counts }] };
  const connected = { state: "connected", waiting: 0 };
  assert.deepEqual(deliveryProblems({ studioEvents: counts, bundle: saved, connection: connected }), []);
  assert.notDeepEqual(deliveryProblems({ studioEvents: counts.slice(1), bundle: saved, connection: connected }), []);
  assert.notDeepEqual(deliveryProblems({ studioEvents: counts, bundle: null, connection: connected }), []);
  assert.notDeepEqual(deliveryProblems({ studioEvents: [...counts.slice(0, 30), ...counts.slice(31), counts[30]], bundle: saved, connection: connected }), []);
  // The last frame_report reaches Studio only with the last words of the closing game.
  assert.notDeepEqual(deliveryProblems({ studioEvents: counts.slice(0, -1).concat(counts.at(-1)), bundle: { sessions: [{ events: [...counts, { type: "frame_report", t_ms: 99 }] }] }, connection: connected }).filter((p) => /not the same/.test(p)), []);

  const odd = { type: "test_odd", x: null, y: null, cause: '{"where":"pit"}', zone: '["spikes","fire"]' };
  const oddGood = { studioEvents: [odd], bundle: { sessions: [{ events: [odd] }] }, afterNan: 340, before: 340 };
  assert.deepEqual(oddValueProblems(oddGood), []);
  assert.notDeepEqual(oddValueProblems({ ...oddGood, studioEvents: [] }), []);
  assert.notDeepEqual(oddValueProblems({ ...oddGood, studioEvents: [{ ...odd, cause: { where: "pit" } }] }), []);
  assert.notDeepEqual(oddValueProblems({ ...oddGood, afterNan: null }), []);
  assert.notDeepEqual(oddValueProblems({ ...oddGood, studioEvents: [{ ...odd, zone: ["spikes", "fire"] }] }), []);

  const consent = {
    session_id: "SES-C", asked_at_start: true, source_at_start: "unverified", way_while_asked: 0, asked_after_keys: true, source_after_keys: "unverified",
    sent_while_asked: false, waiting_while_asked: 3, file_while_asked: false, export_while_asked: "", sent_before_refusal: 5, file_before_refusal: true,
    pressed: true, forget_due: false, not_recorded: true, status: "Your play is not recorded. To change this, start the game again.", events_after: 0, file_after: false, asked_again: false,
    recording_while_asked: -1, recording_after: -1, waiting_after: 0,
  };
  assert.deepEqual(consentProblems(consent, { studioSessions: ["SES-BOT"], moments: [] }), []);
  assert.notDeepEqual(consentProblems({ ...consent, source_after_keys: "human" }, { studioSessions: [], moments: [] }), []);
  assert.notDeepEqual(consentProblems({ ...consent, file_while_asked: true }, { studioSessions: [], moments: [] }), []);
  assert.notDeepEqual(consentProblems({ ...consent, sent_while_asked: true }, { studioSessions: [], moments: [] }), []);
  assert.notDeepEqual(consentProblems(consent, { studioSessions: ["SES-C"], moments: [] }), []);
  assert.notDeepEqual(consentProblems({ ...consent, file_after: true }, { studioSessions: [], moments: [] }), []);
  assert.notDeepEqual(consentProblems({ ...consent, recording_while_asked: 5 }, { studioSessions: [], moments: [] }), []);
  assert.notDeepEqual(consentProblems({ ...consent, recording_after: 5 }, { studioSessions: [], moments: [] }), []);
  assert.notDeepEqual(consentProblems({ ...consent, waiting_after: -13 }, { studioSessions: [], moments: [] }), []);

  const moment = (label, more = {}) => ({ label, state: { failed: label === "fail", y: 560 }, no_picture: "The game runs without graphics (headless), so there is no picture.", picture: null, ...more });
  const headless = [moment("win"), moment("fail"), moment("hesitation")];
  assert.deepEqual(pictureProblems(headless, { withPicture: false }), []);
  assert.notDeepEqual(pictureProblems(headless.slice(1), { withPicture: false }), []);
  assert.notDeepEqual(pictureProblems([moment("win"), moment("fail", { state: { failed: true, y: 700 } }), moment("hesitation")], { withPicture: false }), []);
  const shown = [moment("win", { picture: "ludic/moments/S/1-win.jpg", no_picture: undefined }), moment("fail", { picture: "ludic/moments/S/2-fail.jpg", no_picture: undefined })];
  assert.deepEqual(pictureProblems(shown, { withPicture: true }), []);
  assert.notDeepEqual(pictureProblems(headless, { withPicture: true }), []);

  const keys = webRecordingKeys();
  const recording = { ...Object.fromEntries(keys.map((k) => [k, null])), source: "human", steps: [{ frames: 30, inputs: { move: 1, jump: 0 } }, { frames: 10, inputs: { move: 0, jump: 0 } }], outcomes: [{ type: "attempt_win", frame: 25 }] };
  const person = {
    recording, source_after_replay: "human", added_by_replay: [{ type: "attempt_start", reason: "program" }],
    replay: { same: true, frames: 40 }, jumps_live: [31], jumps_replayed: [31], variant_after_replay: ["default", "default"], restarted_recording: { restarted: true, steps: [{ frames: 12 }] }, compare: { same: false, first_difference: { frame: 1 }, changed_values: { moveSpeed: [340, 290] } }, compare_missing: { error: { message: "There is no variant no-such-variant." } },
  };
  assert.deepEqual(replayProblems(person, keys), []);
  assert.notDeepEqual(replayProblems({ ...person, source_after_replay: "bot" }, keys), []);
  assert.notDeepEqual(replayProblems({ ...person, recording: { ...recording, steps: recording.steps.slice(0, 1) } }, keys), []);
  assert.notDeepEqual(replayProblems({ ...person, added_by_replay: [{ type: "attempt_win" }] }, keys), []);
  assert.notDeepEqual(replayProblems({ ...person, recording: { ...recording, frame_inputs: [] } }, keys), []);
  assert.notDeepEqual(replayProblems({ ...person, replay: { same: false, frames: 40 } }, keys), []);
  assert.notDeepEqual(replayProblems({ ...person, jumps_replayed: [32] }, keys), []);
  assert.notDeepEqual(replayProblems({ ...person, variant_after_replay: ["default", "B"] }, keys), []);
  assert.notDeepEqual(replayProblems({ ...person, restarted_recording: { steps: [{ frames: 41 }] } }, keys), []);

  const config = TUNING_GENRE_PRESETS.action;
  const variant = (n) => ({ name: n, accepted: n !== "no-such-variant", active: n === "no-such-variant" ? "A" : n, values: resolveVariantValues(config, n === "no-such-variant" ? "A" : n) });
  const errors = [{ type: "error", message: "pushed on purpose", where: "x" }, { type: "error", message: "Invalid call. fail_on_purpose", where: "LudicEngineTest.gd:12" }];
  const frames = [{ type: "long_frame", ms: 210 }, { type: "frame_report", worst_ms: 210, frames: 90, p50_ms: 16 }];
  const bundled = { source: "bot", sessions: [{ build: { engine: "Godot 4.8", live: true, stamp: null }, tuning: [{ values: resolveVariantValues(config, "A") }], events: [...errors, ...frames] }] };
  const played = {
    godot: "4.8", variants: ["default", "B", "C", "A", "no-such-variant"].map(variant), way: 150, saved: bundled, sixty_seen: 60, sixty: { final_state: { time_ms: 1000 } },
    seen_while_paused: 0, seen_after_resume: 20, until: { steps: [{ reached: true, frames: 40 }], final_state: { failed: true } }, after_reset: { x: 120, seed: 5, frame: 0 }, after_reset_again: { seed: 5 },
    scene_is_new: true, after_reload: { final_state: { x: 120, seed: 6 } },
  };
  const keyed = { variant_after_key_2: "B", variant_after_key_1: "A" };
  const problemsOf = (play, more = {}) => Object.values(playProblems(play, { config, saved: play.saved.sessions[0], person: keyed, ...more })).flat();
  assert.deepEqual(problemsOf(played), []);
  assert.notDeepEqual(problemsOf({ ...played, variants: played.variants.map((v) => (v.name === "no-such-variant" ? { ...v, accepted: true } : v)) }), []);
  assert.notDeepEqual(problemsOf({ ...played, after_reset_again: { seed: 42 } }), []);
  assert.notDeepEqual(problemsOf(played, { person: { variant_after_key_2: "B", variant_after_key_1: "B" } }), []);
  assert.notDeepEqual(problemsOf({ ...played, saved: { ...bundled, sessions: [{ ...bundled.sessions[0], events: frames }] } }), []);

  const cli = { recording: { kind: "ludic-recording", steps: [{}] }, replayed: { same: true }, compared: { kind: "ludic-replay-comparison", same: false } };
  assert.deepEqual(commandLineProblems(cli), []);
  assert.notDeepEqual(commandLineProblems({ ...cli, replayed: null }), []);

  assert.deepEqual(endProblems({ steps: [{ ended_by: "fail" }] }, { steps: [{}, { ended_by: "win" }] }), []);
  assert.notDeepEqual(endProblems({ steps: [{ ended_by: "end" }] }, { steps: [{ ended_by: "win" }] }), []);
});

test("the Godot engine test stops with a clear message when Godot cannot be started", () => {
  const res = spawnSync(process.execPath, [path.join(ROOT, "tests", "engines", "godot.mjs")], { encoding: "utf8", env: { ...process.env, LUDIC_GODOT: path.join(os.tmpdir(), "no-godot-here") } });
  assert.equal(res.status, 1);
  assert.match(res.stderr, /not a Godot program that can be started/);
});

test("the Godot engine test runs through with a stand-in for Godot and reports what is missing", { skip: process.platform === "win32" }, (t) => {
  const dir = tempDir(t);
  const fake = path.join(dir, "godot");
  // Answers like Godot 4.2 and writes empty results, so every check has something to say.
  fs.writeFileSync(fake, `#!${process.execPath}
const fs = require("node:fs");
const args = process.argv.slice(2);
if (args[0] === "--version") { console.log("4.2.2.stable.official"); process.exit(0); }
const arg = (name) => args.find((a) => a.startsWith("--" + name + "="))?.slice(name.length + 3);
const user = ${JSON.stringify(path.join(dir, "user"))};
fs.mkdirSync(user, { recursive: true });
if (arg("ludic-report")) fs.writeFileSync(arg("ludic-report"), JSON.stringify({ user_dir: user, session_id: "SES-FAKE", events: [] }));
if (arg("ludic-result")) fs.writeFileSync(arg("ludic-result"), "{}");
`, { mode: 0o755 });
  fs.writeFileSync(path.join(dir, "package.json"), '{ "type": "commonjs" }');
  const result = path.join(dir, "result.json");
  const res = spawnSync(process.execPath, [path.join(ROOT, "tests", "engines", "godot.mjs")], { encoding: "utf8", timeout: 120_000, env: { ...process.env, LUDIC_GODOT: fake, LUDIC_BLENDER: path.join(dir, "no-blender"), LUDIC_GODOT_HEADLESS: "1", LUDIC_ENGINE_RESULT: result } });
  assert.equal(res.status, 1, res.stderr);
  assert.match(res.stdout, /FAIL 1\. attempts/);
  assert.match(res.stdout, /FAILED with Godot 4\.2\.2/);
  const saved = JSON.parse(fs.readFileSync(result, "utf8"));
  assert.equal(saved.passed, false);
  assert.ok(Object.keys(saved.checks).length >= 20);
  assert.ok(saved.checks["models: Blender models arrive in Godot"] || saved.checks["models: static model with rotated parts"]);
});
