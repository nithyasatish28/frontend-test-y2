// Every session, newest first, and the "New session" dialog.
import { esc, fmtPts, dateTime, uid as randomId, confirmClick, toast } from "../lib/util.js";
import { publishSet, sessionSecret } from "../lib/grade.js";
import { dialog } from "./dialog.js";
import { info } from "../ui/info.js";
import { importOld } from "./import-old.js";

export const phaseOf = (s, now = Date.now()) =>
  s.status === "waiting" ? "waiting" : s.status === "ended" || (s.startAt && now >= s.startAt + s.minutes * 60000) ? "ended" : "running";
export const phasePill = (s, active) => {
  const p = phaseOf(s);
  return (p === "waiting" ? `<span class="spill wait">Waiting room</span>` : p === "running" ? `<span class="spill live">Running</span>` : `<span class="spill off">Ended</span>`) +
    "";
};

// owner: whose sessions to list. Left out it means your own — a colleague's are reached from
// the Instructors tab, the same way their question sets are.
export function mount(view, ctx, owner) {
  const { store } = ctx;
  view.innerHTML = `
    <div class="page-head">
      <div class="ph-text"><h1>Sessions ${info("A session is one sitting of a test. Each one keeps its own results, so you can come back to an old one at any time.", "What a session is")}</h1>
</div>
      <div class="ph-actions">
        <button class="btn ghost" data-import type="button">Import old results</button>
        <button class="btn" data-new type="button">New session</button></div>
    </div>
    <div class="card"><div class="tablewrap"><table class="grid" data-table></table></div></div>
    <div data-bin></div>`;
  view.querySelector("[data-new]").addEventListener("click", () => newSession(ctx));
  view.querySelector("[data-import]").addEventListener("click", () => importOld(ctx));
  let list = [];
  const live = () => list.filter(s => !s.deletedAt);
  const binned = () => list.filter(s => s.deletedAt);
  let binOpen = false;

  // Deleted sessions, kept whole. Restoring is one field, so nothing here is a copy of anything.
  const drawBin = () => {
    const box = view.querySelector("[data-bin]"), gone = binned();
    if (!gone.length) { box.innerHTML = ""; return; }
    box.innerHTML = `
      <div class="card">
        <div class="page-head tight"><h2>Deleted</h2>
          <button class="btn ghost" data-toggle type="button">${binOpen ? "Hide" : `Show ${gone.length}`}</button></div>
        ${binOpen ? `<p class="sub">Deleting only puts a session here: its questions, its students and their answers are all still whole.
          A session in here is closed to students straight away, whatever time was left on it.</p>
          <div class="tablewrap"><table class="grid" data-bintable>
          <thead><tr><th>Date</th><th>Title</th><th>Question set</th><th class="n">Students</th><th></th></tr></thead><tbody>${
            gone.map(s => `<tr><td>${s.createdAt ? dateTime(s.createdAt) : "–"}</td><td class="name">${esc(s.title || "Untitled")}</td>
              <td>${esc(s.setTitle || "")}</td><td class="n">${(s.stats || {}).joined ?? "–"}</td>
              <td class="n"><button class="btn ghost small" data-put="${esc(s.id)}" type="button">Put it back</button>
                <button class="btn ghost small danger" data-burn="${esc(s.id)}" type="button">Delete for good</button></td></tr>`).join("")}
          </tbody></table></div>` : ""}
      </div>`;
    box.querySelector("[data-toggle]").addEventListener("click", () => { binOpen = !binOpen; drawBin(); });
    box.querySelectorAll("[data-put]").forEach(b => b.addEventListener("click", async () => {
      b.disabled = true;
      try { await store.restoreSession(b.dataset.put); toast("Back in your list"); }
      catch (ex) { toast(ex.message, "err"); b.disabled = false; }
    }));
    box.querySelectorAll("[data-burn]").forEach(b => b.addEventListener("click", e => confirmClick(e.currentTarget, async () => {
      b.disabled = true;
      try { await store.destroySession(b.dataset.burn); toast("Gone for good"); }
      catch (ex) { toast(ex.message, "err"); b.disabled = false; }
    }, "Click again: this one cannot be undone")));
  };

  const draw = () => {
    drawBin();
    const t = view.querySelector("[data-table]");
    const rows = live();
    if (!rows.length) { t.innerHTML = `<tr><td class="empty">No sessions yet. Press <b>New session</b> to make the first one.</td></tr>`; return; }
    t.innerHTML = `<thead><tr><th>Date</th><th>Title</th><th>Question set</th><th>Status</th><th class="n">Students</th><th class="n">Submitted</th><th class="n">Average</th><th class="n">Top</th></tr></thead><tbody>` +
      rows.map(s => {
        const st = s.stats || {};
        return `<tr class="click" data-id="${esc(s.id)}" tabindex="0"><td>${s.createdAt ? dateTime(s.createdAt) : "–"}</td><td class="name">${esc(s.title || "Untitled")}${
            ctx.role !== "super" || s.ownerUid === ctx.user.uid ? ""
            : s.ownerUid ? `<div class="note">${esc(s.ownerName || "another instructor")}</div>`
            : `<div class="note">no owner yet</div>`}</td><td>${esc(s.setTitle || "")}</td><td>${s.imported ? `<span class="spill off">Imported</span>` : phasePill(s, ctx.settings.activeSessionId === s.id)}</td>
          <td class="n">${st.joined ?? "–"}</td><td class="n">${st.submitted ?? "–"}</td><td class="n">${st.joined ? fmtPts(st.avg) + " / " + fmtPts(st.max ?? (s.questions || []).length) : "–"}</td><td class="n">${st.joined ? fmtPts(st.top) : "–"}</td></tr>`;
      }).join("") + "</tbody>";
    t.querySelectorAll("tr[data-id]").forEach(tr => {
      const open = () => ctx.go("#/session/" + tr.dataset.id);
      tr.addEventListener("click", open);
      tr.addEventListener("keydown", e => { if (e.key === "Enter") open(); });
    });
  };
  // The super admin's Sessions tab is everybody's. They run the thing, people ask them what
  // happened in a test they didn't set, and a session made before instructors had their own
  // accounts carries no owner at all — scoping this to one uid hides those completely.
  // Question sets stay personal: those are read from the Instructors tab, which is what was asked for.
  // Your own work. The super admin reads the whole collection because Firestore cannot ask for
  // "sessions with no owner" — those were made before instructors had accounts, so they are the
  // super admin's own — and then keeps their own and the ownerless ones. Another instructor's
  // sessions are read from the Instructors tab, by clicking their name.
  const whose = owner || (ctx.role === "super" ? null : ctx.user.uid);
  const keep = l => (owner || ctx.role !== "super") ? l : l.filter(s => !s.ownerUid || s.ownerUid === ctx.user.uid);
  const offSessions = store.watchSessions((l, err) => { if (err) toast(err.message, "err"); list = keep(l || []); draw(); }, whose);
  const offSettings = ctx.onSettings(draw);
  return () => { offSessions(); offSettings(); };
}

// The dialog: pick a question set, a title and a time limit.
export async function newSession(ctx) {
  const { store } = ctx;
  let sets = [], off = () => {};
  // Whose sets the picker offers. Your own to begin with; the super admin can widen it.
  const listen = owner => { off(); off = store.watchSets(l => { sets = l; fill(); }, owner); };
  listen(ctx.user.uid);
  const today = new Date().toLocaleDateString([], { day: "numeric", month: "short" });
  const d = dialog(`
    <form class="dlg-body" novalidate>
      <h2>New session</h2>
      <p class="note">Students open its link, type their name, wait in the waiting room, and start together when you press Start.</p>
      <label class="field"><span>Question set</span><select name="set" required></select></label>
      ${ctx.role === "super" ? `<label class="field"><span>&nbsp;</span><span class="switch"><input type="checkbox" name="allsets"> Also offer other instructors' sets</span></label>
      <p class="note">The session is yours either way: it copies the questions when it is created, so running it changes nothing of theirs, and their set can be edited afterwards without touching your results.</p>` : ""}
      <label class="field"><span>Title students see</span><input name="stitle" required maxlength="80"></label>
      <div class="form-grid cols-2">
        <label class="field"><span>Time limit (minutes)</span><input name="minutes" type="number" min="1" max="300" required></label>
        <label class="field"><span>&nbsp;</span><span class="switch"><input type="checkbox" name="now"> Start the timer right away</span></label>
      </div>
      <label class="field"><span>&nbsp;</span><span class="switch"><input type="checkbox" name="exam"> Exam: don’t show students whether they were right</span></label>
      <p class="note">On, nothing that could give an answer away is sent to the student's browser — no answer keys, no expected values for the code checks.
        Students answer and submit; you mark afterwards and release the results. Off, the test marks itself as they go, which is what you want for practice.</p>
      <label class="field" data-livewrap hidden><span>&nbsp;</span><span class="switch"><input type="checkbox" name="live"> Mark written answers while the test is running</span></label>
      <p class="note" data-livenote hidden>Off: you mark each student once they submit, or once the test ends — the usual way.
        On: their answers appear in <b>Mark written answers</b> as they type, so you can mark a long paper as it comes in. They can still edit after you mark, and you'll be told when they have.</p>
      <p class="note">The session gets its own link to share with the students. It works until the test ends, then closes.</p>
      <p class="err" data-err></p>
    </form>
    <div class="dlg-foot"><button class="btn ghost" data-close type="button">Cancel</button><button class="btn" data-create type="button">Create session</button></div>`);
  const f = d.el.querySelector("form"), err = d.el.querySelector("[data-err]");
  let touchedTitle = false;
  f.stitle.addEventListener("input", () => (touchedTitle = true));
  function fill() {
    const cur = f.set.value;
    f.set.innerHTML = sets.length
      ? sets.map(s => `<option value="${esc(s.id)}">${esc(s.title || "Untitled")} (${(s.questions || []).length} questions)${
          s.ownerUid && s.ownerUid !== ctx.user.uid ? ` — ${esc(s.ownerName || "another instructor")}` : ""}</option>`).join("")
      : `<option value="">No question sets yet: make one in Questions</option>`;
    if (cur && sets.some(s => s.id === cur)) f.set.value = cur;
    showLive();
    pick();
  }
  function pick() {
    const s = sets.find(x => x.id === f.set.value);
    if (!s) return;
    if (!touchedTitle) f.stitle.value = `${s.title} · ${today}`;
    if (!f.minutes.dataset.touched) f.minutes.value = s.minutes || 45;
  }
  // The choice is only shown when the chosen set actually has written answers in it.
  function showLive() {
    const s = sets.find(x => x.id === f.set.value);
    const has = !!s && (s.questions || []).some(q => q.type === "subjective");
    d.el.querySelector("[data-livewrap]").hidden = !has;
    d.el.querySelector("[data-livenote]").hidden = !has;
    if (!has) f.live.checked = false;
  }
  f.set.addEventListener("change", () => { pick(); showLive(); });
  f.allsets?.addEventListener("change", e => listen(e.target.checked ? null : ctx.user.uid));
  f.minutes.addEventListener("input", () => (f.minutes.dataset.touched = "1"));
  d.el.querySelector("[data-create]").addEventListener("click", async e => {
    const btn = e.currentTarget;
    const s = sets.find(x => x.id === f.set.value), m = Math.round(Number(f.minutes.value));
    if (!s) { err.textContent = "Pick a question set. (Make one in the Questions tab first.)"; return; }
    if (!(s.questions || []).length) { err.textContent = "That question set has no questions yet."; return; }
    if (!f.stitle.value.trim()) { err.textContent = "Give the session a title."; return; }
    if (!(m >= 1 && m <= 300)) { err.textContent = "Set a time limit between 1 and 300 minutes."; return; }
    btn.disabled = true;
    try {
      const salt = randomId(16);
      const exam = !!f.exam.checked;
      const pub = publishSet(s, salt, { exam });
      const now = f.now.checked;
      const id = await store.createSession({
        title: f.stitle.value.trim(), setId: s.id, setTitle: s.title || "", minutes: m,
        points: s.points ?? 1, hintPenalty: s.hintsAllowed === false ? 0 : (s.hintPenalty ?? 0.5),
        hintsAllowed: s.hintsAllowed !== false, partMarks: s.partMarks !== false,
        liveMarking: !!f.live.checked,
        ownerUid: ctx.user.uid, ownerName: ctx.user.email || "", examMode: exam,
        // An exam keeps the salt back with everything else: with no keys to compare, it is useless
        // to a student and only tells them how the real copy was built.
        ...(exam ? {} : { salt }), ...pub,
        status: now ? "running" : "waiting", ...(now ? { startAt: store.NOW } : {}), stats: { joined: 0, submitted: 0, avg: 0, top: 0 },
      });
      if (exam) await store.saveSecret(id, sessionSecret(s, salt));
      await store.setSettings({ activeSessionId: id }, ctx.user.uid);                       // show it in the Live tab
      d.close(id);
      ctx.go("#/session/" + id);
    } catch (ex) { err.textContent = ex.message; btn.disabled = false; }
  });
  await d.done;
  off();
}
