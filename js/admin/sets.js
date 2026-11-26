// Question sets: the list, and the two ways to start one.
//
// Every instructor finds the starter sets already in their list the first time they look. They
// are copies, owned by them, to change or delete as they like — so this runs once per person and
// remembers that it has, rather than putting them back each time the page is opened.
import { esc, day, uid as randomId, toast } from "../lib/util.js";
import { STARTER_SETS } from "../data/starter-sets.js";
import { downloadTemplate, uploadCSV } from "./csv-questions.js";

const TYPE_NAMES = { mcq: "multiple choice", blanks: "fill in the blanks", code: "code", subjective: "written" };
export const blankSet = () => ({
  title: "New question set", description: "", minutes: 45, points: 1, hintPenalty: 0.5, partMarks: true,
  // A neutral name: a part can hold any mix of question types, and naming it after one of
  // them reads like a contradiction the moment you add another kind.
  sections: [{ id: "s" + randomId(6), title: "Part A" }], questions: [],
});

// owner: whose sets to show. Left out it means your own — the super admin's Questions tab is
// their own work, not everybody's. A colleague's sets are reached from the Instructors tab.
export function mount(view, ctx, owner) {
  const { store } = ctx;
  const who = owner || ctx.user.uid;
  const theirs = who !== ctx.user.uid;
  view.innerHTML = `
    <div class="page-head">
      <div class="ph-text"><h1>Question sets</h1>
        <p class="sub">A question set is a test you can reuse. The two starter sets are yours to change or delete. To write questions
          in Excel or Google Sheets, download the CSV template, fill it in, and upload it. Each session copies the questions when
          it’s created, so editing a set never changes past results.</p></div>
      <div class="ph-actions">
        <button class="btn ghost" data-tpl type="button">Download CSV template</button>
        <button class="btn ghost" data-csv type="button">Upload CSV</button>
        <button class="btn" data-new type="button">New question set</button></div>
    </div>
    <div class="set-cards" data-cards></div>
    <input type="file" accept=".csv,text/csv" data-csvfile hidden>`;
  const $ = s => view.querySelector(s);
  let sets = [];
  const draw = () => {
    $("[data-cards]").innerHTML = sets.length ? sets.map(s => {
      const qs = s.questions || [], counts = {};
      // Each kind of question gets its own colour on the card, so a set's shape reads at a glance.
      const TONE = { mcq: "mcq", blanks: "blanks", code: "code", subjective: "written" };
      qs.forEach(q => {
        const k = q.type === "code" ? (q.lang === "python" ? "Python" : q.lang === "terminal" ? "terminal" : q.lang === "react" ? "React" : "JavaScript") + " code" : (TYPE_NAMES[q.type] || q.type);
        counts[k] = counts[k] || { n: 0, tone: TONE[q.type] || "" };
        counts[k].n += 1;
      });
      return `<a class="set-card" href="#/questions/${esc(s.id)}"><h3>${esc(s.title || "Untitled")}</h3>
        <div class="meta">${qs.length} question${qs.length === 1 ? "" : "s"} · ${s.minutes || 45} min${s.updatedAt ? " · edited " + day(s.updatedAt) : ""}${
          ctx.role === "super" && s.ownerUid && s.ownerUid !== ctx.user.uid ? ` · <b>${esc(s.ownerName || "another instructor")}</b>` : ""}</div>
        ${s.description ? `<div>${esc(s.description)}</div>` : ""}
        <div class="meta">${Object.entries(counts).map(([k, c]) => `<span class="${c.tone}">${c.n} ${esc(k)}</span>`).join("")}</div></a>`;
    }).join("") : `<div class="card"><p>Setting up your question sets…</p></div>`;
  };
  let seeding = false;
  const off = store.watchSets(async (l, err) => {
    if (err) return toast(err.message, "err");
    sets = l; draw();
    // Nothing of their own, and they have never been given the starters: hand them over once.
    if (theirs || sets.length || seeding || ctx.settings.starters || !ctx.user) return;
    seeding = true;
    try {
      for (const starter of STARTER_SETS) {
        await store.saveSet(null, { ...JSON.parse(JSON.stringify(starter)), ownerUid: ctx.user.uid, ownerName: ctx.user.email || "" });
      }
      await store.setSettings({ starters: true }, ctx.user.uid);
    } catch (e) { toast(e.message, "err"); seeding = false; }
  }, who);

  $("[data-new]").addEventListener("click", async () => {
    try { const id = await store.saveSet(null, { ...blankSet(), ownerUid: ctx.user.uid, ownerName: ctx.user.email || "" }); ctx.go("#/questions/" + id); } catch (e) { toast(e.message, "err"); }
  });
  $("[data-tpl]").addEventListener("click", downloadTemplate);
  $("[data-csv]").addEventListener("click", () => $("[data-csvfile]").click());
  $("[data-csvfile]").addEventListener("change", e => { const f = e.target.files[0]; e.target.value = ""; if (f) uploadCSV(ctx, f); });
  return off;
}
