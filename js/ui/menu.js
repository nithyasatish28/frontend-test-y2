// A button that hides the things you do rarely.
//
// A row of four buttons gives the same weight to Save, which you press every minute, as to
// Delete set, which you press twice in a set's whole life. This keeps the common one out in the
// open and folds the rest behind a "⋯" — the ordinary way of saying "there is more here, but
// not often". The same piece builds the add-a-question button under each part, where one
// trigger replaces four buttons repeated down the whole rail.
import { esc } from "../lib/util.js";
import { place, closeOnMove } from "./float.js";

let seq = 0;

// `items` is markup: buttons carrying whatever data attributes their page already wires up, so
// moving one into a menu changes where it sits and nothing else about it.
export const menu = (items, label = "More", trigger = "⋯", cls = "icon-btn") => {
  const id = "menu" + (++seq);
  return `<span class="menu"><button class="${cls} menu-dot" type="button" aria-haspopup="true"` +
    ` aria-expanded="false" aria-controls="${id}" aria-label="${esc(label)}" title="${esc(label)}">${trigger}</button>` +
    `<div class="menu-pop" id="${id}" role="menu" hidden>${items}</div></span>`;
};

// One listener for the page. Menus are drawn and thrown away with every view, so nothing here
// holds on to a particular one.
export function mountMenu() {
  const shut = pop => {
    pop.hidden = true;
    pop.previousElementSibling?.setAttribute("aria-expanded", "false");
  };
  const shutAll = keep => document.querySelectorAll(".menu-pop:not([hidden])")
    .forEach(p => { if (p !== keep) shut(p); });

  document.addEventListener("click", e => {
    const dot = e.target.closest(".menu-dot");
    if (dot) {
      e.preventDefault();
      const pop = dot.nextElementSibling, opening = pop.hidden;
      shutAll(pop);
      if (opening) place(pop, dot); else pop.hidden = true;
      dot.setAttribute("aria-expanded", String(opening));
      return;
    }
    const pop = e.target.closest(".menu-pop");
    if (!pop) { shutAll(null); return; }
    const item = e.target.closest("[role=menuitem]");
    if (!item) return;
    // Let the item's own handler run first, then close. A button that asks to be pressed twice
    // — Delete set does — has turned itself .armed by now, and shutting the menu under it would
    // throw the second press away along with the question it just asked.
    setTimeout(() => { if (!item.classList.contains("armed")) shutAll(null); }, 0);
  });
  // On the document rather than the window: keydown reaches it either way, and this is the one
  // of the two that every harness and every page definitely has.
  document.addEventListener("keydown", e => { if (e.key === "Escape") shutAll(null); });
  closeOnMove(shutAll);
}
