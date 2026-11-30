// The instructor page's rail: wide, narrow, or — on a small screen — a drawer.
//
// Two states, deliberately kept apart. data-nav="mini" is the desktop one, where the rail
// shrinks to its icons and stays on screen; it is remembered, because it is a preference about
// how you like to work. data-drawer="open" is the small-screen one, where there is no room for
// a rail at all and it slides over the page instead; it is never remembered, because nobody
// wants to come back to a menu sitting open over the thing they were reading.
import { el } from "../lib/util.js";

const KEY = "checkpoint-nav";

export function mountNav() {
  const root = document.documentElement;
  const fold = el("navToggle"), open = el("navOpen"), scrim = el("navScrim"), nav = el("nav");

  // ── wide or narrow, and remembered ──
  const say = () => {
    const mini = root.dataset.nav === "mini";
    const label = mini ? "Expand the menu" : "Collapse the menu";
    fold?.setAttribute("aria-label", label);
    fold?.setAttribute("title", label);
  };
  say();
  fold?.addEventListener("click", () => {
    const mini = root.dataset.nav === "mini";
    if (mini) delete root.dataset.nav; else root.dataset.nav = "mini";
    try { localStorage.setItem(KEY, mini ? "wide" : "mini"); } catch {}
    say();
  });

  // ── the drawer ──
  const shut = () => {
    if (root.dataset.drawer !== "open") return;
    delete root.dataset.drawer;
    if (scrim) scrim.hidden = true;
    open?.setAttribute("aria-expanded", "false");
    open?.focus();
  };
  open?.addEventListener("click", () => {
    if (root.dataset.drawer === "open") return shut();
    root.dataset.drawer = "open";
    if (scrim) scrim.hidden = false;
    open.setAttribute("aria-expanded", "true");
    // Land on the first thing in the menu, so a keyboard gets there without tabbing the page.
    nav?.querySelector(".tab:not([hidden])")?.focus();
  });
  scrim?.addEventListener("click", shut);
  // Going somewhere closes it: on a phone the drawer covers what you just asked for.
  nav?.addEventListener("click", e => { if (e.target.closest("a")) shut(); });
  addEventListener("keydown", e => { if (e.key === "Escape") shut(); });
}
