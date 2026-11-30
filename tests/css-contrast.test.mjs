// Can you read it.
//
// This is the bill neumorphism sends. The whole look depends on the page, the panels and the
// controls all being the same colour, which means every scrap of contrast in the app now comes
// from the text itself — and the material moved: light went from near-white to a mid grey and
// dark came up off near-black, so every pair in here was re-decided at once.
//
// Thirty people read this screen for forty-five minutes under whatever lighting the room has,
// and some of them are reading it on a projector. So the numbers are checked rather than
// eyeballed, in both themes, against WCAG AA: 4.5:1 for anything you read, 3:1 for a line or a
// glyph that only has to be seen. Nothing here is decoration.
import { is } from "./helpers.mjs";
import { readFileSync } from "node:fs";

const src = readFileSync(new URL("../css/tokens.css", import.meta.url), "utf8");
const block = re => Object.fromEntries([...(src.match(re) || [""])[0]
  .matchAll(/(--[\w-]+):\s*(#[0-9a-fA-F]{6})/g)].map(m => [m[1], m[2]]));
const common = block(/does not change with the theme[\s\S]*?\n\}/);
const themes = {
  light: { ...common, ...block(/colour, light[\s\S]*?\n\}/) },
  dark: { ...common, ...block(/\[data-theme="dark"\][\s\S]*?\n\}/) },
};

const channel = v => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const luminance = hex => {
  const [r, g, b] = [1, 3, 5].map(i => channel(parseInt(hex.slice(i, i + 2), 16) / 255));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a, b) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

// read: text somebody has to take meaning from. seen: a rule, a dot, a disabled glyph.
const pairs = [
  ["body text", "--on-surface", "--surface", "read"],
  ["the grey explaining line under a heading", "--on-surface-variant", "--surface", "read"],
  ["text in a field or a sunken panel", "--on-surface", "--surface-container-low", "read"],
  ["grey text in a field", "--on-surface-variant", "--surface-container-low", "read"],
  ["the one button the screen wants pressed", "--on-primary", "--primary", "read"],
  ["a link, and anything in the accent", "--primary", "--surface", "read"],
  ["a tonal button", "--on-secondary-container", "--secondary-container", "read"],
  ["a right answer", "--on-success-container", "--success-container", "read"],
  ["a wrong answer", "--on-error-container", "--error-container", "read"],
  ["a hint, and anything it costs", "--on-warning-container", "--warning-container", "read"],
  ["a multiple-choice question", "--on-info-container", "--info-container", "read"],
  ["a written question", "--on-tertiary-container", "--tertiary-container", "read"],
  ["a hairline or a waiting glyph", "--outline", "--surface", "seen"],
  // The strong colours, written straight onto the page: "correct", "wrong", what a hint costs,
  // and the band down the edge of a question saying what kind it is. These are the pairs that
  // were broken before the colours became part of the theme.
  ["the word \u201ccorrect\u201d", "--success", "--surface", "read"],
  ["the word \u201cwrong\u201d", "--error", "--surface", "read"],
  ["what a hint costs", "--warning", "--surface", "read"],
  ["the edge of a multiple-choice question", "--info", "--surface", "read"],
  ["the edge of a written question", "--tertiary", "--surface", "read"],
  // ...and the same colours used the other way round, as a fill with something written on them.
  ["a tick on a green fill", "--on-success", "--success", "read"],
  ["the count of people waiting", "--on-warning", "--warning", "read"],
  ["white on the information colour", "--on-info", "--info", "read"],
];

const failures = [];
for (const [name, theme] of Object.entries(themes)) {
  for (const [what, fg, bg, kind] of pairs) {
    const floor = kind === "read" ? 4.5 : 3;
    const got = contrast(theme[fg], theme[bg]);
    if (!(got >= floor)) failures.push(`${name}: ${what} — ${got.toFixed(2)}:1, needs ${floor}:1`);
  }
}
is("every pair of colours in the app clears WCAG AA, in both themes", failures, []);

// The material itself has to stay in the middle. Light that drifts towards white, or dark that
// drifts towards black, leaves the highlight or the shadow with nowhere to go, and the panels
// quietly flatten out into the page — which is the failure this design cannot survive.
for (const [name, theme] of Object.entries(themes)) {
  const page = luminance(theme["--surface"]);
  is(`${name} keeps room for both a highlight and a shadow`,
    luminance(theme["--neu-light"]) > page && luminance(theme["--neu-dark"]) < page, true);
}
