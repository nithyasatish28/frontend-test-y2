// The form for a code question: the language, the three code boxes, and the checks.
//
// It lives apart from the rest of the editor because it is half of it by weight, and because
// nothing else in the editor needs any of it. What it still needs from the editor it is handed:
//   markDirty            something changed and has to be saved
//   drawSide, drawForm   the language picker changes what the form is made of
//   editors              the code boxes, so the editor can tidy them up when it leaves
//   labelled             the questions with their A1, B2 labels, to run a check as published
import { esc, clone } from "../lib/util.js";
import { publishQuestion } from "../lib/grade.js";
import { createEditor } from "../ui/editor.js";
import { checkCode, LANGS } from "../runner/index.js";
import { ARROW, COMPARE_WORDS as OPS, checkLine, parseCheck, fillFromRun } from "../lib/checks.js";
import { DEFAULT_TERMINAL } from "../runner/terminal.js";

export function codeForm(box, q, ctx) {
const { markDirty, drawSide, drawForm, editors, labelled } = ctx;
  const term = q.lang === "terminal", py = q.lang === "python", react = q.lang === "react";
  if (term && !q.terminal) q.terminal = clone(DEFAULT_TERMINAL);
  box.innerHTML = `
    <div class="form-grid cols-2">
      <label class="field"><span>Language</span><select data-lang>${Object.entries(LANGS).map(([k, v]) => `<option value="${k}" ${k === q.lang ? "selected" : ""}>${v}</option>`).join("")}</select></label>
      ${react ? `<label class="field"><span>Component to show in the preview</span><input class="mono" data-preview-name value="${esc(q.preview || "App")}"></label>` : ""}
      ${py ? `<label class="field"><span>Sample input for input() <small>(one line each; the checks see it as OUTPUT)</small></span><textarea class="mono" rows="2" data-stdin>${esc(q.stdin || "")}</textarea></label>` : ""}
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
    <div class="field"><span>Model answer <small>(only you see it; the checks are run against it)</small></span><div data-ed="solution"></div></div>
    ${term ? "" : `
    <details class="field" ${q.setup ? "open" : ""}><summary><b>Hidden setup</b> <small class="note">— sample data or helpers the checks use; runs before each one, students don’t see it</small></summary><div data-ed="setup" style="margin-top:6px"></div></details>
    <div class="field"><span>Checks <small>(one line each: what to run, →, what should come out)</small></span>
      ${testHelp(q.lang)}
      <div data-tests></div>
      <div class="actions"><button class="btn ghost small" data-addtest type="button">+ Add a check</button><button class="btn small" data-runsol type="button">Run on the model answer</button><button class="btn ghost small" data-runstart type="button">…on the starter code</button><span class="note" data-runnote></span></div>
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
      const op = x.op || "equals";
      // What is folded away, said on the fold itself. Opening every card that has something in
      // it put the whole panel back on screen, which is the thing this was meant to take off it;
      // a word on the summary says there is something there without showing all of it.
      const name = String(x.name || "").trim();
      const inside = [
        op === "equals" ? "" : OPS[op],
        name && name !== checkLine(x).trim() ? `students see “${name.length > 32 ? name.slice(0, 31) + "…" : name}”` : "",
        String(x.msg || "").trim() ? "a message" : "",
      ].filter(Boolean);
      return `<div class="test-card ${r ? (r.pass ? "pass" : "fail") : ""}">
        <div class="test-top"><b class="mono">${i + 1}</b><input class="mono" data-f="line" data-i="${i}" value="${esc(checkLine(x))}"
            placeholder="${esc(linePlaceholder(q.lang, op))}" aria-label="Check ${i + 1}">
          <button class="icon-btn" data-tup="${i}" type="button" title="Move up" ${i === 0 ? "disabled" : ""}>↑</button><button class="icon-btn" data-tdel="${i}" type="button" title="Delete this check">✕</button></div>
        <details class="test-more"><summary>more${inside.length ? ` · <b>${esc(inside.join(" · "))}</b>` : ""}</summary>
          <div class="test-body">
            <label class="field"><span>Compare</span><select data-f="op" data-i="${i}">${Object.entries(OPS).map(([k, v]) => `<option value="${k}" ${k === op ? "selected" : ""}>${v}</option>`).join("")}</select></label>
            <label class="field"><span>What students see <small>(the line above, unless you write something here)</small></span><input data-f="name" data-i="${i}" value="${esc(x.name || "")}" placeholder="${esc(x.expr || checkLine(x))}"></label>
          </div>
          <label class="field"><span>Message when it fails <small>(optional; {got} shows what came out)</small></span><input data-f="msg" data-i="${i}" value="${esc(x.msg || "")}"></label>
        </details>
        ${r ? `<div class="test-res ${r.pass ? "ok" : "no"}">${r.pass ? "✓ passes" : "✗ " + esc(r.why)}</div>` : ""}
      </div>`;
    }).join("") : `<p class="note">No checks yet. Add one, then press “Run on the model answer”.</p>`;
    t.querySelectorAll("[data-f]").forEach(inp => inp.addEventListener(inp.tagName === "SELECT" ? "change" : "input", () => {
      const x = q.tests[+inp.dataset.i];
      if (inp.dataset.f === "line") Object.assign(x, parseCheck(inp.value, x.op || "equals"));
      else x[inp.dataset.f] = inp.value;
      markDirty();
      // The comparison decides what the line means, so the line is written out again under it.
      if (inp.dataset.f === "op") drawTests();
    }));
    t.querySelectorAll("[data-tdel]").forEach(b => b.addEventListener("click", () => { q.tests.splice(+b.dataset.tdel, 1); markDirty(); drawTests(); }));
    t.querySelectorAll("[data-tup]").forEach(b => b.addEventListener("click", () => { const i = +b.dataset.tup; [q.tests[i - 1], q.tests[i]] = [q.tests[i], q.tests[i - 1]]; markDirty(); drawTests(); }));
  };
  box.querySelector("[data-addtest]").addEventListener("click", () => { q.tests.push({ name: "", expr: "", op: "equals", expected: "", msg: "" }); markDirty(); drawTests(); box.querySelector(".test-card:last-child [data-f=line]")?.focus(); });
  const runOn = async (which, btn) => {
    const note = box.querySelector("[data-runnote]");
    if (!q.tests.length) { note.textContent = "Add a check first."; return; }
    btn.disabled = true; note.textContent = q.lang === "python" ? "Running (Python takes a few seconds the first time)…" : "Running…";
    const pq = publishQuestion({ ...labelled().find(x => x.id === q.id) }, "editor");
    let res = await checkCode(pq, q[which] || "", { tests: q.tests, reveal: true });
    // The model answer already decides what each check should give, so there is no reason to
    // work it out and type it in as well. A check with nothing on the other side of the arrow
    // is filled in from what came out; one that already says something is left alone, because
    // that was a decision. Then it is run again, so you see them pass rather than take it on trust.
    let filled = 0;
    if (which === "solution") {
      filled = fillFromRun(q.tests, res);
      if (filled) {
        markDirty();
        res = await checkCode(publishQuestion({ ...labelled().find(x => x.id === q.id) }, "editor"), q[which] || "", { tests: q.tests, reveal: true });
      }
    }
    const passed = res.filter(r => r.pass).length;
    const fillNote = filled ? ` Filled in ${filled} ${filled === 1 ? "answer" : "answers"} from it.` : "";
    note.textContent = which === "solution"
      ? (passed === res.length ? `All ${res.length} pass on the model answer.${fillNote}` : `${passed} of ${res.length} pass on the model answer.${fillNote} Fix the checks or the answer.`)
      : `${passed} of ${res.length} pass on the starter code${passed === res.length ? ": students would get it right without doing anything!" : "."}`;
    btn.disabled = false;
    drawTests(res);
  };
  box.querySelector("[data-runsol]").addEventListener("click", e => runOn("solution", e.currentTarget));
  box.querySelector("[data-runstart]").addEventListener("click", e => runOn("starter", e.currentTarget));
  drawTests();
}

// What one line looks like, in the language in hand. The comparison changes what a line is:
// "is true" has nothing to compare with, and "code matches" has nothing to run.
function linePlaceholder(lang, op) {
  if (op === "source") return lang === "python" ? "\\bfor\\b" : "const\\s";
  const expr = lang === "python" ? "even_numbers([1, 2, 3, 4])" : lang === "react" ? "(await render(App)).text" : "cheapTitles(products, 50)";
  if (op === "truthy") return expr;
  if (op === "includes") return `${expr} ${ARROW} text it should contain`;
  if (op === "matches") return `${expr} ${ARROW} a regular expression`;
  return `${expr} ${ARROW} ${lang === "python" ? "[2, 4]" : '["Notebook", "Pen"]'}`;
}
function testHelp(lang) {
  if (lang === "python") return `<details class="help"><summary>How Python checks work</summary>
    <p>Each check runs a Python expression after the student’s program, and compares what comes out. It can use their functions and variables, and:</p>
    <p><code>OUTPUT</code> what the program printed (with the sample input) · <code>run("3\\n4")</code> runs the program again with this input and gives what it printed · <code>SOURCE</code> their code</p>
    <p>Examples: <code>even_numbers([1, 2, 3, 4])</code> is equal to <code>[2, 4]</code> · <code>OUTPUT</code> contains the text <code>Sum: 7</code> · their code matches the pattern <code>\\bfor\\b</code></p>
    <p><b>Libraries.</b> <code>import pandas</code> (or numpy, and the rest of the Pyodide list) works: the package is fetched the first time a question imports it, then kept for the session.
      <code>import jwt</code> works too, as a small stand-in built into the app — HS256 only, but real signing and the same errors — because the browser has no PyJWT of its own. It is a real download — about 7.5 MB for pandas and what it needs — so the first student to reach the question waits a little. Anything the <b>Hidden setup</b> defines (a <code>df</code>, sample data) is handed to the student's program too, so you can say “<code>df</code> is already loaded” in the question.</p></details>`;
  if (lang === "react") return `<details class="help"><summary>How React checks work</summary>
    <p>Each check is a JavaScript expression (you can use <code>await</code>). <code>render(Component, props, options)</code> puts a component on a hidden page and gives back:</p>
    <p><code>.text</code> all the text · <code>.count("li")</code> how many · <code>.texts("li")</code> each one’s text · <code>.attr("img", "src")</code> · <code>.fetchCalls</code> the URLs it fetched · <code>await .click("Add")</code> · <code>await .type("input", "hi")</code></p>
    <p>Options: <code>{ reply: DATA }</code> makes <code>fetch</code> answer with DATA (put DATA in the hidden setup) · <code>{ wait: 300 }</code> waits longer.</p>
    <p>Examples: <code>(await render(Menu)).count("li")</code> is equal to <code>4</code> · <code>(await render(UserList, {}, { reply: USERS })).text</code> contains the text <code>Grace</code></p></details>`;
  return `<details class="help"><summary>How JavaScript checks work</summary>
    <p>Each check is a JavaScript expression run after the student’s code; it can call their functions. Compare with <b>is equal to</b> (a JavaScript value, like <code>["Notebook", "Pen"]</code> or <code>110</code> or <code>"Sold out"</code>), <b>contains the text</b>, <b>matches the pattern</b> (a regular expression), or <b>is true</b>.</p>
    <p><code>LOGS</code> is every line their code printed with console.log. Put sample data in the hidden setup, e.g. <code>const products = [...]</code>.</p></details>`;
}
