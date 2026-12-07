// Small helpers shared by every page.

export const el = id => document.getElementById(id);
export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
export const esc = s => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
export const sleep = (ms = 0) => new Promise(r => setTimeout(r, ms));

export const fmtPts = n => (Math.round(Number(n || 0) * 10) / 10).toString();
export const mmss = ms => { const t = Math.max(0, Math.ceil(ms / 1000)), m = Math.floor(t / 60), s = t % 60; return `${m}:${String(s).padStart(2, "0")}`; };
export const clock = t => new Date(t).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
export const dateTime = t => new Date(t).toLocaleString([], { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
export const day = t => new Date(t).toLocaleDateString([], { day: "numeric", month: "short", year: "numeric" });

export const clone = v => JSON.parse(JSON.stringify(v));
export const uid = (n = 12) => {
  const a = "abcdefghijkmnpqrstuvwxyz23456789";
  const bytes = crypto.getRandomValues(new Uint8Array(n));
  return Array.from(bytes, b => a[b % a.length]).join("");
};

// "Priya  Rao" → "priya-rao". Keeps letters from any script.
// Things a student reads before answering used to be fields of their own, beside the question
// rather than in it: the code above it, and the note under it. It never needed to be: a question is Markdown, and Markdown
// has fenced code blocks. Both render through exactly the same path — markdown() emits the same
// <pre class="show"> through the same highlighter that the separate field did — so folding one
// into the other changes nothing a student sees, and leaves one box to write a question in
// instead of two.
//
// Blanks used to be the exception, and kept their own `code`: there it was not decoration but
// the thing being answered, with the __1__ gaps in it. That stopped being a reason once a gap
// could be written into the question itself — a __1__ inside a fenced block is the same blank,
// marked the same way — so blanks fold in too and nothing is left with two boxes. Code questions
// never used the field at all.
//
// `rows` goes the same way and is not folded anywhere, because it was never content: it set how
// tall a student's answer box started, and the box grows with what is typed into it now.
//
// Anything saved before the change is folded in when it is next opened, which is safe to repeat
// — once folded there is no `code` left to fold.
export function foldIntoPrompt(questions) {
  let moved = 0;
  const add = (q, text) => {
    const said = String(q.prompt || "").trim();
    q.prompt = said ? said + "\n\n" + text : text;
    moved++;
  };
  for (const q of questions || []) {
    if (q.type === "blanks") {
      // `lang` only ever chose the colouring, so it becomes the fence's own tag. Nothing here is
      // run: a blank is checked against the words you accept, whether it sits in a sentence or
      // in a line of Python.
      const code = String(q.code || "").replace(/\s+$/, "");
      const fence = q.lang === "python" ? "python" : q.lang === "shell" || q.lang === "terminal" ? "shell" : q.lang === "text" ? "" : "js";
      if (code.trim()) add(q, "```" + fence + "\n" + code + "\n```");
      delete q.code; delete q.lang;
      continue;
    }
    if (q.type !== "mcq" && q.type !== "subjective") continue;
    const code = String(q.code || "").replace(/\s+$/, "");
    if (code.trim()) add(q, "```" + (q.codeLang || (q.type === "mcq" ? "js" : "text")) + "\n" + code + "\n```");
    delete q.code; delete q.codeLang;
    if (q.type !== "subjective") continue;
    const note = String(q.guidance || "").trim();
    if (note) add(q, note);
    delete q.guidance; delete q.rows;
  }
  return moved;
}

// What a question is called, now that questions have no titles of their own: the first line of
// the question itself, with its Markdown taken off. Used in the editor's list, in marking, and in
// the regrade export — so one question reads the same everywhere it is named.
export const promptLine = (text, max = 64) => {
  const body = String(text || "").replace(/```[\s\S]*?```/g, " ");
  const first = body.split("\n").map(l => l.trim()).find(Boolean) || "";
  const flat = first
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
    // A blank is held aside while the Markdown marks come off, or stripping the underscores
    // would leave a bare number: "The capital of France is 1," reads as an answer, not a gap.
    .replace(/__\d+__/g, "\u0000")
    .replace(/[*_`>#]/g, "")
    .replace(/\u0000/g, "___")
    .replace(/^\s*[-+]\s+|^\s*\d+\.\s+/, "")
    .replace(/\s+/g, " ")
    .trim();
  return flat.length > max ? flat.slice(0, max - 1).trimEnd() + "\u2026" : flat;
};

export const nameKey = name => String(name).normalize("NFKC").toLowerCase().trim().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-+|-+$/g, "").slice(0, 60);

export function debounce(fn, ms) {
  let t = null;
  const d = (...a) => { clearTimeout(t); t = setTimeout(() => { t = null; fn(...a); }, ms); };
  d.flush = (...a) => { clearTimeout(t); t = null; fn(...a); };
  d.cancel = () => { clearTimeout(t); t = null; };
  return d;
}

// Buttons that change things for everyone need a second click.
export function confirmClick(btn, run, armedText = "Click again to confirm") {
  if (btn.dataset.armed) {
    delete btn.dataset.armed; btn.classList.remove("armed"); btn.textContent = btn.dataset.label; run(); return;
  }
  btn.dataset.label = btn.textContent; btn.dataset.armed = "1"; btn.classList.add("armed"); btn.textContent = armedText;
  setTimeout(() => { if (btn.dataset.armed) { delete btn.dataset.armed; btn.classList.remove("armed"); btn.textContent = btn.dataset.label; } }, 4000);
}

export function download(name, text, type = "text/plain") {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

export const csvLine = vals => vals.map(v => `"${String(v ?? "").replace(/"/g, '""')}"`).join(",");

export function toast(text, kind = "") {
  let box = document.getElementById("toasts");
  if (!box) { box = document.createElement("div"); box.id = "toasts"; box.className = "toasts"; box.setAttribute("aria-live", "polite"); document.body.append(box); }
  const t = document.createElement("div");
  t.className = "toast " + kind; t.textContent = text; box.append(t);
  setTimeout(() => { t.classList.add("out"); setTimeout(() => t.remove(), 300); }, kind === "err" ? 6000 : 3200);
}

export async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; }
  catch {
    const t = document.createElement("textarea"); t.value = text; document.body.append(t); t.select();
    let ok = false; try { ok = document.execCommand("copy"); } catch {} t.remove(); return ok;
  }
}

export function deepEqual(a, b) {
  if (Object.is(a, b)) return true;
  if (typeof a !== typeof b || a === null || b === null || typeof a !== "object") return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const ka = Object.keys(a), kb = Object.keys(b);
  if (ka.length !== kb.length) return false;
  return ka.every(k => Object.prototype.hasOwnProperty.call(b, k) && deepEqual(a[k], b[k]));
}

// How a value looks in the console.
export function fmt(v, top) {
  if (typeof v === "string") return top ? v : JSON.stringify(v);
  if (v === undefined) return "undefined";
  if (v === null) return "null";
  if (typeof v === "function") return `function ${v.name || ""}()`;
  if (v instanceof Error) return `${v.name}: ${v.message}`;
  if (Array.isArray(v)) return "[" + v.slice(0, 40).map(x => fmt(x)).join(", ") + (v.length > 40 ? ", …" : "") + "]";
  if (typeof v === "object") { try { return "{ " + Object.entries(v).slice(0, 20).map(([k, x]) => `${k}: ${fmt(x)}`).join(", ") + " }"; } catch { return String(v); } }
  return String(v);
}
