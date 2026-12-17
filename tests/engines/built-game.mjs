import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { findProgram, signAgain } from "../../src/build-desktop.mjs";
import { buildGame, copyBuild } from "../../src/build.mjs";
import { checkRelease } from "../../src/release-check.mjs";

const SECOND = { frames: 60, inputs: {} };

/** Builds a starter for players and for testers, plays both, and breaks it on purpose. `breakGame` returns a function that repairs it. */
export async function checkBuiltGame(dir, { breakGame, message, playArgs, driveArgs = (file, result) => [`-ludicDrive=${file}`, `-ludicResult=${result}`], ...options }) {
  const git = (...args) => execFileSync("git", ["-c", "user.name=Test", "-c", "user.email=test@example.com", ...args], { cwd: dir, stdio: "pipe" });
  const driveFile = path.join(dir, "ludic", "drive.json");
  const drive = JSON.parse(fs.readFileSync(driveFile, "utf8"));
  if (drive.steps[0].frames !== SECOND.frames) drive.steps.unshift(SECOND);
  fs.writeFileSync(driveFile, JSON.stringify(drive));
  if (!fs.existsSync(path.join(dir, ".git"))) git("init", "-q");
  git("add", "-A");
  git("commit", "-qm", "Ready to build");
  const say = (text) => console.log(`     ${text}`);

  const release = await buildGame(dir, { release: true, capture: true, device: "Test computer", say, ...options });
  const testers = await buildGame(dir, { say, ...options });
  const rulesOf = (build) => checkRelease(path.join(dir, build.folder, "game")).problems.map((p) => p.rule);
  const found = testers.passed ? rulesOf(testers) : ["it was not built"];

  // The same drive file twice, as fast as the computer can.
  const copy = path.join(dir, testers.folder, "again");
  const runs = [];
  if (testers.passed) {
    copyBuild(path.join(dir, testers.folder, "game"), copy);
    signAgain(copy);
    for (const n of [1, 2]) {
      const result = path.join(dir, testers.folder, `again ${n}.json`);
      spawnSync(findProgram(copy).program, [...playArgs, ...driveArgs(driveFile, result)], { timeout: 5 * 60_000, stdio: "ignore" });
      runs.push(fs.existsSync(result) ? JSON.parse(fs.readFileSync(result, "utf8")) : null);
    }
  }
  const [one, two] = runs;
  const said = (run) => JSON.stringify([run?.steps, run?.final_state]);

  const repair = breakGame();
  const broken = await buildGame(dir, { say, ...options }).finally(repair);
  const speed = release.test_run?.performance;
  return {
    "build: a release is made, played, measured and clean": [
      ...release.problems,
      release.release_check !== "passed" && `release-check says ${release.release_check}`,
      !(speed?.p95_ms > 0 && speed.seconds >= 1) && `measured ${JSON.stringify(speed)}`,
      !release.capture && "no capture was saved",
    ].filter(Boolean),
    "build: the build for testers works, and release-check refuses it": [
      ...testers.problems,
      ...["release", "variants", "controls"].filter((rule) => !found.includes(rule)).map((rule) => `nothing is said about ${rule}`),
    ],
    "drive: the same file twice ends in the same state": [
      !(one?.passed && two?.passed) && `the runs say ${JSON.stringify(runs.map((r) => r?.errors ?? r))}`,
      said(one) !== said(two) && `${said(one)}, then ${said(two)}`,
    ].filter(Boolean),
    "drive: 60 steps are one second of the game": one?.steps[0].frames === 60 && Math.abs(one.steps[0].state.time_ms - 1000) < 1 ? [] : [`got ${JSON.stringify(one?.steps[0])}`],
    "build: a fault in the game fails the build and is named": [
      broken.passed && "the broken game passed",
      !broken.problems.some((p) => p.includes(message)) && `it says ${broken.problems.join("; ") || "nothing"}`,
    ].filter(Boolean),
  };
}

/** Changes one file of the game, and returns a function that puts it back. */
export function changeFile(file, from, to) {
  const before = fs.readFileSync(file, "utf8");
  const after = before.replace(from, to);
  if (after === before) throw new Error(`${path.basename(file)} has no ${from}`);
  fs.writeFileSync(file, after);
  return () => fs.writeFileSync(file, before);
}
