// Where a popover lands.
//
// The "i" panels and the ⋯ menus are pinned to the viewport rather than to the button that
// opened them, because both live inside panes that scroll and an absolutely positioned child of
// a scrolling pane is clipped by it. That was the bug: the menu under a part lost its left half
// to the edge of the rail, and the "i" beside "Part marks" lost the right half of every line.
//
// The cost of position:fixed is arithmetic, and arithmetic is the kind of thing that is right
// on the screen it was written on and wrong near an edge. jsdom has no layout, so this drives
// the sums directly with the geometry a browser would have handed them.
import { is, fakeDom } from "./helpers.mjs";

await fakeDom("");
const { place } = await import("../js/ui/float.js");
Object.defineProperty(window, "innerWidth", { value: 1000, configurable: true });
Object.defineProperty(window, "innerHeight", { value: 800, configurable: true });

const at = (left, top, w = 30, h = 20) =>
  ({ getBoundingClientRect: () => ({ left, right: left + w, top, bottom: top + h }) });
const panel = (w, h) => ({ hidden: true, style: {}, offsetWidth: w, offsetHeight: h });
const put = (anchor, p) => { place(p, anchor); return { left: p.style.left, top: p.style.top }; };

// Room everywhere: directly under the button, hanging to the right of it.
is("with room, it sits under the button", put(at(100, 200), panel(200, 100)), { left: "100px", top: "226px" });

// Near the right edge it hangs the other way, from the button's right — which reads better than
// being shoved flat against the side of the window.
is("near the right edge it hangs the other way", put(at(900, 200), panel(200, 100)).left, "730px");

// No room below, so it goes above rather than off the bottom.
is("with no room below, it goes above", put(at(100, 700), panel(200, 100)).top, "594px");

// Taller than the space either way: it stops at the bottom edge rather than running past it.
is("too tall for either side, it stops at the edge", put(at(100, 20), panel(200, 780)).top, "12px");

// Wider than the screen. The clamp has to survive its own arithmetic going negative.
is("wider than the screen, it still starts on screen", put(at(100, 200), panel(1200, 100)).left, "8px");

// Nothing may ever be placed off the top or the left, whatever it is asked to do.
const corners = [at(0, 0), at(995, 795), at(-50, -50), at(1200, 900)];
const offScreen = corners.map(a => put(a, panel(300, 200)))
  .filter(p => parseInt(p.left, 10) < 8 || parseInt(p.top, 10) < 8);
is("no corner of the screen puts it out of reach", offScreen, []);

// It has to be laid out to be measured, so place() shows it — and must leave it visible.
const p = panel(200, 100);
place(p, at(100, 200));
is("it is shown", p.hidden, false);
is("...and not left invisible after being measured", p.style.visibility, "");
