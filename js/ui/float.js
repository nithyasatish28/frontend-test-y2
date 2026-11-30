// Putting a panel beside the thing that opened it.
//
// Both the "i" and the ⋯ menu live inside panes that scroll — the question editor's rail has
// overflow on it — and an absolutely positioned child of a box with overflow is clipped by that
// box. So the menu under a part lost its left half to the edge of the rail, and the "i" beside
// "Part marks" lost the right half of every line of its text.
//
// position:fixed is the way out: it takes the panel out of the pane altogether. The cost is
// that fixed coordinates are viewport coordinates, so the panel's place has to be worked out
// each time it opens, and it has to be put away again as soon as anything moves underneath it.
const PAD = 8;   // never closer than this to an edge of the screen
const GAP = 6;   // between the button and the panel it opened

export function place(panel, anchor) {
  // It has to be laid out to be measured, so it is shown and hidden within the one frame.
  panel.hidden = false;
  panel.style.visibility = "hidden";
  panel.style.position = "fixed";
  panel.style.left = "0px";
  panel.style.top = "0px";

  const at = anchor.getBoundingClientRect();
  const w = panel.offsetWidth, h = panel.offsetHeight;
  const vw = window.innerWidth || 0, vh = window.innerHeight || 0;

  // Hangs to the right of the button, unless that would run off the screen — then it hangs the
  // other way, from the button's right edge, which reads better than being shoved against the
  // edge of the window.
  let left = at.left;
  if (left + w > vw - PAD) left = at.right - w;
  left = Math.min(Math.max(PAD, left), Math.max(PAD, vw - w - PAD));

  // Below the button, or above it when there is no room below.
  let top = at.bottom + GAP;
  if (top + h > vh - PAD) {
    const above = at.top - GAP - h;
    top = above >= PAD ? above : Math.max(PAD, vh - h - PAD);
  }
  // And the same clamp the left edge gets. A button can be scrolled off the top of its own
  // pane while still being clickable — the rail scrolls — and then "just below it" is above
  // the window, where the panel cannot be read or reached.
  top = Math.min(Math.max(PAD, top), Math.max(PAD, vh - h - PAD));

  panel.style.left = `${Math.round(left)}px`;
  panel.style.top = `${Math.round(top)}px`;
  panel.style.visibility = "";
}

// A panel pinned to the viewport does not follow the thing it belongs to, so the moment anything
// scrolls or the window changes size it is pointing at nothing. Put it away instead of letting
// it drift. Capture, because the scrolling is usually a pane rather than the page.
export function closeOnMove(shutAll) {
  document.addEventListener("scroll", () => shutAll(null), { capture: true, passive: true });
  window.addEventListener("resize", () => shutAll(null), { passive: true });
}
