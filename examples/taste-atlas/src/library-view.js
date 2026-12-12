// Library view: the second of the two primary views in /atlas (Atlas | Library). One list of everything you saved and every
// project you made, sharing the atlas search box (#q) and the shared shell state (?view ?tab ?c ?src ?sort).
// It replaces /history (chronological, "Newest" is the default) and /boards (collections).
//
// Pure helpers live in library-model.js; this file is the DOM half. Under ?film=1 it is never mounted.

import { LIBRARY_TABS, SORT_MODES, SORT_LABELS, libraryRows, filterRows, sortRows, sectionOf, collectionCounts } from "./library-model.js";
import { isFilm } from "./shell-state.js";

const TAB_LABELS = { all: "All", saved: "Saved", projects: "Projects" };
const SOURCES = [["all", "All"], ["x", "X"], ["github", "GitHub"], ["youtube", "YouTube"], ["web", "Web"]];

const CSS = `
#ta-library{position:fixed;z-index:9;display:none;flex-direction:column;box-sizing:border-box;overflow:hidden;border:1px solid var(--line2,#2a2d33);border-radius:16px;background:var(--panel,rgba(18,20,24,.96));color:var(--ink,#eee9df);backdrop-filter:blur(10px);box-shadow:0 18px 50px rgba(0,0,0,.35)}
#ta-library.on{display:flex}
#ta-library .lb-head{padding:14px 16px 10px;border-bottom:1px solid var(--line,#1d2025)}
#ta-library h2{margin:0;font:italic 500 22px "Instrument Serif",Georgia,serif;letter-spacing:.2px}
#ta-library .lb-sub{margin-top:2px;font:400 11px "IBM Plex Mono",ui-monospace,monospace;color:var(--mute,#9b958b)}
#ta-library .lb-bar{display:flex;flex-wrap:wrap;gap:6px;margin-top:10px;align-items:center}
#ta-library .lb-chip{font:600 12px "Instrument Sans",system-ui,sans-serif;color:var(--ink,#eee9df);background:transparent;border:1px solid var(--line2,#2a2d33);border-radius:999px;padding:4px 10px;cursor:pointer}
#ta-library .lb-chip small{font:400 10px "IBM Plex Mono",ui-monospace,monospace;color:var(--mute,#9b958b);margin-left:4px}
#ta-library .lb-chip[aria-pressed="true"]{border-color:var(--acc,#e4633c);background:color-mix(in srgb,var(--acc,#e4633c) 14%,transparent)}
#ta-library .lb-chip:focus-visible,#ta-library select:focus-visible,#ta-library .lb-row:focus-visible{outline:2px solid var(--acc,#e4633c);outline-offset:1px}
#ta-library select{font:500 12px "Instrument Sans",system-ui,sans-serif;color:var(--ink,#eee9df);background:var(--bg,#0e1013);border:1px solid var(--line2,#2a2d33);border-radius:8px;padding:4px 8px;margin-left:auto;max-width:100%}
#ta-library .lb-body{flex:1;min-height:0;overflow:auto;overflow-x:hidden;overscroll-behavior:contain;padding:6px 10px 12px}
#ta-library .lb-sec{margin:12px 4px 4px;font:600 10px "IBM Plex Mono",ui-monospace,monospace;letter-spacing:.08em;text-transform:uppercase;color:var(--mute,#9b958b)}
#ta-library .lb-row{display:block;width:100%;box-sizing:border-box;text-align:left;margin:5px 0;padding:9px 10px;border:1px solid var(--line,#1d2025);border-radius:12px;background:var(--panel2,rgba(255,255,255,.02));color:inherit;cursor:pointer;min-width:0}
#ta-library .lb-row:hover{border-color:var(--acc,#e4633c)}
#ta-library .lb-t{display:flex;gap:8px;align-items:baseline;min-width:0}
#ta-library .lb-t b{flex:1;min-width:0;font:600 13px "Instrument Sans",system-ui,sans-serif;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#ta-library .lb-kind{flex:none;font:500 10px "IBM Plex Mono",ui-monospace,monospace;color:var(--gold,#d8b25a)}
#ta-library .lb-m{margin-top:2px;font:400 11px "IBM Plex Mono",ui-monospace,monospace;color:var(--mute,#9b958b);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#ta-library .lb-empty{padding:18px 8px;font:400 13px/1.5 "Instrument Sans",system-ui,sans-serif;color:var(--mute,#9b958b)}
#ta-library .lb-empty a{color:var(--acc,#e4633c)}
@media (max-width:640px){#ta-library{border-radius:14px}#ta-library .lb-chip,#ta-library select{min-height:36px}#ta-library .lb-row{min-height:44px}}
`;

function el(tag, attrs = {}, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === "text") n.textContent = v;
    else if (k.startsWith("on")) n.addEventListener(k.slice(2), v);
    else n.setAttribute(k, v === true ? "" : String(v));
  }
  for (const k of kids) if (k) n.append(k);
  return n;
}

/** Apply the shell filters (tab, collection, source, search) then the sort. Pure: used by the view and by tests. */
export function visibleRows(rows, { tab = "all", collection = "", source = "all", q = "", sort = "newest" } = {}) {
  const base = filterRows(rows, { tab, collection, q });
  const kept = source && source !== "all" ? base.filter((r) => r.source === source) : base;
  return sortRows(kept, sort);
}

/**
 * Mount the Library panel. `registerPanel(node)` (from the makers lens) lets the lens lay it out like the Makers panel.
 * Returns { refresh, destroy } or null under ?film=1.
 */
export function mountLibraryView({ shell, drawer = null, store, registerPanel = null } = {}) {
  if (typeof document === "undefined" || isFilm() || !shell || document.getElementById("ta-library")) return null;
  document.head.append(el("style", { id: "ta-library-css", text: CSS }));

  const sub = el("div", { class: "lb-sub" });
  const tabs = el("div", { class: "lb-bar", role: "group", "aria-label": "Library filter" });
  const sources = el("div", { class: "lb-bar", role: "group", "aria-label": "Source" });
  const colls = el("div", { class: "lb-bar", role: "group", "aria-label": "Collection" });
  const sortSel = el("select", { "aria-label": "Sort", onchange: () => shell.set({ sort: sortSel.value }) },
    ...SORT_MODES.map((m) => el("option", { value: m, text: SORT_LABELS[m] })));
  const body = el("div", { class: "lb-body" });
  const panel = el("section", { id: "ta-library", "aria-label": "Library", "aria-hidden": "true" },
    el("div", { class: "lb-head" }, el("h2", { text: "Library" }), sub, el("div", { class: "lb-bar" }, tabs, sortSel), sources, colls), body);
  document.body.append(panel);
  registerPanel?.(panel);

  let data = { bookmarks: [], projects: [], entities: [], edges: [] };
  let raf = 0;
  let migrated = false;

  const chip = (label, count, pressed, onclick, attrs = {}) =>
    el("button", { type: "button", class: "lb-chip", "aria-pressed": String(pressed), onclick, ...attrs }, label, count == null ? null : el("small", { text: String(count) }));

  function paint() {
    const st = shell.state;
    const on = st.view === "library";
    panel.classList.toggle("on", on);
    panel.setAttribute("aria-hidden", String(!on));
    if (!on) return;
    const all = libraryRows(data);
    const q = (document.getElementById("q")?.value ?? st.q ?? "").trim();
    const f = { tab: st.tab, collection: st.collection, source: st.source, q, sort: st.sort };
    const rows = visibleRows(all, f);

    sortSel.value = st.sort;
    tabs.replaceChildren(...LIBRARY_TABS.map((t) => chip(TAB_LABELS[t], filterRows(all, { tab: t }).length, st.tab === t, () => shell.set({ tab: t }), { "data-tab": t })));
    sources.replaceChildren(...SOURCES.map(([id, label]) => chip(label, null, st.source === id, () => shell.set({ source: id }), { "data-source": id })));
    const cc = collectionCounts(filterRows(all, { tab: st.tab }));
    colls.replaceChildren(...[
      chip("Every collection", null, !st.collection, () => shell.set({ collection: "" }), { "data-collection": "" }),
      ...cc.map((c) => chip(c.name, c.count, st.collection.toLowerCase() === c.name.toLowerCase(), () => shell.set({ collection: c.name }), { "data-collection": c.name })),
    ]);
    const nSaved = all.filter((r) => r.kind === "saved").length, nProj = all.length - nSaved;
    sub.textContent = `${nSaved} saved · ${nProj} projects · showing ${rows.length}` + (q ? ` matching “${q}”` : "");

    const y = body.scrollTop;
    body.replaceChildren();
    if (!rows.length) {
      body.append(el("div", { class: "lb-empty" }, all.length
        ? "Nothing matches these filters."
        : el("span", {}, "Nothing saved yet. ", el("a", { href: "#import", text: "Import X, GitHub or YouTube" }), " and everything you save and every project you make lands here.")));
      return;
    }
    let last = null;
    for (const r of rows) {
      const sec = sectionOf(r, st.sort);
      if (sec && sec !== last) { body.append(el("div", { class: "lb-sec", text: sec })); last = sec; }
      const meta = [r.kind === "project" ? "Project" : r.maker ?? "Unplaced", r.technique, r.ts ? r.ts.slice(0, 10) : null].filter(Boolean).join(" · ");
      body.append(el("button", { type: "button", class: "lb-row", "data-id": r.id, "data-kind": r.kind, onclick: (e) => drawer?.open?.(r.id, e.currentTarget) },
        el("div", { class: "lb-t" }, el("b", { text: r.title }), r.kind === "project" ? el("span", { class: "lb-kind", text: "project" }) : null),
        el("div", { class: "lb-m", text: meta + (r.collections?.length ? ` · ${r.collections.join(", ")}` : "") })));
    }
    body.scrollTop = y;
  }

  async function refresh() {
    try {
      if (!migrated) { migrated = true; await store.migrateLegacyCollections?.(); }
      const [g, projects] = await Promise.all([store.loadGraph(), store.listProjects()]);
      data = { bookmarks: g.bookmarks ?? [], entities: g.entities ?? [], edges: g.edges ?? [], projects: projects ?? [] };
    } catch { /* keep the last good data */ }
    paint();
  }
  const schedule = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => { refresh(); }); };

  const unsub = shell.subscribe(() => paint());
  const onInput = () => paint();
  const q = document.getElementById("q");
  q?.addEventListener("input", onInput);
  document.getElementById("clear")?.addEventListener("click", () => setTimeout(onInput, 0));
  addEventListener("taste:graph-changed", schedule);
  addEventListener("taste:bookmarks-changed", schedule);
  paint();
  refresh();
  return {
    refresh,
    paint,
    destroy() { unsub(); q?.removeEventListener("input", onInput); removeEventListener("taste:graph-changed", schedule); removeEventListener("taste:bookmarks-changed", schedule); panel.remove(); },
  };
}
