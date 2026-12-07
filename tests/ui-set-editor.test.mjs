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
// The pane is narrow, and one line cut off at its edge said less than two wrapped lines do.
is("a question is named by its whole first line where that fits",
  items[1].querySelector(".ttl").textContent, "Write a function that adds two numbers together, and returns the total.");
is("...and no name in the list runs past 80 characters",
  items.every(b => b.querySelector(".ttl").textContent.length <= 80), true);
is("one with nothing written says so", items[2].querySelector(".ttl").textContent, "Not written yet");
is("each carries its kind", items.map(b => b.querySelector(".typ").textContent), ["MCQ", "Python", "Written"]);
// The four kinds wear the same four colours here that they wear on the set cards.
is("and its kind's colour", items.map(b => b.querySelector(".typ").className),
  ["typ k-mcq", "typ k-code", "typ k-subjective"]);
// Marks belong to a question now rather than being a set-wide default that a few override, so
// every question says what it is worth and the rail is where you compare them.
is("every question says what it is worth",
  items.map(b => b.querySelector(".pts")?.textContent), ["1 pt", "3 pt", "1 pt"]);
is("the one with no question written is flagged", !!items[2].querySelector(".warnmark").textContent, true);
is("...and the finished ones are not", items.slice(0, 2).map(b => b.querySelector(".warnmark").textContent), ["", ""]);
is("the problem is also said in words", view.querySelector("[data-issues]").textContent.includes("nothing written"), true);

// ── the form on the right ──
is("no title box anywhere in it", !!view.querySelector('[data-q="title"]'), false);
// Every question is written in the same box, whatever kind it is: one that shows code in a
// code font, with the button for it on top.
const qBox = () => view.querySelector("[data-rich-host='prompt'] .richbox");
const typeIn = (el, text) => { el.textContent = text; el.dispatchEvent(new window.Event("input", { bubbles: true })); };
is("the question box is there", !!qBox(), true);
is("...with the code font button on it", !!view.querySelector("[data-rich-host='prompt'] [data-codefont]"), true);
is("...and the hint has one too", !!view.querySelector("[data-rich-host='hint'] [data-codefont]"), true);
// A legend is a name now, not a sentence — the sentence it used to be is behind the "i" beside
// it, so the legend's own text is its first child rather than everything inside it.
const legends = [...view.querySelectorAll(".fgroup > legend")].map(l => (l.firstChild?.textContent || "").trim());
is("so is the question itself", legends.includes("Question"), true);
is("and the group for this kind is named for it", legends.includes("Options"), true);
is("and the hint comes last", legends.includes("Hint"), true);
// Nothing in this form is explained by a dot any more. What each box is for is on the box, in
// its placeholder, and the one thing that could cost you something asks you at the time.
is("no legend carries an i", view.querySelectorAll("[data-form] .fgroup > legend .info-dot").length, 0);
is("the question box says how to write in it", /bold/.test(qBox().dataset.placeholder), true);
// ── what a question is, and what it is worth, sit at the top of it ──
// The picker says "Multiple choice" by itself, so it replaced the heading that said the same.
const head = view.querySelector("[data-form] .page-head");
is("the kind is picked at the top", !!head.querySelector(".head-pick"), true);
is("...from the app's own menu rather than the operating system's",
  [...head.querySelectorAll("[data-settype]")].map(b => b.textContent.trim()),
  ["Multiple choice", "Fill in the blanks", "Code", "Written answer"]);
is("...with the one it already is ticked", head.querySelector("[data-settype].on").dataset.settype, "mcq");
// The question and the answer to it are the two panels that carry the kind's colour.
is("the question and its answer are picked out", view.querySelectorAll("[data-form] .fgroup.focus").length, 2);
is("...in the colour of the kind of question", view.querySelector("[data-form]").className, "card q-mcq");
is("...and nothing repeats it as a heading", !!head.querySelector("h2"), false);
is("the marks are up there too", !!head.querySelector(".head-field input[data-points]"), true);
is("the question itself is the first group", (view.querySelector("[data-form] .fgroup > legend").firstChild.textContent).trim(), "Question");
// Only the prompt. The label repeated the legend, and the formatting help is on the legend's i.
is("...holding one box and nothing else",
  view.querySelectorAll("[data-form] .fgroup:first-of-type .richbox").length, 1);
is("...which a screen reader can still name",
  !!qBox().getAttribute("aria-label"), true);
const last = [...view.querySelectorAll("[data-form] .fgroup > legend")].at(-1);
is("and the hint is last", last.firstChild.textContent.trim(), "Hint");
// Code above the options is not a field any more. A question is Markdown and Markdown has
// fenced blocks, and both rendered through the same path all along — so there is one box to
// write a question in rather than two, and sets saved under the old shape fold in when opened.
is("there is no second box for code", !!view.querySelector("[data-typed] [data-code]"), false);
is("the right answer is marked, not left to a radio",
  [...view.querySelectorAll("[data-typed] .opt-row")].map(r => r.classList.contains("right")), [false, true]);
is("the code is in the question itself", !!qBox().querySelector("code"), true);
is("...with the code that was beside it", qBox().textContent.includes("const { price } = p;"), true);
is("...shown in the code font rather than as backticks", qBox().textContent.includes("```"), false);
is("...and what names it in the list ignores the code", items[0].querySelector(".ttl").textContent, "What is price after this line?");


// ── what the screen does not show you until you ask ──
// ── what a set is lives in a dialog you can open at any time ──
// It is not what anybody came to this screen to do: you set it when you make the set and once
// in a while after that, so it should not be taking up the rail you work in.
is("the rail holds the questions and nothing else", !!view.querySelector(".side .fgroup"), false);
is("the top says which set you are inside", view.querySelector("[data-settitle]").textContent, "Sprint 5");
view.querySelector("[data-settings]").click();
await tick(30);
const dlg = document.querySelector("dialog.dlg");
is("Settings opens a dialog", !!dlg, true);
is("...holding everything that is about the set rather than one question",
  [...dlg.querySelectorAll("[data-k]")].map(i => i.dataset.k), ["title", "description", "minutes", "hintPenalty"]);
// Typing the title there renames it at the top, with no Apply to press — the set saves itself.
const titleBox = dlg.querySelector("[data-k=title]");
titleBox.value = "Sprint 6";
titleBox.dispatchEvent(new window.Event("input", { bubbles: true }));
is("renaming it shows at once", view.querySelector("[data-settitle]").textContent, "Sprint 6");

// ── the settings ask one thing at a time ──
// There is no cost to set until hints are allowed, and no number to set until they cost
// something, so each answer decides whether the next question is worth asking.
const hints = dlg.querySelector("[data-hints]");
const costSwitch = dlg.querySelector("[data-hintcost]");
const costRow = dlg.querySelector("[data-costrow]"), costNum = dlg.querySelector("[data-costnum]");
const change = el => el.dispatchEvent(new window.Event("change", { bubbles: true }));
is("hints are allowed to begin with", hints.checked, true);
is("...so whether they cost marks is asked", costRow.hidden, false);
is("...and how many, because they do", costNum.hidden, false);
costSwitch.checked = false; change(costSwitch);
is("a hint that costs nothing has no number to set", costNum.hidden, true);
hints.checked = false; change(hints);
is("and with no hints at all, neither is asked", [costRow.hidden, costNum.hidden], [true, true]);
hints.checked = true; change(hints);
costSwitch.checked = true; change(costSwitch);
is("turning them back on asks again", [costRow.hidden, costNum.hidden], [false, false]);
dlg.querySelector("[data-close]").click();
await tick(30);
is("and closing it is only closing", !!document.querySelector("dialog.dlg"), false);


// ── typing in the question box renames it in the list, with no save needed ──
typeIn(qBox(), "Which of these is a **tuple**?");
is("the list follows what you type", view.querySelector('.qitem[data-id="q1"] .ttl').textContent, "Which of these is a tuple?");

// ── switching question keeps the list and swaps the form ──
view.querySelector('.qitem[data-id="q2"]').click();
await tick(20);
is("the second question opens", view.querySelector(".qitem.on").dataset.id, "q2");
is("its group is named for code", [...view.querySelectorAll(".fgroup > legend")]
  .map(l => (l.firstChild?.textContent || "").trim()).includes("Answer and checks"), true);
is("its label pill carries its kind", view.querySelector(".page-head .pill").className, "pill q-code");

off();

// ── the things you do rarely sit behind a ⋯ ──
// Save is pressed every minute; Delete set is pressed twice in a whole set's life. A row that
// gives them the same weight is a row you have to read every time.
const { mountMenu } = await import("../js/ui/menu.js");
mountMenu();

// ── it saves itself ──
// There is no Save to press. The word in the corner is the whole of the interface for it.
const bar = view.querySelector(".editor-top");
is("there is no Save button", !!view.querySelector("[data-save]"), false);
const state = view.querySelector("[data-state]");
await tick(1400);                                   // let anything typed earlier settle
// Saving is the ordinary case and says nothing. Only trouble gets words.
is("...and says nothing at all when there is nothing to do", state.textContent, "");
const openId = view.querySelector(".qitem.on").dataset.id;
typeIn(qBox(), "Changed, and never saved by hand");
is("typing puts it to work", state.textContent, "Saving…");
await tick(1400);
is("...and goes quiet again once it lands", state.textContent, "");
is("...in the store, not just on the page",
  (await store.getSet(setId)).questions.find(q => q.id === openId).prompt, "Changed, and never saved by hand");

const dot = bar.querySelector(".menu-dot"), pop = bar.querySelector(".menu-pop");
is("the rest are behind one button",
  [...pop.querySelectorAll("[role=menuitem]")].map(b => b.textContent.trim()),
  ["Download as CSV", "Duplicate set", "Delete set"]);
is("which starts shut", pop.hidden, true);
dot.click();
is("pressing it opens the menu", pop.hidden, false);
is("and a screen reader is told", dot.getAttribute("aria-expanded"), "true");
dot.click();
is("pressing it again shuts it", pop.hidden, true);

// One button per part instead of four, so a five-part set has five and not twenty.
const addDots = [...view.querySelectorAll(".addrow .menu-dot")];
is("each part has a single add button", addDots.length, view.querySelectorAll(".sec-row").length);
is("...and all four kinds are behind it, under their full names",
  [...view.querySelector(".addrow .menu-pop").querySelectorAll("[role=menuitem]")].map(b => b.textContent.trim()),
  ["Multiple choice", "Fill in the blanks", "Code", "Written answer"]);

const addPop = view.querySelector(".addrow .menu-pop");
addDots[0].click();
is("the add menu opens too", addPop.hidden, false);

// A button that has asked to be pressed a second time keeps its menu open, or the press it just
// asked for would have nowhere to land. Delete set is the one that does this.
const waiting = document.createElement("button");
waiting.setAttribute("role", "menuitem");
waiting.className = "armed";
addPop.append(waiting);
waiting.click();
await tick(20);
is("a button waiting for a second press holds its menu open", addPop.hidden, false);

const ordinary = document.createElement("button");
ordinary.setAttribute("role", "menuitem");
addPop.append(ordinary);
ordinary.click();
await tick(20);
is("an ordinary one closes it behind itself", addPop.hidden, true);
waiting.remove(); ordinary.remove();

addDots[0].click();
document.dispatchEvent(new window.KeyboardEvent("keydown", { key: "Escape" }));
is("Escape closes it", addPop.hidden, true);

// ── the questions are a rail of their own, and it folds ──
// A second rail beside the app's own, holding the set you are inside. While you are writing a
// long code question the form wants the width; when you want another question you want the
// rail back. Folded it keeps the question codes, which is the whole reason to unfold it.
is("the questions sit in a rail", !!view.querySelector(".editor-shell > .side .side-body"), true);
is("and the form is the column beside it", !!view.querySelector(".editor-shell > .editor-main > [data-form]"), true);

const root = document.documentElement;
const foldBtn = view.querySelector("[data-foldside]");
is("it starts open", root.dataset.qside, undefined);
foldBtn.click();
is("the toggle folds it away", root.dataset.qside, "mini");
is("and says what pressing it again will do", foldBtn.getAttribute("aria-label"), "Show the question list");
is("the choice is remembered", localStorage.getItem("checkpoint-qside"), "mini");
is("a screen reader is told it is shut", foldBtn.getAttribute("aria-expanded"), "false");
foldBtn.click();
is("pressing it again brings it back", root.dataset.qside, undefined);
is("...and that is remembered too", localStorage.getItem("checkpoint-qside"), "wide");

// Folded, every question is still one click away — that is what the codes are for.
foldBtn.click();
is("the codes survive the fold",
  [...view.querySelectorAll(".qitem .lab")].map(l => l.textContent), ["A1", "A2", "A3"]);
delete root.dataset.qside;

// ── what you do TO a question lives beside the list of questions ──
// The form is for writing one. Moving it, copying it and deleting it are things you do to an
// item in a list, so they are on the item in the list.
is("the form keeps only the button that is about writing",
  [...view.querySelectorAll(".ph-actions button")].map(b => b.textContent.trim()), ["Preview as a student"]);

is("every question carries its own ⋯", view.querySelectorAll(".qrow .menu-dot").length, 3);
const rowMenu = view.querySelector(".qrow .menu-pop");
is("...holding the four things that move or remove it",
  [...rowMenu.querySelectorAll("[role=menuitem]")].map(b => b.textContent.trim()),
  ["Move up", "Move down", "Duplicate", "Delete"]);
is("the first question cannot move up", rowMenu.querySelector('[data-qact="up"]').disabled, true);
is("...and the last cannot move down",
  [...view.querySelectorAll('.qrow [data-qact="down"]')].at(-1).disabled, true);

view.querySelector('.qrow [data-qact="dup"]').click();
await tick(30);
const titles = () => [...view.querySelectorAll(".qitem .ttl")].map(t => t.textContent);
is("duplicating adds one", view.querySelectorAll(".qitem").length, 4);
is("...directly after the one it copied", titles()[1], titles()[0]);
is("...and opens the copy rather than the original", view.querySelector(".qitem.on").dataset.id === "q1", false);

// Delete is the one thing on this screen you cannot undo, so it asks twice.
let del = view.querySelector('.qrow [data-qact="del"]');
del.click();
await tick(10);
is("deleting asks first", view.querySelectorAll(".qitem").length, 4);
is("...and says so on the button itself", del.textContent, "Click again to delete");
del.click();
await tick(30);
is("asked twice, it goes", view.querySelectorAll(".qitem").length, 3);

// ── the two ways saving itself goes wrong ──
// Everything above has re-drawn the form more than once, so take the live one.
const realSave = store.saveSet.bind(store);
const liveId = view.querySelector(".qitem.on").dataset.id;
const type = text => typeIn(qBox(), text);
const stateNow = () => view.querySelector("[data-state]").textContent;

// One. An edit made while a save is still in the air. Whatever happens underneath, what must
// come out at the end is the thing typed last — not whichever write happened to finish second.
let release = null;
store.saveSet = (id, data) => new Promise(r => { release = () => realSave(id, data).then(r); });
type("first");
await tick(1200);
is("a save is in the air", typeof release, "function");
type("second");                                    // ...and the next edit arrives mid-flight
is("and the page knows there is still work to do", stateNow(), "Saving…");
store.saveSet = realSave;
release();
await tick(1600);
is("the edit made mid-save is the one that survives",
  (await store.getSet(setId)).questions.find(q => q.id === liveId).prompt, "second");
is("...and it settles", stateNow(), "");

// Two. A save that does not land must not be reported as one that did, and must not turn a
// broken connection into a loop that retries and toasts for as long as it lasts.
store.saveSet = () => Promise.reject(new Error("no network"));
type("written while the network is down");
await tick(1400);
is("a save that fails says so", stateNow(), "Not saved");
let tries = 0;
store.saveSet = () => { tries++; return Promise.reject(new Error("no network")); };
await tick(2200);
is("...and does not sit there retrying by itself", tries, 0);

// It picks itself up on the next thing you do, with the words that never reached the store.
store.saveSet = realSave;
type("written once it is back");
await tick(1400);
is("the next edit tries again", stateNow(), "");
is("...and carries what was lost with it",
  (await store.getSet(setId)).questions.find(q => q.id === liveId).prompt, "written once it is back");

// ── finding one question among twenty-nine ──
// Only offered once the list is longer than you can take in at a glance, so a three-question
// set does not get a search box it will never need.
is("a short set needs no search box", !!view.querySelector("[data-find]"), false);

{
  const many = { title: "Long one", minutes: 40, ownerUid: uid, sections: [{ id: "s1", title: "Part A" }, { id: "s2", title: "Part B" }],
    questions: Array.from({ length: 10 }, (_, i) => ({ id: "n" + i, section: i < 6 ? "s1" : "s2", type: "mcq",
      prompt: i === 3 ? "Something about recursion" : "Question number " + i, options: ["a", "b"], answer: 0, points: 1 })) };
  const bigId = await store.saveSet(null, many);
  const off2 = editor.mount(view, ctx, bigId);
  await tick(200);
  const find = view.querySelector("[data-find]");
  is("a long one gets one", !!find, true);
  is("...showing everything to start with", view.querySelectorAll(".qrow:not([hidden])").length, 10);

  find.value = "recursion";
  find.dispatchEvent(new window.Event("input", { bubbles: true }));
  is("typing narrows it to what matches", view.querySelectorAll(".qrow:not([hidden])").length, 1);
  is("...and hides a part with nothing left in it",
    [...view.querySelectorAll(".part")].map(p => p.hidden), [false, true]);
  // "Add a question" under a list showing only some of them reads like it would add one of those.
  is("...and hides adding while it is filtered",
    [...view.querySelectorAll(".addrow")].every(a => a.hidden), true);

  find.value = "nothing like this";
  find.dispatchEvent(new window.Event("input", { bubbles: true }));
  is("a search that matches nothing says so", view.querySelector("[data-nofind]").hidden, false);

  find.value = "";
  find.dispatchEvent(new window.Event("input", { bubbles: true }));
  is("clearing it puts everything back", view.querySelectorAll(".qrow:not([hidden])").length, 10);
  is("...including the way to add one", [...view.querySelectorAll(".addrow")].every(a => a.hidden), false);
  off2();
}
