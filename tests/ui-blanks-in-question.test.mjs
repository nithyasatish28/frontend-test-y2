// A blank belongs wherever the sentence needs one. "The capital of France is __1__." is a whole
// question with no code in it at all, and a question may put blanks in both places at once.
import { is, fakeDom } from "./helpers.mjs";
const dom = await fakeDom(`<div id="card"></div>`);

const { renderQuestion } = await import("../js/ui/question.js");
const { publishSet, blanksOf } = await import("../js/lib/grade.js");
const { problems } = await import("../js/admin/set-editor.js");

const set = { sections: [{ id: "s1", title: "A" }], questions: [
  // words only: no code block anywhere
  { id: "w1", section: "s1", type: "blanks", prompt: "The capital of France is __1__ and they spend __2__.",
    blanks: [{ n: 1, accept: ["Paris"] }, { n: 2, accept: ["euros", "the euro"] }] },
  // both places at once, and numbered so that the code's blank comes first
  { id: "x1", section: "s1", type: "blanks", prompt: "Give the loop a counter called __2__.",
    code: "let __1__ = 0;", lang: "js",
    blanks: [{ n: 1, accept: ["i"] }, { n: 2, accept: ["i"] }] },
] };
const salt = "blank-salt";
const session = { ...publishSet(set, salt), points: 2, hintPenalty: 0.5, salt };
const Q = Object.fromEntries(session.questions.map(q => [q.id, q]));
const card = document.getElementById("card");
const draw = (q, entry) => renderQuestion(card, { q, entry, session, isLocked: () => false, onChange: () => {} });
const type = (inp, v) => { inp.value = v; inp.dispatchEvent(new dom.window.Event("input")); };

/* ── a question that is only words ── */
const mine = {};
draw(Q.w1, mine);
is("both blanks are counted", blanksOf(Q.w1), [1, 2]);
is("they are boxes in the question itself", card.querySelectorAll(".prompt input.blank-in").length, 2);
is("and no empty code panel is drawn", !!card.querySelector("pre.blanks"), false);
is("the sentence around them survives", card.querySelector(".prompt").textContent.includes("The capital of France is"), true);

const boxes = card.querySelectorAll("input.blank-in");
type(boxes[0], "Paris");
type(boxes[1], "the euro");
card.querySelector("[data-submit]").click();
is("typed into the question, and marked there", [mine.s, mine.marks], ["c", [true, true]]);
is("told so", card.textContent.includes("All blanks right"), true);

/* ── one wrong, to be sure it isn't marking everything right ── */
const second = {};
draw(Q.w1, second);
const b2 = card.querySelectorAll("input.blank-in");
type(b2[0], "Paris"); type(b2[1], "rupees");
card.querySelector("[data-submit]").click();
is("a wrong word is caught", [second.s, second.marks], ["w", [true, false]]);

/* ── blanks in the question AND in the code, numbered out of order ── */
const both = {};
draw(Q.x1, both);
is("the question's blank is met first, whatever its number", blanksOf(Q.x1), [2, 1]);
is("a box in the question", card.querySelectorAll(".prompt input.blank-in").length, 1);
is("and a box in the code", card.querySelectorAll("pre.blanks input.blank-in").length, 1);
is("the code around it is still coloured", !!card.querySelector("pre.blanks .t-k"), true);
const mixed = card.querySelectorAll("input.blank-in");
type(mixed[0], "i"); type(mixed[1], "i");
card.querySelector("[data-submit]").click();
is("both are marked against the right answer", [both.s, both.marks], ["c", [true, true]]);

/* ── what the instructor is warned about ── */
is("a question with no blanks anywhere is flagged",
  problems({ type: "blanks", prompt: "Fill it in.", code: "", blanks: [] })
    .some(p => p.includes("no blanks")), true);
is("a blank written only in the question needs no code to be valid",
  problems({ type: "blanks", prompt: "The capital is __1__.", code: "", blanks: [{ n: 1, accept: ["Paris"] }] }), []);
is("...but it still needs an accepted answer",
  problems({ type: "blanks", prompt: "The capital is __1__.", code: "", blanks: [] })
    .some(p => p.includes("blank 1 has no accepted answer")), true);
