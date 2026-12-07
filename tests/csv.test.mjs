import { is } from "./helpers.mjs";
const { setToRows, rowsToCSV, rowsToSet, COLUMNS } = await import("../js/admin/csv-questions.js");
const { STARTER_SETS } = await import("../js/data/starter-sets.js");
const { parseCSV } = await import("../js/admin/import-old.js");
const { blanksOf } = await import("../js/lib/grade.js");


// ── the downloadable template ──
const src = (await import("node:fs")).readFileSync(new URL("../js/admin/csv-questions.js", import.meta.url), "utf8");
const examples = src.slice(src.indexOf("const EXAMPLES"), src.indexOf("export const downloadTemplate"));
is("template includes a written row", /type: "subjective"/.test(examples), true);

// ── full round trip: a real set → CSV → back to a set ──
const set = STARTER_SETS[0];
const csv = rowsToCSV(setToRows(set));
const back = rowsToSet(parseCSV(csv));
const w0 = set.questions.filter(q => q.type === "subjective");
const w1 = back.questions.filter(q => q.type === "subjective");

is("no import problems", back.problems, []);
is("same number of questions", back.questions.length, set.questions.length);
is("written answers survive the trip", w1.length, w0.length);
// Code shown above a written answer is part of the question now rather than a field beside it,
// so a round trip through a spreadsheet brings it back inside the prompt. A spreadsheet keeps
// its code column — a grid cannot nest — and it is folded in on the way back.
is("prompt survives", w1[0].prompt.startsWith(w0[0].prompt), true);
is("marking notes survive", w1[0].expected, w0[0].expected);
is("the note under the question comes back inside it", w1[0].prompt.includes(w0[0].guidance), true);
is("the code block survives, inside the question", w1[0].prompt.includes(w0[0].code), true);
is("...and not as a second field beside it", w1[0].code, undefined);
is("points survive", w1[0].points, w0[0].points);
is("part name survives", back.sections.map(s => s.title).includes("Written answers"), true);

// ── the words people actually type in the type column ──
// one value per column, in COLUMNS order — solution = marking notes, preview = the note under the box
const row = Object.fromEntries(COLUMNS.map(c => [c, ""]));
Object.assign(row, { part: "Theory", type: "written", points: "4", language: "text",
  title: "Explain", question: "Why?", solution: "my notes", preview: "three sentences" });
const rows = [COLUMNS, COLUMNS.map(c => row[c])];
const typed = rowsToSet(rows);
is('"written" imports as subjective', typed.questions[0].type, "subjective");
is("...with the notes as marking notes", typed.questions[0].expected, "my notes");
is("...and the guidance, as part of the question", typed.questions[0].prompt.includes("three sentences"), true);
is("...and its points", typed.questions[0].points, 4);


// ── the template teaches the shape the editor actually has ──
// Blanks live in the question now, so the rows an instructor is shown must put them there. The
// code column is still read on the way in, for files written before that, but nothing teaches it.
const { EXAMPLES } = await import("../js/admin/csv-questions.js");
const tpl = rowsToSet(parseCSV(rowsToCSV(EXAMPLES)));
const tb = tpl.questions.filter(q => q.type === "blanks");
is("the template has blanks rows", tb.length >= 3, true);
is("none of them is flagged on the way in", tpl.problems.filter(p => /blank/i.test(p)), []);
is("they write their blanks in the question", tb.every(q => /__1__/.test(q.prompt)), true);
is("...and not in a column beside it", tb.every(q => q.code === undefined), true);
is("code blanks keep their code block", tb[0].prompt.includes("```js"), true);
is("one of them is plain English, with no code at all", tb.some(q => !q.prompt.includes("```")), true);
is("its blanks are found just the same", blanksOf(tb.find(q => !q.prompt.includes("```"))).length, 2);
is("every blank still has an accepted answer", tb.every(q => blanksOf(q).every(n =>
  (q.blanks.find(b => b.n === n)?.accept || []).some(a => a.trim()))), true);

// A blanks question with nothing but a sentence goes out to a spreadsheet as a sentence: no
// language, no code, nothing to fill in that it does not use.
const plain = { id: "qp", section: "s1", type: "blanks", prompt: "HTML is for __1__.", blanks: [{ n: 1, accept: ["structure"] }] };
const plainRow = setToRows({ sections: [{ id: "s1", title: "P" }], questions: [plain] })[0];
is("export invents no code column for it", plainRow.code, "");
is("...and no language either", plainRow.language, "");

// ── checks are one line in a spreadsheet too ──
const { readCheck } = await import("../js/admin/csv-questions.js");
is("nothing in the template is flagged on the way in", tpl.problems, []);
// A terminal question is the one kind with no checks to write: they are built in.
const tplCode = tpl.questions.filter(q => q.type === "code" && q.lang !== "terminal");
is("the template's checks all come back", tplCode.every(q => q.tests.length > 0), true);
is("both sides of a check are read from the one line",
  tplCode[0].tests[0], { name: "", op: "equals", msg: "", expr: "cheapTitles(products, 50)", expected: '["Notebook", "Pen"]' });
is("a message follows the comparison", tplCode[0].tests[2].msg, "Got {got}. Use <= so 40 counts.");
is("...and is not mistaken for what to run", tplCode[0].tests[2].expr, "cheapTitles(products, 40)");

// Typed by hand, the short way and the long way.
is("the short way", readCheck("add(1, 2) → 3"), { name: "", op: "equals", msg: "", expr: "add(1, 2)", expected: "3" });
is("a comparison after it", readCheck("OUTPUT → Sum: 7 | contains"), { name: "", op: "includes", msg: "", expr: "OUTPUT", expected: "Sum: 7" });
is("a pattern over the code", readCheck("\\bfor\\b | code matches | Use a loop."), { name: "", op: "source", msg: "Use a loop.", expr: "", expected: "\\bfor\\b" });
// Files people already have put five parts on the line, with the name first. They still work.
is("the old five-part line still reads",
  readCheck("banana → 3 | count_vowels(\"banana\") | equals | 3"),
  { name: "banana → 3", expr: 'count_vowels("banana")', op: "equals", expected: "3", msg: "" });
is("...including one with no expression, only a pattern",
  readCheck("Uses int() |  | code matches | \\bint\\s*\\( | Use int()."),
  { name: "Uses int()", expr: "", op: "source", expected: "\\bint\\s*\\(", msg: "Use int()." });
is("a comparison that is not one of the five is still reported", (() => { let bad = ""; readCheck("x → 1 | nonsense", c => (bad = c)); return bad; })(), "nonsense");

// Round trip: a check written in the editor, out to a spreadsheet and back, unchanged.
const codeQ = { id: "qc", section: "s1", type: "code", lang: "js", prompt: "Write add.", starter: "", solution: "", setup: "", tests: [
  { name: "", expr: "add(1, 2)", op: "equals", expected: "3", msg: "" },
  { name: "Adds negatives too", expr: "add(-1, -2)", op: "equals", expected: "-3", msg: "Got {got}." },
  { name: "", expr: "", op: "source", expected: "return", msg: "" },
] };
const trip = rowsToSet(parseCSV(rowsToCSV(setToRows({ sections: [{ id: "s1", title: "P" }], questions: [codeQ] }))));
is("a round trip reports nothing to fix", trip.problems, []);
is("every check survives it", trip.questions[0].tests.map(t => [t.expr, t.op, t.expected, t.name, t.msg]),
  codeQ.tests.map(t => [t.expr, t.op, t.expected, t.name, t.msg]));
is("the plainest check is one line, with no leftover bars", setToRows({ sections: [{ id: "s1", title: "P" }], questions: [codeQ] })[0].tests.split("\n")[0], "add(1, 2) → 3");
