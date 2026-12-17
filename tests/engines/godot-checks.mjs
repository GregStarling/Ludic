/**
 * What "npm run test:godot" expects of the Godot bridge, one function for each part of the brief.
 * Each returns a list of problems, empty when the part works. tests/bridge-godot.test.mjs shows that each one notices a fault.
 */

import { consentNote, createLudicRuntime } from "../../runtime/web/ludic-runtime.js";
import { resolveVariantValues } from "../../src/tuning.mjs";

export { findGodot } from "../../src/build-godot.mjs";
/** The note before anything is saved under a player's code, the same in every engine. */
export const consentFor = consentNote;

/** The keys of a recording made by the web bridge, which a Godot recording must have too. */
export function webRecordingKeys() {
  const ludic = createLudicRuntime({ game: "Keys", source: "bot" });
  let x = 0;
  ludic.runGame({ step: ({ move = 0 }) => (x += move), reset: () => (x = 0), state: () => ({ x }) });
  ludic.startRecording(1);
  ludic.step(2, { move: 1 });
  return Object.keys(ludic.stopRecording()).filter((k) => k !== "tuning_changed");
}

const CODE = /^P-[0-9A-Z]{6}$/;
/** The Godot window that the test opens, and the default of a new project. */
export const SCREEN_HEIGHT = 648;

const round4 = (v) => (typeof v === "number" ? Math.round(v * 10000) / 10000 : Array.isArray(v) ? v.map(round4) : v && typeof v === "object" ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, round4(v[k])])) : v);
const same = (a, b) => JSON.stringify(round4(a)) === JSON.stringify(round4(b));

/** 1. Every attempt says why it started and with which values. The R key says player, the timer auto, a drive program. */
export function attemptProblems(events) {
  const starts = events.filter((e) => e.type === "attempt_start");
  const reasons = starts.map((e) => e.reason);
  // The test waits 200 ms after R, then presses a gamepad button. Only that button is the first action of the new attempt.
  const byPlayer = starts.find((e) => e.reason === "player");
  const next = byPlayer && events.slice(events.indexOf(byPlayer) + 1).find((e) => e.type === "first_action" || e.type === "attempt_start");
  return [
    byPlayer && next?.type === "first_action" && next.t_ms - byPlayer.t_ms < 100 && "the key that restarted the level counted as the first action of the new attempt",
    byPlayer && next?.type !== "first_action" && "a gamepad button did not count as the first action",
    reasons[0] !== "first" && `the first attempt says ${reasons[0]}`,
    ...["player", "auto", "program"].filter((r) => !reasons.includes(r)).map((r) => `no attempt says ${r}`),
    starts.some((e) => !["first", "player", "auto", "program", "unknown"].includes(e.reason)) && `reasons are ${reasons.join(", ")}`,
    reasons.filter((r) => r === "first").length > 1 && "more than one attempt says first",
    starts.some((e) => !e.values || typeof e.values.moveSpeed !== "number") && "an attempt has no values",
    !events.some((e) => e.type === "retry_start" && Number.isInteger(e.attempt)) && "retry_start does not count the attempts",
  ].filter(Boolean);
}

/** 2. Two quick changes are one event with the first and last value; setting the same value again is none. */
export function tuningProblems(events, before) {
  const changes = events.filter((e) => e.type === "tuning_change" && e.changed?.moveSpeed);
  const [first, back] = changes.map((e) => e.changed.moveSpeed);
  return [
    changes.length !== 2 && `${changes.length} changes of moveSpeed were recorded, expected 2 (to 310 and back)`,
    first && !(same(first.from, before) && same(first.to, 310)) && `the first change is ${JSON.stringify(first)}`,
    back && !(same(back.from, 310) && same(back.to, before)) && `the change back is ${JSON.stringify(back)}`,
    changes.some((e) => e.by !== "game") && "a change does not say that the game made it",
    events.some((e) => e.type === "tuning_change" && Object.values(e.changed ?? {}).some((c) => same(c.from, c.to))) && "a change that changed nothing was recorded",
  ].filter(Boolean);
}

/** 3. No name: a code on the device, the note with that code, and visits counted by day. */
export function privacyProblems(first, returning, bundle) {
  const code = first?.tester;
  const visit = (run) => run?.events?.find((e) => e.type === "visit");
  const one = visit(first);
  const two = visit(returning);
  return [
    !CODE.test(code ?? "") && `the tester is ${code}`,
    !first?.prompt?.includes(consentFor(code)) && "the prompt does not show the note with the player's code",
    first?.source !== "human" && `the answer made the session ${first?.source}`,
    !(one && one.visit === 1 && one.days_since_last === null && one.prompted === null) && `the first visit is ${JSON.stringify(one)}`,
    returning?.tester !== code && `the returning player got ${returning?.tester}`,
    !returning?.prompt?.some((t) => t.includes(`played here before, by ${code}`)) && "a returning player is not shown their code",
    !returning?.question?.includes("Why did you play again today?") && "the returning player is not asked why",
    !(two && two.visit === 2 && two.days_since_last === 1 && two.prompted === "own") && `the second visit is ${JSON.stringify(two)}`,
    bundle?.sessions?.[0]?.tester !== code && `the saved playtest names ${bundle?.sessions?.[0]?.tester}`,
    !bundle?.sessions?.[0]?.tester_confirmed_at && "the saved playtest has no confirmation time",
  ].filter(Boolean);
}

/** 4. Studio, restarted in between, has every event in order; the file saved at the end has them too. */
export function deliveryProblems({ studioEvents, bundle, connection }) {
  const saved = bundle?.sessions?.[0]?.events ?? [];
  const key = (e) => `${e.type}@${e.t_ms}`;
  const isSame = studioEvents.length === saved.length && studioEvents.every((e, i) => key(e) === key(saved[i]));
  const counts = studioEvents.filter((e) => e.type === "test_count").map((e) => e.count);
  return [
    !bundle && "no playtest was saved when the game closed",
    !isSame && `Studio has ${studioEvents.length} events and the saved playtest ${saved.length}: they are not the same, in the same order`,
    counts.join() !== Array.from({ length: 60 }, (_, i) => i + 1).join() && `Studio got the counts ${counts.join(" ")}`,
    connection?.waiting !== 0 && `${connection?.waiting} events were still waiting at the end`,
    connection?.state !== "connected" && `the connection was ${connection?.state} at the end`,
  ].filter(Boolean);
}

/** 5. A win, a failure and a hesitation each saved the state of that moment, with a picture or the reason there is none. */
export function pictureProblems(moments, { withPicture }) {
  const of = (label) => moments.find((m) => m.label === label);
  const fail = of("fail");
  return [
    ...["win", "fail", ...(withPicture ? [] : ["hesitation"])].filter((label) => !of(label)).map((label) => `no ${label} was saved`),
    fail && fail.state?.failed !== true && "the state at the failure does not say failed",
    fail && !(fail.state?.y < SCREEN_HEIGHT) && `at the failure the player is at y ${fail.state?.y}, off the screen`,
    ...moments.flatMap((m) =>
      withPicture
        ? [!(typeof m.picture === "string" && m.picture.endsWith(".jpg")) && `${m.label} has no picture: ${m.no_picture}`]
        : [!/without graphics/.test(m.no_picture ?? "") && `${m.label} does not say why there is no picture`]
    ),
  ].filter(Boolean);
}

/** 6. A person's recording keeps the session theirs, replays the same, and differs on another variant. */
export function replayProblems(person, webKeys) {
  const made = person?.recording;
  const keys = Object.keys(made ?? {}).filter((k) => k !== "tuning_changed").sort();
  const steps = made?.steps ?? [];
  const { replay, compare } = person ?? {};
  return [
    keys.join() !== [...webKeys].sort().join() && `the recording has ${keys.join(", ")}`,
    made?.source !== "human" || person.source_after_replay !== "human" ? "recording or replaying made the session a bot's" : null,
    !steps.some((s) => Object.values(s.inputs).every((v) => v === 0)) && "no step with every key let go was recorded",
    !made?.outcomes?.some((o) => o.type === "attempt_win") && "the recording did not see the win",
    replay?.same !== true && `the replay ended differently: ${JSON.stringify(replay?.differs ?? replay?.error)}`,
    steps.reduce((n, s) => n + s.frames, 0) !== replay?.frames && "the replay played another number of steps",
    (person?.added_by_replay ?? []).some((e) => e.type !== "attempt_start" && e.type !== "retry_start") && "replaying added play to the session",
    !(person?.jumps_live?.length && JSON.stringify(person.jumps_live) === JSON.stringify(person.jumps_replayed)) && `the game saw the jump in steps ${JSON.stringify(person?.jumps_live)}, in the replay in ${JSON.stringify(person?.jumps_replayed)}`,
    person?.variant_after_replay?.[0] !== person?.variant_after_replay?.[1] && `the key 2 during the replay changed the variant: ${JSON.stringify(person?.variant_after_replay)}`,
    !(person?.restarted_recording?.restarted === true && person.restarted_recording.steps.reduce((n, s) => n + s.frames, 0) < 20) && "a restart key during a recording did not begin it again",
    !(compare?.same === false && Number.isInteger(compare.first_difference?.frame) && compare.changed_values?.moveSpeed) && `the comparison with B says ${JSON.stringify(compare)}`,
    !person?.compare_missing?.error && "a comparison with a variant that does not exist did not fail",
  ].filter(Boolean);
}

/** 6, from the command line: record by playing a drive file, then replay and compare. */
export function commandLineProblems({ recording, replayed, compared }) {
  return [
    recording?.kind !== "ludic-recording" && "no recording was written",
    !recording?.steps?.length && "the recording has no steps",
    replayed?.same !== true && `the replay says ${JSON.stringify(replayed)}`,
    !(compared?.kind === "ludic-replay-comparison" && compared.same === false) && `the comparison says ${JSON.stringify(compared)}`,
  ].filter(Boolean);
}

/** "until": "end" ends a step at a win or a failure, and says which. */
export function endProblems(failRun, winRun) {
  const last = (run) => run?.steps?.at(-1)?.ended_by;
  return [last(failRun) !== "fail" && `walking into the pit ended by ${last(failRun)}`, last(winRun) !== "win" && `the good run ended by ${last(winRun)}`].filter(Boolean);
}

/** 3. As in a build outside the editor: the question at the start, nothing kept before it, and a refusal deleted everywhere. */
export function consentProblems(consent, { studioSessions, moments }) {
  const c = consent ?? {};
  return [
    !(c.asked_at_start && c.source_at_start === "unverified") && `at the start the question was ${c.asked_at_start ? "open" : "not open"} and play was ${c.source_at_start}`,
    c.way_while_asked !== 0 && `the player moved ${c.way_while_asked} behind the question`,
    !(c.asked_after_keys && c.source_after_keys === "unverified") && "the jump key or Enter answered the question",
    c.sent_while_asked !== false && "play data was sent before the answer",
    !(c.waiting_while_asked > 0) && "no play data waited in memory before the answer",
    (c.file_while_asked !== false || c.export_while_asked !== "") && "play data was saved before the answer",
    c.recording_while_asked !== -1 && "a recording started before the answer",
    c.recording_after !== -1 && "a recording started after the refusal",
    c.waiting_after !== 0 && `after the refusal ${c.waiting_after} events were said to wait`,
    !(c.sent_before_refusal > 0 && c.file_before_refusal) && "on the maker's computer play was not sent and saved at once",
    !c.pressed && 'there is no answer "Do not record my play"',
    !(c.forget_due === false && c.not_recorded) && "Studio did not confirm that it deleted the session",
    c.file_after !== false && "the saved playtest of this run was not deleted",
    c.events_after !== 0 && `${c.events_after} events were kept after the refusal`,
    !/not recorded/.test(c.status ?? "") && `the status says ${c.status}`,
    c.asked_again !== false && "the question was asked again after the refusal",
    (studioSessions ?? []).includes(c.session_id) && "Studio still holds the session",
    moments?.length > 0 && "Studio still holds pictures of the session",
  ].filter(Boolean);
}

/** 4. INF and NaN arrive as null, an object in "cause" as a text, and set_param ignores NaN. */
export function oddValueProblems({ studioEvents, bundle, afterNan, before }) {
  const odd = (events) => events?.find((e) => e.type === "test_odd");
  const sent = odd(studioEvents);
  const kept = odd(bundle?.sessions?.[0]?.events);
  return [
    !(sent && sent.x === null && sent.y === null) && `Studio got ${JSON.stringify(sent)}`,
    !(sent && typeof sent.cause === "string") && "an object in cause was not turned into a text",
    !(sent && typeof sent.zone === "string") && "a packed array in zone was not turned into a text",
    !(kept && kept.x === null) && `the saved playtest has ${JSON.stringify(kept)}`,
    afterNan !== before && `set_param with NaN gave ${afterNan}`,
  ].filter(Boolean);
}

/** Variants, input, errors, a slow frame and the driving calls of the play part, and the variant keys of the person part. */
export function playProblems(play, { config, saved, person }) {
  const not = (ok, problem) => (ok ? [] : [problem]);
  const p = play ?? {};
  const events = (type) => (saved?.events ?? []).filter((e) => e.type === type);
  const variants = (p.variants ?? []).flatMap((v) => {
    const known = v.name !== "no-such-variant";
    const want = resolveVariantValues(config, known ? v.name : "A");
    const same = Object.keys(want).every((key) => Math.abs(v.values[key] - want[key]) < 0.0001);
    return not(same && v.accepted === known && v.active === (known ? v.name : "A"), `asking for ${v.name} gave ${v.active} with ${JSON.stringify(v.values)}`);
  });
  return {
    "variants match the tuning file, and an unknown one is refused": not((p.variants ?? []).length === 5, "no variants were tried").concat(variants),
    "keys 2 and 1 switch variants": not(person?.variant_after_key_2 === "B" && person?.variant_after_key_1 === "A", `they gave ${person?.variant_after_key_2} and ${person?.variant_after_key_1}`),
    "input moves the player": not(p.way > 100 && p.way < 200, `it moved ${p.way}`),
    "play data names the source, engine and tuning": [
      ...not(p.saved?.source === "bot", "a run without a window was not marked as a bot"),
      ...not(saved?.build?.engine?.includes(p.godot), `engine is ${saved?.build?.engine}`),
      ...not(saved?.build?.live === true && saved.build.stamp === null, "the editor did not say that it runs the live project"),
      ...not(saved?.tuning?.at(-1)?.values.moveSpeed === resolveVariantValues(config, "A").moveSpeed, `last tuning is ${JSON.stringify(saved?.tuning?.at(-1))}`),
    ],
    "errors are in the saved play data": [
      ...not(events("error").some((e) => e.message.includes("pushed on purpose")), "push_error is missing"),
      ...not(events("error").some((e) => e.message.includes("fail_on_purpose") && /LudicEngineTest\.gd:\d+/.test(e.where)), `the script error is missing: ${JSON.stringify(events("error"))}`),
      ...not(events("error").length === 2, `there are ${events("error").length} errors, not 2`),
    ],
    "a frame of 200 ms is in the saved play data": [
      ...not(events("long_frame").some((e) => e.ms >= 200 && e.ms < 400), `long frames: ${JSON.stringify(events("long_frame"))}`),
      ...not(events("frame_report").some((e) => e.worst_ms >= 200 && e.frames > 30 && e.p50_ms < 50), `reports: ${JSON.stringify(events("frame_report"))}`),
    ],
    "drive: 60 steps are one second of the game": not(p.sixty_seen === 60 && Math.abs(p.sixty?.final_state?.time_ms - 1000) < 1, `the game saw ${p.sixty_seen} steps, and the state is ${JSON.stringify(p.sixty?.final_state)}`),
    "drive: pause, resume, run until and reset": [
      ...not(p.seen_while_paused === 0 && p.seen_after_resume > 5, `the game saw ${p.seen_while_paused} steps while paused and ${p.seen_after_resume} with those after it`),
      ...not(p.until?.steps?.[0].reached && p.until.steps[0].frames > 0 && p.until.final_state.failed === true, `run_until gave ${JSON.stringify(p.until)}`),
      ...not(p.after_reset?.x === 120 && p.after_reset.seed === 5 && p.after_reset.frame === 0, `after a reset: ${JSON.stringify(p.after_reset)}`),
      ...not(p.after_reset_again?.seed === 5, `reset() without a seed gave ${JSON.stringify(p.after_reset_again)}`),
      ...not(p.scene_is_new && p.after_reload?.final_state?.x === 120 && p.after_reload.final_state.seed === 6, `after loading the scene again: ${JSON.stringify(p.after_reload)}`),
    ],
  };
}
