// Shared /atlas shell state: one small URL-backed object that the Atlas (Technique | Makers), the Library and the Focus
// Drawer all read, so a selection, a filter or a view survives reload and can be shared as a link.
//
//   ?view=atlas|library   ?lens=technique|makers   ?focus=<id>   ?c=<collection>   ?src=<source>   ?sort=<mode>   ?tab=<tab>
//
// The search text lives in the engine's `#q` input (the one search box); `bindSearch` mirrors it into the state so the
// Makers lens and the Library filter the same query.

import { LIBRARY_TABS, SORT_MODES } from "./library-model.js";

export const VIEW_IDS = Object.freeze(["atlas", "library", "evolution"]);
export const LENS_IDS = Object.freeze(["technique", "makers"]);
export const DEFAULTS = Object.freeze({ view: "atlas", lens: "technique", focus: null, collection: "", source: "all", sort: "newest", tab: "all", q: "" });

const KEYS = { view: "view", lens: "lens", focus: "focus", collection: "c", source: "src", sort: "sort", tab: "tab" };
const pick = (v, allowed, fallback) => (allowed.includes(v) ? v : fallback);
const clean = (v, max = 200) => String(v ?? "").replace(/[\u0000-\u001f]/g, "").trim().slice(0, max);

/** Parse a location (pathname + search) into the shell state. `/library` (the old route) implies the Library view. */
export function parseState(search = "", pathname = "/atlas") {
  const p = new URLSearchParams(search);
  const legacyLibrary = /^\/(library|history|boards)\/?$/.test(pathname || "");
  const view = pick(p.get("view") ?? (legacyLibrary ? "library" : "atlas"), VIEW_IDS, "atlas");
  return {
    view,
    lens: pick(p.get("lens"), LENS_IDS, "technique"),
    focus: clean(p.get("focus")) || null,
    collection: clean(p.get("c"), 60),
    source: clean(p.get("src"), 30) || "all",
    sort: pick(p.get("sort"), SORT_MODES, "newest"),
    tab: pick(p.get("tab"), LIBRARY_TABS, "all"),
    q: "",
  };
}

/**
 * Serialise the state back into a search string (leading "?" or ""), keeping every parameter we do not own
 * (`film`, `deck`, ...) and omitting defaults so URLs stay clean.
 */
export function buildSearch(state, currentSearch = "") {
  const p = new URLSearchParams(currentSearch);
  for (const [k, param] of Object.entries(KEYS)) {
    const v = state[k];
    if (v == null || v === "" || v === DEFAULTS[k]) p.delete(param);
    else p.set(param, String(v));
  }
  const s = p.toString();
  return s ? `?${s}` : "";
}

/** Create the live store bound to window.location/history (or to an injected `env` in tests). */
export function createShellState(env = {}) {
  const loc = env.location ?? globalThis.location ?? { search: "", pathname: "/atlas", hash: "" };
  const hist = env.history ?? globalThis.history ?? null;
  const doc = env.document ?? globalThis.document ?? null;
  let state = parseState(loc.search, loc.pathname);
  const subs = new Set();

  const emit = (prev) => { for (const fn of [...subs]) { try { fn(state, prev); } catch (e) { console.warn("shell-state subscriber", e); } } };

  function write(push) {
    if (!hist) return;
    // A path of /library or /history is normalised to /atlas?view=library so one URL scheme remains.
    const path = /^\/(library|history|boards)\/?$/.test(loc.pathname || "") ? "/atlas" : loc.pathname;
    const url = `${path}${buildSearch(state, loc.search)}${loc.hash || ""}`;
    try { (push ? hist.pushState : hist.replaceState).call(hist, hist.state ?? null, "", url); } catch { /* sandboxed frame: state still works in memory */ }
  }

  function set(patch, { push = false, silent = false } = {}) {
    const prev = state;
    const next = { ...state };
    for (const [k, v] of Object.entries(patch || {})) {
      if (!(k in DEFAULTS)) continue;
      next[k] = v;
    }
    if (!VIEW_IDS.includes(next.view)) next.view = "atlas";
    if (!LENS_IDS.includes(next.lens)) next.lens = "technique";
    next.focus = next.focus ? clean(next.focus) || null : null;
    if (JSON.stringify(next) === JSON.stringify(prev)) return state;
    state = next;
    if (patch && Object.keys(patch).some((k) => k !== "q")) write(push);
    if (!silent) emit(prev);
    return state;
  }

  const onPop = () => { const prev = state; const q = state.q; state = { ...parseState(loc.search, loc.pathname), q }; emit(prev); };
  if (env.listen !== false && typeof globalThis.addEventListener === "function") globalThis.addEventListener("popstate", onPop);

  return {
    get state() { return state; },
    get: () => state,
    set,
    subscribe(fn) { subs.add(fn); return () => subs.delete(fn); },
    /** Mirror the engine's search box (#q) into the shared state; returns an unbind function. */
    bindSearch(input = doc?.getElementById?.("q")) {
      if (!input) return () => {};
      const sync = () => set({ q: input.value || "" });
      input.addEventListener("input", sync);
      sync();
      return () => input.removeEventListener("input", sync);
    },
    destroy() { subs.clear(); if (typeof globalThis.removeEventListener === "function") globalThis.removeEventListener("popstate", onPop); },
  };
}

/** Is this URL the isolated film render? Every Wave 3 surface stays unmounted there. */
export const isFilm = (search = globalThis.location?.search ?? "") => new URLSearchParams(search).get("film") === "1";
