import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { addRule, changeRule, checkRules, confirmRule, judgeRun, linkCheck, listRules, loadRules, parseCheck, removeRule, rulesStatusLine } from "../src/rules.mjs";
import { runRulesCommand } from "../src/rules-cli.mjs";
import { handleMcpRequest } from "../src/mcp.mjs";
import { initProject } from "../src/state.mjs";

// The MCP tools run in this process, so it gets a temp home too: no test reads or writes the real ~/.ludic.
const FILE_HOME = fs.mkdtempSync(path.join(os.tmpdir(), "ludic-rules-home-"));
Object.assign(process.env, { HOME: FILE_HOME, USERPROFILE: FILE_HOME, LUDIC_TASTE: path.join(FILE_HOME, "taste.json"), LUDIC_GAPS: path.join(FILE_HOME, "gaps.json") });
test.after(() => fs.rmSync(FILE_HOME, { recursive: true, force: true }));

const CLI = path.resolve("bin/ludic.mjs");
const person = { name: "Creator", at: new Date().toISOString(), via: "terminal" };

const RULES_CODE = `export function hit(speed, other) { return Math.min(speed, other); }
export function edgeLoss(seconds) { return 5 * seconds; }
`;
const TESTS = `import test from "node:test";
import assert from "node:assert/strict";
import { hit, edgeLoss } from "../rules.mjs";
test("120 into 80 ends at 80", () => assert.equal(hit(120, 80), 80));
test("a square pole hit stops you dead", () => assert.equal(hit(120, 0), 0));
test("the edge drags more the longer you are on it", () => assert.ok(edgeLoss(2) > edgeLoss(0.2)));
test("a glance keeps most of your speed", () => assert.equal(hit(120, 80), 114));
test.skip("traffic never teleports", () => {});
`;

/** A small game with a rules module and its tests, in a temp folder. Nothing touches the real ~/.ludic. */
function makeGame({ init = false } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "ludic-rules-"));
  const dir = path.join(root, "game");
  const home = path.join(root, "home");
  fs.mkdirSync(path.join(dir, "tests"), { recursive: true });
  fs.mkdirSync(home);
  fs.writeFileSync(path.join(dir, "rules.mjs"), RULES_CODE);
  fs.writeFileSync(path.join(dir, "tests", "collision.test.mjs"), TESTS);
  if (init) initProject(dir, { name: "Night Racer", genre: "racing" });
  const env = { ...process.env, HOME: home, USERPROFILE: home, LUDIC_TASTE: path.join(home, "taste.json"), LUDIC_GAPS: path.join(home, "gaps.json") };
  delete env.NODE_TEST_CONTEXT;
  return { root, dir, env, cleanup: () => fs.rmSync(root, { recursive: true, force: true }) };
}

const ludic = (game, args) => spawnSync(process.execPath, [CLI, ...args, "--dir", game.dir], { encoding: "utf8", env: game.env, stdio: ["ignore", "pipe", "pipe"] });
const FILE = "tests/collision.test.mjs";

test("an agent can only write rules down; they count after the creator confirms the words", () => {
  const game = makeGame();
  try {
    const waiting = addRule(game.dir, { words: "you hit a light pole square, you get stopped in your tracks" });
    assert.equal(waiting.status, "waiting");
    assert.equal(waiting.recorded_by, "agent");
    assert.equal(waiting.confirmed, null);
    assert.throws(() => confirmRule(game.dir, waiting.id, null), /Only a person/);
    assert.throws(() => confirmRule(game.dir, waiting.id, { name: "agent", at: new Date().toISOString(), via: "mcp" }), /Only a person/);
    const confirmed = confirmRule(game.dir, waiting.id, person);
    assert.equal(confirmed.status, "confirmed");
    assert.equal(confirmed.confirmed.name, "Creator");
    assert.match(confirmed.confirmed.words_sha256, /^[0-9a-f]{64}$/);
    assert.throws(() => confirmRule(game.dir, waiting.id, person), /confirmed already/);

    const direct = addRule(game.dir, { words: "  the edge slows you down like rumble strips  " }, person);
    assert.equal(direct.status, "confirmed");
    assert.equal(direct.recorded_by, "person");
    assert.equal(direct.words, "the edge slows you down like rumble strips", "only the ends are trimmed");
    assert.equal(direct.id, "RULE-002");
    assert.throws(() => addRule(game.dir, { words: direct.words }), /already has these words/);
    assert.throws(() => addRule(game.dir, { words: "   " }), /creator's words/);
    assert.throws(() => addRule(game.dir, { words: "x".repeat(1001) }), /under 1000/);
    assert.equal(loadRules(game.dir).rules.length, 2);
  } finally {
    game.cleanup();
  }
});

test("a check is a test file inside the game, optionally one test in it", () => {
  const game = makeGame();
  try {
    assert.deepEqual(parseCheck(game.dir, `${FILE}#120 into 80 ends at 80`), { file: FILE, test: "120 into 80 ends at 80" });
    assert.deepEqual(parseCheck(game.dir, FILE), { file: FILE, test: null });
    assert.deepEqual(parseCheck(game.dir, `./${FILE}#a # in a name`), { file: FILE, test: "a # in a name" });
    assert.throws(() => parseCheck(game.dir, "tests/none.test.mjs"), /no test file/);
    fs.writeFileSync(path.join(game.root, "outside.test.mjs"), "");
    assert.throws(() => parseCheck(game.dir, "../outside.test.mjs"), /outside the game folder/);
    assert.throws(() => parseCheck(game.dir, ""), /Name the check/);
  } finally {
    game.cleanup();
  }
});

test("rules-check reports each rule, and a renamed, skipped or failing test never passes", async () => {
  const game = makeGame();
  try {
    // These run node --test from inside this node --test run, which must still run the game's tests.
    const add = (words, check, who = person) => addRule(game.dir, { words, check }, who).id;
    const ids = {
      passes: add("120 into 80 ends at 80", `${FILE}#120 into 80 ends at 80`),
      fails: add("a glance keeps most of your speed", `${FILE}#a glance keeps most of your speed`),
      renamed: add("a square hit on a pole stops you", `${FILE}#square pole`),
      skipped: add("traffic never teleports", `${FILE}#traffic never teleports`),
      file: add("every collision rule holds", FILE),
      unchecked: add("wheel shots on the intro"),
      waitingFail: add("a glance keeps 95 percent", `${FILE}#a glance keeps most of your speed`, null),
    };
    const run = await checkRules(game.dir);
    const by = Object.fromEntries(run.results.map((r) => [r.id, r]));
    assert.equal(by[ids.passes].status, "passed");
    assert.equal(by[ids.fails].status, "failed");
    assert.match(by[ids.fails].message, /a glance keeps most of your speed/);
    assert.equal(by[ids.renamed].status, "missing");
    assert.match(by[ids.renamed].message, /No test named "square pole"/);
    assert.equal(by[ids.skipped].status, "skipped");
    assert.equal(by[ids.file].status, "failed", "a whole-file check fails when any test in it fails");
    assert.equal(by[ids.unchecked].status, "unchecked");
    assert.equal(by[ids.waitingFail].status, "failed");
    assert.equal(by[ids.waitingFail].standing, "waiting");
    assert.equal(run.ok, false);
    assert.equal(run.failing, 4, "the failing, renamed, skipped and whole-file checks of confirmed rules");
    assert.equal(run.unchecked, 1);
    assert.equal(run.waiting, 1, "a waiting rule is reported but does not count");

    const only = await checkRules(game.dir, { ids: [ids.passes] });
    assert.equal(only.results.length, 1);
    assert.equal(only.ok, true);

    const listed = Object.fromEntries(listRules(game.dir).map((r) => [r.id, r]));
    assert.equal(listed[ids.fails].last_check.status, "failed", "the last result is saved for status");
    assert.equal(listed[ids.passes].last_check.status, "passed");
    assert.match(rulesStatusLine(game.dir), /6 confirmed, 4 failing at the last check, 1 without a check, 1 waiting for the creator/);
  } finally {
    game.cleanup();
  }
});

test("a test file that does not load, a deleted file and a slow check all fail", async () => {
  const game = makeGame();
  try {
    fs.writeFileSync(path.join(game.dir, "tests", "broken.test.mjs"), 'import "./nothing-here.mjs";\n');
    fs.writeFileSync(path.join(game.dir, "tests", "slow.test.mjs"), 'import test from "node:test";\ntest("slow", () => new Promise((r) => setTimeout(r, 60000)));\n');
    const broken = addRule(game.dir, { words: "broken file", check: "tests/broken.test.mjs" }, person).id;
    const slow = addRule(game.dir, { words: "slow", check: "tests/slow.test.mjs#slow" }, person).id;
    const gone = addRule(game.dir, { words: "gone", check: FILE }, person).id;
    fs.rmSync(path.join(game.dir, FILE));
    const run = await checkRules(game.dir, { timeoutMs: 10000 });
    const by = Object.fromEntries(run.results.map((r) => [r.id, r]));
    assert.equal(by[broken].status, "failed");
    assert.match(by[broken].message, /did not run/);
    assert.equal(by[slow].status, "timed out");
    assert.equal(by[gone].status, "missing");
    assert.equal(run.ok, false);
  } finally {
    game.cleanup();
  }
});

test("judging a run needs a matching test, not just a clean exit", () => {
  const check = { file: FILE, test: "120 into 80 ends at 80" };
  const line = (e) => JSON.stringify({ ludic_rule_event: true, nesting: 0, file: `/g/${FILE}`, skip: false, todo: false, suite: false, ...e });
  assert.equal(judgeRun(check, { out: "" }).status, "missing", "nothing ran");
  assert.equal(judgeRun(check, { out: line({ passed: true, name: FILE }) }).status, "missing", "only the file itself passed");
  assert.equal(judgeRun(check, { out: line({ passed: true, name: check.test }) }).status, "passed");
  assert.equal(judgeRun(check, { out: [line({ passed: true, name: "x", nesting: 1 }), line({ passed: true, name: "group", suite: true })].join("\n") }).status, "passed", "a nested test matched by its full name");
  assert.equal(judgeRun(check, { out: line({ passed: true, name: check.test, todo: true }) }).status, "skipped");
  assert.equal(judgeRun(check, { out: "", timedOut: true }).status, "timed out");
  assert.equal(judgeRun(check, { out: line({ passed: true, name: check.test }), code: 1 }).status, "failed", "an error exit is never a pass");
  assert.equal(judgeRun(check, { out: [line({ started: true, name: check.test }), line({ passed: true, name: check.test })].join("\n"), code: 0 }).status, "passed");
});

test("a file that breaks or stops after a passing test does not pass", async () => {
  const game = makeGame();
  try {
    const write = (name, body) => fs.writeFileSync(path.join(game.dir, "tests", name), `import test from "node:test";\nimport assert from "node:assert/strict";\n${body}`);
    write("throws.test.mjs", 'test("kept", () => {});\nawait new Promise((r) => setTimeout(r, 20));\nthrow new Error("broke after the test");\n');
    write("exit-code.test.mjs", 'test("kept", () => {});\nprocess.exitCode = 1;\n');
    write("exits.test.mjs", 'test("kept", () => {});\nsetTimeout(() => process.exit(0), 0);\ntest("the real rule", async () => { await new Promise((r) => setTimeout(r, 200)); assert.fail("never kept"); });\n');
    const ids = Object.fromEntries(["throws", "exit-code", "exits"].map((name) => [name, addRule(game.dir, { words: `rule in ${name}`, check: `tests/${name}.test.mjs` }, person).id]));
    const run = await checkRules(game.dir, { timeoutMs: 30000 });
    const by = Object.fromEntries(run.results.map((r) => [r.id, r]));
    assert.equal(by[ids.throws].status, "failed", by[ids.throws].message);
    assert.match(by[ids.throws].message, /failed after its tests/);
    assert.equal(by[ids["exit-code"]].status, "failed", by[ids["exit-code"]].message);
    assert.equal(by[ids.exits].status, "failed", by[ids.exits].message);
    assert.match(by[ids.exits].message, /the real rule started but never finished/);
    assert.equal(run.ok, false);
  } finally {
    game.cleanup();
  }
});

test("words change only by the creator, and nothing leaves the history", () => {
  const game = makeGame();
  try {
    const rule = addRule(game.dir, { words: "120 into 80 ends at 80", check: `${FILE}#120 into 80 ends at 80` }, person);
    assert.throws(() => changeRule(game.dir, rule.id, "120 into 80 ends at 100", null), /Only a person/);
    const changed = changeRule(game.dir, rule.id, "120 into 80 ends near 100", person);
    assert.equal(changed.words, "120 into 80 ends near 100");
    assert.deepEqual(changed.history.at(-1), { at: changed.history.at(-1).at, change: "words", from: "120 into 80 ends at 80", to: "120 into 80 ends near 100", by: "Creator" });

    const relinked = linkCheck(game.dir, rule.id, FILE);
    assert.deepEqual(relinked.check, { file: FILE, test: null });
    assert.equal(relinked.history.at(-1).from, `${FILE}#120 into 80 ends at 80`);

    assert.throws(() => removeRule(game.dir, rule.id, null), /Only the creator/);
    const { dropped } = removeRule(game.dir, rule.id, person);
    assert.equal(dropped, false);
    assert.equal(listRules(game.dir).length, 0);
    const kept = listRules(game.dir, { all: true });
    assert.equal(kept[0].standing, "retired");
    assert.equal(kept[0].words, "120 into 80 ends near 100", "a removed rule keeps its words");

    const waiting = addRule(game.dir, { words: "an agent's note" });
    assert.equal(removeRule(game.dir, waiting.id).dropped, true, "a rule still waiting is dropped without asking");
    assert.equal(loadRules(game.dir).rules.some((r) => r.id === waiting.id), false);
  } finally {
    game.cleanup();
  }
});

test("words edited outside Ludic after the creator confirmed them make the check fail", async () => {
  const game = makeGame();
  try {
    const rule = addRule(game.dir, { words: "a square pole hit stops you dead", check: `${FILE}#a square pole hit stops you dead` }, person);
    const file = path.join(game.dir, "ludic", "RULES.json");
    const data = JSON.parse(fs.readFileSync(file, "utf8"));
    data.rules[0].words = "a square pole hit slows you a bit";
    fs.writeFileSync(file, JSON.stringify(data));
    const run = await checkRules(game.dir);
    assert.equal(run.results[0].status, "passed");
    assert.equal(run.results[0].standing, "changed");
    assert.equal(run.ok, false);
    assert.equal(listRules(game.dir)[0].standing, "changed");
    assert.equal(confirmRule(game.dir, rule.id, person).status, "confirmed", "the creator can confirm the new words");
  } finally {
    game.cleanup();
  }
});

test("the rules file matches its schema", () => {
  const game = makeGame();
  try {
    addRule(game.dir, { words: "one", check: FILE }, person);
    addRule(game.dir, { words: "two" });
    const schema = JSON.parse(fs.readFileSync("starter/schema/rules.schema.json", "utf8"));
    const data = loadRules(game.dir);
    for (const key of schema.required) assert.ok(key in data, key);
    const item = schema.properties.rules.items;
    for (const rule of data.rules) {
      for (const key of item.required) assert.ok(key in rule, key);
      assert.match(rule.id, new RegExp(item.properties.id.pattern));
      assert.ok(item.properties.status.enum.includes(rule.status));
      assert.ok(item.properties.recorded_by.enum.includes(rule.recorded_by));
      for (const h of rule.history) assert.ok(item.properties.history.items.properties.change.enum.includes(h.change));
    }
  } finally {
    game.cleanup();
  }
});

test("CLI: an agent's rule-add waits, confirming needs the creator's terminal, and rules-check sets the exit code", () => {
  const game = makeGame();
  try {
    const added = ludic(game, ["rule-add", "--words", "you hit a car going 80 while you're going 120, you slow to 80 with some slight wiggle", "--check", `${FILE}#120 into 80 ends at 80`]);
    assert.equal(added.status, 0, added.stderr);
    assert.match(added.stdout, /ludic rule-confirm RULE-001/);
    assert.match(added.stdout, /does not count/);

    const refused = ludic(game, ["rule-confirm", "RULE-001"]);
    assert.equal(refused.status, 1);
    assert.match(refused.stderr, /Only the creator can do this/);
    assert.equal(loadRules(game.dir).rules[0].status, "waiting");

    const listWaiting = ludic(game, ["rule-confirm"]);
    assert.match(listWaiting.stdout, /RULE-001 · waiting/);

    const unknown = ludic(game, ["rule-add", "--word", "typo"]);
    assert.equal(unknown.status, 1);
    assert.match(unknown.stderr, /Did you mean --words/);

    assert.equal(ludic(game, ["rules-check"]).status, 0, "a waiting rule never fails the run");
    confirmRule(game.dir, "RULE-001", person);
    const passing = ludic(game, ["rules-check"]);
    assert.equal(passing.status, 0, passing.stdout + passing.stderr);
    assert.match(passing.stdout, /PASSED +RULE-001/);

    const linked = ludic(game, ["rule-link", "RULE-001", "--check", `${FILE}#a glance keeps most of your speed`]);
    assert.equal(linked.status, 0, linked.stderr);
    const failing = ludic(game, ["rules-check", "--json"]);
    assert.equal(failing.status, 1);
    const run = JSON.parse(failing.stdout);
    assert.equal(run.ok, false);
    assert.equal(run.results[0].status, "failed");

    const listed = ludic(game, ["rules"]);
    assert.match(listed.stdout, /confirmed by Creator · failed/);
    assert.match(listed.stdout, /"you hit a car going 80/);
  } finally {
    game.cleanup();
  }
});

test("CLI: the creator at a terminal confirms as they add, change and remove", async () => {
  const game = makeGame();
  try {
    const asked = [];
    const ask = async (question) => {
      asked.push(question);
      return person;
    };
    const run = (cmd, positional, flags, hasTerminal = true) => runRulesCommand(cmd, { positional: [cmd, ...positional], flags, dir: game.dir, ask, hasTerminal });
    const out = await run("rule-add", [], { words: "a square pole hit stops you dead", check: `${FILE}#a square pole hit stops you dead` });
    assert.match(out, /RULE-001 · confirmed by Creator/);
    assert.match(asked[0], /"a square pole hit stops you dead"/);
    assert.match(asked[0], /Are these your own words\?/);
    await run("rule-change", ["RULE-001"], { words: "a square pole hit stops you, and you can steer off" });
    assert.match(asked[1], /instead of "a square pole hit stops you dead"/);
    await assert.rejects(run("rule-remove", ["RULE-001"], {}, false), /Only the creator/);
    assert.match(await run("rule-remove", ["RULE-001"], {}), /removed/);
    assert.match(asked[2], /will no longer be checked/);
  } finally {
    game.cleanup();
  }
});

test("ludic check runs the creator's rules only when the project has them", () => {
  const game = makeGame({ init: true });
  try {
    const before = ludic(game, ["check"]);
    assert.equal(before.status, 0, before.stdout);
    assert.equal("creator_rules" in JSON.parse(before.stdout), false, "a project without RULES.json is checked as before");

    addRule(game.dir, { words: "120 into 80 ends at 80", check: `${FILE}#120 into 80 ends at 80` }, person);
    const passing = ludic(game, ["check"]);
    assert.equal(passing.status, 0, passing.stdout);
    assert.equal(JSON.parse(passing.stdout).creator_rules.ok, true);

    addRule(game.dir, { words: "a glance keeps most of your speed", check: `${FILE}#a glance keeps most of your speed` }, person);
    const failing = ludic(game, ["check"]);
    assert.equal(failing.status, 1);
    const result = JSON.parse(failing.stdout);
    assert.equal(result.clean, true, "the records themselves are fine");
    assert.equal(result.creator_rules.ok, false);

    const status = ludic(game, ["status"]);
    assert.match(status.stdout, /Creator's rules: 2 confirmed, 1 failing at the last check/);
    assert.deepEqual(JSON.parse(ludic(game, ["status", "--json"]).stdout).creator_rules.failing_at_last_check, ["RULE-002"]);
  } finally {
    game.cleanup();
  }
});

test("MCP: agents list rules, record the creator's words as waiting, link checks and run them", async () => {
  const game = makeGame({ init: true });
  try {
    const call = async (name, args) => {
      const res = await handleMcpRequest({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: { dir: game.dir, ...args } } });
      assert.ok(!res.error, JSON.stringify(res.error));
      return res.result.structuredContent ?? JSON.parse(res.result.content[0].text);
    };
    const tools = (await handleMcpRequest({ jsonrpc: "2.0", id: 1, method: "tools/list" })).result.tools.map((t) => t.name);
    for (const name of ["ludic_rules", "ludic_rule_add", "ludic_rule_link", "ludic_rules_check"]) assert.ok(tools.includes(name), name);
    assert.equal(tools.some((t) => /rule.*confirm|confirm.*rule/.test(t)), false, "no tool confirms for the creator");

    const added = await call("ludic_rule_add", { words: "the edge drags like rumble strips, worse the longer you're on it" });
    assert.equal(added.rule.status, "waiting");
    assert.match(added.next, /ludic rule-confirm RULE-001/);
    const linked = await call("ludic_rule_link", { id: "RULE-001", check: `${FILE}#the edge drags more the longer you are on it` });
    assert.equal(linked.rule.check.test, "the edge drags more the longer you are on it");
    assert.equal((await call("ludic_rules", {})).rules[0].standing, "waiting");

    confirmRule(game.dir, "RULE-001", person);
    const run = await call("ludic_rules_check", {});
    assert.equal(run.ok, true);
    assert.equal(run.results[0].status, "passed");
    const status = await call("ludic_status", {});
    assert.equal(status.creator_rules.rules, 1);
    assert.deepEqual(status.creator_rules.failing_at_last_check, []);
  } finally {
    game.cleanup();
  }
});

test("a result belongs to the check that produced it, and a skip in a whole-file check is no pass", async () => {
  const game = makeGame();
  try {
    fs.writeFileSync(path.join(game.dir, "tests", "edge.test.mjs"), 'import test from "node:test";\ntest("drag grows", () => {});\ntest.skip("drag at 2 s", () => {});\n');
    const id = addRule(game.dir, { words: "120 into 80 ends at 80", check: `${FILE}#120 into 80 ends at 80` }, person).id;
    await checkRules(game.dir);
    assert.equal(listRules(game.dir)[0].last_check.status, "passed");
    linkCheck(game.dir, id, `${FILE}#a glance keeps most of your speed`);
    assert.equal(listRules(game.dir)[0].last_check, null, "the new check has not run, so the old pass is not shown");
    assert.match(rulesStatusLine(game.dir), /1 not checked yet/);

    linkCheck(game.dir, id, "tests/edge.test.mjs");
    const run = await checkRules(game.dir);
    assert.equal(run.results[0].status, "skipped");
    assert.match(run.results[0].message, /drag at 2 s/);
    assert.equal(run.ok, false);

    const folder = path.join(game.dir, "ludic", "rules-check");
    assert.ok(fs.existsSync(path.join(folder, "last.json")));
    assert.match(fs.readFileSync(path.join(folder, ".gitignore"), "utf8"), /^\*$/m, "Git leaves the last results out");
  } finally {
    game.cleanup();
  }
});
