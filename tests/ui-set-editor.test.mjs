// The question editor, mounted for real. It is the screen an instructor spends the most time in
// and the one whose markup changed most when question titles were taken out, so this drives it:
// the list names each question by its own first line, the form has no title box, and the fields
// are grouped under headings rather than run together.
import { is, fakeStorage, fakeDom, tick } from "./helpers.mjs";

fakeStorage();
await fakeDom(`<div id="view"></div>`);
const { create } = await import("../js/store/demo.js");
const editor = await import("../js/admin/set-editor.js");

const store = await create("admin");
const uid = await store.adminSignIn("demo@example.com", "demo1234");
const setId = await store.saveSet(null, {
  title: "Sprint 5", minutes: 40, points: 1, hintPenalty: 0.5, ownerUid: uid, ownerName: "demo@example.com",
  sections: [{ id: "s1", title: "Part A" }],
  questions: [
    { id: "q1", section: "s1", type: "mcq", prompt: "What is `price` after **this** line?",
      code: "const { price } = p;", codeLang: "js", options: ["undefined", "60"], answer: 1 },
    { id: "q2", section: "s1", type: "code", lang: "python", prompt: "Write a function that adds two numbers together, and returns the total.",
      starter: "", solution: "", setup: "", tests: [{ name: "adds", expr: "add(1,2)", op: "equals", expected: "3" }], points: 3 },
    { id: "q3", section: "s1", type: "subjective", prompt: "", expected: "notes" },
  ],
});

const view = document.getElementById("view");
const ctx = { store, user: { uid, email: "demo@example.com" }, role: "super", settings: {}, go: () => {} };
const off = editor.mount(view, ctx, setId);
await tick(150);

// ── the list on the left ──
const items = [...view.querySelectorAll(".qitem")];
is("every question is in the list", items.length, 3);
is("a question is named by its own first line",
  items[0].querySelector(".ttl").textContent, "What is price after this line?");
is("a long question is cut rather than wrapped",
  items[1].querySelector(".ttl").textContent, "Write a function that adds two numbers to…");
is("one with nothing written says so", items[2].querySelector(".ttl").textContent, "Not written yet");
is("each carries its kind", items.map(b => b.querySelector(".typ").textContent), ["MCQ", "Python", "Written"]);
is("and its kind's colour", items.map(b => b.querySelector(".typ").className),
  ["typ qtint q-mcq", "typ qtint q-code", "typ qtint q-subjective"]);
is("marks are shown only where they differ from the set's", items.map(b => !!b.querySelector(".pts")), [false, true, false]);
is("the one with no question written is flagged", !!items[2].querySelector(".warnmark").textContent, true);
is("...and the finished ones are not", items.slice(0, 2).map(b => b.querySelector(".warnmark").textContent), ["", ""]);
is("the problem is also said in words", view.querySelector("[data-issues]").textContent.includes("nothing written"), true);

// ── the form on the right ──
is("no title box anywhere in it", !!view.querySelector('[data-q="title"]'), false);
is("the question box is there", !!view.querySelector('[data-q="prompt"]'), true);
const legends = [...view.querySelectorAll(".fgroup > legend")].map(l => l.textContent);
is("the set's own settings are grouped", legends.includes("This set"), true);
is("so is what students read", legends.includes("What students read"), true);
is("and the group for this kind is named for it", legends.includes("The options, and which one is right"), true);
is("and the marks come last", legends.includes("Marks, and the hint"), true);

// ── typing in the question box renames it in the list, with no save needed ──
const box = view.querySelector('[data-q="prompt"]');
box.value = "Which of these is a **tuple**?";
box.dispatchEvent(new window.Event("input", { bubbles: true }));
is("the list follows what you type", view.querySelector('.qitem[data-id="q1"] .ttl').textContent, "Which of these is a tuple?");

// ── switching question keeps the list and swaps the form ──
view.querySelector('.qitem[data-id="q2"]').click();
await tick(20);
is("the second question opens", view.querySelector(".qitem.on").dataset.id, "q2");
is("its group is named for code", [...view.querySelectorAll(".fgroup > legend")].map(l => l.textContent)
  .includes("The model answer, and the checks it has to pass"), true);
is("its label pill carries its kind", view.querySelector(".page-head .pill").className, "pill q-code");

off();
