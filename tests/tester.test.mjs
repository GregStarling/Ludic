import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { findBrowser } from "../src/browser.mjs";
import { openPlay } from "../src/play-host.mjs";
import { scaffoldToy } from "../src/scaffold.mjs";
import { analyzePlaytestBundle } from "../src/telemetry.mjs";

let skip = false;
try {
  findBrowser();
} catch (err) {
  skip = err.message;
}

/** Opens the page again as a browser that no program controls, daysLater than the time before. Only this test may do that. */
async function openAs(host, daysLater) {
  await host.tell("Page.addScriptToEvaluateOnNewDocument", { source: `
    Object.defineProperty(Navigator.prototype, "webdriver", { get: () => false });
    { const Real = Date, shift = ${daysLater * 86_400_000};
      Date = class extends Real { constructor(...a) { a.length ? super(...a) : super(Real.now() + shift); } static now() { return Real.now() + shift; } }; }` });
  await host.ask(() => { window.isOldPage = true; });
  await host.tell("Page.reload", {});
  for (const end = Date.now() + 10_000; Date.now() < end; await new Promise((r) => setTimeout(r, 50))) {
    if (await host.ask(() => !window.isOldPage && document.readyState === "complete" && Boolean(window.ludic?.canDrive())).catch(() => false)) return;
  }
  assert.fail("the game did not start again");
}

/** A press of the real mouse on the button with this text. The browser counts it as made by a person, unlike click(). */
async function press(host, text, whileHeld = () => {}) {
  const at = await host.ask((wanted) => {
    const found = [...document.querySelectorAll("button")].filter((b) => b.textContent === wanted).at(-1);
    const r = found?.getBoundingClientRect();
    return r ? { x: r.x + r.width / 2, y: r.y + r.height / 2 } : null;
  }, [text]);
  assert.ok(at, `there is no button "${text}": ${await host.ask(() => [...document.querySelectorAll("button")].map((b) => b.textContent).join(" | "))}`);
  const mouse = (type) => host.tell("Input.dispatchMouseEvent", { type, ...at, button: "left", clickCount: 1 });
  await mouse("mousePressed");
  await whileHeld();
  await mouse("mouseReleased");
}

const dialog = (host) => host.ask(() => document.querySelector("[role=dialog]")?.textContent ?? "");

test("a tester stays unnamed, learns their code, and the game records why they came back and what they remember", { skip }, async (t) => {
  const dir = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), "ludic-tester-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5 }));
  scaffoldToy(dir, { template: "web-canvas", name: "Tester" });
  const host = await openPlay(dir, {});
  t.after(() => host.close());

  await openAs(host, 0);
  await press(host, "Who is playing?");
  const note = await dialog(host);
  const [code] = note.match(/P-[0-9A-Z]{6}/);
  assert.match(note, /It does not ask for your name/);
  assert.match(note, /To have it deleted, give them your code/);
  assert.equal(await host.ask(() => document.querySelectorAll("[role=dialog] input").length), 0);
  // A script's click is no answer.
  await host.ask(() => [...document.querySelectorAll("[role=dialog] button")][0].click());
  assert.equal(await host.ask(() => ludic.exportBundle().source), "unverified");
  await press(host, "I am a person, and that is fine");
  const first = await host.ask(() => ludic.exportBundle());
  assert.equal(first.source, "human");
  assert.equal(first.sessions[0].tester, code);
  assert.deepEqual(first.sessions[0].events.filter((e) => e.type === "visit").map(({ visit, days_since_last, prompted }) => [visit, days_since_last, prompted]), [[1, null, null]]);

  await openAs(host, 2);
  await press(host, "Who is playing?");
  assert.match(await dialog(host), new RegExp(`played here before, by ${code}`));
  await press(host, "That was me");
  await press(host, "I wanted to");
  await host.ask(() => { ludic.finishPlaytest({ download: false }); });
  assert.match(await dialog(host), /^After playingWhat do you remember most from the game\?NextSkip$/);
  await host.ask(() => { document.querySelector("[role=dialog] textarea").value = "The moment over the gap"; });
  await press(host, "Next");
  await press(host, "Next");
  await press(host, "Yes");
  const second = await host.ask(() => ludic.exportBundle());
  const [session] = second.sessions;
  const visit = session.events.find((e) => e.type === "visit");
  assert.deepEqual([session.tester, visit.visit, visit.days_since_last, visit.prompted], [code, 2, 2, "own"]);
  const survey = session.events.find((e) => e.type === "exit_survey");
  assert.deepEqual([survey.stood_out, survey.wouldReplay], ["The moment over the gap", true]);
  assert.equal(analyzePlaytestBundle(second).human_eligible, true);
  if (process.env.KEEP_BUNDLES) fs.writeFileSync(process.env.KEEP_BUNDLES, JSON.stringify([first, second]));

  await openAs(host, 1);
  await press(host, "Who is playing?");
  await press(host, "I am someone else");
  const other = (await dialog(host)).match(/P-[0-9A-Z]{6}/)[0];
  assert.notEqual(other, code);
});

test("a tester who does not want to be recorded leaves nothing in the game, in Studio or on disk", { skip }, async (t) => {
  const dir = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), "ludic-tester-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5 }));
  scaffoldToy(dir, { template: "web-canvas", name: "Tester" });
  const file = path.join(dir, "game.js");
  // As on a computer that is not the maker's.
  fs.writeFileSync(file, fs.readFileSync(file, "utf8").replace("createLudicRuntime({", "createLudicRuntime({ askFirst: !navigator.webdriver,"));
  const host = await openPlay(dir, {});
  t.after(() => host.close());
  const own = new Set(fs.existsSync(path.join(dir, "ludic", "moments")) ? fs.readdirSync(path.join(dir, "ludic", "moments")) : []);

  await openAs(host, 0);
  assert.match(await dialog(host), /It does not ask for your name/); // without pressing anything
  const frame = () => host.ask(() => ludic.state().frame);
  const before = await frame();
  await new Promise((r) => setTimeout(r, 400));
  assert.equal(await frame(), before, "the game waits for the answer");
  assert.equal(await host.ask(() => ludic.getConnection().state), "connecting");
  for (const key of ["Space", "Enter"]) {
    await host.tell("Input.dispatchKeyEvent", { type: "keyDown", code: key, key: key === "Space" ? " " : key, text: key === "Space" ? " " : "\r" });
    await host.tell("Input.dispatchKeyEvent", { type: "keyUp", code: key, key: key === "Space" ? " " : key });
  }
  assert.match(await dialog(host), /It does not ask for your name/, "the jump key is no answer");
  await press(host, "Do not record my play");
  assert.match(await host.ask(() => document.body.innerText), /not recorded/);
  await host.ask(() => { ludic.track("attempt_fail", { cause: "pit" }); ludic.finishPlaytest({ download: false }); });
  await new Promise((r) => setTimeout(r, 400));
  assert.equal(await dialog(host), "", "no questions after a refusal");
  assert.deepEqual(await host.ask(() => [ludic.getEvents().length, ludic.exportBundle()]), [0, null]);
  assert.deepEqual(fs.existsSync(path.join(dir, "ludic", "moments")) ? fs.readdirSync(path.join(dir, "ludic", "moments")).filter((f) => !own.has(f) && f !== ".gitignore") : [], []);
});

test("a click is not lost when the panel changes while the button is held", { skip }, async (t) => {
  const dir = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), "ludic-tester-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5 }));
  scaffoldToy(dir, { template: "web-canvas", name: "Tester" });
  const host = await openPlay(dir, {});
  t.after(() => host.close());
  await openAs(host, 0);
  // Another variant redraws the panel, as a lost connection does.
  await press(host, "Who is playing?", () => host.ask(() => { ludic.applyVariant("B"); }));
  assert.match(await dialog(host), /It does not ask for your name/);
});

test("after a program played, whoever sits at the game can still refuse", { skip }, async (t) => {
  const dir = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), "ludic-tester-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5 }));
  scaffoldToy(dir, { template: "web-canvas", name: "Driven" });
  const host = await openPlay(dir, {});
  t.after(() => host.close());
  // openPlay drives the game, so its session is a bot's.
  await host.play({ frames: 30 });
  await press(host, "Open");
  await press(host, "Do not record my play");
  assert.match(await host.ask(() => document.querySelector("#ludic-tuning-overlay").textContent), /Played by a program \(bot\)\. Nothing is recorded\./);
  assert.equal(await host.ask(() => ludic.getEvents().length), 0);
  assert.match(await host.ask(() => document.querySelector("#ludic-tuning-overlay [role=status]").textContent), /Nothing (more )?is recorded/);
});
