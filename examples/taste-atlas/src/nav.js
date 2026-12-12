// One app, two views: Atlas (/atlas) and Library (/atlas?view=library). That is the whole primary surface, frozen.
// History and Boards folded into Library (their old URLs redirect there); live session boards (/s/<id>/) and the
// import page keep their own pages but are not primary views. Overlays are budgeted the same way: Import Sheet and
// Focus Drawer, never a third (see scripts/wave3-surface.test.mjs).
// Shared top nav and one theme key, so moving between views feels like one tool, not three sites.
// Atlas and Library are the same page: switching between them is a URL change plus a "taste:view" event, no reload.
const KEY = "atlas-theme"; // the one theme key: the Radial Atlas engine persists `${NS}-theme` with NS "atlas", and landing.js reads it too
const LEGACY_KEYS = ["taste-theme", "board-theme"]; // read once to migrate, never written
export const VIEWS = Object.freeze([["atlas", "/atlas", "Atlas"], ["library", "/atlas?view=library", "Library"]].map((v) => Object.freeze(v)));
export const OVERLAYS = Object.freeze(["import-sheet", "focus-drawer"]);

// "library" is also where the retired /library, /history and /boards paths land; "boards" is a live session (/s/<id>).
export const viewOf = (p = location.pathname, search = location.search) =>
  p.startsWith("/onboard") ? "onboard"
    : p.startsWith("/s/") ? "boards"
      : p.startsWith("/library") || p.startsWith("/history") || p.startsWith("/boards") || new URLSearchParams(search).get("view") === "library" ? "library"
        : "atlas";
const onAtlasPage = (p = location.pathname) => p === "/" || p === "/atlas" || p.startsWith("/atlas/") || p === "/library" || p === "/import" || p === "/connect";
export const getTheme = () => {
  const q = new URLSearchParams(location.search).get("theme");
  if (q) return q;
  let t = localStorage.getItem(KEY);
  if (!t) { // one-way migration: adopt a legacy value into `atlas-theme` once; legacy keys are left untouched and never written
    t = LEGACY_KEYS.map((k) => localStorage.getItem(k)).find(Boolean) ?? null;
    if (t) { try { localStorage.setItem(KEY, t); } catch { /* storage may be blocked */ } }
  }
  return t ?? (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
};
export const saveTheme = (t) => localStorage.setItem(KEY, t);

// Switch between the two same-page views (atlas, library); returns false when the target needs a page load.
export function setView(view, { push = true } = {}) {
  const here = viewOf();
  if (!onAtlasPage() || ![here, view].every((v) => v === "atlas" || v === "library")) return false; // separate pages
  if (push && view !== here) {
    const u = new URL(location.href);
    if (u.pathname === "/library") u.pathname = "/atlas"; // the old path is only an entry point
    if (view === "library") u.searchParams.set("view", "library"); else u.searchParams.delete("view");
    history.pushState(null, "", u.pathname + u.search + u.hash);
  }
  document.title = `Taste · ${view === "library" ? "Library" : "Atlas"}`; // same page, two views: the title says which (army finding)
  dispatchEvent(new CustomEvent("taste:view", { detail: { view } }));
  return true;
}

export function mountNav(after) {
  const nav = document.createElement("nav");
  nav.className = "views"; nav.setAttribute("aria-label", "Views");
  nav.innerHTML = VIEWS.map(([k, href, label]) => `<a href="${href}" data-view="${k}">${label}</a>`).join("");
  after.after(nav);
  if (viewOf() === "library") document.title = "Taste · Library"; // direct load of /library, same rule as setView
  // On a phone the switcher scrolls sideways; keep the current view in sight.
  const mark = (v) => nav.querySelectorAll("a").forEach((a) => { a.classList.toggle("on", a.dataset.view === v); if (a.dataset.view === v && nav.scrollWidth > nav.clientWidth) nav.scrollLeft = a.offsetLeft + a.offsetWidth - nav.clientWidth; });
  mark(viewOf());
  nav.addEventListener("click", (e) => {
    const a = e.target.closest("a[data-view]"); if (!a || e.metaKey || e.ctrlKey || e.shiftKey) return;
    if (setView(a.dataset.view)) e.preventDefault();
  });
  addEventListener("taste:view", (e) => mark(e.detail.view));
  addEventListener("popstate", () => setView(viewOf(), { push: false }));
  return nav;
}
