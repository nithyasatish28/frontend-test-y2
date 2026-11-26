// Every instructor screen, mounted for real, so a mistake in its markup is a failing test rather
// than a blank panel someone finds mid-lesson. This is deliberately shallow: it asks each screen
// to draw itself and then checks the few things that screen exists to say.
import { is, fakeStorage, fakeDom, tick } from "./helpers.mjs";

fakeStorage();
await fakeDom(`<div id="view"></div><div id="nav"></div>`);
globalThis.scrollTo = () => {};

const { create } = await import("../js/store/demo.js");
const sessions = await import("../js/admin/sessions.js");
const live = await import("../js/admin/session-view.js");
const instructors = await import("../js/admin/instructors.js");

const store = await create("admin");
const uid = await store.adminSignIn("demo@example.com", "demo1234");
await store.adoptUnowned(uid);

const view = document.getElementById("view");
const ctx = { store, user: { uid, email: "demo@example.com" }, role: "super", ownerUid: uid,
  settings: { starters: true }, scope: () => null, go: () => {},
  studentLink: sid => `http://localhost/test.html?s=${sid}&demo=1`,
  // The Live tab asks the settings which session is open; here, none is.
  onSettings: fn => { fn({}); return () => {}; } };

// ── Sessions, with nothing in it yet ──
let off = sessions.mount(view, ctx);
await tick(120);
is("the page says what a session is", view.querySelector(".ph-text .sub").textContent.includes("one sitting of a test"), true);
is("its two actions are to the right", [...view.querySelectorAll(".ph-actions .btn")].length, 2);
is("an empty list explains itself rather than showing nothing",
  !!view.querySelector("td.empty, .empty"), true);
off();

// ── Sessions, with one in it, and one in the bin ──
const sid = await store.createSession({ title: "Monday 9am", ownerUid: uid, minutes: 30, status: "waiting",
  setTitle: "JS + React Test", questions: [], sections: [], stats: { joined: 3, submitted: 1 } });
const gone = await store.createSession({ title: "A mistake", ownerUid: uid, minutes: 30, status: "waiting",
  setTitle: "JS + React Test", questions: [], sections: [], stats: {} });
await store.deleteSession(gone);

off = sessions.mount(view, ctx);
await tick(120);
const names = [...view.querySelectorAll("[data-table] td.name")].map(t => t.textContent);
is("a live session is listed", names, ["Monday 9am"]);
is("a deleted one is not in the main list", names.includes("A mistake"), false);
is("the bin says how many are in it", view.querySelector("[data-bin] [data-toggle]").textContent, "Show 1");
view.querySelector("[data-bin] [data-toggle]").click();
await tick(20);
is("opening it shows the deleted session", view.querySelector("[data-bintable] td.name").textContent, "A mistake");
is("...with a way back and a way to be rid of it",
  [...view.querySelectorAll("[data-bintable] .btn")].map(b => b.textContent), ["Put it back", "Delete for good"]);
off();

// ── the Live page for that session ──
off = live.mount(view, ctx, sid);
await tick(150);
is("the live numbers are there", view.querySelectorAll(".tile").length > 0, true);
is("each number carries its own colour", [...view.querySelectorAll(".tile")].every(t => /t-|warn/.test(t.className)), true);
is("and its own symbol", view.querySelectorAll(".tile .t-icon").length, view.querySelectorAll(".tile").length);
is("the student link is on the page", view.querySelector("[data-link]").value.includes("?s=" + sid), true);
is("the students table scrolls under its own headings", !!view.querySelector(".tablewrap.tall"), true);
// Each legend swatch wears the class of the cell it stands for, so neither can drift.
const swatches = [...view.querySelectorAll(".legend.lead i")].map(i => i.className);
is("the grid legend is drawn from the grid's own classes", swatches, ["c c-c", "c c-w", "c c-p", "c c-m", "c", "c h"]);
is("no legend swatch carries a colour of its own",
  [...view.querySelectorAll(".legend i")].filter(i => i.getAttribute("style")).length, 0);
off();

// ── Live, with no session open at all ──
off = live.mountActive(view, ctx);
await tick(150);
is("nothing running is explained, not left blank", !!view.querySelector(".empty.big-empty b"), true);
is("...and offers the thing to do next", !!view.querySelector(".empty [data-new]"), true);
off();

// ── Instructors ──
off = instructors.mount(view, ctx);
await tick(150);
is("the roster is drawn", !!view.querySelector("[data-admins] tbody"), true);
is("a person is shown with their initials", view.querySelectorAll("[data-admins] .person .avatar").length, 1);
is("the initials take a colour from the name", /tone-[0-5]/.test(view.querySelector(".avatar").className), true);
is("row actions are right-aligned by class, not by style",
  [...view.querySelectorAll("[data-admins] td.right")].length > 0, true);
off();
