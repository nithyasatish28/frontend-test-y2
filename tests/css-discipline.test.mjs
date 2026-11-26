// The stylesheets as a system, not as a pile.
//
// Three rules hold this app's CSS together, and all three are the kind that rot quietly:
// nothing breaks the day they are broken, and six months later nobody can tell where a thing
// is styled. So they are checked here rather than remembered.
//
//   1. One standalone definition per selector. Shared properties go in a grouped rule
//      (.card, .qcard { … }); a selector refining itself twice means two places to edit.
//   2. Every margin and gap is a step on the --s-* scale. Padding is left alone: it is often
//      tuned to a typeface, and 1px around inline code is not a layout decision.
//   3. Every class the markup uses is actually styled somewhere. A class that styles nothing
//      is either a typo or a leftover, and the browser will never say which.
import { is } from "./helpers.mjs";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const cssDir = new URL("../css/", import.meta.url).pathname;
const jsDir = new URL("../js/", import.meta.url).pathname;
const root = new URL("../", import.meta.url).pathname;
const sheets = readdirSync(cssDir).filter(f => f.endsWith(".css"));
const css = Object.fromEntries(sheets.map(f => [f, readFileSync(join(cssDir, f), "utf8")]));

const noComments = t => t.replace(/\/\*[\s\S]*?\*\//g, "");

// ── 1. one standalone definition per selector ──
const dupes = [];
for (const [f, raw] of Object.entries(css)) {
  // An at-rule block holds the same selector on purpose — that is what a breakpoint is.
  const flat = noComments(raw).replace(/@(media|supports|keyframes)[^{]*\{(?:[^{}]|\{[^{}]*\})*\}/g, "");
  const seen = new Map();
  for (const m of flat.matchAll(/([^{}]+)\{[^{}]*\}/g)) {
    const sel = m[1].split(/\s+/).join(" ").trim();
    if (!sel || sel.startsWith("@") || sel.includes(",")) continue;
    seen.set(sel, (seen.get(sel) || 0) + 1);
  }
  for (const [sel, n] of seen) if (n > 1) dupes.push(`${f}: ${sel} (${n}×)`);
}
is("no selector is defined twice in the same sheet", dupes, []);

// ── 2. margins and gaps come off the scale ──
const props = "margin|margin-top|margin-bottom|margin-left|margin-right|margin-block|margin-inline|gap|row-gap|column-gap";
const offScale = [];
for (const [f, raw] of Object.entries(css)) {
  if (f === "tokens.css") continue;                       // the scale is defined there
  raw.split("\n").forEach((line, i) => {
    if (/^\s*\/?\*/.test(line)) return;
    for (const m of line.matchAll(new RegExp(`(^|[;{\\s])(${props})\\s*:\\s*([^;}]+)`, "g"))) {
      for (const px of m[3].matchAll(/(-?\d+)px/g)) {
        if (Math.abs(Number(px[1])) > 2) offScale.push(`${f}:${i + 1} ${m[2]}: ${m[3].trim()}`);
      }
    }
  });
}
is("every margin and gap is a step on the scale", offScale, []);

// ── 3. nothing in the markup styles nothing ──
const classesIn = text => [...noComments(text).matchAll(/\.(-?[_a-zA-Z][\w-]*)/g)].map(m => m[1]);
const styled = new Set(Object.values(css).flatMap(classesIn));

const walk = dir => readdirSync(dir, { withFileTypes: true }).flatMap(e =>
  e.isDirectory() ? walk(join(dir, e.name)) : e.name.endsWith(".js") ? [join(dir, e.name)] : []);
const files = [...walk(jsDir), join(root, "admin.html"), join(root, "test.html")];

// Classes the scripts use as handles rather than as styling. Each one has to earn its place here.
const hooks = new Set(["ed", "qbody", "theme-toggle"]);
const unstyled = new Map();
for (const f of files) {
  const text = readFileSync(f, "utf8");
  for (const m of text.matchAll(/class="([^"${}]*)"/g)) {
    for (const c of m[1].split(/\s+/).filter(Boolean)) {
      if (!styled.has(c) && !hooks.has(c)) unstyled.set(c, f.replace(root, ""));
    }
  }
}
is("every class in the markup is styled somewhere", [...unstyled].map(([c, f]) => `${c} (${f})`), []);
is("the list of script-only handles has not grown quietly", hooks.size, 3);
