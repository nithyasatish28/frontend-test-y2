// The instructor page, started from its own HTML.
//
// Every other UI test mounts one view directly. This one runs admin.html the way a browser does:
// the real markup, the real boot sequence, the real login form. It exists because a page that
// gets stuck on "Loading…" looks exactly like a page that is merely slow, and the only way to
// tell the difference afterwards is to have checked.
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
dom.window.HTMLElement.prototype.showModal = function () { this.open = true; };
dom.window.HTMLElement.prototype.close = function () { this.open = false; };

const d = dom.window.document;
const $ = s => d.querySelector(s);
const text = s => ($(s)?.textContent || "").replace(/\s+/g, " ").trim();

await import("../js/admin/app.js");
await tick(600);

// ── it got past "Loading…" ──
is("the page does not sit on Loading", text("#gateSheet").includes("Loading…"), false);
is("it did not fall over on the way", text("#gateSheet").includes("Couldn’t start"), false);
is("?demo put it in demo mode", d.getElementById("demoBar").hidden, false);
is("the login form is drawn", !!$("#gateSheet form"), true);
is("the sheet says which app this is, with the header hidden behind it", text(".gate-brand"), "Checkpoint");
is("the skip link has somewhere to go", !!d.querySelector(d.getElementById("skipLink").getAttribute("href")), true);

// ── signing in ──
const f = $("#gateSheet form");
f.querySelector('[name="email"]').value = "demo@example.com";
f.querySelector('[name="pw"]').value = "demo1234";
f.dispatchEvent(new dom.window.Event("submit", { bubbles: true, cancelable: true }));
await tick(900);

is("the gate is gone", d.getElementById("gate").hidden, true);
is("the tabs appear", d.getElementById("nav").hidden, false);
is("the tab you are on says so to a screen reader", $("#nav [aria-current]")?.dataset.tab, "live");
is("Live is what opens first", text("#view").includes("No session is open"), true);

// ── the skip link jumps without routing ──
const before = dom.window.location.hash;
d.getElementById("skipLink").dispatchEvent(new dom.window.Event("click", { bubbles: true, cancelable: true }));
await tick(20);
is("skipping to the page does not navigate anywhere", dom.window.location.hash, before);
is("...it moves the focus instead", d.activeElement.id, "view");

// ── moving between tabs ──
dom.window.location.hash = "#/questions";
dom.window.dispatchEvent(new dom.window.Event("hashchange"));
await tick(400);
is("the question sets are there", [...d.querySelectorAll(".set-card h3")].length > 0, true);
is("and Questions is now the current tab", $("#nav [aria-current]")?.dataset.tab, "questions");
