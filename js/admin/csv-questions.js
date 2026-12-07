// Questions as a spreadsheet: download a template, fill it in Excel or Google Sheets, upload it.
// One row = one question. Columns:
//
//   part        the part it belongs to, e.g. "Multiple choice". Parts appear in the order they first show up.
//   type        mcq | blanks | code | subjective   ("debugging" also works: it's a code question,
//               and "written"/"essay" also mean subjective)
//   points      optional: this question's points (empty = the set's default)
//   language    mcq: js, python, shell or text (for colouring)   code: js, react, python or terminal
//   question    what students read (Markdown: **bold**, `code`, - lists, ```js fenced code```). Questions
//               have no separate title: the first line of the question is what names it in the editor.
//               blanks: write __1__, __2__ … straight into it — in a sentence, inside a fenced code
//               block, or both in the one question.
//   code        mcq: code shown above the options · code: the starter code · subjective: anything to
//               read above the answer box (optional). Blanks do not need it: their code goes in the
//               question, in a fenced block. An older file that puts it here still works — it is
//               added to the end of the question on the way in.
//   solution    subjective: your marking notes. Only you ever see them.
//   preview     subjective: a short note under the question, e.g. "Four or five sentences."
//   option_a … option_f    mcq options
//   answer      mcq: the letter of the right option (A–F)
//               blanks: the answers in blank order, separated by ;;   other accepted answers with OR
//                       e.g.   useState ;; setLikes ;; 0 ;; likes + 1 OR 1 + likes
//   any_order   blanks: yes if the blanks can be swapped
//   solution    code: the model answer (only you see it)
//   tests       code: one check per line, written the way the editor shows it:
//                   cheapTitles(products, 50) → ["Notebook", "Pen"]
//               -> works too, if your keyboard has no arrow (with a space on either side).
//               Anything unusual follows, after a | with a space on both sides (so JavaScript’s
//               || is safe), in this order: the comparison, a message when it fails, and a name
//               of its own if the line itself should not be what students see.
//                   OUTPUT → Sum: 7 | contains
//                   count_vowels("banana") → 3 |  | Got {got}. Add 1 each time.
//               compare is one of: equals, contains, matches, is true, code matches. The older
//               five-part form — name | check | compare | expected | message — is still read.
//   setup       code: hidden test setup (sample data). Terminal questions: settings as JSON (optional)
//   preview     react: the component shown in the preview (default App)
//   input       python: sample input for input(), one line each
//   hint        optional
import { esc, uid as randomId, download, csvLine, toast, foldIntoPrompt } from "../lib/util.js";
import { blankNumbers, blanksOf } from "../lib/grade.js";
import { ARROW, checkLine, parseCheck, compareWord, compareFrom } from "../lib/checks.js";
import { DEFAULT_TERMINAL } from "../runner/terminal.js";
import { parseCSV } from "./import-old.js";
import { dialog } from "./dialog.js";

export const COLUMNS = ["part", "type", "points", "language", "question", "code", "option_a", "option_b", "option_c", "option_d", "option_e", "option_f",
  "answer", "any_order", "solution", "tests", "setup", "preview", "input", "hint"];
const LETTERS = "ABCDEF";

/* ─────────── set → rows (for export) ─────────── */
export function setToRows(set) {
  const secTitle = id => (set.sections.find(s => s.id === id) || {}).title || "";
  return set.questions.map(q => {
    const r = Object.fromEntries(COLUMNS.map(c => [c, ""]));
    Object.assign(r, { part: secTitle(q.section), type: q.type, points: q.points ?? "", question: q.prompt || "", hint: q.hint || "" });
    if (q.type === "subjective") {
      Object.assign(r, { language: q.codeLang || "text", code: q.code || "", solution: q.expected || "", preview: q.guidance || "" });
    } else if (q.type === "mcq") {
      r.language = q.codeLang || "js"; r.code = q.code || "";
      (q.options || []).slice(0, 6).forEach((o, i) => (r["option_" + "abcdef"[i]] = o));
      r.answer = LETTERS[q.answer] || "";
    } else if (q.type === "blanks") {
      // Blanks keep their code in the question now. Only one made before that still has its own,
      // and writing "js" for a question with no code at all would invent a column it does not use.
      if (String(q.code || "").trim()) { r.language = q.lang || "js"; r.code = q.code; }
      r.any_order = q.anyOrder ? "yes" : "";
      r.answer = blanksOf(q).map(n => ((q.blanks || []).find(b => Number(b.n) === n)?.accept || []).filter(a => String(a).trim()).join(" OR ")).join(" ;; ");
    } else {
      r.language = q.lang || "js"; r.code = q.starter || ""; r.solution = q.solution || ""; r.preview = q.lang === "react" ? q.preview || "App" : "";
      r.input = q.stdin || "";
      r.setup = q.lang === "terminal" ? JSON.stringify(q.terminal || DEFAULT_TERMINAL) : q.setup || "";
      // One line per check, as the editor writes it, with only the parts that say anything:
      // the comparison when it is not the ordinary one, then a message, then a name of its own.
      r.tests = (q.tests || []).map(t => {
        const op = t.op || "equals";
        // A name that only repeats the line says nothing: the line is what students see anyway.
        const name = String(t.name || "").trim() === checkLine(t).trim() ? "" : t.name || "";
        const extra = [op === "equals" ? "" : compareWord(op), t.msg || "", name];
        while (extra.length && !extra[extra.length - 1]) extra.pop();
        return [checkLine(t), ...extra].join(" | ");
      }).join("\n");
    }
    return r;
  });
}
export const rowsToCSV = rows => "﻿" + [csvLine(COLUMNS)].concat(rows.map(r => csvLine(COLUMNS.map(c => r[c] ?? "")))).join("\r\n");

/* ─────────── rows → set (for upload) ─────────── */
const yes = v => /^(y|yes|true|1|x)$/i.test(String(v || "").trim());
function normLang(v, forCode) {
  const s = String(v || "").trim().toLowerCase();
  if (/^(py|python)/.test(s)) return "python";
  if (forCode && /^(react|jsx)/.test(s)) return "react";
  if (/^(terminal|shell|bash|sh|cmd)/.test(s)) return forCode ? "terminal" : "shell";
  if (!forCode && /^(text|plain|none)/.test(s)) return "text";
  return "js";
}
function normType(v) {
  const s = String(v || "").trim().toLowerCase();
  if (/^(mcq|multiple|choice)/.test(s)) return "mcq";
  if (/^(blank|fill)/.test(s)) return "blanks";
  if (/^(subjective|written|essay|long|descriptive|theory)/.test(s)) return "subjective";
  if (/^(code|debug|program|write)/.test(s)) return "code";
  return null;
}

// One cell line → a check. The parts after a " | " are the unusual ones, in the order the editor
// folds them away: the comparison, a name of its own, a message. A file written before the arrow
// put five parts on the line, name first — it is still read, because people have those files.
export function readCheck(line, onBadOp = () => {}) {
  const parts = String(line).split(/(?<=\s)\|(?=\s)/).map(x => x.trim());
  // Where the comparison sits tells them apart: third part in the old form, second in the new.
  // An old line with no comparison at all was already something to fix, and is still read as a
  // new one and flagged, which is what it got before.
  if (compareFrom(parts[2]) !== undefined) {
    const [name = "", expr = "", cmp = "", expected = "", ...msg] = parts;
    const op = compareFrom(cmp);
    if (!op) onBadOp(cmp);
    return { name: name || expr, expr: op === "source" ? "" : expr, op: op || "equals", expected, msg: msg.join(" | ") };
  }
  const [line1 = "", cmp = "", msg = "", ...name] = parts;
  const op = cmp ? compareFrom(cmp) : "equals";
  if (cmp && !op) onBadOp(cmp);
  return { name: name.join(" | "), op: op || "equals", msg, ...parseCheck(line1, op || "equals") };
}

export function rowsToSet(table) {
  const head = (table[0] || []).map(h => String(h).trim().toLowerCase().replace(/\s+/g, "_"));
  const col = name => head.indexOf(name);
  if (col("type") === -1 || (col("question") === -1 && col("title") === -1)) throw new Error("This doesn’t look like the question template: it needs at least the columns type and question. Download the template to see the layout.");
  const get = (r, name) => { const i = col(name); return i === -1 ? "" : String(r[i] ?? "").replace(/\r\n/g, "\n"); };
  const sections = [], questions = [], problems = [];
  const sectionFor = title => {
    const t = title.trim() || "Questions";
    let s = sections.find(x => x.title.toLowerCase() === t.toLowerCase());
    if (!s) { s = { id: "s" + randomId(6), title: t }; sections.push(s); }
    return s.id;
  };
  table.slice(1).forEach((r, k) => {
    const rowNo = k + 2;                                   // as Excel numbers it, with the header on row 1
    if (!r.some(x => String(x).trim())) return;
    const type = normType(get(r, "type"));
    if (!type) { problems.push(`Row ${rowNo}: type “${get(r, "type")}” isn’t mcq, blanks, code or subjective, so it was skipped.`); return; }
    const asked = get(r, "question").trim(), oldTitle = get(r, "title").trim();
    const q = { id: "q" + randomId(8), section: sectionFor(get(r, "part")), type,
      prompt: asked || oldTitle, hint: get(r, "hint").trim() };
    if (!q.prompt) problems.push(`Row ${rowNo}: has nothing in the question column, so students would see an empty question.`);
    const pts = get(r, "points").trim();
    if (pts) { if (Number(pts) > 0) q.points = Number(pts); else problems.push(`Row ${rowNo}: points “${pts}” isn’t a number above 0, so the set’s default was used.`); }
    if (type === "subjective") {
      Object.assign(q, { code: get(r, "code"), codeLang: get(r, "language").trim() || "text",
        expected: get(r, "solution"), guidance: get(r, "preview").trim(), rows: 8 });
    } else if (type === "mcq") {
      q.code = get(r, "code").replace(/\s+$/, ""); q.codeLang = normLang(get(r, "language"), false);
      q.options = "abcdef".split("").map(l => get(r, "option_" + l).trim()).filter(Boolean);
      const a = get(r, "answer").trim().toUpperCase();
      q.answer = /^[A-F]$/.test(a) ? LETTERS.indexOf(a) : /^[1-6]$/.test(a) ? Number(a) - 1 : -1;
      if (q.options.length < 2) problems.push(`Row ${rowNo}: multiple choice needs at least 2 options.`);
      if (!(q.answer >= 0 && q.answer < q.options.length)) { problems.push(`Row ${rowNo}: answer should be the letter of an option (A–${LETTERS[Math.max(1, q.options.length - 1)]}).`); q.answer = 0; }
    } else if (type === "blanks") {
      q.code = get(r, "code").replace(/\s+$/, ""); q.lang = normLang(get(r, "language"), false); q.anyOrder = yes(get(r, "any_order"));
      const nums = blanksOf(q);
      const parts = get(r, "answer").split(/\s*;;\s*|\n/).map(s => s.trim());
      q.blanks = nums.map((n, i) => ({ n, accept: (parts[i] || "").split(/\s+OR\s+/).map(s => s.trim()).filter(Boolean) }));
      if (!nums.length) problems.push(`Row ${rowNo}: no blanks. Write __1__, __2__ where they go, in the question or in the code.`);
      else if (parts.filter(Boolean).length !== nums.length) problems.push(`Row ${rowNo}: there ${nums.length === 1 ? "is 1 blank" : `are ${nums.length} blanks`} but the answer has ${parts.filter(Boolean).length}. Separate them with ;;`);
    } else {
      q.lang = normLang(get(r, "language"), true);
      q.starter = get(r, "code"); q.solution = get(r, "solution"); q.setup = ""; q.preview = q.lang === "react" ? (get(r, "preview").trim() || "App") : "";
      if (q.lang === "python" && get(r, "input")) q.stdin = get(r, "input");
      if (q.lang === "terminal") {
        q.terminal = JSON.parse(JSON.stringify(DEFAULT_TERMINAL));
        const s = get(r, "setup").trim();
        if (s) { try { Object.assign(q.terminal, JSON.parse(s)); } catch { problems.push(`Row ${rowNo}: the terminal settings in setup aren’t valid JSON, so the default folders were used.`); } }
        q.tests = [];
      } else {
        q.setup = get(r, "setup");
        q.tests = get(r, "tests").split("\n").map(s => s.trim()).filter(Boolean)
          .map((line, j) => readCheck(line, op => problems.push(`Row ${rowNo}, check ${j + 1}: compare “${op}” should be equals, contains, matches, is true or code matches.`)));
        if (!q.tests.length) problems.push(`Row ${rowNo}: code question has no checks, so it can never be marked correct.`);
      }
    }
    questions.push(q);
  });
  // A spreadsheet still has a code column, because a spreadsheet is a grid and cannot nest. It
  // becomes part of the question on the way in, the same as an older set does when it is opened.
  foldIntoPrompt(questions);
  if (!questions.length) throw new Error("No questions found. Fill in at least one row under the header.");
  return { sections, questions, problems };
}

/* ─────────── the template ─────────── */
// Exported so a test can import the template the same way an instructor downloads it: the rows
// people are shown have to be rows that come back in as the questions they look like.
export const EXAMPLES = [
  { part: "Multiple choice", type: "mcq", language: "js", question: "What is `price` after this line?",
    code: 'const { name, price } = { name: "Dosa", price: 60 };', option_a: "`undefined`", option_b: "`60`", option_c: '`"price"`', option_d: "An error", answer: "B",
    hint: "Destructuring pulls out each property by its name." },
  { part: "Multiple choice", type: "mcq", language: "python", question: "Which numbers does this print?",
    code: "for i in range(1, 4):\n    print(i)", option_a: "0, 1, 2, 3", option_b: "1, 2, 3", option_c: "1, 2, 3, 4", answer: "B" },
  { part: "Fill in the blanks", type: "blanks",
    question: 'A like button that starts at 0 and goes up by 1.\n\n```js\nimport { __1__ } from "react";\n\nfunction LikeButton() {\n  const [likes, __2__] = useState(__3__);\n  return <button onClick={() => setLikes(__4__)}>❤️ {likes}</button>;\n}\n```',
    answer: "useState ;; setLikes ;; 0 ;; likes + 1 OR 1 + likes" },
  { part: "Fill in the blanks", type: "blanks",
    question: 'Fill in the blanks so the console shows `Kavya C`.\n\n```js\nconst student = { name: "Kavya", block: "C" };\nconst { __1__, __2__ } = student;\nconsole.log(name, block);\n```',
    answer: "name OR block ;; name OR block", any_order: "yes" },
  { part: "Fill in the blanks", type: "blanks",
    question: "A blank does not have to be code. HTML describes a page's __1__, and CSS describes its __2__.",
    answer: "structure OR content ;; style OR styling OR appearance" },
  { part: "Write the code", type: "code", points: 3, language: "js",
    question: "Write `cheapTitles(products, maxPrice)`. It gives back a **new array** with the title of every product whose price is ≤ `maxPrice`.",
    code: "function cheapTitles(products, maxPrice) {\n  // your code\n}\n",
    solution: "function cheapTitles(products, maxPrice) {\n  return products.filter(p => p.price <= maxPrice).map(p => p.title);\n}\n",
    setup: 'const products = [{ price: 40 }, { price: 900 }, { price: 10 }];',
    tests: 'cheapTitles(products, 50) → ["Notebook", "Pen"]\ncheapTitles(products, 5) → []\ncheapTitles(products, 40) → ["Notebook", "Pen"] |  | Got {got}. Use <= so 40 counts.' },
  { part: "Write the code", type: "code", language: "react", preview: "App",
    question: "Write `Greeting` that shows `Hello, {name}!` in an `<h2>`, using the `name` prop. Use it in `App`.",
    code: "function Greeting(/* props */) {\n  return <h2></h2>;\n}\n\nfunction App() {\n  return <Greeting name=\"Priya\" />;\n}\n",
    solution: "function Greeting({ name }) {\n  return <h2>Hello, {name}!</h2>;\n}\n\nfunction App() {\n  return <Greeting name=\"Priya\" />;\n}\n",
    tests: '(await render(Greeting, { name: "Ada" })).texts("h2") → ["Hello, Ada!"] |  |  | Shows the name\nGreeting\\s*\\(\\s*\\{ | code matches | Write function Greeting({ name }). | Uses destructuring' },
  { part: "Write the code", type: "code", language: "python", input: "3\n4",
    question: "Read two numbers with `input()` and print `Sum: 7`.",
    code: 'a = input("First number: ")\n', solution: 'a = int(input("First number: "))\nb = int(input("Second number: "))\nprint("Sum:", a + b)\n',
    tests: 'OUTPUT → Sum: 7 | contains\nrun("10\\n-2") → Sum: 8 | contains\n\\bint\\s*\\( | code matches | Turn the text into a number with int().' },
  { part: "Debugging", type: "code", language: "python",
    question: "`count_vowels(\"banana\")` should be 3. Fix the **one line** that is wrong.",
    code: 'def count_vowels(word):\n    count = 0\n    for letter in word:\n        if letter in "aeiou":\n            count = 1\n    return count\n',
    solution: 'def count_vowels(word):\n    count = 0\n    for letter in word:\n        if letter in "aeiou":\n            count = count + 1\n    return count\n',
    tests: 'count_vowels("banana") → 3\ncount_vowels("sky") → 0',
    hint: "count = 1 sets it to 1 every time." },
  { part: "Debugging", type: "code", language: "terminal",
    question: "You are in **Desktop**. Your Vite app is in `Desktop/frontend/canteen-react`. Go into it, install the packages and start it.",
    code: "# You are in: Desktop\n", solution: "cd frontend/canteen-react\nnpm install\nnpm run dev\n",
    setup: '{"start": "Desktop", "app": "Desktop/frontend/canteen-react", "script": "dev"}' },
  { part: "Written answers", type: "subjective", points: 5, language: "text",
    question: "A counter built with a plain `let` variable doesn’t update on screen, but `useState` does. Explain why, in your own words.",
    preview: "Four or five sentences is plenty.",
    solution: "Full marks: says React re-runs the component to draw it, that a plain variable is thrown away and re-made each time, and that setting state is what asks React to draw again. Half marks for one of the three." },
];
export const downloadTemplate = () => download("question-template.csv", rowsToCSV(EXAMPLES), "text/csv");
export const downloadSetCSV = set => download(`${(set.title || "questions").replace(/[^\p{L}\p{N}]+/gu, "-").toLowerCase()}.csv`, rowsToCSV(setToRows(set)), "text/csv");

/* ─────────── upload dialog ─────────── */
export async function uploadCSV(ctx, file) {
  let parsed;
  try { parsed = rowsToSet(parseCSV(await file.text())); }
  catch (e) { toast(e.message, "err"); return; }
  const { sections, questions, problems } = parsed;
  const byType = t => questions.filter(q => q.type === t).length;
  const d = dialog(`
    <div class="dlg-body">
      <h2>New question set from ${esc(file.name)}</h2>
      <p>Found <b>${questions.length} question${questions.length === 1 ? "" : "s"}</b> in ${sections.length} part${sections.length === 1 ? "" : "s"}
        (${[["mcq", "multiple choice"], ["blanks", "blanks"], ["code", "code"], ["subjective", "written"]]
            .filter(([t]) => byType(t)).map(([t, name]) => `${byType(t)} ${name}`).join(" · ") || "none of a known type"}).</p>
      ${problems.length ? `<div class="issues"><b>Check these after importing</b> (they’re also flagged in the editor):<ul>${problems.slice(0, 10).map(p => `<li>${esc(p)}</li>`).join("")}${problems.length > 10 ? `<li>…and ${problems.length - 10} more</li>` : ""}</ul></div>` : ""}
      <label class="field"><span>Set title</span><input data-title value="${esc(file.name.replace(/\.csv$/i, "").replace(/[-_]+/g, " "))}"></label>
      <div class="form-grid cols-3">
        <label class="field"><span>Minutes</span><input data-min type="number" min="1" max="300" value="45"></label>
        <label class="field"><span>Points each <small>(when a row has none)</small></span><input data-pts type="number" min="0.5" step="0.5" value="1"></label>
        <label class="field"><span>Hint cost <small>(0 = hints are free)</small></span><input data-hint type="number" min="0" step="0.25" value="0"></label>
      </div>
      <p class="err" data-err></p>
    </div>
    <div class="dlg-foot"><button class="btn ghost" data-close type="button">Cancel</button><button class="btn" data-go type="button">Create the set</button></div>`);
  const $ = s => d.el.querySelector(s);
  $("[data-go]").addEventListener("click", async e => {
    const btn = e.currentTarget;
    if (!$("[data-title]").value.trim()) { $("[data-err]").textContent = "Give the set a title."; return; }
    btn.disabled = true;
    try {
      const id = await ctx.store.saveSet(null, {
        ownerUid: ctx.user.uid, ownerName: ctx.user.email || "",
        title: $("[data-title]").value.trim(), description: `Imported from ${file.name}`,
        minutes: Math.round(Number($("[data-min]").value)) || 45, points: Number($("[data-pts]").value) || 1, hintPenalty: Number($("[data-hint]").value) || 0,
        partMarks: true,                       // part marks for blanks and code, as everywhere else
        sections, questions,
      });
      d.close("ok"); toast("Question set created. Run the tests on each code question’s model answer to be sure.");
      ctx.go("#/questions/" + id);
    } catch (ex) { $("[data-err]").textContent = ex.message; btn.disabled = false; }
  });
  await d.done;
}
