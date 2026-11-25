// Light or dark. The device decides until somebody says otherwise; after that their choice
// is remembered on this browser. The <head> applies the saved choice before the first paint,
// so a dark-mode reader never gets a flash of white — this file only handles the switching.
const KEY = "checkpoint-theme";
const read = () => { try { return localStorage.getItem(KEY); } catch { return null; } };
const save = v => { try { v ? localStorage.setItem(KEY, v) : localStorage.removeItem(KEY); } catch {} };

const systemDark = () => window.matchMedia?.("(prefers-color-scheme: dark)").matches || false;
export const isDark = () => (document.documentElement.dataset.theme || (systemDark() ? "dark" : "light")) === "dark";

export function setTheme(name) {
  if (name) document.documentElement.dataset.theme = name;
  else delete document.documentElement.dataset.theme;
  save(name);
  paint();
}

function paint() {
  const dark = isDark();
  document.querySelectorAll("#themeToggle .material-symbols-outlined").forEach(i => {
    i.textContent = dark ? "light_mode" : "dark_mode";
  });
  document.querySelectorAll("#themeToggle").forEach(b => {
    b.setAttribute("aria-label", dark ? "Switch to the light theme" : "Switch to the dark theme");
    b.title = b.getAttribute("aria-label");
    b.setAttribute("aria-pressed", String(dark));
  });
}

export function mountTheme() {
  paint();
  document.querySelectorAll("#themeToggle").forEach(b => b.addEventListener("click", () => setTheme(isDark() ? "light" : "dark")));
  // Someone who has never pressed the button keeps following their device, even if it changes
  // while the page is open — which happens on a schedule on both macOS and Android.
  window.matchMedia?.("(prefers-color-scheme: dark)").addEventListener?.("change", () => { if (!read()) paint(); });
}
