// The question box, for questions where code is a font rather than a construction.
//
// It is a plain writing surface with one piece of formatting on it: words can be shown in a
// code face, the way a word processor changes a font. What it stores is still the Markdown
// every other part of the app reads — `backticks` around those words — so nothing downstream
// learns a new shape; the only difference is that you see the font instead of the marks.
import { esc } from "../lib/util.js";

// A code run turned on with nothing selected has nothing in it yet, and an empty inline element
// cannot hold a caret. One zero-width space gives it something to hold; it is stripped on the
// way out, so it never reaches what is stored or what a student reads.
const HOLD = "\u200B";
const blankCode = c => c.textContent.replace(/\u200B/g, "").trim() === "";

// Markdown → what to show. A fenced block from an older set is code too, so it comes through
// as one run of the code face rather than as three lines of backticks on screen.
export function toHtml(md) {
  const src = String(md || "").replace(/\r/g, "");
  let out = "", i = 0;
  const re = /```[ \t]*(\w*)[ \t]*\n([\s\S]*?)(?:\n```|$)|`([^`\n]+)`/g;
  let m;
  while ((m = re.exec(src))) {
    out += esc(src.slice(i, m.index));
    const lang = m[2] != null ? (m[1] || "") : "";
    out += `<code${lang ? ` data-lang="${esc(lang)}"` : ""}>${esc((m[2] ?? m[3]).replace(/\n+$/, ""))}</code>`;
    i = re.lastIndex;
  }
  return out + esc(src.slice(i));
}

// What is on screen → Markdown. A run of the code face that runs over more than one line can
// only be written as a fenced block, which is what it came from and what it renders as.
export function toMarkdown(root) {
  let out = "";
  const walk = node => {
    for (const n of node.childNodes) {
      if (n.nodeType === 3) { out += n.nodeValue.replace(/`/g, "").replace(/\u200B/g, ""); continue; }
      const tag = n.nodeName.toLowerCase();
      if (tag === "br") { out += "\n"; continue; }
      if (tag === "code") {
        const t = n.textContent.replace(/`/g, "").replace(/\u200B/g, "").replace(/\n+$/, "");
        out += t.includes("\n") ? "```" + (n.dataset?.lang || "") + "\n" + t + "\n```" : t.trim() ? "`" + t + "`" : t;
        continue;
      }
      if (tag === "div" || tag === "p") { if (out && !out.endsWith("\n")) out += "\n"; walk(n); continue; }
      walk(n);
    }
  };
  walk(root);
  return out.replace(/\n{3,}/g, "\n\n").replace(/[ \t]+$/gm, "").trim();
}

// tools: the buttons along the top of the box, [{ key, label, title, onClick }].
export function mountRich(host, { value = "", onChange = () => {}, label = "", placeholder = "", tools = [] } = {}) {
  host.innerHTML = `<div class="richwrap">
    ${tools.length ? `<div class="rich-tools">${tools.map(t =>
      `<button type="button" class="rt" ${t.key ? `data-${esc(t.key)}` : ""} title="${esc(t.title || "")}">${esc(t.label)}</button>`).join("")}</div>` : ""}
    <div class="richbox" contenteditable="true" role="textbox" aria-multiline="true"
      aria-label="${esc(label)}" data-q-rich data-placeholder="${esc(placeholder)}">${toHtml(value)}</div>
  </div>`;
  const el = host.querySelector(".richbox");
  // Pressing a button takes the focus out of the box, and with it goes the selection the button
  // was pressed to act on. Refusing the mousedown leaves both exactly where they were.
  const btns = [...host.querySelectorAll(".rt")];
  btns.forEach((b, i) => {
    b.addEventListener("mousedown", e => e.preventDefault());
    b.addEventListener("click", () => { tools[i].onClick(); sync(); });
  });
  const changed = () => onChange(toMarkdown(el));
  el.addEventListener("input", () => { changed(); sync(); });
  el.addEventListener("blur", () => {
    let went = false;
    el.querySelectorAll("code").forEach(c => { if (blankCode(c)) { c.remove(); went = true; } });
    if (went) { changed(); sync(); }
  });
  // Pasted text arrives as text. Anything else would bring formatting this box has no use for.
  el.addEventListener("paste", e => {
    e.preventDefault();
    const t = (e.clipboardData || window.clipboardData).getData("text/plain");
    put(el.ownerDocument.createTextNode(t));
    changed();
  });

  const sel = () => el.ownerDocument.defaultView.getSelection();
  const put = node => {
    const s = sel();
    if (!s || !s.rangeCount || !el.contains(s.anchorNode)) { el.append(node); return; }
    const r = s.getRangeAt(0);
    r.deleteContents(); r.insertNode(node);
    r.setStartAfter(node); r.collapse(true);
    s.removeAllRanges(); s.addRange(r);
  };
  const codeAround = n => {
    for (let x = n; x && x !== el; x = x.parentNode) if (x.nodeName && x.nodeName.toLowerCase() === "code") return x;
    return null;
  };
  // A button that turns something on shows when it is on, so the way to turn it off is the
  // button you turned it on with — put the cursor in the code and press it again.
  const inCode = () => {
    const s = sel();
    return !!(s && s.anchorNode && el.contains(s.anchorNode) && codeAround(s.anchorNode));
  };
  const sync = () => btns.forEach((b, i) => {
    if (tools[i].active) b.setAttribute("aria-pressed", tools[i].active() ? "true" : "false");
  });
  // Puts the caret immediately after a code run, in ordinary text. A caret at the end of the
  // run itself is still inside it, which is why typing there stays in the code font.
  const stepOut = code => {
    const s = sel(); if (!s) return;
    // An empty text node after the run is not a place a browser will keep a caret: it puts it
    // back inside the code and carries on in the code font, so the button looks dead. One
    // zero-width space is somewhere ordinary to stand, and goes the same way as the other.
    let after = code.nextSibling;
    if (!after || after.nodeType !== 3) { after = el.ownerDocument.createTextNode(HOLD); code.after(after); }
    else if (after.nodeValue[0] !== HOLD) after.nodeValue = HOLD + after.nodeValue;
    if (blankCode(code)) code.remove();     // turned on, then off again, with nothing typed into it
    el.focus();
    const r = el.ownerDocument.createRange();
    r.setStart(after, 1); r.collapse(true);
    s.removeAllRanges(); s.addRange(r);
    sync();
  };
  // Turned on with nothing selected: what gets typed from here is code.
  const armCode = r => {
    const s = sel(); if (!s) return;
    const code = el.ownerDocument.createElement("code");
    code.textContent = HOLD;
    r.insertNode(code);
    el.focus();
    const rr = el.ownerDocument.createRange();
    rr.setStart(code.firstChild, 1); rr.collapse(true);
    s.removeAllRanges(); s.addRange(rr);
    sync();
  };
  const doc = el.ownerDocument;
  const onSel = () => { if (!el.isConnected) { doc.removeEventListener("selectionchange", onSel); return; } sync(); };
  doc.addEventListener("selectionchange", onSel);
  sync();

  return {
    el,
    inCode,
    focus() { el.focus(); },
    insert(text) { el.focus(); put(el.ownerDocument.createTextNode(text)); changed(); },
    // Select and press, like a font: on turns the code face on, and pressing it inside one
    // turns it back off.
    // Like a font button: it works on the selection if there is one, and otherwise on what you
    // are about to type. The caret sitting inside a code run is the case that traps people —
    // everything typed from there keeps coming out as code — so pressing it with nothing
    // selected steps the caret out of the run and leaves the code behind it alone.
    toggleCode() {
      const s = sel();
      if (!s || !s.rangeCount) return;
      const r = s.getRangeAt(0);
      const inside = codeAround(r.startContainer);
      if (inside && r.collapsed) { stepOut(inside); return; }
      if (inside) { inside.replaceWith(...inside.childNodes); el.normalize(); changed(); sync(); return; }
      if (r.collapsed) { armCode(r); return; }
      const code = el.ownerDocument.createElement("code");
      code.append(r.extractContents());
      code.querySelectorAll("code").forEach(c => c.replaceWith(...c.childNodes));
      r.insertNode(code);
      stepOut(code);                       // carry on in ordinary words, after the code
      changed();
    },
  };
}
