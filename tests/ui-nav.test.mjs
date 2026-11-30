// The rail: wide, mini, and the drawer.
//
// Navigation is the one thing on a page that must never be the broken part — get it wrong and
// nothing else on the app can be reached at all. This runs admin.html the way a browser does,
// signs in, and then works the rail: folds it, checks it remembered, opens the small-screen
// drawer and closes it every way there is to close it.
import { is, tick } from "./helpers.mjs";
import { readFileSync } from "node:fs";

const { JSDOM } = await import("jsdom");
const html = readFileSync(new URL("../admin.html", import.meta.url), "utf8");
const dom = new JSDOM(html, { url: "http://localhost:8777/admin.html?demo" });
for (const k of ["document", "HTMLElement", "Event", "Node", "getComputedStyle", "navigator", "history", "location"]) {
  try { Object.defineProperty(globalThis, k, { value: dom.window[k], configurable: true, writable: true }); } catch {}
}
globalThis.window = dom.window;
globalThis.localStorage = dom.window.localStorage;
globalThis.sessionStorage = dom.window.sessionStorage;
globalThis.addEventListener = dom.window.addEventListener.bind(dom.window);
globalThis.scrollTo = () => {};

const d = dom.window.document;
const $ = s => d.querySelector(s);
const root = d.documentElement;
const click = el => el.dispatchEvent(new dom.window.Event("click", { bubbles: true, cancelable: true }));

// Every test file shares one process, and ui-boot has already imported this module — a second
// plain import would be a cache hit and boot would never run against the DOM above. The query
// string makes it a different specifier, so it is loaded and run again.
await import("../js/admin/app.js?rail");
await tick(600);
const f = $("#gateSheet form");
f.querySelector('[name="email"]').value = "demo@example.com";
f.querySelector('[name="pw"]').value = "demo1234";
f.dispatchEvent(new dom.window.Event("submit", { bubbles: true, cancelable: true }));
await tick(900);

// ── the rail itself ──
is("the nav is a rail beside the page, not a bar above it", !!$(".shell > .sidebar"), true);
is("the page sits next to it", !!$(".shell > .col > main#view"), true);
// The rail is 100vh tall and starts at the top of the shell, so anything placed above it in the
// page pushes its foot — and the only way to sign out — below the fold. That is what happened
// to the demo notice. The shell holds the rail and the column, and nothing else.
is("nothing is allowed above the rail", $(".shell").firstElementChild.id, "sideNav");
is("the demo notice rides with the page, not above the rail", !!$(".col > #demoBar"), true);
is("every tab is in the rail", [...d.querySelectorAll("#nav .tab")].map(t => t.dataset.tab),
  ["live", "sessions", "questions", "instructors"]);

// A tab that is only an icon still has to say what it is, or a collapsed rail is four shapes.
is("every tab carries its own name for a screen reader",
  [...d.querySelectorAll("#nav .tab")].filter(t => !t.getAttribute("aria-label")).length, 0);
is("and each one draws its own icon, with no font to wait for",
  d.querySelectorAll("#nav .tab > svg").length, 4);
is("the way out is in the rail too", !!$(".side-foot #signOut"), true);
// The route and the name of the tab are written in two places; if they ever disagree, pressing
// one tab lights up another.
is("each tab goes where it says it goes",
  [...d.querySelectorAll("#nav .tab")].filter(t => t.getAttribute("href") !== "#/" + t.dataset.tab), []);

// ── folding it ──
is("it starts wide", root.dataset.nav, undefined);
click($("#navToggle"));
is("the toggle folds it", root.dataset.nav, "mini");
is("and says what it will do next", $("#navToggle").getAttribute("aria-label"), "Expand the menu");
is("the choice is remembered", dom.window.localStorage.getItem("checkpoint-nav"), "mini");
click($("#navToggle"));
is("pressing it again opens it", root.dataset.nav, undefined);
is("and that is remembered too", dom.window.localStorage.getItem("checkpoint-nav"), "wide");

// ── the drawer, for a screen with no room for a rail ──
is("the drawer starts shut", root.dataset.drawer, undefined);
is("...and so does the sheet behind it", $("#navScrim").hidden, true);
click($("#navOpen"));
is("the menu button opens it", root.dataset.drawer, "open");
is("the sheet behind it appears", $("#navScrim").hidden, false);
is("a screen reader is told it is open", $("#navOpen").getAttribute("aria-expanded"), "true");

click($("#navScrim"));
is("tapping the sheet shuts it", root.dataset.drawer, undefined);
is("and the sheet goes away with it", $("#navScrim").hidden, true);

click($("#navOpen"));
dom.window.dispatchEvent(new dom.window.KeyboardEvent("keydown", { key: "Escape" }));
is("Escape shuts it", root.dataset.drawer, undefined);

// On a phone the drawer covers the very thing you just asked for, so going somewhere closes it.
click($("#navOpen"));
is("it is open again", root.dataset.drawer, "open");
click($('#nav .tab[data-tab="questions"]'));
await tick(120);
is("following a tab closes it", root.dataset.drawer, undefined);

// Nothing about the drawer is remembered: coming back to a menu sitting open over the page you
// were reading is never what anyone wanted.
is("the drawer is not remembered", dom.window.localStorage.getItem("checkpoint-nav"), "wide");
