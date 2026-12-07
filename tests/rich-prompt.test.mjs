// The question box shows a code face instead of the marks that produce it. What it stores is
// still the Markdown the rest of the app reads, so the two must agree in both directions.
import { is, fakeDom } from "./helpers.mjs";
await fakeDom(`<div id="host"></div>`);
const { toHtml, toMarkdown, mountRich } = await import("../js/admin/rich-prompt.js");

const host = document.getElementById("host");
const round = md => { const d = document.createElement("div"); d.innerHTML = toHtml(md); return toMarkdown(d); };

is("words in a code face come from backticks",
  toHtml("Finish it: `const total = __1__ + 1;`"),
  'Finish it: <code>const total = __1__ + 1;</code>');
is("and go back to them", round("Finish it: `const total = __1__ + 1;`"), "Finish it: `const total = __1__ + 1;`");
is("plain words are left alone", round("The capital of France is __1__."), "The capital of France is __1__.");
is("a blank inside the code face survives the trip", round("Fill `x = __1__` in"), "Fill `x = __1__` in");

// A set written when blanks had a code box of their own has a fenced block in its question.
// It is code, so it wears the code face — and it must still be a fenced block when saved, with
// its language, or a Python question would start being coloured as JavaScript.
const fenced = "Name it __1__.\n\n```python\nfor __2__ in range(3):\n    print(__3__)\n```";
is("an older fenced block is one run of the code face",
  (toHtml(fenced).match(/<code[^>]*>/g) || []).length, 1);
is("...and comes back out as the same block", round(fenced), fenced);

is("nothing is mistaken for markup", toHtml("a < b && c > d"), "a &lt; b &amp;&amp; c &gt; d");

/* ── the box itself ── */
let saw = null;
const box = mountRich(host, { value: "Write `code` here", onChange: md => (saw = md), label: "The question" });
is("it is somewhere to type", host.querySelector(".richbox").getAttribute("contenteditable"), "true");
is("a screen reader is told what it is", [box.el.getAttribute("role"), box.el.getAttribute("aria-label")], ["textbox", "The question"]);
is("the code face is shown, not the backticks", box.el.querySelector("code").textContent, "code");
is("and the backticks are nowhere on screen", box.el.textContent.includes("`"), false);

/* ── the buttons sit on the box, and say when the font is on ── */
// The box asks each button whether it is on as soon as it is drawn — before the caller has
// had the chance to hold on to the box. A button that answers with it must cope with that.
let tooled = null;
tooled = mountRich(document.createElement("div"), {
  value: "plain `code` plain", label: "Q",
  tools: [{ key: "codefont", label: "Code font", active: () => !!tooled?.inCode(), onClick: () => tooled.toggleCode() }],
});
is("the button is on the box, above what it acts on",
  tooled.el.previousElementSibling.classList.contains("rich-tools"), true);
const btn = tooled.el.parentElement.querySelector(".rt");
is("and starts off", btn.getAttribute("aria-pressed"), "false");
// Pressing it must not steal the selection it was pressed to act on.
const down = new window.MouseEvent("mousedown", { bubbles: true, cancelable: true });
btn.dispatchEvent(down);
is("pressing it does not take the focus out of the box", down.defaultPrevented, true);

box.el.append(document.createTextNode(" and __1__"));
box.el.dispatchEvent(new window.Event("input"));
is("typing reports Markdown back", saw, "Write `code` here and __1__");

// Pressing the button inside a run of code face turns it off again, like a font.
const r = document.createRange();
r.setStart(box.el.querySelector("code").firstChild, 1);
r.collapse(true);
const sel = window.getSelection(); sel.removeAllRanges(); sel.addRange(r);
is("with the cursor in it, the button knows the font is on", box.inCode(), true);

// Nothing selected means "what I type next", as a font button does. The trap it has to get
// people out of is the caret at the end of a code run: everything typed there keeps coming
// out as code, and the way out must not be to destroy the code already written.
box.toggleCode();
is("pressing it there leaves the code where it is", !!box.el.querySelector("code"), true);
is("...and steps the cursor out, so the next words are ordinary ones", box.inCode(), false);

// Selecting the words and pressing it is the other thing it does: take the font off them.
const r2 = document.createRange();
r2.selectNodeContents(box.el.querySelector("code"));
sel.removeAllRanges(); sel.addRange(r2);
box.toggleCode();
is("selecting them and pressing it takes the font off", !!box.el.querySelector("code"), false);
is("...and the Markdown loses its backticks with it", saw, "Write code here and __1__");
is("...and the element is gone with it", !!box.el.querySelector("code"), false);

/* ── turning it on with nothing selected, and off again ── */
// This is the ordinary way a font button is used: press it, type, press it again.
let typed = null;
// Attached to the page: a selection cannot be put in a tree that is not in the document.
const liveHost = document.createElement("div"); document.body.append(liveHost);
const live = mountRich(liveHost, { value: "say ", onChange: md => (typed = md) });
const end = document.createRange();
end.setStart(live.el.firstChild, 4); end.collapse(true);
sel.removeAllRanges(); sel.addRange(end);

live.toggleCode();
is("pressing it with nothing selected turns it on", live.inCode(), true);
// ...and what gets typed from there is code.
const run = live.el.querySelector("code");
run.textContent = run.textContent + "total";
live.el.dispatchEvent(new window.Event("input"));
is("what is typed next comes out in the code font", typed, "say `total`");
is("the space that holds the cursor is not part of it", typed.includes("\u200B"), false);

const back = document.createRange();
back.setStart(run.firstChild, run.firstChild.length); back.collapse(true);
sel.removeAllRanges(); sel.addRange(back);
live.toggleCode();
is("pressing it again turns it off", live.inCode(), false);
is("...and what was written in it stays written", typed, "say `total`");

// Turned on and then off with nothing typed leaves nothing behind.
const spareHost = document.createElement("div"); document.body.append(spareHost);
const spare = mountRich(spareHost, { value: "nothing here" });
const caret = document.createRange();
caret.setStart(spare.el.firstChild, 7); caret.collapse(true);
sel.removeAllRanges(); sel.addRange(caret);
spare.toggleCode();
spare.toggleCode();
is("an empty one is not left lying in the box", !!spare.el.querySelector("code"), false);

// What a browser does that jsdom does not: a caret in an empty text node after the run is not
// somewhere it will stand, so it goes back into the code and the next words come out as code
// again — the button looks dead. Stepping out has to leave a real character behind the caret.
const outHost = document.createElement("div"); document.body.append(outHost);
const stepper = mountRich(outHost, { value: "say " });
const tip = document.createRange();
tip.setStart(stepper.el.firstChild, 4); tip.collapse(true);
sel.removeAllRanges(); sel.addRange(tip);
stepper.toggleCode();
const arm = stepper.el.querySelector("code");
arm.textContent += "go";
stepper.el.dispatchEvent(new window.Event("input"));
const tail = document.createRange();
tail.setStart(arm.firstChild, arm.firstChild.length); tail.collapse(true);
sel.removeAllRanges(); sel.addRange(tail);
stepper.toggleCode();
const at = window.getSelection().getRangeAt(0);
is("stepping out puts the cursor in ordinary text, not in the run", at.startContainer.nodeType, 3);
is("...outside the code, not at the end of it", at.startContainer.parentNode.nodeName, "DIV");
is("...with a character behind it to stand on", at.startOffset > 0, true);
