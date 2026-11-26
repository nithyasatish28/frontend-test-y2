// Questions have no titles any more. The question itself is the question — on the card a student
// reads, in the editor's list, in the marking dialog and in the regrade export. This holds that:
// the field is gone from the editor, nothing requires one, and a spreadsheet written against the
// old template (where the first words lived in a "title" column) still imports without losing them.
import { is } from "./helpers.mjs";
import { readFileSync } from "node:fs";

const { promptLine } = await import("../js/lib/util.js");
const { problems } = await import("../js/admin/set-editor.js");
const { COLUMNS, rowsToSet, setToRows } = await import("../js/admin/csv-questions.js");
const editor = readFileSync(new URL("../js/admin/set-editor.js", import.meta.url), "utf8");
const starters = (await import("../js/data/starter-sets.js")).STARTER_SETS;

// ── the editor ──
is("no title box in the question form", /data-q="title"/.test(editor), false);
is("a new question is made without one", /type, title: ""/.test(editor), false);
is("the question box is what gets focus when a question is added", /\[data-q='prompt'\]"\)\?\.focus/.test(editor), true);

// ── what counts as unfinished ──
const mcq = { type: "mcq", prompt: "What does this print?", options: ["a", "b"], answer: 0 };
is("a finished question has no complaints", problems(mcq), []);
is("an empty question is flagged", problems({ ...mcq, prompt: "" }), ["has nothing written for students to read"]);
is("...and nothing asks for a title", JSON.stringify(problems({ ...mcq, prompt: "" })).includes("title"), false);
is("a written answer still wants marking notes",
  problems({ type: "subjective", prompt: "Why?", expected: "" }), ["has no marking notes (only you see them)"]);

// ── naming a question by its own first line ──
is("markdown comes off", promptLine("What is `price` after **this** line?"), "What is price after this line?");
is("a code block is not the name", promptLine("```python\nprint(1)\n```\nWhat does it print?"), "What does it print?");
is("a long question is cut, not wrapped", promptLine("x".repeat(200)).length, 64);
is("nothing written reads as nothing", promptLine(""), "");

// ── the spreadsheet ──
is("the template has no title column", COLUMNS.includes("title"), false);
is("it still has the question column", COLUMNS.includes("question"), true);

const head = ["part", "type", "question", "option_a", "option_b", "answer"];
const fresh = rowsToSet([head, ["A", "mcq", "What does this print?", "1", "2", "A"]]);
is("a file written to the new template imports cleanly", fresh.problems, []);
is("...with the question in place", fresh.questions[0].prompt, "What does this print?");

// last term's file: the words were in "title", and the question column was empty or absent
const old = rowsToSet([["part", "type", "title", "option_a", "option_b", "answer"],
                       ["A", "mcq", "What does this print?", "1", "2", "A"]]);
is("an old file still imports", old.problems, []);
is("...and its title becomes the question", old.questions[0].prompt, "What does this print?");

const blank = rowsToSet([head, ["A", "mcq", "", "1", "2", "A"]]);
is("a row with no question is flagged", blank.problems.length, 1);
is("...in words that say what to fix", /question column/.test(blank.problems[0]), true);

// ── the starter sets are the model of what a question looks like ──
const allQs = starters.flatMap(s => s.questions);
is("no starter question carries a title", allQs.filter(q => "title" in q).length, 0);
is("every one of them has a question", allQs.filter(q => !String(q.prompt || "").trim()).length, 0);
is("exporting one carries no title column", Object.keys(setToRows(starters[0])[0]).includes("title"), false);
