// Every colour, font and radius now comes from a variable. A name that doesn't exist fails
// silently in CSS — the property is simply dropped and the element renders with whatever it
// inherited, which usually means black text on a black panel in one theme only. Nothing in the
// test suite opens a browser, so this reads the stylesheets instead.
import { is } from "./helpers.mjs";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const dir = new URL("../css/", import.meta.url).pathname;
const files = readdirSync(dir).filter(f => f.endsWith(".css"));
const css = Object.fromEntries(files.map(f => [f, readFileSync(join(dir, f), "utf8")]));
const all = Object.values(css).join("\n");

is("the token sheet is there", files.includes("tokens.css"), true);

// everything defined anywhere
const defined = new Set([...all.matchAll(/(--[\w-]+)\s*:/g)].map(m => m[1]));
// everything used, minus the ones given a fallback
const used = [...all.matchAll(/var\(\s*(--[\w-]+)\s*(,[^)]*)?\)/g)];
const missing = [...new Set(used.filter(m => !m[2] && !defined.has(m[1])).map(m => m[1]))];
is("every variable used is defined", missing, []);

// a variable must not point at itself, directly or through one other name
const alias = new Map([...all.matchAll(/(--[\w-]+)\s*:\s*var\(\s*(--[\w-]+)/g)].map(m => [m[1], m[2]]));
const loops = [...alias].filter(([k]) => { let seen = new Set(), at = k;
  while (alias.has(at)) { at = alias.get(at); if (seen.has(at)) return true; seen.add(at); } return false; });
is("no variable chases its own tail", loops.map(([k]) => k), []);

// both themes must define the same names, or a screen half-changes colour
const light = new Set([...(css["tokens.css"].match(/colour, light[\s\S]*?\n\}/) || [""])[0]
  .matchAll(/(--[\w-]+)\s*:/g)].map(m => m[1]));
const darkBlock = (css["tokens.css"].match(/\[data-theme="dark"\]\s*\{[\s\S]*?\n\}/) || [""])[0];
const dark = new Set([...darkBlock.matchAll(/(--[\w-]+)\s*:/g)].map(m => m[1]));
is("light defines a full palette", light.size > 30, true);
is("dark defines exactly the same names", [...light].filter(k => !dark.has(k)), []);

// the device's own setting is honoured when nobody has pressed the toggle
is("dark follows the device too", /@media \(prefers-color-scheme: dark\)[\s\S]*?:root:not\(\[data-theme="light"\]\)/.test(css["tokens.css"]), true);

// nothing may hard-code a colour that only works in one theme
const sins = [];
for (const [f, text] of Object.entries(css)) {
  if (f === "tokens.css") continue;
  for (const line of text.split("\n")) {
    if (/^\s*\/\*/.test(line)) continue;
    // the code panes are dark in both themes on purpose, so their colours are allowed to be literal
    if (/code-bg|\.t-[a-z]|pre\.blanks|\.editor|\.gutter|\.cm-|\.code-wrap|\.console|\.term/.test(line)) continue;
    const hit = line.match(/:\s*#[0-9a-fA-F]{3,6}\b/);
    if (hit) sins.push(`${f}: ${line.trim().slice(0, 80)}`);
  }
}
is("no stylesheet hard-codes a one-theme colour", sins, []);

// ── the reskin's own promises ──
const base = css["base.css"], admin = css["admin.css"];
is("cards have depth", /--lift-1:/.test(base) && /box-shadow: var\(--lift-1\)/.test(base), true);
is("a clickable card answers the mouse", /\.set-card:hover \{[^}]*--primary/.test(admin), true);
is("every card carries the arrow the designs show", /\.set-card::after \{[^}]*arrow_forward/s.test(admin), true);
is("an empty table explains itself", /td\.empty::before/.test(base), true);
is("a running test has a pulse", /\.spill\.live::before \{[^}]*animation/s.test(admin), true);
is("motion is dropped for anyone who asks", (base + admin).includes("prefers-reduced-motion"), true);
is("the question itself leads, now the title has gone", /\.prompt > p:first-child \{[^}]*--t-title-lg/s.test(base), true);

// the rules that moved to admin.css must not still be in base.css, where the cascade would lose them
for (const sel of [".page-head h1", "table.grid th", ".set-card:hover"]) {
  const inBase = new RegExp("^\\" + sel.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\s*\\{", "m").test(base);
  is(`${sel} is defined once, after the file that would override it`, inBase, false);
}

// ── colour that means something ──
const student = css["student.css"];
is("each kind of question has its own colour", [".pill.q-mcq", ".pill.q-blanks", ".pill.q-code", ".pill.q-subjective"].every(k => base.includes(k)), true);
is("and it runs down the edge of the card", /\.qcard:has\(\.q-code\)/.test(base), true);
is("the numbers on the live page are colour-coded", [".tile.t-info", ".tile.t-good", ".tile.t-primary", ".tile.t-tertiary"].every(k => admin.includes(k)), true);
is("people get initials in a colour of their own", /\.avatar\.tone-5/.test(admin), true);
is("the header carries the brand colours", /\.top \{[^}]*linear-gradient/s.test(base), true);
is("progress looks like progress", /\.bar > \* \{[^}]*linear-gradient/s.test(student), true);
is("the tone families all come from tokens", /--tone: var\(--info\)/.test(admin), true);
