// Can you read it.
//
// Four kinds of question now carry four colours on the question-set cards, which is the whole
// point — the shape of a set is something you see rather than something you read. But a soft
// tint with soft text on it is exactly how a palette stops being legible, and it goes wrong
// quietly: it looks fine on the screen it was picked on and fails on a projector, at an angle,
// or to anyone whose colour vision is not the designer's.
//
// So the pairs are measured rather than eyeballed, against WCAG AA — 4.5:1 for text. This
// covers the colours the cards introduced and the everyday text they sit beside. It does not
// try to audit the whole deployed palette; it holds the ground that was added.
import { is } from "./helpers.mjs";
import { readFileSync } from "node:fs";

const src = readFileSync(new URL("../css/base.css", import.meta.url), "utf8");
const tok = Object.fromEntries([...src.matchAll(/(--[\w-]+):\s*(#[0-9a-fA-F]{6})/g)].map(m => [m[1], m[2]]));

const channel = v => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const luminance = hex => {
  const [r, g, b] = [1, 3, 5].map(i => channel(parseInt(hex.slice(i, i + 2), 16) / 255));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a, b) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

const pairs = [
  ["body text on a card", "--ink", "--card"],
  ["body text on the page", "--ink", "--paper"],
  ["the grey under a heading", "--muted", "--card"],
  ["the same grey on the page", "--muted", "--paper"],
  ["a link, and anything in the accent", "--accent", "--card"],
  // The four chips. --hint-ink exists because --hint itself only reaches 3.75:1 on --hint-soft,
  // and --note/--note-soft exist because this palette had three soft families and needs four.
  ["the multiple-choice count", "--wip-ink", "--wip"],
  ["the blanks count", "--hint-ink", "--hint-soft"],
  ["the code count", "--accent", "--accent-soft"],
  ["the written count", "--note", "--note-soft"],
];

const failures = [];
for (const [what, fg, bg] of pairs) {
  if (!tok[fg] || !tok[bg]) { failures.push(`${what} — ${tok[fg] ? bg : fg} is not defined`); continue; }
  const got = contrast(tok[fg], tok[bg]);
  if (!(got >= 4.5)) failures.push(`${what} — ${got.toFixed(2)}:1, needs 4.5:1`);
}
is("every colour pair on a question-set card clears WCAG AA", failures, []);

// The four chips must stay four. Two kinds sharing a colour is worse than no colour at all,
// because it says the two are the same thing.
const chips = ["--wip", "--hint-soft", "--accent-soft", "--note-soft"].map(k => tok[k]);
is("no two kinds of question wear the same colour", new Set(chips).size, 4);
