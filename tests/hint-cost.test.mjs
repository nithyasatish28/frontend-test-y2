// A hint only costs marks if the set says so. Nothing is deducted that was never chosen, and a
// test that charges nothing should not mention a price anywhere a student can read one.
import { is, fakeStorage, fakeDom } from "./helpers.mjs";
fakeStorage();
await fakeDom(`<div id="card"></div>`);

const { renderQuestion } = await import("../js/ui/question.js");
const { publishSet, entryPoints } = await import("../js/lib/grade.js");
const { blankSet } = await import("../js/admin/sets.js");

const set = { sections: [{ id: "s1", title: "A" }], questions: [
  { id: "q1", section: "s1", type: "mcq", prompt: "Pick one", options: ["no", "yes"], answer: 1, hint: "It is the second one." },
] };
const base = { ...publishSet(set, "salt"), salt: "salt", points: 2 };
const q = base.questions[0];
const card = document.getElementById("card");
const draw = (entry, session) => renderQuestion(card, { q, entry, session, isLocked: () => false, meta: {}, onChange: () => {} });

/* ── a new set does not charge ── */
is("a new question set starts with hints costing nothing", blankSet().hintPenalty, 0);
is("and a set that never said either way charges nothing", entryPoints({ h: true, s: "c" }, { ...base }, q), 2);

/* ── free: one press, no price, no deduction ── */
const free = { ...base, hintPenalty: 0 };
const e1 = { s: null, h: false };
draw(e1, free);
is("the button names no price", card.querySelector(".hintbtn").textContent, "Show the hint");
card.querySelector(".hintbtn").click();
is("one press opens it — nothing to be sure about", e1.h, true);
is("the hint itself is shown", card.querySelector(".hinttext").textContent.includes("the second one"), true);
is("the hint has no label on it either", card.querySelector(".hinttext b").textContent, "Hint.");
is("and the mark is whole", entryPoints({ ...e1, s: "c" }, free, q), 2);

/* ── charged: the old behaviour, unchanged ── */
const paid = { ...base, hintPenalty: 0.5 };
const e2 = { s: null, h: false };
draw(e2, paid);
const btn = card.querySelector(".hintbtn");
is("the price is on the button", btn.textContent.includes("0.5"), true);
btn.click();
is("one press only arms it", e2.h, false);
is("and says what it will cost", btn.textContent.includes("you lose 0.5"), true);
btn.click();
is("the second press opens it", e2.h, true);
is("and it costs half a mark", entryPoints({ ...e2, s: "c" }, paid, q), 1.5);

/* ── hints switched off altogether ── */
draw({ s: null, h: false }, { ...paid, hintsAllowed: false });
is("no hint is offered at all", !!card.querySelector(".hintbtn"), false);
