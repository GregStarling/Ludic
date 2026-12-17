/** Finds questions in ART.md, AUDIO.md and UI.md that nobody has answered. */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const STARTER = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "starter", "project");
const DIRECTION_FILES = ["ART.md", "AUDIO.md", "UI.md"];

/** Only the words, so that new line breaks, numbers before a heading or other Markdown marks change nothing. */
const wordsOf = (text) => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

/** Each heading with the text under it, up to the next heading of the same or a higher level. */
function readSections(markdown) {
  const sections = [];
  for (const line of markdown.replace(/<!--[^]*?(-->|$)/g, "").split(/\r?\n/)) {
    const [, marks, title] = /^(#{1,6})\s+(.*)$/.exec(line) || [];
    if (marks) sections.push({ level: marks.length, title: title.replace(/^\d+[.)]?\s+|\s#+\s*$/g, "").trim(), text: "", isOpen: true });
    for (const section of sections) {
      if (marks && section !== sections.at(-1) && section.level >= marks.length) section.isOpen = false;
      if (!marks && section.isOpen) section.text += `${line}\n`;
    }
  }
  return sections;
}

const isAnswer = (text, question) => !/^(todo|tbd)?$/.test(wordsOf(text).replace(wordsOf(question), "").trim());

/** One line for each file that still has open questions. */
export function openQuestions(ludicDir) {
  return DIRECTION_FILES.flatMap((name) => {
    const file = path.join(ludicDir, name);
    if (!fs.existsSync(file)) return [`${name}: missing. Run "ludic init" to add it; that changes no other file`];
    const sections = readSections(fs.readFileSync(file, "utf8"));
    const open = readSections(fs.readFileSync(path.join(STARTER, name), "utf8"))
      .filter((asked) => asked.level === 2)
      .filter((asked) => !sections.some((s) => wordsOf(s.title) === wordsOf(asked.title) && isAnswer(s.text, asked.text)))
      .map((asked) => `"${asked.title}"`);
    if (!open.length) return [];
    return [`${name}: ${open.length} ${open.length === 1 ? "question" : "questions"} without an answer. Write one under each of these headings, or add the heading if it is gone: ${open.join(", ")}`];
  });
}
