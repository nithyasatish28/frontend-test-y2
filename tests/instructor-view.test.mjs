// The super admin's own tabs show their own work. A colleague's sets and sessions are only
// ever shown when asked for, from the Instructors tab.
import { is, fakeStorage, fakeDom, tick } from "./helpers.mjs";

fakeStorage();
await fakeDom(`<div id="view"></div>`);
const { create } = await import("../js/store/demo.js");
const sets = await import("../js/admin/sets.js");
const instructors = await import("../js/admin/instructors.js");

const boss = await create("admin");
const bossUid = await boss.adminSignIn("demo@example.com", "demo1234");
const her = await create("admin");
const herUid = await her.adminSignUp("r.menon@atriauniversity.edu.in", "goodpassword");
await her.requestAccess("Radhika Menon");
await boss.approveRequest(await her.getRequest(herUid));

await boss.adoptUnowned(bossUid);                                  // the seeded sets become his
await her.saveSet(null, { title: "Her private set", ownerUid: herUid, ownerName: "r.menon@…",
  description: "Week 3, the one about recursion", minutes: 45, sections: [{ id: "s1", title: "A" }], questions: [{ id: "q1", section: "s1", type: "subjective", prompt: "P", expected: "n" },
    { id: "q2", section: "s1", type: "wat", prompt: "P" }] });
await her.createSession({ title: "Her class", ownerUid: herUid, minutes: 30, status: "waiting", questions: [], sections: [], stats: { joined: 4, submitted: 2 } });

const view = document.getElementById("view");
const ctx = { store: boss, user: { uid: bossUid, email: "demo@example.com" }, role: "super",
  settings: { starters: true }, scope: () => null, go: () => {} };

// ── the super admin's own Questions tab ──
let off = sets.mount(view, ctx);
await tick(120);
const titles = [...view.querySelectorAll(".set-card h3")].map(h => h.textContent);
is("their own sets are listed", titles.length > 0, true);
is("a colleague's set is NOT there by default", titles.includes("Her private set"), false);
off();

// ── asking for hers, by uid ──
off = sets.mount(view, ctx, herUid);
await tick(120);
is("asking for hers shows hers", [...view.querySelectorAll(".set-card h3")].map(h => h.textContent), ["Her private set"]);
off();

// ── the instructor's own page ──
off = instructors.mount(view, ctx, herUid);
await tick(200);
const text = view.textContent;
is("her name is shown", text.includes("Radhika Menon"), true);
is("her question set is shown", text.includes("Her private set"), true);
is("her session is shown", text.includes("Her class"), true);
is("with a way back", !!view.querySelector('a[href="#/instructors"]'), true);
off();

// ── and the roster links to each of them ──
off = instructors.mount(view, ctx);
await tick(120);
is("every instructor links to their own page", !!view.querySelector(`a[href="#/instructors/${herUid}"]`), true);
off();

// ── what a card says a set is made of ──
// This used to be a sentence that ran to three lines on every card ("10 multiple choice · 6 fill
// in the blanks · 5 JavaScript code · …"), which is a paragraph to answer a question you were
// only glancing at. It is a row of counts now. The summary also fixes the old label bug the
// hard way: it names the four kinds it knows and drops anything else, so a type nobody has
// heard of can no longer print the word "undefined" onto a card.
off = sets.mount(view, ctx, herUid);
await tick(120);
const card = view.querySelector(".set-card");
is("each kind of question is counted on the card",
  [...card.querySelectorAll(".set-sum span")].map(c => c.textContent), ["1Written"]);
is("and a type nobody knows is left off, not printed", card.textContent.includes("undefined"), false);
is("the set's own note is not repeated on the card", card.textContent.includes("recursion"), false);
is("each chip is tagged with the kind it counts",
  [...card.querySelectorAll(".set-sum span")].map(c => c.className), ["k-subjective"]);
off();

// ── the super admin can build a session from a colleague's set, but only on purpose ──
const sess = (await import("node:fs")).readFileSync(new URL("../js/admin/sessions.js", import.meta.url), "utf8");
is("the picker starts with your own sets", sess.includes("listen(ctx.user.uid);"), true);
is("the super admin is offered the switch", /role === "super".*allsets/s.test(sess), true);
is("switching it on asks for everyone's", sess.includes('listen(e.target.checked ? null : ctx.user.uid)'), true);
is("a colleague's set is labelled with their name in the list", sess.includes("another instructor"), true);
is("the session is still owned by whoever makes it", sess.includes("ownerUid: ctx.user.uid"), true);
