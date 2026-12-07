// A check, written as one line: what to run, an arrow, and what should come out.
//
//   cheapTitles(products, 50) → ["Notebook", "Pen"]
//
// What is stored has not changed — { name, expr, op, expected, msg }, as every runner and every
// older set already expects. This is only how it is written and read back, in the editor and in
// a spreadsheet, so the two sides of a check are one thing to type instead of two boxes to fill.
export const ARROW = "→";
// Typed on a keyboard that has no arrow. A bare "->" would catch Python's own  def f() -> int,
// so it has to stand on its own with space around it.
const PLAIN = /\s->\s/;

// How the two sides sit on the line depends on what the comparison needs:
//   equals, contains, matches   both sides
//   is true                     nothing to compare with, so the line is the expression
//   code matches                nothing to run, so the line is the pattern
export function checkLine(t) {
  const expr = String(t?.expr || "").trim(), want = String(t?.expected || "").trim();
  if ((t?.op || "equals") === "source") return want;
  if ((t?.op || "equals") === "truthy") return expr;
  return want ? (expr ? `${expr} ${ARROW} ${want}` : `${ARROW} ${want}`) : expr;
}

// The line back into the two sides. The arrow splits it; without one, the whole line is the
// thing to run, which is what a half-typed check looks like and must not throw anything away.
export function parseCheck(line, op = "equals") {
  const s = String(line ?? "");
  if (op === "source") return { expr: "", expected: s.trim() };
  if (op === "truthy") return { expr: s.trim(), expected: "" };
  const at = s.indexOf(ARROW);
  const plain = at === -1 ? s.match(PLAIN) : null;
  if (at === -1 && !plain) return { expr: s.trim(), expected: "" };
  const i = at === -1 ? plain.index : at;
  const len = at === -1 ? plain[0].length : ARROW.length;
  return { expr: s.slice(0, i).trim(), expected: s.slice(i + len).trim() };
}

// The model answer already decides what each check should give, so there is no reason to work it
// out and type it in as well: run it, and whatever came out fills in the empty side of the arrow.
// A check that already says something is left alone — that was a decision, and a model answer
// that disagrees with it is the thing you wanted to find out. Returns how many were filled in.
export function fillFromRun(tests, results) {
  let filled = 0;
  (tests || []).forEach((t, i) => {
    const r = (results || [])[i];
    if (!t || !r || (t.op || "equals") !== "equals") return;        // only a comparison with two sides
    if (String(t.expected || "").trim() || r.got === undefined) return;
    t.expected = r.got;
    filled++;
  });
  return filled;
}

// The five ways a check can compare, in one place: what the editor calls it, what a spreadsheet
// calls it, and the other spellings a spreadsheet is read back with. Adding a sixth used to mean
// editing three tables in two files.
export const COMPARISONS = {
  equals:   { ui: "is equal to",                   csv: "equals",       also: ["=="] },
  includes: { ui: "contains the text",             csv: "contains",     also: [] },
  matches:  { ui: "matches the pattern",           csv: "matches",      also: [] },
  truthy:   { ui: "is true",                       csv: "is true",      also: ["true"] },
  source:   { ui: "Their code matches the pattern", csv: "code matches", also: [] },
};
// The words the editor puts in its menu, by key.
export const COMPARE_WORDS = Object.fromEntries(Object.entries(COMPARISONS).map(([k, v]) => [k, v.ui]));
// What a spreadsheet gets.
export const compareWord = op => (COMPARISONS[op] || COMPARISONS.equals).csv;
// ...and what comes back from one, however it was spelled. undefined if it is not a comparison.
const BY_WORD = (() => {
  const m = {};
  for (const [key, c] of Object.entries(COMPARISONS)) for (const w of [key, c.ui, c.csv, ...c.also]) m[w.toLowerCase()] = key;
  return m;
})();
export const compareFrom = word => BY_WORD[String(word ?? "").trim().toLowerCase()];

// What a student sees a check called: its own name if it was given one, otherwise the thing it
// runs. Worked out in one place, because it is also where the answer could leak if the whole
// line were shown instead.
export const checkName = t => t?.name || t?.expr || "Check";
