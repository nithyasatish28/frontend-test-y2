// A check is one line: what to run, an arrow, and what should come out.
//
//   cheapTitles(products, 50) → ["Notebook", "Pen"]
//
// It used to be five boxes — name, expression, comparison, expected, message — and the name was
// usually the other two read out loud. What is stored is unchanged, so the runners and every set
// already written carry on as they were; this is only how a check is written and read back.
import { is, fakeStorage, fakeDom, tick } from "./helpers.mjs";
const { ARROW, checkLine, parseCheck, fillFromRun } = await import("../js/lib/checks.js");

/* ── the line itself ── */
is("the two sides are one line", checkLine({ expr: "add(1, 2)", expected: "3" }), "add(1, 2) " + ARROW + " 3");
is("and read back apart again", parseCheck("add(1, 2) " + ARROW + " 3"), { expr: "add(1, 2)", expected: "3" });
is("an arrow typed on a plain keyboard works too", parseCheck("add(1, 2) -> 3"), { expr: "add(1, 2)", expected: "3" });
// Python's own  def f() -> int  is an expression people write; a bare -> must not split it.
is("...but only standing on its own", parseCheck("widen(f) ->int").expr, "widen(f) ->int");
is("half a check keeps what is typed so far", parseCheck("add(1, 2)"), { expr: "add(1, 2)", expected: "" });
is("...and the arrow alone does not lose the other side", parseCheck(ARROW + " 3"), { expr: "", expected: "3" });
// An arrow in the value is the value's business. The first one is the one that splits.
is("an arrow inside the answer stays in it", parseCheck(`shape() ${ARROW} "a ${ARROW} b"`), { expr: "shape()", expected: `"a ${ARROW} b"` });

// Two comparisons have only one side, so their line is that side and nothing else.
is("is true has nothing to compare with", checkLine({ expr: "ok()", op: "truthy", expected: "" }), "ok()");
is("...so the whole line is the thing to run", parseCheck("ok()", "truthy"), { expr: "ok()", expected: "" });
is("code matches has nothing to run", checkLine({ expr: "", op: "source", expected: "\\bfor\\b" }), "\\bfor\\b");
is("...so the whole line is the pattern", parseCheck("a -> b", "source"), { expr: "", expected: "a -> b" });

/* ── what the model answer fills in ── */
// You write the calls; it runs them and writes what came out on the other side of the arrow.
const half = [
  { expr: "add(1, 2)", op: "equals", expected: "" },                 // nothing said yet: fill it in
  { expr: "add(2, 2)", op: "equals", expected: "5" },                // said, and wrong: leave it, so the run says so
  { expr: "ok()", op: "truthy", expected: "" },                      // nothing to fill: it has one side
  { expr: "\\bfor\\b", op: "source", expected: "\\bfor\\b" },
];
const ran = [{ pass: false, got: "3" }, { pass: false, got: "4" }, { pass: true }, { pass: true }];
is("one answer is filled in from the model answer", fillFromRun(half, ran), 1);
is("...the empty one", half[0].expected, "3");
is("an answer you wrote yourself is left alone", half[1].expected, "5");
is("a comparison with one side is left alone", half[2].expected, "");
// Run it twice and the second run must not overwrite what the first put in.
is("running again fills in nothing", fillFromRun(half, ran), 0);
// A check that crashed has nothing to report, so nothing is invented for it.
is("a crash fills in nothing", fillFromRun([{ expr: "boom()", op: "equals", expected: "" }], [{ pass: false, why: "ReferenceError" }]), 0);

/* ── the editor ── */
fakeStorage();
await fakeDom(`<div id="view"></div>`);
const { create } = await import("../js/store/demo.js");
const editor = await import("../js/admin/set-editor.js");
const store = await create("admin");
const uid = await store.adminSignIn("demo@example.com", "demo1234");
const setId = await store.saveSet(null, {
  title: "Checks", minutes: 30, points: 1, ownerUid: uid, ownerName: "demo@example.com",
  sections: [{ id: "s1", title: "Part A" }],
  questions: [{ id: "q1", section: "s1", type: "code", lang: "js", prompt: "Write add(a, b).",
    starter: "", solution: "function add(a, b) { return a + b; }", setup: "", tests: [
      { name: "", expr: "add(1, 2)", op: "equals", expected: "3", msg: "" },
      { name: "it says so", expr: "", op: "source", expected: "return", msg: "Give something back." },
      { name: "add(5, 5) \u2192 10", expr: "add(5, 5)", op: "equals", expected: "10", msg: "" },
    ] }],
});
const view = document.getElementById("view");
const off = editor.mount(view, { store, user: { uid, email: "demo@example.com" }, role: "super", settings: {}, go: () => {} }, setId);
await tick(150);

const cards = () => [...view.querySelectorAll(".test-card")];
const lineOf = i => cards()[i].querySelector("[data-f=line]");
is("every check is one card", cards().length, 3);
is("and one line to type in", cards().every(c => c.querySelectorAll("[data-f=line]").length === 1), true);
is("the line holds both sides of the check", lineOf(0).value, "add(1, 2) " + ARROW + " 3");
is("a check with nothing to run is just its pattern", lineOf(1).value, "return");

// What a check does not usually need is folded away: the comparison, a name, a message. The
// fold stays shut whatever is in it — opening every card that had a name put the whole panel
// back on screen — and says on itself what is in there.
is("the rest is out of the way", cards().every(c => !c.querySelector(".test-more").hasAttribute("open")), true);
is("an ordinary check says nothing more", cards()[0].querySelector(".test-more summary").textContent.trim(), "more");
is("...and one with something in it says what", cards()[1].querySelector(".test-more summary").textContent,
  "more \u00b7 Their code matches the pattern \u00b7 students see \u201cit says so\u201d \u00b7 a message");
is("the comparison lives in there", !!cards()[0].querySelector(".test-more [data-f=op]"), true);
is("so does the message", !!cards()[0].querySelector(".test-more [data-f=msg]"), true);
is("and nothing is left beside the line", cards()[0].querySelectorAll(".test-top input").length, 1);
// A name that only reads the line back is not news, so the fold does not announce it.
is("a name that repeats the line is not called out", cards()[2].querySelector(".test-more summary").textContent.trim(), "more");
// What students see is the line, unless the expected value would give the answer away. Then
// there is a box for it — which is also where an older set's own names turn up.
is("what students see can still be written by hand", cards()[1].querySelector("[data-f=name]").value, "it says so");

// Typing the line is typing both sides of the check.
lineOf(0).value = 'add(2, 2) ' + ARROW + ' 4';
lineOf(0).dispatchEvent(new window.Event("input"));
await tick(20);
is("typing the line sets both sides at once", lineOf(0).value, "add(2, 2) " + ARROW + " 4");

// The comparison decides what the line means, so changing it writes the line out again.
const op = cards()[0].querySelector("[data-f=op]");
op.value = "source";
op.dispatchEvent(new window.Event("change"));
await tick(20);
is("switching to a pattern leaves the pattern on the line", lineOf(0).value, "4");
is("...and says which comparison it is, on the fold", cards()[0].querySelector(".test-more summary").textContent.includes("matches the pattern"), true);

// Leave cleanly. Closing the editor flushes what was typed, and that save has to finish here:
// the tests share one process, so a write that lands later lands in the next file's storage.
off();
await tick(700);
