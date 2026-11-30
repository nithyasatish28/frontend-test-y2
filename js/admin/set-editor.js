// The question editor: set details, parts, and every question type
// (multiple choice, fill in the blanks, and code in JavaScript, React, Python or terminal commands).
import { esc, uid as randomId, toast, confirmClick, debounce, promptLine, foldIntoPrompt } from "../lib/util.js";
import { labelQuestions, publishQuestion, blankNumbers } from "../lib/grade.js";
import { renderQuestion } from "../ui/question.js";
import { info } from "../ui/info.js";
import { menu } from "../ui/menu.js";
import { fold } from "../ui/fold.js";
import { createEditor } from "../ui/editor.js";
import { checkCode, LANGS } from "../runner/index.js";
import { DEFAULT_TERMINAL } from "../runner/terminal.js";
import { dialog } from "./dialog.js";
import { downloadSetCSV } from "./csv-questions.js";

export let leaveGuard = null;

const TYPES = { mcq: "Multiple choice", blanks: "Fill in the blanks", code: "Code", subjective: "Written answer" };
// The short name that fits on a chip in the question list.
const shortType = q => q.type === "code" ? (q.lang === "react" ? "React" : q.lang === "python" ? "Python" : q.lang === "terminal" ? "Terminal" : "JS")
  : q.type === "mcq" ? "MCQ" : q.type === "subjective" ? "Written" : "Blanks";
// What the type-specific half of the form is called.
const TYPED_LEGEND = { mcq: "Options", blanks: "Blanks", code: "Answer and checks", subjective: "Marking" };

// Whether this question has anything set up that changing its kind would throw away. A warning
// that sits on the screen for ever is a poor way to protect something; asking at the moment it
// would be lost is a better one, and it costs nothing when there is nothing to lose.
const hasMarking = q =>
  q.type === "mcq" ? (q.options || []).some(o => String(o).trim())
  : q.type === "blanks" ? String(q.code || "").trim() !== "" ||
      (q.blanks || []).some(b => (b.accept || []).some(a => String(a).trim()))
  : q.type === "code" ? (q.tests || []).length > 0 ||
      [q.starter, q.solution, q.setup].some(v => String(v || "").trim())
  : String(q.expected || "").trim() !== "";
const OPS = { equals: "is equal to", includes: "contains the text", matches: "matches the pattern", truthy: "is true", source: "Their code matches the pattern" };
const clone = v => JSON.parse(JSON.stringify(v));
const newQuestion = (type, section) => {
  const base = { id: "q" + randomId(8), section, type, prompt: "", hint: "" };
  if (type === "mcq") return { ...base, code: "", codeLang: "js", options: ["", "", "", ""], answer: 0 };
  if (type === "blanks") return { ...base, lang: "js", code: "const total = __1__ + 1;", blanks: [{ n: 1, accept: [""] }], anyOrder: false };
  if (type === "subjective") return { ...base, code: "", codeLang: "text", rows: 8, guidance: "", expected: "", points: 5 };
  return { ...base, lang: "js", starter: "", solution: "", setup: "", preview: "App", tests: [] };
};

// Problems that would confuse students. Shown above the editor and as a red ! in the list.
export function problems(q) {
  const out = [];
  if (!String(q.prompt || "").trim()) out.push("has nothing written for students to read");
  if (q.type === "mcq") {
    const opts = q.options || [];
    if (opts.length < 2) out.push("needs at least 2 options");
    if (opts.some(o => !String(o).trim())) out.push("has an empty option");
    if (!(q.answer >= 0 && q.answer < opts.length)) out.push("has no correct option marked");
  } else if (q.type === "blanks") {
    const nums = blankNumbers(q.code);
    if (!nums.length) out.push("has no blanks (write __1__ where a blank goes)");
    if (new Set(nums).size !== nums.length) out.push("uses the same blank number twice");
    for (const n of nums) { const b = (q.blanks || []).find(x => Number(x.n) === n); if (!b || !(b.accept || []).some(a => String(a).trim())) out.push(`blank ${n} has no accepted answer`); }
  } else if (q.type === "subjective") {
    if (!String(q.expected || "").trim()) out.push("has no marking notes (only you see them)");
  } else if (q.lang !== "terminal") {
    if (!(q.tests || []).length) out.push("has no tests, so it can never be marked correct");
    if ((q.tests || []).some(t => t.op !== "source" && !String(t.expr || "").trim())) out.push("has a test with nothing to check");
    // Test names are shown to students before they run anything, so a name that quotes its own
    // expected value hands the answer over with no devtools involved.
    const telling = (q.tests || []).filter(t => {
      const exp = String(t.expected ?? "").trim();
      return exp.length > 2 && String(t.name || "").includes(exp);
    });
    if (telling.length) out.push(`${telling.length} test name${telling.length === 1 ? "" : "s"} give the answer away (students see the names)`);
  } else if (q.terminalError) out.push("has a folder tree that isn’t valid JSON");
  return out;
}

export function mount(view, ctx, setId) {
  const { store } = ctx;
  let set = null, sel = null, find = "", dirty = false, saving = false, queued = false, failed = false, timer = null;
  const editors = [];
  view.innerHTML = `<a class="crumb" href="#/questions">← All question sets</a><div class="card"><p class="note">Loading…</p></div>`;

  // Nothing to ask about any more: leaving simply stops waiting out the pause and saves now.
  // The write carries on after the view has gone, since it never needed the page.
  leaveGuard = () => { flush(); return true; };
  // Closing the tab is the one thing that cannot be waited for.
  const onUnload = e => { if (dirty || saving) { e.preventDefault(); e.returnValue = ""; } };
  addEventListener("beforeunload", onUnload);
  const onKey = e => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") { e.preventDefault(); flush(); } };
  addEventListener("keydown", onKey);

  store.getSet(setId).then(s => {
    if (!s) { view.innerHTML = `<a class="crumb" href="#/questions">← All question sets</a><div class="card"><h2>That question set doesn’t exist</h2></div>`; return; }
    const { id: _id, ...rest } = s;
    set = rest;
    set.sections ||= []; set.questions ||= [];
    if (!set.sections.length) set.sections.push({ id: "s" + randomId(6), title: "Questions" });
    // A set saved while code above a question was a field of its own folds that code into the
    // question itself. It is not marked as a change: nothing a student sees differs either way,
    // so it would be an alarming thing to find waiting the moment a set is opened. It goes in
    // with the next real edit, and until then the fold simply happens again on the next open.
    foldIntoPrompt(set.questions);
    // Marks belong to a question, not to a set. A set that carried one number for all of them
    // hands it to every question that has not got its own, so nothing anybody is marked out of
    // changes on the way through.
    for (const q of set.questions) if (!(Number(q.points) > 0)) q.points = Number(set.points) || 1;
    delete set.points;
    sel = set.questions[0]?.id || null;
    layout();
  }).catch(e => { view.innerHTML = `<div class="card"><h2>Can’t open it</h2><p>${esc(e.message)}</p></div>`; });

  const $ = s => view.querySelector(s);
  const qById = id => set.questions.find(q => q.id === id);
  const labelled = () => labelQuestions(set);
  const markDirty = () => { dirty = true; failed = false; drawState(); refreshIssues(); schedule(); };

  // It saves itself, on a pause rather than on a keystroke: long enough that a sentence is one
  // save and not thirty, short enough that nobody gets up and leaves ahead of it.
  const QUIET = 900;
  const schedule = () => { clearTimeout(timer); timer = setTimeout(save, QUIET); };
  // Leaving, or Ctrl+S: do not wait out the pause.
  const flush = () => { clearTimeout(timer); timer = null; if (dirty) save(); };

  function layout() {
    view.innerHTML = `
      <div class="editor-shell">
      <aside class="side">
        <div class="side-head"><button class="nav-toggle" data-foldside type="button"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14.5 6.5 9 12l5.5 5.5"/></svg></button></div>
        <div class="side-body" data-side></div>
      </aside>
      <div class="editor-main">
      <div class="editor-top">
        <a class="crumb" href="#/questions">← All question sets</a>
        <b class="set-name" data-settitle>${esc(set.title || "Untitled")}</b>
        <span class="state" data-state></span>
        <button class="btn ghost small" data-settings type="button">Settings</button>
        ${menu(
          `<button data-dlcsv type="button" role="menuitem">Download as CSV</button>` +
          `<button data-dup type="button" role="menuitem">Duplicate set</button>` +
          `<button data-delset type="button" role="menuitem" class="danger">Delete set</button>`,
          "More for this set")}
      </div>
      <div class="issues" data-issues hidden></div>
      <section class="card" data-form></section>
      </div>
      </div>`;
    $("[data-settings]").addEventListener("click", openSettings);
    fold($("[data-foldside]"), { key: "checkpoint-qside", attr: "qside",
      expand: "Show the question list", collapse: "Hide the question list" });
    $("[data-dlcsv]").addEventListener("click", () => downloadSetCSV(clean(set)));
    $("[data-dup]").addEventListener("click", async () => {
      try { const id = await store.saveSet(null, { ...clone(set), title: (set.title || "Untitled") + " (copy)", ownerUid: ctx.user.uid, ownerName: ctx.user.email || "" }); toast("Copied. You’re now editing the copy."); dirty = false; ctx.go("#/questions/" + id); }
      catch (e) { toast(e.message, "err"); }
    });
    $("[data-delset]").addEventListener("click", e => confirmClick(e.currentTarget, async () => {
      try { await store.deleteSet(setId); dirty = false; toast("Question set deleted. Past sessions keep their own copy."); ctx.go("#/questions"); }
      catch (ex) { toast(ex.message, "err"); }
    }, "Click again to delete the set"));
    drawSide(); drawForm(); drawState(); refreshIssues();
  }
  function drawState() {
    const s = $("[data-state]"); if (!s) return;
    s.className = "state" + (failed ? " bad-text" : "");
    s.title = failed ? "The last save didn’t go through. It will try again when you next change something." : "";
    // Saving is the ordinary case and needs no running commentary. The line stays empty until
    // something is actually in the air, and red if it did not land.
    s.textContent = failed ? "Not saved" : (dirty || saving) ? "Saving…" : "";
  }
  function refreshIssues() {
    const box = $("[data-issues]"); if (!box) return;
    const list = [];
    if (!String(set.title || "").trim()) list.push("The set has no title.");
    labelled().forEach(q => problems(q).forEach(p => list.push(`${q.label} ${p}.`)));
    box.hidden = !list.length;
    box.innerHTML = `<b>Fix before using this set in a session:</b><ul>${list.slice(0, 8).map(x => `<li>${esc(x)}</li>`).join("")}${list.length > 8 ? `<li>…and ${list.length - 8} more</li>` : ""}</ul>`;
    view.querySelectorAll(".qitem").forEach(b => { const q = qById(b.dataset.id); b.querySelector(".warnmark").textContent = q && problems(q).length ? "!" : ""; });
  }
  async function save() {
    clearTimeout(timer); timer = null;
    if (!dirty) return;
    // One save at a time. An edit made while one is in the air queues another rather than
    // racing it, or whichever finished last would decide what the set contains.
    if (saving) { queued = true; return; }
    saving = true;
    // Cleared before the wait, not after: anything typed while this is in the air must set it
    // again, or that edit would be quietly counted as part of a save that went without it.
    dirty = false;
    drawState();
    // drop accepted answers for blanks that are no longer in the code
    for (const q of set.questions) if (q.type === "blanks") { const nums = blankNumbers(q.code); q.blanks = (q.blanks || []).filter(b => nums.includes(Number(b.n))); }
    try {
      await store.saveSet(setId, { ...clean(set), ownerUid: set.ownerUid || ctx.user.uid, ownerName: set.ownerName || ctx.user.email || "" });
      failed = false;
    } catch (e) {
      // It did not land, so do not let the page say it did.
      dirty = true; failed = true;
      toast("Couldn’t save: " + e.message, "err");
    }
    saving = false;
    drawState();
    // Go again for whatever arrived while this one was out — but never after a failure, or a
    // broken connection becomes a loop that toasts once a second for as long as it lasts.
    if (!failed && (queued || dirty)) { queued = false; schedule(); }
  }
  const clean = s => { const c = clone(s); c.questions.forEach(q => { delete q.terminalError; delete q.terminalText; }); return c; };

  // Everything about the set rather than about one question. It is a dialog because it is not
  // what you came to this screen to do: you set it when you make the set and once in a while
  // after that, and in between it should not be taking up the rail you work in.
  function openSettings() {
    const d = dialog(`<div class="dlg-body"><h2>Question set settings</h2>
      <label class="field"><span>Title</span><input data-k="title" value="${esc(set.title || "")}"></label>
      <label class="field"><span>Description <small>(only you see it)</small></span><input data-k="description" value="${esc(set.description || "")}"></label>
      <label class="field"><span>Minutes <small>(for the whole test)</small></span><input data-k="minutes" type="number" min="1" max="300" value="${set.minutes ?? 45}"></label>
      <!-- Each answer is the next one's question: there is no cost to set until hints are
           allowed, and no number to set until they cost something. -->
      <label class="switch"><input type="checkbox" data-hints ${set.hintsAllowed !== false ? "checked" : ""}> Questions can have hints</label>
      <label class="switch" data-costrow ${set.hintsAllowed === false ? "hidden" : ""}><input type="checkbox" data-hintcost ${(set.hintPenalty ?? 0.5) > 0 ? "checked" : ""}> A hint costs marks</label>
      <label class="field" data-costnum ${set.hintsAllowed === false || !((set.hintPenalty ?? 0.5) > 0) ? "hidden" : ""}><span>How many marks a hint costs</span><input data-k="hintPenalty" type="number" min="0.25" step="0.25" value="${(set.hintPenalty ?? 0.5) || 0.5}"></label>
      <label class="switch"><input type="checkbox" data-part ${set.partMarks !== false ? "checked" : ""}> Part marks ${info(
        "On by default: 3 of 4 blanks right is worth three quarters of the question, and so is 3 of 4 checks " +
        "passing on a code question. Turn it off and only a completely right answer scores. Either way nobody " +
        "loses a mark they already had — a student who once passed every check keeps the whole mark.",
        "What part marks do")}</label>
      </div><div class="dlg-foot"><button class="btn" data-close type="button">Done</button></div>`);
    const at = sel => d.el.querySelector(sel);
    // Nothing to apply on the way out: each field writes straight through, and the set saves
    // itself, so closing is only closing.
    at("[data-k=title]").addEventListener("input", e => {
      set.title = e.target.value; markDirty();
      const name = view.querySelector("[data-settitle]"); if (name) name.textContent = e.target.value;
    });
    d.el.querySelectorAll("[data-k]:not([data-k=title])").forEach(inp => inp.addEventListener("input", () => {
      set[inp.dataset.k] = inp.type === "number" ? Number(inp.value) : inp.value; markDirty();
    }));
    at("[data-part]").addEventListener("change", e => { set.partMarks = e.target.checked; markDirty(); });
    const hintsOn = at("[data-hints]"), costOn = at("[data-hintcost]");
    const costRow = at("[data-costrow]"), costNum = at("[data-costnum]");
    const syncHints = () => {
      costRow.hidden = !hintsOn.checked;
      costNum.hidden = !(hintsOn.checked && costOn.checked);
    };
    hintsOn.addEventListener("change", () => { set.hintsAllowed = hintsOn.checked; syncHints(); markDirty(); });
    costOn.addEventListener("change", () => {
      set.hintPenalty = costOn.checked ? (Number(costNum.querySelector("input").value) || 0.5) : 0;
      syncHints(); markDirty();
    });
  }

  // Hide what does not match, and hide a part whose questions have all gone. Adding is hidden
  // while filtering, because "add a question" under a list that is only showing some of them
  // reads like it would add one of those.
  function applyFind() {
    const side = $("[data-side]"); if (!side) return;
    const t = find.trim().toLowerCase();
    for (const part of side.querySelectorAll(".part")) {
      let any = false;
      for (const row of part.querySelectorAll(".qrow")) {
        const hit = !t || row.textContent.toLowerCase().includes(t);
        row.hidden = !hit;
        if (hit) any = true;
      }
      part.hidden = !!t && !any;
      const add = part.querySelector(".addrow"); if (add) add.hidden = !!t;
    }
    const none = side.querySelector("[data-nofind]");
    if (none) none.hidden = !(t && !side.querySelector(".qrow:not([hidden])"));
  }

  /* ─────────── left side: set details, parts, question list ─────────── */
  function drawSide() {
    // keep the list in part order, so moving up/down follows what you see
    const order = new Map(set.sections.map((s, i) => [s.id, i]));
    set.questions = set.questions.map((q, i) => [q, i]).sort((a, b) => (order.get(a[0].section) ?? 1e9) - (order.get(b[0].section) ?? 1e9) || a[1] - b[1]).map(x => x[0]);
    const side = $("[data-side]"), lab = labelled();
    // Worth a box only once the list is longer than you can take in at a glance.
    const searchable = set.questions.length > 8;
    side.innerHTML = `
      <h3>Parts and questions</h3>
      ${searchable ? `<input class="qfind" type="search" data-find value="${esc(find)}"
        placeholder="Find a question" aria-label="Find a question">
        <p class="note" data-nofind hidden>Nothing matches that.</p>` : ""}
      ${set.sections.map((s, i) => {
        const qs = lab.filter(q => q.section === s.id);
        return `<div class="part"><div class="sec-row"><b>${String.fromCharCode(65 + i)}</b><input data-sec="${esc(s.id)}" value="${esc(s.title)}" aria-label="Part ${String.fromCharCode(65 + i)} name">
          ${menu(
            `<button data-secup="${i}" role="menuitem" type="button" ${i === 0 ? "disabled" : ""}>Move part up</button>` +
            `<button data-secdel="${i}" role="menuitem" type="button" class="danger" title="${qs.length ? "Move or delete its questions first" : "Delete this part"}" ${qs.length || set.sections.length === 1 ? "disabled" : ""}>Delete part</button>`,
            `More for part ${String.fromCharCode(65 + i)}`)}</div>
          <div class="qitems">${qs.map(q => { const gi = set.questions.findIndex(x => x.id === q.id); return `<div class="qrow"><button class="qitem${q.id === sel ? " on" : ""}" data-id="${esc(q.id)}" type="button" title="${esc(promptLine(q.prompt, 120) || "Not written yet")}">
            <span class="lab">${q.label}</span>
            <span class="ttl">${esc(promptLine(q.prompt, 80) || "Not written yet")}</span>
            <span class="qmeta"><span class="typ k-${esc(q.type || "")}">${esc(shortType(q))}</span>${
              q.points ? `<span class="pts">${q.points} pt</span>` : ""}<span class="warnmark" title="Something is missing in this question"></span></span>
          </button>${menu(
            `<button data-qact="up" data-qid="${esc(q.id)}" role="menuitem" type="button" ${gi === 0 ? "disabled" : ""}>Move up</button>` +
            `<button data-qact="down" data-qid="${esc(q.id)}" role="menuitem" type="button" ${gi === set.questions.length - 1 ? "disabled" : ""}>Move down</button>` +
            `<button data-qact="dup" data-qid="${esc(q.id)}" role="menuitem" type="button">Duplicate</button>` +
            `<button data-qact="del" data-qid="${esc(q.id)}" role="menuitem" type="button" class="danger">Delete</button>`,
            `More for question ${q.label}`)}</div>`; }).join("")}</div>
          <div class="addrow">${menu(
            `<button data-add="mcq" data-to="${esc(s.id)}" type="button" role="menuitem">Multiple choice</button>` +
            `<button data-add="blanks" data-to="${esc(s.id)}" type="button" role="menuitem">Fill in the blanks</button>` +
            `<button data-add="code" data-to="${esc(s.id)}" type="button" role="menuitem">Code</button>` +
            `<button data-add="subjective" data-to="${esc(s.id)}" type="button" role="menuitem">Written answer</button>`,
            `Add a question to part ${String.fromCharCode(65 + i)}`, "+ Add question", "btn ghost small")}</div></div>`;
      }).join("")}
      <button class="btn ghost small add-part" data-addsec type="button">+ Add a part</button>`;
    side.querySelectorAll("[data-k]").forEach(inp => inp.addEventListener("input", () => {
      const k = inp.dataset.k;
      set[k] = inp.type === "number" ? Number(inp.value) : inp.value;
      markDirty();
    }));

    side.querySelectorAll("[data-sec]").forEach(inp => inp.addEventListener("input", () => { set.sections.find(s => s.id === inp.dataset.sec).title = inp.value; markDirty(); }));
    side.querySelectorAll("[data-secup]").forEach(b => b.addEventListener("click", () => { const i = +b.dataset.secup; [set.sections[i - 1], set.sections[i]] = [set.sections[i], set.sections[i - 1]]; markDirty(); drawSide(); drawForm(); }));
    side.querySelectorAll("[data-secdel]").forEach(b => b.addEventListener("click", () => { set.sections.splice(+b.dataset.secdel, 1); markDirty(); drawSide(); }));
    side.querySelector("[data-addsec]").addEventListener("click", () => { set.sections.push({ id: "s" + randomId(6), title: "New part" }); markDirty(); drawSide(); });
    side.querySelectorAll(".qitem").forEach(b => b.addEventListener("click", () => { sel = b.dataset.id; drawSide(); drawForm(); }));
    side.querySelector("[data-find]")?.addEventListener("input", e => { find = e.target.value; applyFind(); });
    applyFind();
    side.querySelectorAll("[data-qact]").forEach(b => b.addEventListener("click", e => {
      const id = b.dataset.qid, i = set.questions.findIndex(x => x.id === id);
      if (b.dataset.qact === "up") return move(-1, id);
      if (b.dataset.qact === "down") return move(1, id);
      if (b.dataset.qact === "dup") {
        const copy = { ...clone(set.questions[i]), id: "q" + randomId(8) };
        set.questions.splice(i + 1, 0, copy); sel = copy.id; markDirty(); drawSide(); drawForm(); return;
      }
      // The one thing here you cannot undo, so it asks twice — and the menu stays open under it.
      confirmClick(e.currentTarget, () => {
        set.questions.splice(i, 1);
        if (sel === id) sel = set.questions[Math.min(i, set.questions.length - 1)]?.id || null;
        markDirty(); drawSide(); drawForm();
      }, "Click again to delete");
    }));
    side.querySelectorAll("[data-add]").forEach(b => b.addEventListener("click", () => {
      const q = newQuestion(b.dataset.add, b.dataset.to);
      // keep the part's questions together: insert after its last question
      const lastIdx = set.questions.map(x => x.section).lastIndexOf(b.dataset.to);
      set.questions.splice(lastIdx === -1 ? set.questions.length : lastIdx + 1, 0, q);
      sel = q.id; markDirty(); drawSide(); drawForm();
      $("[data-form] [data-q='prompt']")?.focus();
    }));
    refreshIssues();
  }

  /* ─────────── right side: the selected question ─────────── */
  function drawForm() {
    editors.length = 0;
    const form = $("[data-form]"), q = qById(sel);
    if (!q) {
      const none = !set.questions.length;
      form.innerHTML = `<div class="empty"><b>${none ? "No questions yet" : "No question open"}</b>
        <p class="note">${none ? "Add the first one with <b>+ Add question</b>, under the part on the left."
                               : "Pick one from the list on the left."}</p></div>`;
      return;
    }
    const lab = labelled().find(x => x.id === q.id);
    // The kind of question colours its own two panels, so the eye lands on what is being asked
    // and how it is answered rather than on the settings around them.
    form.className = `card q-${q.type || ""}`;
    form.innerHTML = `
      <div class="page-head">
        <span class="pill q-${esc(q.type || "")}">${lab.label}</span>
        ${menu(Object.entries(TYPES).map(([k, v]) =>
          `<button data-settype="${k}" role="menuitem" type="button"${k === q.type ? ` class="on"` : ""}>${v}</button>`).join(""),
          "Change the kind of question", `${TYPES[q.type]} <i>▾</i>`, "head-pick")}
        <label class="head-field"><span>Points</span><input data-points type="number" min="0.5" step="0.5" value="${q.points ?? 1}"></label>
        <div class="ph-actions">
          <button class="btn ghost small" data-preview type="button">Preview as a student</button>
        </div>
      </div>
      <fieldset class="fgroup focus">
        <legend>Question</legend>
        <div class="field"><textarea data-q="prompt" rows="5" aria-label="The question students read"
          placeholder="What students read. Its first line names it in the list. **bold**, \`code\`, - for a list, \`\`\` for a code block."
          >${esc(q.prompt)}</textarea></div>
      </fieldset>
      <fieldset class="fgroup focus">
        <legend>${esc(TYPED_LEGEND[q.type] || "")}</legend>
        <div data-typed></div>
      </fieldset>
      <fieldset class="fgroup">
        <legend>Hint</legend>
        <div class="field"><textarea data-q="hint" rows="2" aria-label="The hint"
          placeholder="Shown only if a student asks for it, and it costs them.">${esc(q.hint || "")}</textarea></div>

      </fieldset>`;
    form.querySelectorAll("[data-q]").forEach(inp => inp.addEventListener("input", () => {
      q[inp.dataset.q] = inp.value; markDirty();
      if (inp.dataset.q === "prompt") { const it = view.querySelector(`.qitem[data-id="${q.id}"] .ttl`); if (it) it.textContent = promptLine(inp.value, 80) || "Not written yet"; }
    }));
    form.querySelectorAll("[data-settype]").forEach(b => b.addEventListener("click", () => {
      const want = b.dataset.settype;
      if (want === q.type) return;
      if (hasMarking(q) && !confirm(`Changing this to ${TYPES[want]} clears the marking set up for it. Change it anyway?`)) return;
      const fresh = newQuestion(want, q.section);
      const keep = { id: q.id, prompt: q.prompt, hint: q.hint, ...(q.points ? { points: q.points } : {}) };
      for (const k of Object.keys(q)) delete q[k];
      Object.assign(q, fresh, keep);
      markDirty(); drawSide(); drawForm();
    }));
    form.querySelector("[data-points]").addEventListener("input", e => {
      const v = Number(e.target.value);
      if (e.target.value === "" || !(v > 0)) delete q.points; else q.points = v;
      markDirty(); drawSide();
    });
    form.querySelector("[data-preview]").addEventListener("click", () => preview(q));
    const typed = form.querySelector("[data-typed]");
    if (q.type === "mcq") mcqForm(typed, q);
    else if (q.type === "blanks") blanksForm(typed, q);
    else if (q.type === "subjective") subjectiveForm(typed, q);
    else codeForm(typed, q);
  }
  // Move within the same part; at the edge, move into the next/previous part.
  function move(dir, id = sel) {
    const q = qById(id), i = set.questions.indexOf(q), j = i + dir;
    if (j < 0 || j >= set.questions.length) return;
    const other = set.questions[j];
    if (other.section !== q.section) q.section = other.section;
    else [set.questions[i], set.questions[j]] = [set.questions[j], set.questions[i]];
    markDirty(); drawSide(); drawForm();
  }

  // A written answer: no key, no tests. Everything here except the prompt and the optional
  // code block stays with you — students never receive the marking notes.
  function subjectiveForm(box, q) {
    box.innerHTML = `
      <label class="field"><span>Marking notes <small>(only you ever see these)</small></span>
        <textarea class="input" data-expected rows="6"
          placeholder="What a full-mark answer covers. Shown beside each student's answer while you mark.">${esc(q.expected || "")}</textarea></label>
      <p class="note">Written answers are never marked by the app. After the test, open the session and
        press <b>Mark written answers</b> to read them and give marks — part marks included.</p>`;
    const bind = (sel, key, cast = v => v) => box.querySelector(sel).addEventListener("input", e => { q[key] = cast(e.target.value); markDirty(); });
    bind("[data-expected]", "expected");
  }

  function mcqForm(box, q) {
    box.innerHTML = `
      <div data-opts></div>
      <div class="actions"><button class="btn ghost small" data-addopt type="button">+ Add an option</button></div>`;
    const drawOpts = () => {
      const o = box.querySelector("[data-opts]");
      o.innerHTML = q.options.map((t, i) => `<div class="opt-row${q.answer === i ? " right" : ""}"><label title="Mark ${"ABCDEFGH"[i]} as the right answer"><input type="radio" name="right-${q.id}" value="${i}" ${q.answer === i ? "checked" : ""} aria-label="${"ABCDEFGH"[i]} is correct"> ${"ABCDEFGH"[i]}</label><input type="text" data-o="${i}" value="${esc(t)}" placeholder="Option ${"ABCDEFGH"[i]} (use \`backticks\` for code)"><button class="icon-btn" data-delopt="${i}" type="button" title="Remove" ${q.options.length <= 2 ? "disabled" : ""}>✕</button></div>`).join("");
      o.querySelectorAll("[data-o]").forEach(inp => inp.addEventListener("input", () => { q.options[+inp.dataset.o] = inp.value; markDirty(); }));
      o.querySelectorAll("input[type=radio]").forEach(r => r.addEventListener("change", () => { q.answer = +r.value; markDirty(); }));
      o.querySelectorAll("[data-delopt]").forEach(b => b.addEventListener("click", () => {
        const i = +b.dataset.delopt; q.options.splice(i, 1);
        if (q.answer === i) q.answer = 0; else if (q.answer > i) q.answer--;
        markDirty(); drawOpts();
      }));
      box.querySelector("[data-addopt]").disabled = q.options.length >= 8;
    };
    box.querySelector("[data-addopt]").addEventListener("click", () => { q.options.push(""); markDirty(); drawOpts(); });
    drawOpts();
  }

  function blanksForm(box, q) {
    box.innerHTML = `
      <div class="form-grid cols-2">
        <label class="field"><span>Language</span><select data-lang><option value="js">JavaScript / React</option><option value="python">Python</option><option value="shell">Terminal</option></select></label>
        <label class="field"><span>&nbsp;</span><span class="switch"><input type="checkbox" data-any ${q.anyOrder ? "checked" : ""}> The blanks can be filled in any order</span></label>
      </div>
      <div class="field"><span>Code with blanks <small>— write <code>__1__</code>, <code>__2__</code>… where each blank goes</small></span>
        <textarea class="input mono" data-code rows="${Math.min(16, Math.max(4, q.code.split("\n").length + 1))}">${esc(q.code)}</textarea>
        <div><button class="btn ghost small" data-ins type="button">Insert a blank at the cursor</button></div></div>
      <div class="field"><span>Accepted answers <small>— one per line. Spaces and a final ; are ignored; capitals count.</small></span><div data-blanks></div></div>`;
    const lang = box.querySelector("[data-lang]"), code = box.querySelector("[data-code]");
    lang.value = q.lang || "js";
    lang.addEventListener("change", () => { q.lang = lang.value; markDirty(); });
    box.querySelector("[data-any]").addEventListener("change", e => { q.anyOrder = e.target.checked; markDirty(); });
    const drawBlanks = () => {
      const nums = blankNumbers(q.code);
      q.blanks ||= [];
      for (const n of nums) if (!q.blanks.some(b => Number(b.n) === n)) q.blanks.push({ n, accept: [""] });
      box.querySelector("[data-blanks]").innerHTML = nums.length ? nums.map(n => {
        const b = q.blanks.find(x => Number(x.n) === n);
        return `<div class="blank-row"><b>__${n}__</b><textarea rows="${Math.max(1, b.accept.length)}" data-n="${n}" placeholder="e.g. useState">${esc(b.accept.join("\n"))}</textarea></div>`;
      }).join("") : `<p class="note">No blanks yet.</p>`;
      box.querySelectorAll("[data-n]").forEach(t => t.addEventListener("input", () => { q.blanks.find(x => Number(x.n) === +t.dataset.n).accept = t.value.split("\n"); markDirty(); }));
    };
    const redraw = debounce(drawBlanks, 400);
    code.addEventListener("input", () => { q.code = code.value; markDirty(); redraw(); });
    box.querySelector("[data-ins]").addEventListener("click", () => {
      const used = blankNumbers(q.code), n = used.length ? Math.max(...used) + 1 : 1;
      code.focus(); code.setRangeText(`__${n}__`, code.selectionStart, code.selectionEnd, "end");
      q.code = code.value; markDirty(); drawBlanks();
    });
    drawBlanks();
  }

  function codeForm(box, q) {
    const term = q.lang === "terminal", py = q.lang === "python", react = q.lang === "react";
    if (term && !q.terminal) q.terminal = clone(DEFAULT_TERMINAL);
    box.innerHTML = `
      <div class="form-grid cols-2">
        <label class="field"><span>Language</span><select data-lang>${Object.entries(LANGS).map(([k, v]) => `<option value="${k}" ${k === q.lang ? "selected" : ""}>${v}</option>`).join("")}</select></label>
        ${react ? `<label class="field"><span>Component to show in the preview</span><input class="mono" data-preview-name value="${esc(q.preview || "App")}"></label>` : ""}
        ${py ? `<label class="field"><span>Sample input for input() <small>(one line each; tests see it as OUTPUT)</small></span><textarea class="mono" rows="2" data-stdin>${esc(q.stdin || "")}</textarea></label>` : ""}
      </div>
      ${term ? `
        <div class="form-grid cols-3">
          <label class="field"><span>The terminal opens in</span><input class="mono" data-t="start" value="${esc(q.terminal.start)}"></label>
          <label class="field"><span>The app’s folder</span><input class="mono" data-t="app" value="${esc(q.terminal.app)}"></label>
          <label class="field"><span>The app starts with</span><select data-t="script"><option value="dev">npm run dev (Vite)</option><option value="start">npm start (Create React App)</option></select></label>
        </div>
        <label class="field"><span>Folders on the pretend computer <small>(JSON: folders are { }, files are 1)</small></span><textarea class="mono" rows="6" data-tree>${esc(q.terminalText ?? JSON.stringify(q.terminal.tree, null, 2))}</textarea></label>
        <p class="note">The checks are built in: they end in the app’s folder, install the packages, and start the app, in that order.</p>` : ""}
      <div class="field"><span>Starter code <small>(what students begin with)</small></span><div data-ed="starter"></div></div>
      <div class="field"><span>Model answer <small>(only you see it; used to test your tests)</small></span><div data-ed="solution"></div></div>
      ${term ? "" : `
      <details class="field" ${q.setup ? "open" : ""}><summary><b>Hidden test setup</b> <small class="note">— sample data or helpers the tests use; runs before each test, students don’t see it</small></summary><div data-ed="setup" style="margin-top:6px"></div></details>
      <div class="field"><span>Tests <small>(each one is a check students see by name)</small></span>
        ${testHelp(q.lang)}
        <div data-tests></div>
        <div class="actions"><button class="btn ghost small" data-addtest type="button">+ Add a test</button><button class="btn small" data-runsol type="button">Run the tests on the model answer</button><button class="btn ghost small" data-runstart type="button">…on the starter code</button><span class="note" data-runnote></span></div>
      </div>`}`;
    box.querySelector("[data-lang]").addEventListener("change", e => {
      q.lang = e.target.value;
      if (q.lang === "terminal") q.terminal ||= clone(DEFAULT_TERMINAL);
      markDirty(); drawSide(); drawForm();
    });
    box.querySelector("[data-preview-name]")?.addEventListener("input", e => { q.preview = e.target.value.trim(); markDirty(); });
    box.querySelector("[data-stdin]")?.addEventListener("input", e => { q.stdin = e.target.value; markDirty(); });
    if (term) {
      box.querySelector('[data-t="script"]').value = q.terminal.script || "dev";
      box.querySelectorAll("[data-t]").forEach(inp => inp.addEventListener("input", () => { q.terminal[inp.dataset.t] = inp.value.trim(); markDirty(); }));
      box.querySelector("[data-tree]").addEventListener("input", e => {
        q.terminalText = e.target.value;
        try { q.terminal.tree = JSON.parse(e.target.value); delete q.terminalError; } catch { q.terminalError = true; }
        markDirty();
      });
    }
    for (const k of ["starter", "solution", "setup"]) {
      const host = box.querySelector(`[data-ed="${k}"]`); if (!host) continue;
      const lines = Math.max(6, Math.min(22, String(q[k] || "").split("\n").length + 2));
      editors.push(createEditor(host, { value: q[k] || "", lang: k === "setup" && q.lang === "react" ? "js" : q.lang, label: k, height: lines * 22 + 30, onChange: v => { q[k] = v; markDirty(); } }));
    }
    if (term) return;
    const drawTests = results => {
      const t = box.querySelector("[data-tests]");
      q.tests ||= [];
      t.innerHTML = q.tests.length ? q.tests.map((x, i) => {
        const r = results && results[i];
        return `<div class="test-card ${r ? (r.pass ? "pass" : "fail") : ""}">
          <div class="test-top"><b class="mono">${i + 1}</b><input data-f="name" data-i="${i}" value="${esc(x.name || "")}" placeholder="What students see, e.g. cheapTitles(products, 50) → [&quot;Notebook&quot;, &quot;Pen&quot;]">
            <button class="icon-btn" data-tup="${i}" type="button" title="Move up" ${i === 0 ? "disabled" : ""}>↑</button><button class="icon-btn" data-tdel="${i}" type="button" title="Delete test">✕</button></div>
          <div class="test-body">
            <input class="mono" data-f="expr" data-i="${i}" value="${esc(x.expr || "")}" placeholder="${esc(exprPlaceholder(q.lang))}" ${x.op === "source" ? "hidden" : ""} aria-label="What to check">
            <select data-f="op" data-i="${i}" aria-label="How to compare" ${x.op === "source" ? 'style="grid-column:1/3"' : ""}>${Object.entries(OPS).map(([k, v]) => `<option value="${k}" ${k === (x.op || "equals") ? "selected" : ""}>${v}</option>`).join("")}</select>
            <input class="mono" data-f="expected" data-i="${i}" value="${esc(x.expected || "")}" placeholder="${x.op === "equals" || !x.op ? (q.lang === "python" ? "[2, 4]" : '["Notebook", "Pen"]') : x.op === "includes" ? "text" : "regular expression"}" ${x.op === "truthy" ? "hidden" : ""} aria-label="Expected">
          </div>
          <div class="test-msg"><input data-f="msg" data-i="${i}" value="${esc(x.msg || "")}" placeholder="Message when it fails (optional). {got} shows what came out."></div>
          ${r ? `<div class="test-res ${r.pass ? "ok" : "no"}">${r.pass ? "✓ passes" : "✗ " + esc(r.why)}</div>` : ""}
        </div>`;
      }).join("") : `<p class="note">No tests yet. Add one, then press “Run the tests on the model answer”.</p>`;
      t.querySelectorAll("[data-f]").forEach(inp => inp.addEventListener(inp.tagName === "SELECT" ? "change" : "input", () => {
        q.tests[+inp.dataset.i][inp.dataset.f] = inp.value; markDirty();
        if (inp.dataset.f === "op") drawTests();
      }));
      t.querySelectorAll("[data-tdel]").forEach(b => b.addEventListener("click", () => { q.tests.splice(+b.dataset.tdel, 1); markDirty(); drawTests(); }));
      t.querySelectorAll("[data-tup]").forEach(b => b.addEventListener("click", () => { const i = +b.dataset.tup; [q.tests[i - 1], q.tests[i]] = [q.tests[i], q.tests[i - 1]]; markDirty(); drawTests(); }));
    };
    box.querySelector("[data-addtest]").addEventListener("click", () => { q.tests.push({ name: "", expr: "", op: "equals", expected: "", msg: "" }); markDirty(); drawTests(); box.querySelector(".test-card:last-child [data-f=name]")?.focus(); });
    const runOn = async (which, btn) => {
      const note = box.querySelector("[data-runnote]");
      if (!q.tests.length) { note.textContent = "Add a test first."; return; }
      btn.disabled = true; note.textContent = q.lang === "python" ? "Running (Python takes a few seconds the first time)…" : "Running…";
      const pq = publishQuestion({ ...labelled().find(x => x.id === q.id) }, "editor");
      const res = await checkCode(pq, q[which] || "", { tests: q.tests, reveal: true });
      const passed = res.filter(r => r.pass).length;
      note.textContent = which === "solution"
        ? (passed === res.length ? `All ${res.length} pass on the model answer.` : `${passed} of ${res.length} pass on the model answer. Fix the tests or the answer.`)
        : `${passed} of ${res.length} pass on the starter code${passed === res.length ? ": students would get it right without doing anything!" : "."}`;
      btn.disabled = false;
      drawTests(res);
    };
    box.querySelector("[data-runsol]").addEventListener("click", e => runOn("solution", e.currentTarget));
    box.querySelector("[data-runstart]").addEventListener("click", e => runOn("starter", e.currentTarget));
    drawTests();
  }

  function preview(q) {
    const lab = labelled().find(x => x.id === q.id), pq = publishQuestion(lab, "preview");
    const sec = set.sections.find(s => s.id === q.section);
    const d = dialog(`<div class="dlg-body"><h2>Preview as a student</h2><p class="note">Try it: nothing here is saved.</p><div class="preview-frame"><article class="qcard" data-card></article></div></div><div class="dlg-foot"><button class="btn" data-close type="button">Close</button></div>`, { wide: true });
    const entry = { s: null, h: false };
    const draw = () => renderQuestion(d.el.querySelector("[data-card]"), {
      q: pq, entry, session: { hintPenalty: set.hintPenalty ?? 0.5, hintsAllowed: set.hintsAllowed !== false,
        partMarks: set.partMarks !== false, salt: "preview" }, isLocked: () => false,
      meta: { sectionTitle: sec?.title }, onChange: () => {},
    });
    draw();
  }

  return () => { flush(); leaveGuard = null; removeEventListener("beforeunload", onUnload); removeEventListener("keydown", onKey); };
}

function exprPlaceholder(lang) {
  return lang === "python" ? "even_numbers([1, 2, 3, 4])" : lang === "react" ? "(await render(App)).text" : "cheapTitles(products, 50)";
}
function testHelp(lang) {
  if (lang === "python") return `<details class="help"><summary>How Python tests work</summary>
    <p>Each test runs a Python expression after the student’s program, and compares what comes out. It can use their functions and variables, and:</p>
    <p><code>OUTPUT</code> what the program printed (with the sample input) · <code>run("3\\n4")</code> runs the program again with this input and gives what it printed · <code>SOURCE</code> their code</p>
    <p>Examples: <code>even_numbers([1, 2, 3, 4])</code> is equal to <code>[2, 4]</code> · <code>OUTPUT</code> contains the text <code>Sum: 7</code> · their code matches the pattern <code>\\bfor\\b</code></p>
    <p><b>Libraries.</b> <code>import pandas</code> (or numpy, and the rest of the Pyodide list) works: the package is fetched the first time a question imports it, then kept for the session.
      <code>import jwt</code> works too, as a small stand-in built into the app — HS256 only, but real signing and the same errors — because the browser has no PyJWT of its own. It is a real download — about 7.5 MB for pandas and what it needs — so the first student to reach the question waits a little. Anything the <b>Hidden test setup</b> defines (a <code>df</code>, sample data) is handed to the student's program too, so you can say “<code>df</code> is already loaded” in the question.</p></details>`;
  if (lang === "react") return `<details class="help"><summary>How React tests work</summary>
    <p>Each test is a JavaScript expression (you can use <code>await</code>). <code>render(Component, props, options)</code> puts a component on a hidden page and gives back:</p>
    <p><code>.text</code> all the text · <code>.count("li")</code> how many · <code>.texts("li")</code> each one’s text · <code>.attr("img", "src")</code> · <code>.fetchCalls</code> the URLs it fetched · <code>await .click("Add")</code> · <code>await .type("input", "hi")</code></p>
    <p>Options: <code>{ reply: DATA }</code> makes <code>fetch</code> answer with DATA (put DATA in the hidden setup) · <code>{ wait: 300 }</code> waits longer.</p>
    <p>Examples: <code>(await render(Menu)).count("li")</code> is equal to <code>4</code> · <code>(await render(UserList, {}, { reply: USERS })).text</code> contains the text <code>Grace</code></p></details>`;
  return `<details class="help"><summary>How JavaScript tests work</summary>
    <p>Each test is a JavaScript expression run after the student’s code; it can call their functions. Compare with <b>is equal to</b> (a JavaScript value, like <code>["Notebook", "Pen"]</code> or <code>110</code> or <code>"Sold out"</code>), <b>contains the text</b>, <b>matches the pattern</b> (a regular expression), or <b>is true</b>.</p>
    <p><code>LOGS</code> is every line their code printed with console.log. Put sample data in the hidden setup, e.g. <code>const products = [...]</code>.</p></details>`;
}
