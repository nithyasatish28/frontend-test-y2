// A rail that folds away, and remembers that you folded it.
//
// There are two: the app's nav down the left, and the question editor's own list of questions
// beside it. Both are a preference about how somebody likes to work rather than anything about
// the data, so both are kept in localStorage and read back before the first paint — a rail
// drawn open and then snapped shut is worse than one that was never open.
export function fold(button, { key, attr, expand, collapse }) {
  if (!button) return;
  const root = document.documentElement;
  const say = () => {
    const mini = root.dataset[attr] === "mini";
    const label = mini ? expand : collapse;
    button.setAttribute("aria-label", label);
    button.setAttribute("title", label);
    button.setAttribute("aria-expanded", String(!mini));
  };
  say();
  button.addEventListener("click", () => {
    const mini = root.dataset[attr] === "mini";
    if (mini) delete root.dataset[attr]; else root.dataset[attr] = "mini";
    try { localStorage.setItem(key, mini ? "wide" : "mini"); } catch {}
    say();
  });
}

// For the inline script in <head>, and for anything that draws a rail after the page has begun.
export const restoreFold = (key, attr) => {
  try { if (localStorage.getItem(key) === "mini") document.documentElement.dataset[attr] = "mini"; } catch {}
};
