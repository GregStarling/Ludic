/**
 * The commands for the creator's rules (src/rules.mjs, LUDIC-M23). `ask` puts a question to the person and
 * returns their confirmation, or throws when nobody is there.
 */
import { addRule, askAboutRule, changeRule, checkRules, confirmRule, describeRule, getRule, linkCheck, listRules, parseCheck, removeRule, ruleStanding } from "./rules.mjs";

export const RULES_COMMANDS = ["rule-add", "rule-confirm", "rule-link", "rule-change", "rule-remove", "rules", "rules-check"];

const json = (value) => JSON.stringify(value, null, 2);
const NOT_A_PERSON = "Only the creator can do this, in their own terminal, where they see what is saved in their name. An agent must ask them to run the same command, never answer for them. Nothing was changed.";
/** Asks the creator, or refuses with the rules' own wording when nobody is at a terminal. */
const askCreator = (ask, hasTerminal, question) => {
  if (!hasTerminal) throw new Error(NOT_A_PERSON);
  return ask(question);
};
const confirmLine = (id) => `Until then it does not count. Ask the creator now to run this in their own terminal, where they see what is saved in their name:\n  ludic rule-confirm ${id}`;

function describeRun(run) {
  if (!run.results.length) return 'No creator rules yet. Record one with: ludic rule-add --words "their exact words"';
  const lines = run.results.map((r) => {
    const note = r.standing === "waiting" ? " (waiting for the creator; does not count yet)" : r.standing === "changed" ? " (words changed since the creator confirmed them)" : "";
    return [`${r.status.toUpperCase().padEnd(9)} ${r.id}${note}: "${r.words}"`, `          check: ${r.check}`, ...(r.status !== "passed" ? [`          ${r.message}`] : [])].join("\n");
  });
  const counted = run.results.length - run.waiting;
  const verdict = !counted
    ? `No rule counts yet: ${run.waiting} ${run.waiting === 1 ? "waits" : "wait"} for the creator to confirm ${run.waiting === 1 ? "it is" : "they are"} in their words ("ludic rule-confirm").`
    : run.ok
    ? `All confirmed rules that have a check pass${run.unchecked ? `; ${run.unchecked} still need${run.unchecked === 1 ? "s" : ""} one` : ""}.`
    : `${run.failing} confirmed rule${run.failing === 1 ? "" : "s"} not kept${run.changed ? `, ${run.changed} with changed words` : ""}. Fix the game, not the test: a rule changes only when the creator changes it.`;
  return [...lines, "", verdict].join("\n");
}

export async function runRulesCommand(cmd, { positional, flags, dir, ask, hasTerminal }) {
  const id = positional[1];
  switch (cmd) {
    case "rule-add": {
      const input = { words: flags.words, check: flags.check };
      if (hasTerminal) {
        const check = input.check ? parseCheck(dir, input.check) : null;
        const rule = addRule(dir, input, await ask(askAboutRule(input.words, { check })));
        return flags.json ? json(rule) : `Saved:\n${describeRule({ ...rule, standing: ruleStanding(rule) }, null)}`;
      }
      const rule = addRule(dir, input);
      if (flags.json) return json({ rule, next: `ludic rule-confirm ${rule.id}` });
      return [`Written down: ${rule.id}`, `  "${rule.words}"`, `  check: ${rule.check ? `${rule.check.file}${rule.check.test ? `#${rule.check.test}` : ""}` : `none yet. Write a test, then: ludic rule-link ${rule.id} --check FILE#TEST`}`, "", confirmLine(rule.id)].join("\n");
    }
    case "rule-confirm": {
      if (!id) {
        const waiting = listRules(dir).filter((r) => r.standing !== "confirmed");
        if (!waiting.length) return "No rule waits for confirmation.";
        return [...waiting.map((r) => describeRule(r)), "", 'Confirm one with "ludic rule-confirm RULE-ID", or drop one still waiting with "ludic rule-remove RULE-ID".'].join("\n");
      }
      const rule = getRule(dir, id);
      const confirmation = await askCreator(ask, hasTerminal, askAboutRule(rule.words, { check: rule.check, id: rule.id }));
      const saved = confirmRule(dir, id, confirmation);
      return flags.json ? json(saved) : `Confirmed:\n${describeRule({ ...saved, standing: ruleStanding(saved) }, null)}`;
    }
    case "rule-link": {
      if (!id) throw new Error('Say which rule: "ludic rule-link RULE-ID --check FILE#TEST".');
      const rule = linkCheck(dir, id, flags.check);
      return flags.json ? json(rule) : `${rule.id} is now checked by ${rule.check.file}${rule.check.test ? `#${rule.check.test}` : ""}. Run "ludic rules-check ${rule.id}" to see it pass.`;
    }
    case "rule-change": {
      if (!id) throw new Error('Say which rule: "ludic rule-change RULE-ID --words TEXT".');
      const rule = getRule(dir, id);
      const confirmation = await askCreator(ask, hasTerminal, askAboutRule(flags.words, { check: rule.check, id: rule.id, old: rule.words }));
      const saved = changeRule(dir, id, flags.words, confirmation);
      return flags.json ? json(saved) : `Changed. The old words stay in the history.\n${describeRule({ ...saved, standing: ruleStanding(saved) }, null)}`;
    }
    case "rule-remove": {
      if (!id) throw new Error('Say which rule: "ludic rule-remove RULE-ID".');
      const rule = getRule(dir, id);
      const confirmation = rule.status === "confirmed" ? await askCreator(ask, hasTerminal, `${rule.id} will no longer be checked:\n  "${rule.words}"\nIts words stay in the history. Remove this rule?`) : null;
      const { rule: removed, dropped } = removeRule(dir, id, confirmation);
      return dropped ? `${removed.id} was dropped. It never counted.` : `${removed.id} is removed. Its words stay in the history.`;
    }
    case "rules": {
      const rules = listRules(dir, { all: Boolean(flags.all) });
      if (flags.json) return json({ rules });
      if (!rules.length) return 'No creator rules yet. When the creator says how the game must behave, record it in their words with: ludic rule-add --words "..."';
      return rules.map((r) => describeRule(r)).join("\n\n");
    }
    case "rules-check": {
      const timeoutMs = flags.timeout === undefined ? undefined : Number(flags.timeout) * 1000;
      if (timeoutMs !== undefined && !(timeoutMs > 0)) throw new Error("--timeout needs a number of seconds.");
      const run = await checkRules(dir, { ids: positional.slice(1), timeoutMs });
      if (!run.ok) process.exitCode = 1;
      return flags.json ? json(run) : describeRun(run);
    }
    default:
      throw new Error(`Unknown rules command ${cmd}.`);
  }
}
