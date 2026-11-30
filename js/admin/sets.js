// Question sets: the list, and the two ways to start one.
//
// Every instructor finds the starter sets already in their list the first time they look. They
// are copies, owned by them, to change or delete as they like — so this runs once per person and
// remembers that it has, rather than putting them back each time the page is opened.
import { esc, day, uid as randomId, toast } from "../lib/util.js";
import { info } from "../ui/info.js";
import { STARTER_SETS } from "../data/starter-sets.js";
import { downloadTemplate, uploadCSV } from "./csv-questions.js";

// What a card says a set is made of. Four kinds, in the order a test tends to be built, and
// short enough that the whole summary fits on one line of a card.
// Whom this tab has already handed the starters to. It has to outlive mount(), because the
// thing it guards against is mount() running again before the saved flag has made it back.
const handedStarters = new Set();

const KINDS = [["mcq", "MCQ"], ["blanks", "Blanks"], ["code", "Code"], ["subjective", "Written"]];
// Which language a code question is in. It is too fine a detail for the card itself, so it
// rides along on the Code count and appears when you hover it.
const LANGS = { python: "Python", terminal: "Terminal", react: "React" };

// The counts behind one card: how many of each kind, and how the code questions break down.
function summarise(questions) {
  const kinds = {}, langs = {};
  for (const q of questions) {
    kinds[q.type] = (kinds[q.type] || 0) + 1;
    if (q.type === "code") { const l = LANGS[q.lang] || "JavaScript"; langs[l] = (langs[l] || 0) + 1; }
  }
  return KINDS.filter(([k]) => kinds[k]).map(([k, label]) => {
    const detail = k === "code" ? Object.entries(langs).map(([l, c]) => `${c} ${l}`).join(" · ") : "";
    return `<span class="k-${k}"${detail ? ` title="${esc(detail)}"` : ""}><b>${kinds[k]}</b>${label}</span>`;
  }).join("");
}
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
      <div class="ph-text"><h1>Question sets ${info(
        "A question set is a test you can reuse. Each session copies its questions when it is created, so editing a set " +
        "later never changes a result that has already been marked. To write questions in Excel or Google Sheets, download " +
        "the CSV template, fill it in and upload it. The two starter sets are yours to change or delete.",
        "What a question set is")}</h1></div>
      <div class="ph-actions">
        <button class="btn ghost" data-tpl type="button" title="Download the CSV template">CSV template</button>
        <button class="btn ghost" data-csv type="button">Upload CSV</button>
        <button class="btn" data-new type="button">New set</button></div>
    </div>
    <div class="set-cards" data-cards></div>
    <input type="file" accept=".csv,text/csv" data-csvfile hidden>`;
  const $ = s => view.querySelector(s);
  let sets = [];
  const draw = () => {
    $("[data-cards]").innerHTML = sets.length ? sets.map(s => {
      const qs = s.questions || [];
      return `<a class="set-card" href="#/questions/${esc(s.id)}"><h3>${esc(s.title || "Untitled")}</h3>
        ${qs.length ? `<div class="set-sum">${summarise(qs)}</div>` : ""}
        <div class="meta">${qs.length} question${qs.length === 1 ? "" : "s"} · ${s.minutes || 45} min${s.updatedAt ? " · edited " + day(s.updatedAt) : ""}${
          ctx.role === "super" && s.ownerUid && s.ownerUid !== ctx.user.uid ? ` · <b>${esc(s.ownerName || "another instructor")}</b>` : ""}</div></a>`;
    }).join("") : `<div class="card"><p style="margin:0">Setting up your question sets…</p></div>`;
  };
  const off = store.watchSets(async (l, err) => {
    if (err) return toast(err.message, "err");
    sets = l; draw();
    // Nothing of their own, and they have never been given the starters: hand them over once.
    // watchSets fires with an empty list before the saved flag has come back, so leaving this
    // tab and returning used to seed a second copy of everything.
    if (theirs || sets.length || !ctx.user || ctx.settings.starters || handedStarters.has(ctx.user.uid)) return;
    handedStarters.add(ctx.user.uid);
    try {
      for (const starter of STARTER_SETS) {
        await store.saveSet(null, { ...JSON.parse(JSON.stringify(starter)), ownerUid: ctx.user.uid, ownerName: ctx.user.email || "" });
      }
      await store.setSettings({ starters: true }, ctx.user.uid);
    } catch (e) { toast(e.message, "err"); handedStarters.delete(ctx.user.uid); }
  }, who);

  $("[data-new]").addEventListener("click", async () => {
    try { const id = await store.saveSet(null, { ...blankSet(), ownerUid: ctx.user.uid, ownerName: ctx.user.email || "" }); ctx.go("#/questions/" + id); } catch (e) { toast(e.message, "err"); }
  });
  $("[data-tpl]").addEventListener("click", downloadTemplate);
  $("[data-csv]").addEventListener("click", () => $("[data-csvfile]").click());
  $("[data-csvfile]").addEventListener("change", e => { const f = e.target.files[0]; e.target.value = ""; if (f) uploadCSV(ctx, f); });
  return off;
}
