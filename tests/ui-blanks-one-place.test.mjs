// Blanks are written in the question and nowhere else. Sets made before that had a code box of
// their own; opening one folds its code into the question as a ``` block — the same fold that
// multiple choice and written answers already go through — which must leave the blanks in the
// same order, or answer 1 would start marking blank 2.
import { is, fakeStorage, fakeDom, tick } from "./helpers.mjs";

fakeStorage();
await fakeDom(`<div id="view"></div>`);
const { create } = await import("../js/store/demo.js");
const editor = await import("../js/admin/set-editor.js");
const { blanksOf, publishSet, blanksMarks } = await import("../js/lib/grade.js");
const { toMarkdown } = await import("../js/admin/rich-prompt.js");

const store = await create("admin");
const uid = await store.adminSignIn("demo@example.com", "demo1234");
const old = { id: "b1", section: "s1", type: "blanks", prompt: "Name the counter __1__ and finish the loop.",
  lang: "python", code: "for __2__ in range(3):\n    print(__3__)", anyOrder: false,
  blanks: [{ n: 1, accept: ["i"] }, { n: 2, accept: ["i"] }, { n: 3, accept: ["i"] }] };
const setId = await store.saveSet(null, {
  title: "Old set", minutes: 40, points: 1, hintPenalty: 0.5, ownerUid: uid, ownerName: "demo@example.com",
  sections: [{ id: "s1", title: "Part A" }], questions: [JSON.parse(JSON.stringify(old))],
});
const before = blanksOf(old);

const view = document.getElementById("view");
const ctx = { store, user: { uid, email: "demo@example.com" }, role: "super", settings: {}, go: () => {} };
const off = editor.mount(view, ctx, setId);
await tick(200);

/* ── one place to write a blank ── */
is("there is no second box to write code in", !!view.querySelector("[data-code]"), false);
is("the question is written where the font shows", !!view.querySelector(".richbox[contenteditable]"), true);
is("and no language to choose, because nothing is ever run", !!view.querySelector("select[data-lang]"), false);
is("a blank goes in the question", !!view.querySelector("[data-ins]"), true);
is("and code is a font, not a thing to build", !!view.querySelector("[data-codefont]"), true);

/* ── what happened to the old question ── */
const prompt = toMarkdown(view.querySelector(".richbox"));
is("the old code moved into the question", prompt.includes("```python"), true);
is("every line of it came too", prompt.includes("for __2__ in range(3):") && prompt.includes("    print(__3__)"), true);
is("the words that were already there are untouched", prompt.startsWith("Name the counter __1__ and finish the loop."), true);
// Folded quietly, like the others: nothing a student sees differs, so a set should not look
// edited the moment it is opened.
is("the fold is not itself an unsaved change", !!view.querySelector(".dirty, [data-save]:not([disabled])"), false);

const folded = { ...old, prompt, code: "" };
delete folded.code;
is("the blanks are in the same order as before", blanksOf(folded), before);

/* ── and it still marks the same ── */
const salt = "fold-salt";
const published = publishSet({ sections: [{ id: "s1", title: "A" }], questions: [folded] }, salt);
const q = published.questions[0];
is("the question a student receives has no code field of its own", String(q.code || ""), "");
is("right answers still pass", blanksMarks(q, salt, ["i", "i", "i"]), [true, true, true]);
is("a wrong one still fails", blanksMarks(q, salt, ["i", "n", "i"])[1], false);
/* ── and a blank reads as a blank wherever a question is named ── */
const { promptLine } = await import("../js/lib/util.js");
is("a blank stays a blank in the question list",
  promptLine("The capital of France is __1__, and they spend __2__."),
  "The capital of France is ___, and they spend ___.");
off();
