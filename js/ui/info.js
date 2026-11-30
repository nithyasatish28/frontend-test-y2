// An explanation that waits to be asked for.
//
// Pages used to carry their explanations as a paragraph under the heading, which means everyone
// reads them every time, for ever, to learn something once — and the paragraph crowds out the
// thing the page is actually for. This puts the same words behind a small "i": invisible to the
// person who already knows, one click away for the person who does not.
//
// It is a button and a panel rather than a title="" attribute, because a tooltip cannot be
// reached by keyboard, does not appear on a touch screen, and cannot be read aloud.
import { esc } from "../lib/util.js";
import { place, closeOnMove } from "./float.js";

let seq = 0;

// The markup for one dot. `text` is plain text and is escaped here, so no caller can put markup
// into a page through it.
export const info = (text, label = "More about this") => {
  const id = "info" + (++seq);
  return `<span class="info"><button class="info-dot" type="button" aria-expanded="false" aria-controls="${id}"` +
    ` aria-label="${esc(label)}">i</button><span class="info-pop" id="${id}" role="note" hidden>${esc(text)}</span></span>`;
};

// One listener for the whole page. Views are drawn and redrawn as you move between tabs, so
// nothing here may hold on to a particular dot — it all works off the event's own target.
export function mountInfo() {
  const shut = pop => {
    pop.hidden = true;
    pop.previousElementSibling?.setAttribute("aria-expanded", "false");
  };
  const shutAll = keep => document.querySelectorAll(".info-pop:not([hidden])")
    .forEach(p => { if (p !== keep) shut(p); });

  document.addEventListener("click", e => {
    const dot = e.target.closest(".info-dot");
    // Clicking anywhere else puts them all away, including inside an open one's own text.
    if (!dot) { if (!e.target.closest(".info-pop")) shutAll(null); return; }
    // A dot can sit inside a link — the card for a question set, say — and pressing it must
    // explain the thing, not open it.
    e.preventDefault();
    e.stopPropagation();
    const pop = dot.nextElementSibling;
    const opening = pop.hidden;
    shutAll(pop);
    if (opening) place(pop, dot); else pop.hidden = true;
    dot.setAttribute("aria-expanded", String(opening));
  });
  document.addEventListener("keydown", e => { if (e.key === "Escape") shutAll(null); });
  closeOnMove(shutAll);
}
