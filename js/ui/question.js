// Draws one question and lets the student answer it.
// Used by the student test and by the instructor's "Preview as a student".
//
// renderQuestion(card, opts)
//   q          the question as students receive it (see lib/grade.js publishQuestion)
//   entry      this student's state for the question; changed in place
//   session    { points, hintPenalty, salt }
//   isLocked   () => true when answers can't change any more
//   meta       { index, total, sectionTitle }
//   nav        { prevLabel, nextLabel, onPrev, onNext }
//   onChange   (kind, detail) after anything changes: "pick", "answer", "hint", "code", "check"
import { esc, fmtPts } from "../lib/util.js";
import { markdown, inline } from "../lib/markdown.js";

// Code an older question kept in a box beside its text, from before a question became one piece
// of Markdown. Opening a set folds it into the question; a session published before that still
// arrives with it here, so this is what draws it — the same box in all three places it can be.
// Nothing drawn when there is nothing in it: an empty black panel under a sentence looks like
// something failed to load, and whitespace is nothing.
const oldCode = (q, lang, cls = "") =>
  (String(q.code || "").trim() ? `<pre class="show${cls ? " " + cls : ""}">${highlight(q.code, lang)}</pre>` : "");
import { highlight } from "../lib/highlight.js";
import { mcqRight, blanksMarks, qPoints, written, partPoints, blanksOf } from "../lib/grade.js";
import { createEditor } from "./editor.js";
import { runCode, checkCode, checkNames } from "../runner/index.js";

const LETTERS = "ABCDEFGH";

export function renderQuestion(card, opts) {
  const { q, entry, session, isLocked, meta = {}, nav = {}, onChange = () => {} } = opts;
  const pts = qPoints(q, session), pen = session.hintPenalty ?? 0;
  const status = typeof entry.awarded === "number"
    ? `<span class="pill ${entry.awarded > 0 ? "status-correct" : "status-wrong"}">Marked · ${fmtPts(entry.awarded)} of ${fmtPts(pts)}</span>`
    : entry.s === "c" ? `<span class="pill status-correct">Correct · +${fmtPts(pts)}</span>`
    : entry.s === "w" ? `<span class="pill status-wrong">Not correct</span>`
    : entry.handed ? `<span class="pill">Answered</span>` : "";
  card.innerHTML = `
    <div class="qhead"><span class="pill">${esc(q.label || "")}</span>${meta.sectionTitle ? `<span>Part ${esc(q.sectionKey || "")} · ${esc(meta.sectionTitle)}</span>` : ""}${meta.total ? `<span>Question ${meta.index + 1} of ${meta.total}</span>` : ""}<span>${fmtPts(pts)} point${pts === 1 ? "" : "s"}</span>${status}</div>
    <div class="prompt">${markdown(q.prompt)}</div>
    <div class="qbody"></div>
    <div class="hintbox"></div>
    <div class="actions qnav">
      ${nav.prevLabel ? `<button class="btn ghost" data-nav="prev" type="button">← ${esc(nav.prevLabel)}</button>` : ""}
      ${nav.nextLabel ? `<button class="btn ghost" data-nav="next" type="button">${esc(nav.nextLabel)} →</button>` : ""}
    </div>`;
  card.querySelector('[data-nav="prev"]')?.addEventListener("click", () => nav.onPrev());
  card.querySelector('[data-nav="next"]')?.addEventListener("click", () => nav.onNext());
  const body = card.querySelector(".qbody"), hintbox = card.querySelector(".hintbox");
  const rerender = () => renderQuestion(card, opts);
  const ctx = { q, entry, session, isLocked, onChange, body, card, rerender, pts };
  if (q.type === "mcq") mcq(ctx);
  else if (q.type === "blanks") blanks(ctx);
  else if (q.type === "subjective") subjective(ctx);
  else code(ctx);
  hint(hintbox, ctx, pen);
}

function hint(box, ctx, pen) {
  // A set can say its questions have no hints at all, whatever is written in them.
  if (ctx.session?.hintsAllowed === false) { box.innerHTML = ""; return; }
  // ...and a hint that costs nothing should not be offered with a price on it.
  const cost = pen > 0 ? ` (−${fmtPts(pen)})` : "";
  const { q, entry, isLocked, onChange } = ctx;
  if (!q.hint) { box.innerHTML = ""; return; }
  if (entry.h) { box.innerHTML = `<div class="hinttext"><b>Hint${cost}.</b> ${inline(q.hint)}</div>`; return; }
  if (isLocked() || entry.s === "c" || (q.type !== "code" && entry.s)) { box.innerHTML = ""; return; }
  box.innerHTML = `<button class="hintbtn" type="button">Show the hint${cost}</button>`;
  const b = box.querySelector("button"); let armed = false;
  b.addEventListener("click", () => {
    // Asking "are you sure" about something that costs nothing is a toll booth with no toll.
    if (pen > 0 && !armed) {
      armed = true; b.classList.add("armed"); b.textContent = `Sure? Click again: you lose ${fmtPts(pen)}`;
      setTimeout(() => { if (armed && b.isConnected) { armed = false; b.classList.remove("armed"); b.textContent = `Show the hint${cost}`; } }, 4000);
      return;
    }
    if (isLocked()) return;
    entry.h = true; onChange("hint");
    hint(box, ctx, pen);
  });
}

function mcq({ q, entry, session, isLocked, onChange, body, rerender, pts }) {
  const done = entry.s != null || !!entry.handed || isLocked();
  const right = session.resultsReleased ? session.answers?.[q.id]?.pick ?? null : null;
  body.innerHTML = oldCode(q, q.codeLang || "js") +
    `<div class="opts">${q.options.map((o, i) => {
      let cls = "opt";
      if (entry.s && entry.pick === i) cls += entry.s === "c" ? " picked-good" : " picked-bad";
      // After an exam is released, the right one is shown even if they didn't pick it.
      if (right != null && i === right && entry.pick !== i) cls += " was-right";
      return `<button class="${cls}" type="button" data-i="${i}" aria-pressed="${entry.pick === i}" ${done ? "disabled" : ""}><span class="l">${LETTERS[i]}</span><span class="x">${inline(o)}</span></button>`;
    }).join("")}</div>
    ${entry.s ? `<div class="result ${entry.s === "c" ? "good" : "bad"}">${entry.s === "c" ? `Correct! +${fmtPts(pts)}` : `Not correct.${right != null ? ` The answer was ${LETTERS[right]}.` : " Your answer is locked in."}`}</div>` :
      entry.handed ? `<div class="result wait">Answered and locked in. You'll see how you did when your instructor releases the results.</div>` :
      isLocked() ? `<div class="result bad">The test is over.</div>` :
      `<div class="actions"><button class="btn" data-submit type="button" ${entry.pick == null ? "disabled" : ""}>Submit answer</button><span class="note">One try only.</span></div>`}`;
  body.querySelectorAll(".opt").forEach(b => b.addEventListener("click", () => {
    if (entry.s || isLocked()) return;
    entry.pick = Number(b.dataset.i); onChange("pick"); rerender();
  }));
  body.querySelector("[data-submit]")?.addEventListener("click", () => {
    if (entry.pick == null || entry.s || isLocked()) return;
    // No key reached this browser in an exam, so there is nothing to mark against: the answer
    // is simply locked in, and the instructor marks it afterwards.
    if (session.examMode) entry.handed = true;
    else entry.s = mcqRight(q, session.salt, entry.pick) ? "c" : "w";
    onChange("answer"); rerender();
  });
}

// Turns every __1__ under `root` into a box to type in, wherever it was written — in the
// question's own words, inside a code block in the question, or in the code below it. Done on
// the rendered nodes rather than on the text, so a blank inside a fence keeps its colouring
// and a blank in a sentence stays in the sentence.
const BLANK = /__(\d+)__/;
function boxes(root, make) {
  if (!root) return;
  const walk = root.ownerDocument.createTreeWalker(root, 4 /* SHOW_TEXT */);
  const hits = [];
  for (let t = walk.nextNode(); t; t = walk.nextNode()) if (BLANK.test(t.nodeValue)) hits.push(t);
  for (const t of hits) {
    const frag = root.ownerDocument.createDocumentFragment();
    let rest = t.nodeValue, m;
    while ((m = rest.match(BLANK))) {
      if (m.index) frag.append(rest.slice(0, m.index));
      frag.append(make(Number(m[1])));
      rest = rest.slice(m.index + m[0].length);
    }
    if (rest) frag.append(rest);
    t.replaceWith(frag);
  }
}

function blanks({ q, entry, session, isLocked, onChange, body, card, rerender, pts }) {
  const accept = session.resultsReleased ? session.answers?.[q.id]?.accept ?? null : null;
  // The question and the code are one list of blanks, numbered as they were written.
  const nums = blanksOf(q), n = nums.length;
  if (!Array.isArray(entry.vals) || entry.vals.length !== n) entry.vals = Array.from({ length: n }, (_, i) => (entry.vals || [])[i] || "");
  const done = entry.s != null || !!entry.handed || isLocked();
  body.innerHTML = `${oldCode(q, q.lang || "js", "blanks")}
    ${entry.s ? `<div class="result ${entry.s === "c" ? "good" : "bad"}">${entry.s === "c" ? `All blanks right! +${fmtPts(pts)}` : `Not all right: ${(entry.marks || []).filter(Boolean).length} of ${n} blanks.${
        partPoints(entry, session, q) > 0 ? ` +${fmtPts(partPoints(entry, session, q))} of ${fmtPts(pts)}.` : ""}`}${
        accept ? `<div class="note" style="margin-top:6px">Accepted: ${accept.map((a, i) => `<b>${i + 1}</b> ${esc(a.join(" / "))}`).join(" · ")}</div>` : ""}</div>` :
      entry.handed ? `<div class="result wait">Answered and locked in. You'll see how you did when your instructor releases the results.</div>` :
      isLocked() ? `<div class="result bad">The test is over.</div>` :
      `<div class="actions"><button class="btn" data-submit type="button">Submit answers</button><span class="note">One try only. ${n === 1 ? "The blank must" : "Every blank must"} be right.</span></div>`}`;

  const make = num => {
    const k = nums.indexOf(num);
    const wrap = body.ownerDocument.createElement("span");
    wrap.className = "blank";
    if (k < 0) { wrap.textContent = `__${num}__`; return wrap; }   // a number with no answer behind it
    const mark = entry.marks ? (entry.marks[k] ? "ok" : "no") : "";
    const tag = body.ownerDocument.createElement("span");
    tag.className = "num"; tag.textContent = num;
    const inp = body.ownerDocument.createElement("input");
    inp.dataset.k = k; inp.className = "blank-in " + mark; inp.value = entry.vals[k];
    inp.setAttribute("aria-label", `Blank ${num}`);
    inp.spellcheck = false; inp.autocapitalize = "off"; inp.autocomplete = "off";
    if (done) inp.disabled = true;
    inp.style.width = Math.max(8, (entry.vals[k] || "").length + 3) + "ch";
    wrap.append(tag, inp);
    return wrap;
  };
  // The question is drawn by renderQuestion above us, so its blanks are filled in here too.
  const prompt = card.querySelector(".prompt");
  boxes(prompt, make);
  // A code block in the question that ended up with boxes in it needs the same room between
  // lines as the code panel below gets.
  prompt?.querySelectorAll("pre.show").forEach(pre => { if (pre.querySelector("input.blank-in")) pre.classList.add("blanks"); });
  boxes(body.querySelector("pre.blanks"), make);

  card.querySelectorAll("input.blank-in").forEach(inp => inp.addEventListener("input", () => {
    entry.vals[Number(inp.dataset.k)] = inp.value; inp.style.width = Math.max(8, inp.value.length + 3) + "ch"; onChange("pick");
  }));
  body.querySelector("[data-submit]")?.addEventListener("click", e => {
    if (entry.s || isLocked()) return;
    if (!n || entry.vals.some(v => !String(v).trim())) {
      const note = document.createElement("p"); note.className = "note bad-text";
      note.textContent = n ? "Fill in every blank first." : "This question has no blanks in it yet — tell your instructor.";
      e.currentTarget.parentElement.append(note); setTimeout(() => note.remove(), 2500); return;
    }
    if (session.examMode) entry.handed = true;
    else {
      entry.marks = blanksMarks(q, session.salt, entry.vals);
      entry.s = entry.marks.every(Boolean) ? "c" : "w";
    }
    onChange("answer"); rerender();
  });
}

// A written answer. Nothing is marked here: the instructor reads it afterwards, so there is
// no key to send and nothing in the page that could give the answer away.
function subjective(ctx) {
  const { q, entry, session, isLocked, onChange, body, rerender, pts } = ctx;
  if (entry.text == null) entry.text = "";
  const marked = typeof entry.awarded === "number";
  // When the instructor marks as the test runs, each answer is handed in on its own, so they
  // mark something that can no longer change. Otherwise answers stay open until the test ends.
  const handIn = !!session.liveMarking;
  const handed = !!entry.handed;
  const locked = isLocked() || marked || handed;
  body.innerHTML = `
    ${oldCode(q, q.codeLang || "text")}
    ${q.guidance ? `<p class="note">${inline(q.guidance)}</p>` : ""}
    <textarea class="input written" data-answer rows="8" spellcheck="true"
      placeholder="Write your answer here." ${locked ? "disabled" : ""}>${esc(entry.text)}</textarea>
    <div class="actions"><span class="note" data-count></span></div>
    ${marked
      ? `<div class="result ${entry.awarded > 0 ? "good" : "bad"}">Your instructor gave this ${fmtPts(entry.awarded)} of ${fmtPts(pts)}.${
          entry.note ? ` <span class="note">${esc(entry.note)}</span>` : ""}</div>`
      : handed
        ? `<div class="result wait">Handed in. Your instructor is marking this one — you can’t change it now.</div>`
        : isLocked()
          ? `<div class="result wait">Handed in. Your instructor reads this one and marks it by hand, so it isn’t in your score yet.</div>`
          : handIn
            ? `<div class="actions"><button class="btn" data-hand type="button">Hand in this answer</button>
                 <span class="note">Your instructor marks these as they come in. Hand it in when you’re happy — you can’t change it afterwards.</span></div>`
            : `<div class="note">Your instructor reads this one and marks it by hand. There is nothing to submit — what you type is saved as you go.</div>`}`;
  const ta = body.querySelector("[data-answer]"), count = body.querySelector("[data-count]");
  const show = () => {
    const w = written({ text: ta.value });
    count.textContent = w ? `${w.split(/\s+/).length} words` : "Nothing written yet";
  };
  show();
  // Grow to fit, never shrink: an answer box that got shorter as you deleted a word would be
  // unusable, and one that reset itself would undo a reader who had dragged it taller.
  const grow = () => { if (ta.scrollHeight > ta.clientHeight) ta.style.height = ta.scrollHeight + "px"; };
  grow();
  ta.addEventListener("input", () => { entry.text = ta.value; show(); grow(); onChange("text"); });

  // Two presses, like every other thing here you can't undo.
  const hand = body.querySelector("[data-hand]");
  let armed = false;
  hand?.addEventListener("click", () => {
    if (!written(entry)) { show(); count.textContent = "Write something first."; return; }
    if (!armed) {
      armed = true; hand.classList.add("armed"); hand.textContent = "Sure? You can’t change it after this";
      setTimeout(() => { if (armed && hand.isConnected) { armed = false; hand.classList.remove("armed"); hand.textContent = "Hand in this answer"; } }, 4000);
      return;
    }
    if (isLocked()) return;
    entry.handed = true;
    onChange("answer");          // save it now, not on the next debounce
    rerender();
  });
}

function code(ctx) {
  const { q, entry, session, isLocked, onChange, body, pts } = ctx;
  if (entry.code == null) entry.code = q.starter || "";
  const react = q.lang === "react", term = q.lang === "terminal", py = q.lang === "python";
  const names = checkNames(q);
  // In an exam the expected values never reached this browser, so there is nothing to check
  // against here. Run still works: it is their own code, printing their own output.
  const exam = !!session.examMode;
  body.innerHTML = `
    <div class="bench">
      <div class="ed"></div>
      ${py ? `<details class="stdin"${q.stdin ? " open" : ""}><summary>Input for <code>input()</code></summary><textarea rows="3" spellcheck="false" placeholder="One line for each input() call">${esc(q.stdin || "")}</textarea></details>` : ""}
      <div class="actions">
        <button class="btn ghost" data-run type="button">Run</button>
        ${exam ? "" : `<button class="btn" data-check type="button" ${isLocked() || !names.length ? "disabled" : ""}>Check my answer</button>`}
        <button class="btn ghost" data-reset type="button" ${isLocked() ? "disabled" : ""}>Reset code</button>
        <span class="note">${exam
          ? "Your instructor runs the checks after the test. Use Run to try your code as you go."
          : `Ctrl + Enter checks. ${entry.s === "c" ? "Already correct: you can keep improving it." : `+${fmtPts(pts)} the first time every check passes.`}`}</span>
      </div>
      <div class="panes ${react ? "two" : ""}">
        ${react ? `<div class="pane"><h4>Preview</h4><div class="preview"></div></div>` : ""}
        <div class="pane"><h4>${term ? "Terminal" : "Console"}</h4><div class="console"></div></div>
      </div>
      <div class="pane"><h4>Checks${exam ? " your instructor will run" : ""}</h4><ul class="checks">${names.map(() => `<li class="wait"><span class="i">○</span><span></span></li>`).join("") || `<li class="wait"><span class="i">–</span><span>This question has no checks yet.</span></li>`}</ul></div>
    </div>`;
  body.querySelectorAll(".checks li").forEach((li, i) => { if (names[i]) li.lastElementChild.textContent = names[i]; });
  const paint = res => {
    const items = body.querySelectorAll(".checks li");
    res.forEach((r, i) => {
      const li = items[i]; if (!li) return;
      li.className = r.pass ? "pass" : "fail";
      li.firstElementChild.textContent = r.pass ? "\u2713" : "\u2717";
      li.querySelector(".why")?.remove();
      if (!r.pass && r.why) { const w = document.createElement("span"); w.className = "why"; w.textContent = r.why; li.lastElementChild.append(w); }
    });
  };
  const con = body.querySelector(".console"), preview = body.querySelector(".preview"), stdin = body.querySelector(".stdin textarea");
  const log = (kind, text) => {
    const d = document.createElement("div"); d.className = kind === "log" ? "" : kind; d.textContent = text; con.append(d); con.scrollTop = con.scrollHeight;
  };
  const onLoading = () => log("info", "Loading Python… (the first time takes a few seconds)");
  const ed = createEditor(body.querySelector(".ed"), {
    value: entry.code, lang: q.lang, readOnly: isLocked(), label: `Your code for ${q.label}`,
    onChange: v => { entry.code = v; onChange("code"); },
    onCtrlEnter: () => { if (!exam) check(); },
  });
  log("info", term ? "Press Run to play your commands in the pretend terminal. Press Check to test them."
    : react ? "Press Run to see your component in the Preview. Press Check to test it."
    : py ? "Press Run to see what your program prints. Press Check to test it."
    : "Press Run to see your console.log output. Press Check to test it.");

  // Moving between questions re-renders this from scratch. Without this the ticks and crosses
  // vanish and the student has to run everything again, which costs them time they are being
  // timed on. The code is compared so that a stale pass is never shown against edited code.
  if (!exam && Array.isArray(entry.results) && entry.results.length && entry.checked != null && entry.checked === entry.code) {
    paint(entry.results);
    log("info", `Your last run: ${entry.checks || ""} checks pass. Press Check again after you change the code.`);
  }

  const run = async quiet => {
    if (!quiet) { con.innerHTML = ""; log("info", `▶ Running ${q.label || ""}`); }
    await runCode(q, ed.value, { log, previewHost: preview, stdin: stdin ? stdin.value : undefined, onLoading });
  };
  let busy = false;
  const check = async () => {
    if (busy || !names.length) return;
    busy = true;
    const btn = body.querySelector("[data-check]"); btn.disabled = true;
    const list = body.querySelectorAll(".checks li");
    list.forEach(li => { li.className = "wait"; li.firstElementChild.textContent = "…"; li.querySelector(".why")?.remove(); });
    const src = ed.value;
    entry.code = src;
    const res = await checkCode(q, src, { onLoading: () => { con.innerHTML = ""; onLoading(); }, onNote: msg => log("info", msg) });
    paint(res);
    const passed = res.filter(r => r.pass).length, all = res.length > 0 && passed === res.length;
    const firstPass = all && entry.s !== "c" && !isLocked();
    if (!isLocked()) {
      if (firstPass) entry.s = "c";
      entry.checked = src; entry.checks = `${passed}/${res.length}`;
      // Kept so that leaving the question and coming back doesn't throw the run away. The reason
      // for a failure is worth more than the cross on its own, so it is kept too, but trimmed:
      // a runaway message from somebody's code shouldn't grow the answer document without limit.
      entry.results = res.map(r => ({ pass: !!r.pass, why: r.pass ? "" : String(r.why || "").slice(0, 200) }));
      onChange("check", { all, firstPass });
    }
    con.innerHTML = "";
    const part = partPoints(entry, session, q);
    log(all ? "log" : "info", all ? (firstPass ? `All checks pass! +${fmtPts(pts)}` : "All checks pass.")
      : `${passed} of ${res.length} checks pass${part > 0 ? `, worth ${fmtPts(part)} of ${fmtPts(pts)} so far` : ""}. Read the red lines in Checks.`);
    if (all) { const head = body.closest(".qcard")?.querySelector(".qhead"); if (head && !head.querySelector(".status-correct")) head.insertAdjacentHTML("beforeend", `<span class="pill status-correct">Correct · +${fmtPts(pts)}</span>`); }
    if (react) run(true);
    btn.disabled = isLocked();
    busy = false;
  };
  body.querySelector("[data-run]").addEventListener("click", () => run(false));
  body.querySelector("[data-check]")?.addEventListener("click", check);
  body.querySelector("[data-reset]").addEventListener("click", () => { ed.value = q.starter || ""; entry.code = ed.value; onChange("code"); });
  if (react) run(true);
}
