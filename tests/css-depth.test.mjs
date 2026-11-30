// Neumorphism, and the two ways it goes wrong.
//
// The look is made entirely of light: nothing on these pages is a different colour from the
// page it sits on, so a panel is told apart from the page by a shadow down-right and a highlight
// up-left, and a field by the same pair reversed. That is lovely when it holds together and
// unreadable when it does not, and it stops holding together in exactly two ways.
//
//   It goes muddy. Somebody adds a shadow by hand, with its own blur and its own idea of where
//   the light is. Two elements then disagree about where the lamp is and the illusion dies. So
//   depth may only come from the scale in base.css — plus rings and halos, which are flat.
//
//   It goes flat. Everything ends up at the same height, and a screen where every panel is
//   equally raised has no focus at all, which is the complaint this design was built to answer.
//   So the heights have to stay distinct, and a thing you can press has to have a pressed state:
//   a button that does not go down under the pointer is just a grey rectangle.
import { is } from "./helpers.mjs";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const dir = new URL("../css/", import.meta.url).pathname;
const css = Object.fromEntries(readdirSync(dir).filter(f => f.endsWith(".css"))
  .map(f => [f, readFileSync(join(dir, f), "utf8")]));
const all = Object.values(css).join("\n");
const noComments = t => t.replace(/\/\*[\s\S]*?\*\//g, "");

// ── the two lights, in every theme ──
// A token defined for light and forgotten in one of the two dark blocks is the worst kind of
// bug here: the app looks right until somebody's laptop is set to dark, and then a whole screen
// loses its shadows at once, because an undefined var() drops the property rather than erroring.
const blocks = {
  light: (css["tokens.css"].match(/colour, light[\s\S]*?\n\}/) || [""])[0],
  "the dark toggle": (css["tokens.css"].match(/\[data-theme="dark"\]\s*\{[\s\S]*?\n\}/) || [""])[0],
  "dark from the device": (css["tokens.css"].match(/prefers-color-scheme: dark[\s\S]*?\n  \}/) || [""])[0],
};
for (const [name, text] of Object.entries(blocks)) {
  is(`${name} defines both lights`, /--neu-light:/.test(text) && /--neu-dark:/.test(text), true);
}
const names = t => new Set([...t.matchAll(/(--[\w-]+)\s*:/g)].map(m => m[1]));
const lightNames = names(blocks.light);
is("every theme block defines the same names", Object.entries(blocks)
  .flatMap(([n, t]) => [...lightNames].filter(k => !names(t).has(k)).map(k => `${n}: ${k}`)), []);

// ── depth comes off the scale, or it is a ring ──
// A ring (0 0 0 Npx) and a halo have no direction, so they cannot disagree with the light.
// The header is the one hand-made shadow in the app: it is a plate laid over the page rather
// than a block cut out of it, so it casts downwards only and has to say so itself.
const OWN_SHADOW = [".top"];
const strays = [];
for (const [f, raw] of Object.entries(css)) {
  for (const m of noComments(raw).matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const sel = m[1].trim().split(/\s+/).join(" ");
    for (const d of m[2].matchAll(/box-shadow\s*:\s*([^;]+)/g)) {
      const v = d[1].trim();
      if (v === "none" || /var\(--(lift|press|bevel)/.test(v)) continue;
      if (/^(inset )?0 0 0 /.test(v)) continue;            // a ring or a halo
      if (OWN_SHADOW.includes(sel)) continue;
      strays.push(`${f}: ${sel} — ${v}`);
    }
  }
}
is("no shadow is drawn by hand", strays, []);

// ── a panel is lit, or it is outlined, never both ──
// Two edges describing the same boundary fight, and the hard one always wins — which is how a
// design made of light ends up looking like a design made of boxes.
const doubled = [];
for (const [f, raw] of Object.entries(css)) {
  for (const m of noComments(raw).matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const body = m[2];
    if (!/box-shadow\s*:\s*[^;]*var\(--(lift|press)/.test(body)) continue;
    // A band of colour down one side is a label, not an outline, so a single edge is fine.
    if (/(^|[;{\s])border\s*:\s*[1-9]/.test(body)) doubled.push(`${f}: ${m[1].trim()}`);
  }
}
is("nothing is both outlined and lit", doubled, []);

// ── the page is not one flat grey ──
const base = css["base.css"];
is("the page carries a wash of the brand colours", /--wash:[\s\S]*?radial-gradient/.test(base), true);
is("and it stays put while the page scrolls", /body \{[^}]*background-attachment: fixed/s.test(base), true);
is("a raised face catches more light than a flat fill", /--panel:\s*linear-gradient/.test(base), true);

// ── anything you can press, presses ──
// This is the whole reason to build a screen this way. If it is lost, the style is costing
// contrast and paying nothing back.
const presses = noComments(all);
for (const [what, sel] of [
  ["a button", "\\.btn:active:not\\(:disabled\\)"],
  ["an icon button", "\\.icon-btn:active:not\\(:disabled\\)"],
  ["an answer you choose", "\\.opt\\[aria-pressed=\"true\"\\]"],
  ["the question you are on", "\\.qb\\.now"],
  ["the question being edited", "\\.qitem\\.on"],
  ["the tab you are looking at", '\\.tab\\[aria-selected="true"\\], \\.tab\\.on'],
]) {
  is(`${what} goes down when it is pressed`,
    new RegExp(sel + "\\s*\\{[^}]*var\\(--press-", "s").test(presses), true);
}

// ── depth is rationed ──
// This is the rule the first attempt at this design did not have, and it is the one that
// matters: give every button, field group, disclosure and status chip a shadow of its own and
// the screen turns to gravel — not because any one of them is wrong, but because light only
// tells you something when most things are not catching any. These are the controls that were
// decided to be flat, and they have to stay flat.
const resting = sel => {
  const m = noComments(all).match(new RegExp("(^|\\n)" + sel + "\\s*\\{([^}]*)\\}", "s"));
  return m ? m[2] : null;
};
for (const [what, sel] of [
  ["a button that is not the main action", "\\.btn\\.ghost"],
  ["an icon button", "\\.icon-btn"],
  ["a status chip", "\\.chip"],
  ["a line of help text", "\\.help"],
  ["how hard a question turned out to be", "\\.dq"],
  ["what one student typed", "\\.ans"],
]) {
  const body = resting(sel);
  is(`${what} is flat`, body !== null && !/box-shadow\s*:\s*[^;]*var\(--(lift|press|bevel)/.test(body), true);
}

// And a budget, so the next thing that wants a shadow has to take it from something else.
// If this fails, the question is not "raise the number" — it is which of these has stopped
// being a panel, a field, the one button the screen wants pressed, or something that floats.
const RAISED = 17;
const lifted = [...noComments(all).matchAll(/([^{}]+)\{[^{}]*box-shadow\s*:\s*[^;}]*var\(--lift-/g)]
  .map(m => m[1].trim().split(/\s+/).join(" "))
  .filter(sel => !/:(hover|active|focus)/.test(sel));
is(`at most ${RAISED} things stand off the page at rest`,
  lifted.length <= RAISED || lifted, true);

// ── and the heights stay apart ──
const hero = [...noComments(all).matchAll(/([^{}]+)\{[^{}]*var\(--lift-3\)[^{}]*\}/g)]
  .map(m => m[1].trim().split(/\s+/).join(" ")).sort();
is("only the thing you came to do, and the things that float over it, stand highest",
  hero, [".qcard", ".qform", ".session", ".sheet", ".skip", ".toast", "dialog.dlg"]);

// ── one colour per kind of question, carried everywhere that question appears ──
// The chip in the tray, the edge of its row and the band over the form all read one variable,
// so they cannot drift apart and no hue is written down twice.
for (const [where, sel] of [["on the student's card", "\\.qcard"], ["in the editor's list", "\\.qitem"],
                            ["across the top of the form", "\\.qform"]]) {
  const kinds = ["mcq", "blanks", "code", "subjective"]
    .filter(k => new RegExp(sel + ":has\\(\\.q-" + k + "\\)[^{]*\\{[^}]*--qtone", "s").test(noComments(all)));
  is(`all four kinds have a colour ${where}`, kinds.length, 4);
}
