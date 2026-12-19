// Makers lens: a toggle inside /atlas (Technique | Makers). Technique stays the default view; Makers groups what you
// saved by the account that provably made it (X author from the status URL, GitHub owner, YouTube channel, web site),
// plus makers you follow (YouTube subscriptions, pasted profiles). Anything without proof sits in "Unplaced" with a
// plain-language reason, never a guess. Pure grouping is exported for tests; the DOM part lives in mountMakersLens().
import { graphFromBookmarks, dedupeGraph, attribute, whyText, ME } from "./entities.js";
import { createShellState, isFilm } from "./shell-state.js";
import { followedMakers, downloadHandoff } from "./handoff.js";

export const LENS_SOURCES = [
  { id: "all", label: "All" },
  { id: "x", label: "X" },
  { id: "github", label: "GitHub" },
  { id: "youtube", label: "YouTube" },
  { id: "web", label: "Web" },
];
const PLATFORM_LABEL = { x: "X", github: "GitHub", youtube: "YouTube", web: "Web" };

/** Reason a bookmark cannot be credited to a maker, or null when it can. */
export function classifyUnplaced(bookmark) {
  if (!bookmark) return "no-proof-url";
  return attribute(bookmark).reason ?? null;
}
export const whyUnplaced = (reason) => whyText(reason);

const pct = (n, d) => (d ? Math.round((n / d) * 1000) / 10 : 0);

/**
 * { bookmarks, entities, edges } -> { makers, unplaced, counts }.
 * makers: dst of made_by (artifact -> maker) or follows (me -> maker) edges; repo entities are works, not makers.
 */
export function groupMakers({ bookmarks = [], entities = [], edges = [] } = {}, { source = "all" } = {}) {
  const derived = graphFromBookmarks(bookmarks);
  const g = dedupeGraph({ entities: [...entities, ...derived.entities], edges: [...edges, ...derived.edges], artifacts: derived.artifacts });
  const byId = new Map(g.entities.map((e) => [e.id, e]));
  const art = new Map(g.artifacts.map((a) => [a.id, a]));
  const bm = new Map(bookmarks.filter(Boolean).map((b) => [String(b.id), b]));

  const all = new Map();
  const maker = (id) => {
    const e = byId.get(id);
    if (!e || e.kind === "repo") return null;
    if (!all.has(id)) all.set(id, { id, label: e.label ?? e.handle, url: e.url ?? null, kind: e.kind, platform: e.platform, source: e.platform, artifacts: [], followed: false });
    return all.get(id);
  };
  for (const e of g.edges) {
    if (e.kind === "made_by") {
      const a = art.get(e.src);
      if (!a) continue; // edge left over from a removed bookmark
      const m = maker(e.dst);
      if (!m || m.artifacts.some((x) => x.id === a.id)) continue;
      const b = bm.get(a.id);
      m.artifacts.push({ id: a.id, title: b?.title ?? a.title ?? a.url, url: a.url, technique: b?.technique ?? a.technique ?? null, kind: a.kind });
    } else if (e.kind === "follows" && e.src === ME) {
      const m = maker(e.dst);
      if (m) m.followed = true;
    }
  }

  const unplacedAll = derived.unplaced.map((u) => {
    const a = art.get(u.id);
    const b = bm.get(u.id);
    return { id: u.id, title: b?.title ?? a?.title ?? "Untitled", source: a?.source ?? "web", reason: u.reason, why: whyText(u.reason) };
  });

  const makersAll = [...all.values()].sort((a, b) => b.artifacts.length - a.artifacts.length || Number(b.followed) - Number(a.followed) || String(a.label).localeCompare(String(b.label)));
  const bySource = {};
  for (const s of LENS_SOURCES.slice(1)) bySource[s.id] = { makers: 0, placed: 0, unplaced: 0 };
  for (const m of makersAll) { const s = bySource[m.source] ?? (bySource[m.source] = { makers: 0, placed: 0, unplaced: 0 }); s.makers++; s.placed += m.artifacts.length; }
  for (const u of unplacedAll) (bySource[u.source] ?? (bySource[u.source] = { makers: 0, placed: 0, unplaced: 0 })).unplaced++;

  const keep = (x) => source === "all" || x.source === source;
  const makers = makersAll.filter(keep);
  const unplaced = unplacedAll.filter(keep);
  const placed = makers.reduce((n, m) => n + m.artifacts.length, 0);
  const total = placed + unplaced.length;
  return {
    makers,
    unplaced,
    counts: { makers: makers.length, followed: makers.filter((m) => m.followed).length, placed, unplaced: unplaced.length, total, unplacedPct: pct(unplaced.length, total), bySource },
  };
}

// ---- DOM ----------------------------------------------------------------------------------------------------------------
const CSS = `
#ta-lens,#ta-view{position:fixed;z-index:59;display:flex;gap:2px;padding:3px;border:1px solid var(--line2,#2a2d33);border-radius:999px;background:var(--panel,rgba(18,20,24,.92));backdrop-filter:blur(8px)}
#ta-lens[hidden],#ta-view[hidden]{display:none}
#ta-lens button,#ta-view button{font:600 12px "Instrument Sans",system-ui,sans-serif;color:var(--mute,#9b958b);background:transparent;border:0;border-radius:999px;padding:6px 12px;cursor:pointer;white-space:nowrap}
#ta-lens button[aria-pressed="true"],#ta-view button[aria-pressed="true"]{color:var(--bg,#0e1013);background:var(--ink,#eee9df)}
#ta-lens button:focus-visible,#ta-view button:focus-visible{outline:2px solid var(--acc,#e4633c);outline-offset:1px}
#ta-theme{position:fixed;z-index:59;display:grid;place-items:center;box-sizing:border-box;width:34px;height:34px;padding:0;border:1px solid var(--line2,#2a2d33);border-radius:999px;background:var(--panel,rgba(18,20,24,.92));color:var(--ink,#eee9df);font:600 15px/1 system-ui,sans-serif;cursor:pointer;backdrop-filter:blur(8px);touch-action:manipulation;-webkit-tap-highlight-color:transparent}
#ta-theme:hover{border-color:var(--acc,#e4633c)}
#ta-theme:focus-visible{outline:2px solid var(--acc,#e4633c);outline-offset:2px}
@media (max-width:640px),(pointer:coarse){#ta-theme{width:44px;height:44px}}
#ta-makers{position:fixed;z-index:9;display:none;flex-direction:column;box-sizing:border-box;overflow:hidden;border:1px solid var(--line2,#2a2d33);border-radius:16px;background:var(--panel,rgba(18,20,24,.96));color:var(--ink,#eee9df);backdrop-filter:blur(10px);box-shadow:0 18px 50px rgba(0,0,0,.35)}
#ta-makers.on{display:flex}
#ta-makers .mk-head{padding:14px 16px 10px;border-bottom:1px solid var(--line,#1d2025)}
#ta-makers h2{margin:0;font:italic 500 22px "Instrument Serif",Georgia,serif;letter-spacing:.2px}
#ta-makers .mk-sub{margin-top:2px;font:400 11px "IBM Plex Mono",ui-monospace,monospace;color:var(--mute,#9b958b)}
#ta-makers .mk-tools{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-top:8px}
#ta-makers .mk-tools button{font:600 12px "Instrument Sans",system-ui,sans-serif;color:var(--ink,#eee9df);background:transparent;border:1px solid var(--line2,#2a2d33);border-radius:999px;padding:4px 10px;cursor:pointer}
#ta-makers .mk-tools button:hover{border-color:var(--acc,#e4633c)}
#ta-makers .mk-tools button:focus-visible{outline:2px solid var(--acc,#e4633c);outline-offset:1px}
#ta-makers .mk-tools .mk-msg{font:400 11px "IBM Plex Mono",ui-monospace,monospace;color:var(--mute,#9b958b);min-width:0}
#ta-makers .mk-chips{display:flex;flex-wrap:wrap;gap:6px;margin-top:10px}
#ta-makers .mk-chip{font:600 12px "Instrument Sans",system-ui,sans-serif;color:var(--ink,#eee9df);background:transparent;border:1px solid var(--line2,#2a2d33);border-radius:999px;padding:4px 10px;cursor:pointer}
#ta-makers .mk-chip small{font:400 10px "IBM Plex Mono",ui-monospace,monospace;color:var(--mute,#9b958b);margin-left:4px}
#ta-makers .mk-chip[aria-pressed="true"]{border-color:var(--acc,#e4633c);background:color-mix(in srgb,var(--acc,#e4633c) 14%,transparent)}
#ta-makers .mk-body{flex:1;min-height:0;overflow:auto;overscroll-behavior:contain;padding:8px 10px 12px}
#ta-makers .mk-card{border:1px solid var(--line,#1d2025);border-radius:12px;margin:6px 0;background:var(--panel2,rgba(255,255,255,.02))}
#ta-makers .mk-card>summary{list-style:none;display:flex;align-items:center;gap:8px;padding:9px 10px;cursor:pointer;min-width:0}
#ta-makers .mk-card>summary::-webkit-details-marker{display:none}
#ta-makers .mk-name{flex:1;min-width:0;font:600 13px "Instrument Sans",system-ui,sans-serif;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#ta-makers .mk-badge{flex:none;font:500 10px "IBM Plex Mono",ui-monospace,monospace;color:var(--mute,#9b958b);border:1px solid var(--line2,#2a2d33);border-radius:999px;padding:1px 7px}
#ta-makers .mk-n{flex:none;font:500 11px "IBM Plex Mono",ui-monospace,monospace;color:var(--ink,#eee9df)}
#ta-makers .mk-f{flex:none;font:500 10px "IBM Plex Mono",ui-monospace,monospace;color:var(--gold,#d8b25a)}
#ta-makers .mk-arts{margin:0;padding:0 10px 10px 10px;list-style:none}
#ta-makers .mk-arts li{display:flex;gap:8px;align-items:baseline;padding:4px 0;border-top:1px dashed var(--line,#1d2025);min-width:0}
#ta-makers .mk-arts a,#ta-makers .mk-arts span.t,#ta-makers .mk-arts button.mk-open{flex:1;min-width:0;color:var(--ink,#eee9df);font:400 12px "Instrument Sans",system-ui,sans-serif;text-decoration:none;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#ta-makers .mk-arts a:hover,#ta-makers .mk-arts button.mk-open:hover{color:var(--acc,#e4633c)}
#ta-makers .mk-arts button.mk-open{background:transparent;border:0;padding:0;text-align:left;cursor:pointer}
#ta-makers .mk-arts a.mk-proof{flex:none;color:var(--acc,#e4633c)}
#ta-makers .mk-arts em{flex:none;font:400 10px "IBM Plex Mono",ui-monospace,monospace;font-style:normal;color:var(--mute,#9b958b)}
#ta-makers .mk-actions{display:flex;flex-wrap:wrap;gap:12px;align-items:center;margin:0 10px 10px}
#ta-makers .mk-actions button,#ta-makers .mk-actions a{background:transparent;border:0;padding:0;cursor:pointer;font:500 11px "IBM Plex Mono",ui-monospace,monospace;color:var(--acc,#e4633c);text-decoration:none}
#ta-makers .mk-actions button:focus-visible,#ta-makers .mk-arts button.mk-open:focus-visible{outline:2px solid var(--acc,#e4633c);outline-offset:1px}
#ta-makers .mk-profile{display:inline-block;margin:0 10px 10px;font:500 11px "IBM Plex Mono",ui-monospace,monospace;color:var(--acc,#e4633c);text-decoration:none}
#ta-makers .mk-empty{padding:18px 8px;font:400 13px/1.5 "Instrument Sans",system-ui,sans-serif;color:var(--mute,#9b958b)}
#ta-makers .mk-empty a{color:var(--acc,#e4633c)}
#ta-makers .mk-unplaced{margin-top:10px;border-top:1px solid var(--line,#1d2025);padding-top:8px}
#ta-makers .mk-unplaced>summary{cursor:pointer;font:600 12px "Instrument Sans",system-ui,sans-serif;color:var(--mute,#9b958b);padding:4px 2px}
#ta-makers .mk-u{padding:6px 2px;border-top:1px dashed var(--line,#1d2025);min-width:0}
#ta-makers .mk-u .t{display:block;font:400 12px "Instrument Sans",system-ui,sans-serif;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#ta-makers .mk-u details summary{cursor:pointer;font:500 10px "IBM Plex Mono",ui-monospace,monospace;color:var(--acc,#e4633c)}
#ta-makers .mk-u details p{margin:4px 0 0;font:400 12px/1.45 "Instrument Sans",system-ui,sans-serif;color:var(--mute,#9b958b)}
@media (max-width:640px){#ta-makers .mk-tools button{min-height:36px}#ta-lens button,#ta-view button{padding:5px 9px;font-size:11px}#ta-makers{border-radius:14px}#ta-makers .mk-arts button.mk-open{min-height:32px}#ta-makers .mk-actions button,#ta-makers .mk-actions a{min-height:36px;display:inline-flex;align-items:center}}
`;

/**
 * Narrow a groupMakers() view by the shared atlas search text. A maker whose name, handle or platform matches keeps
 * all of its work; otherwise only its matching artifacts stay, and a maker with none drops out. Unplaced items match
 * on title. Counts are left as they were so the summary line still describes the whole lens.
 */
export function filterMakers(view, query) {
  const q = String(query ?? "").trim().toLowerCase();
  if (!q || !view) return view;
  const has = (...xs) => xs.some((x) => x != null && String(x).toLowerCase().includes(q));
  const makers = [];
  for (const m of view.makers ?? []) {
    if (has(m.label, m.id, m.platform, PLATFORM_LABEL[m.platform])) { makers.push(m); continue; }
    const artifacts = (m.artifacts ?? []).filter((a) => has(a.title, a.url, a.technique));
    if (artifacts.length) makers.push({ ...m, artifacts });
  }
  const unplaced = (view.unplaced ?? []).filter((u) => has(u.title));
  return { ...view, makers, unplaced };
}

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
const safeHref = (u) => (typeof u === "string" && /^https:\/\//i.test(u) ? u : null);

function renderBody(body, data, techName, drawer = null) {
  body.replaceChildren();
  const { makers, unplaced, counts } = data;
  if (!makers.length && !unplaced.length) {
    body.append(el("div", { class: "mk-empty" }, "Nothing imported here yet. ", el("a", { href: "#import", text: "Import X, GitHub or YouTube" }), " and the people behind what you save show up here, credited by proof."));
    return;
  }
  for (const m of makers) {
    const card = el("details", { class: "mk-card", "data-maker": m.id });
    const sum = el("summary", {},
      el("span", { class: "mk-name", text: m.label }),
      el("span", { class: "mk-badge", text: PLATFORM_LABEL[m.platform] ?? m.platform }),
      m.followed ? el("span", { class: "mk-f", text: "following" }) : null,
      el("span", { class: "mk-n", text: String(m.artifacts.length) }));
    card.append(sum);
    if (m.artifacts.length) {
      const ul = el("ul", { class: "mk-arts" });
      for (const a of m.artifacts) {
        const href = safeHref(a.url);
        const title = a.title ?? href ?? "Untitled";
        // With the Focus Drawer mounted the title opens it; the proof stays one click away as a separate link.
        const main = drawer
          ? el("button", { type: "button", class: "mk-open", "data-id": a.id, text: title, onclick: (e) => drawer.open(a.id, e.currentTarget) })
          : href ? el("a", { href, target: "_blank", rel: "noopener noreferrer", text: title }) : el("span", { class: "t", text: title });
        ul.append(el("li", {}, main, drawer && href ? el("a", { class: "mk-proof", href, target: "_blank", rel: "noopener noreferrer", "aria-label": `Open proof for ${title}`, text: "\u2197" }) : null, a.technique ? el("em", { text: techName(a.technique) }) : null));
      }
      card.append(ul);
    }
    const prof = safeHref(m.url);
    const actions = el("div", { class: "mk-actions" },
      drawer ? el("button", { type: "button", "data-act": "open-maker", "data-id": m.id, text: "Open maker", onclick: (e) => drawer.open(m.id, e.currentTarget) }) : null,
      prof ? el("a", { class: "mk-profile", href: prof, target: "_blank", rel: "noopener noreferrer", text: "Open profile ↗" }) : null);
    if (actions.childNodes.length) card.append(actions);
    body.append(card);
  }
  if (unplaced.length) {
    const d = el("details", { class: "mk-unplaced", id: "ta-unplaced" }, el("summary", { text: `Unplaced (${counts.unplaced})` }));
    for (const u of unplaced) {
      d.append(el("div", { class: "mk-u", "data-reason": u.reason },
        el("span", { class: "t", text: u.title }),
        el("details", {}, el("summary", { text: "Why?" }), el("p", { text: u.why }))));
    }
    body.append(d);
  }
}

/**
 * Mount the view switch (Atlas | Library), the lens toggle (Technique | Makers), the theme button and the Makers panel over
 * the running atlas. All of it reads the one shared shell state (?view ?lens ?c ?src). Returns
 * { setLens, refresh, registerPanel, layout } or null under ?film=1.
 */
export function mountMakersLens(api, { store, shell = null, drawer = null } = {}) {
  if (typeof document === "undefined" || isFilm() || document.getElementById("ta-lens")) return null;
  document.head.append(el("style", { id: "ta-lens-css", text: CSS }));

  const ownShell = !shell;
  const sh = shell ?? createShellState();
  const unbindSearch = ownShell ? sh.bindSearch() : null;
  let data = null;
  let raf = 0;
  const open = new Set();
  const panels = new Set();

  const toggle = el("div", { id: "ta-lens", role: "group", "aria-label": "Atlas lens" });
  const bTech = el("button", { type: "button", "aria-pressed": "true", text: "Technique", onclick: () => setLens("technique") });
  const bMake = el("button", { type: "button", "aria-pressed": "false", text: "Makers", onclick: () => setLens("makers") });
  toggle.append(bTech, bMake);

  const viewBar = el("div", { id: "ta-view", role: "group", "aria-label": "View" });
  const bAtlas = el("button", { type: "button", "data-view": "atlas", "aria-pressed": "true", text: "Atlas", onclick: () => sh.set({ view: "atlas" }, { push: true }) });
  const bLib = el("button", { type: "button", "data-view": "library", "aria-pressed": "false", text: "Library", onclick: () => sh.set({ view: "library" }, { push: true }) });
  const bEvo = el("button", { type: "button", "data-view": "evolution", "aria-pressed": "false", text: "Evolution", onclick: () => sh.set({ view: "evolution" }, { push: true }) });
  viewBar.append(bAtlas, bLib, bEvo);

  // Theme toggle: the engine owns the theme (api.setTheme persists it as localStorage "atlas-theme"); this is only a
  // visible, touch-sized way to flip it, kept in sync with the command menu, the "t" key and other tabs.
  const themeBtn = el("button", { id: "ta-theme", type: "button", "aria-label": "Light theme", onclick: () => {
    const cur = api?.state?.theme ?? document.documentElement.dataset.theme ?? "dark";
    api?.setTheme?.(cur === "light" ? "dark" : "light");
    syncTheme();
  } });
  function syncTheme() {
    const t = document.documentElement.dataset.theme === "light" ? "light" : "dark";
    // Same convention as the engine's own #theme button: pressed = light, sun for light, half-moon for dark.
    themeBtn.setAttribute("aria-pressed", String(t === "light"));
    themeBtn.title = t === "light" ? "Paper theme on. Switch to Dark" : "Dark theme on. Switch to Paper";
    themeBtn.textContent = t === "light" ? "☀︎" : "◐";
  }
  syncTheme();

  const panel = el("section", { id: "ta-makers", "aria-label": "Makers", "aria-hidden": "true" });
  const sub = el("div", { class: "mk-sub" });
  const chips = el("div", { class: "mk-chips", role: "group", "aria-label": "Source" });
  const body = el("div", { class: "mk-body" });
  // Explicit, user-triggered, ID-only export (taste-atlas.handoff.v1). It downloads a file and talks to nothing.
  const exportMsg = el("span", { class: "mk-msg", role: "status", "aria-live": "polite" });
  const exportBtn = el("button", { type: "button", "data-act": "export-maker-ids", text: "Export Maker IDs", title: "Download the public IDs of the makers you follow (taste-atlas.handoff.v1)", onclick: () => {
    try {
      const list = followedMakers(data?.raw ?? {});
      if (!list.length) { exportMsg.textContent = "Follow a maker first."; return; }
      const out = downloadHandoff(list);
      exportMsg.textContent = `Exported ${out.entities.length} maker ID${out.entities.length === 1 ? "" : "s"}.`;
    } catch { exportMsg.textContent = "Could not export."; }
  } });
  panel.append(el("div", { class: "mk-head" }, el("h2", { text: "Makers" }), sub, el("div", { class: "mk-tools" }, exportBtn, exportMsg), chips), body);
  document.body.append(viewBar, toggle, themeBtn, panel);
  panels.add(panel);

  const isMakers = () => sh.state.view === "atlas" && sh.state.lens === "makers";
  const techName = (id) => api?.techById?.get?.(id)?.name ?? String(id).replace(/-/g, " ");

  function layout() {
    const vw = innerWidth, vh = innerHeight;
    const pill = document.getElementById("ta-pill")?.getBoundingClientRect();
    const brand = document.querySelector(".top .brand, a.brand")?.getBoundingClientRect();
    const rail = document.getElementById("rail")?.getBoundingClientRect();
    const sheet = document.getElementById("sheet")?.getBoundingClientRect();
    const mobile = vw <= 640;
    // Visible controls, left to right: [view] [lens unless hidden] [theme].
    const items = [
      { n: viewBar, w: viewBar.offsetWidth || 120, h: viewBar.offsetHeight || 32 },
      ...(toggle.hidden ? [] : [{ n: toggle, w: toggle.offsetWidth || 150, h: toggle.offsetHeight || 32 }]),
      { n: themeBtn, w: themeBtn.offsetWidth || 34, h: themeBtn.offsetHeight || 34 },
    ];
    const gap = 6;
    const gw = items.reduce((s, i) => s + i.w, 0) + gap * (items.length - 1);
    const gh = Math.max(...items.map((i) => i.h));
    let left, top, wrapped = false;
    if (mobile) {
      const lo = (brand?.right ?? 150) + 8, hi = (pill?.left ?? vw - 60) - 8;
      if (hi - lo >= gw) {
        left = lo + (hi - lo - gw) / 2;
        top = pill ? pill.top + (pill.height - gh) / 2 : 10;
      } else {
        // No room between brand and pill (a long brand or a counted pill at ~390px): take a second row, right-aligned.
        wrapped = true;
        left = vw - gw - 8;
        top = Math.max(pill?.bottom ?? 0, brand?.bottom ?? 0, 40) + 6;
      }
    } else {
      left = (pill?.right ?? 340) + 12;
      top = pill ? pill.top + (pill.height - gh) / 2 : 10;
    }
    left = Math.round(Math.max(8, Math.min(left, vw - gw - 8)));
    top = Math.round(Math.max(6, top));
    let x = left;
    for (const i of items) {
      i.n.style.left = `${x}px`;
      i.n.style.top = `${top + Math.round((gh - i.h) / 2)}px`;
      x += i.w + gap;
    }

    const railTop = rail && rail.height ? rail.top : vh - 56;
    const bottom = Math.max(8, Math.round(vh - railTop + 8));
    let geo;
    if (mobile) {
      // The shared search lives in the engine's bottom sheet. When it is raised (search focused or filled),
      // sit below its search row so #q and its clear button stay usable; at rest, stop above the sheet.
      const dock = document.querySelector("#sheet .dock")?.getBoundingClientRect();
      const raised = dock && dock.height && dock.top < vh / 2;
      const headTop = wrapped ? Math.round(top + gh + 8) : Math.max(60, Math.round(top + gh + 8));
      const panelTop = raised ? Math.max(headTop, Math.round(dock.bottom + 8)) : headTop;
      const floor = raised ? vh : Math.min(railTop, sheet && sheet.height ? sheet.top : vh);
      const panelBottom = Math.max(8, Math.round(vh - floor + 8));
      geo = { left: "8px", right: "8px", width: "auto", top: `${panelTop}px`, bottom: `${panelBottom}px` };
    } else {
      const sideSheet = sheet && sheet.width && sheet.left > vw / 2 ? sheet.left : vw;
      const w = Math.max(280, Math.min(440, sideSheet - 14 - 16));
      geo = { left: "14px", right: "auto", width: `${w}px`, top: "64px", bottom: `${bottom}px` };
    }
    for (const p of panels) Object.assign(p.style, geo);
  }

  function renderChips() {
    chips.replaceChildren();
    const by = data?.counts?.bySource ?? {};
    const allN = Object.values(by).reduce((n, s) => n + s.makers + s.unplaced, 0);
    for (const s of LENS_SOURCES) {
      const n = s.id === "all" ? allN : (by[s.id]?.makers ?? 0) + (by[s.id]?.unplaced ?? 0);
      chips.append(el("button", { type: "button", class: "mk-chip", "data-source": s.id, "aria-pressed": String(sh.state.source === s.id), onclick: () => sh.set({ source: s.id }) }, s.label, el("small", { text: String(n) })));
    }
  }

  function paint() {
    if (!data) return;
    const q = (document.getElementById("q")?.value ?? "").trim();
    const view = filterMakers(groupMakers(data.raw, { source: sh.state.source }), q);
    data.counts = groupMakers(data.raw).counts; // chip counts always from the unfiltered set
    const c = view.counts;
    sub.textContent = `${c.makers} makers · ${c.followed} followed · ${c.placed} placed · ${c.unplaced} unplaced`
      + (q ? ` · ${view.makers.length} matching “${q}”` : "");
    renderChips();
    for (const d of body.querySelectorAll("details.mk-card[open]")) open.add(d.dataset.maker);
    const keepUnplaced = body.querySelector("#ta-unplaced")?.open;
    const y = body.scrollTop;
    renderBody(body, view, techName, drawer);
    for (const d of body.querySelectorAll("details.mk-card")) if (open.has(d.dataset.maker)) d.open = true;
    const up = body.querySelector("#ta-unplaced");
    if (up && keepUnplaced) up.open = true;
    body.scrollTop = y;
  }

  async function refresh() {
    try {
      const s = store ?? (await import("./bookmark-store.js"));
      const raw = await s.loadGraph();
      data = { raw };
    } catch {
      data = { raw: { bookmarks: [], entities: [], edges: [] } };
    }
    if (isMakers()) paint();
  }
  const schedule = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => { refresh(); }); };

  function sync() {
    const { view, lens } = sh.state;
    bAtlas.setAttribute("aria-pressed", String(view === "atlas"));
    bLib.setAttribute("aria-pressed", String(view === "library"));
    bTech.setAttribute("aria-pressed", String(lens === "technique"));
    bMake.setAttribute("aria-pressed", String(lens === "makers"));
    bEvo.setAttribute("aria-pressed", String(view === "evolution"));
    toggle.hidden = view === "library" || view === "evolution";
    const showMakers = isMakers();
    panel.classList.toggle("on", showMakers);
    panel.setAttribute("aria-hidden", String(!showMakers));
    layout();
    if (showMakers) { if (data) paint(); else refresh(); }
  }

  /** Switch the lens (and return to the Atlas view). Not pushed to history: it is a mode, not a destination. */
  function setLens(next) { sh.set({ view: "atlas", lens: next === "makers" ? "makers" : "technique" }); }
  /** Let another panel (the Library) share this panel's geometry. */
  function registerPanel(node) { if (node) { panels.add(node); layout(); } }

  const unsub = sh.subscribe(sync);
  addEventListener("resize", layout);
  // One search box for every surface: the engine's #q filters techniques, the same text filters makers here.
  const repaintIfMakers = () => { if (isMakers()) paint(); };
  document.getElementById("q")?.addEventListener("input", repaintIfMakers);
  document.getElementById("clear")?.addEventListener("click", () => setTimeout(repaintIfMakers, 0));
  // "Open Makers" links (the Import Sheet's follows-only CTA) switch the lens in place instead of reloading /atlas.
  document.addEventListener("click", (e) => {
    const a = e.target?.closest?.('[data-act="open-makers"]');
    if (!a || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    document.querySelector("#ta-import.on .is-x")?.click();
    setLens("makers");
  }, true);
  new MutationObserver(syncTheme).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  addEventListener("storage", (e) => {
    if (e.key !== `${api?.adapter?.id ?? "atlas"}-theme` || e.newValue == null) return;
    try {
      const t = JSON.parse(e.newValue);
      if ((t === "light" || t === "dark") && t !== api?.state?.theme) api?.setTheme?.(t);
    } catch { /* not ours */ }
  });
  addEventListener("taste:graph-changed", schedule);
  addEventListener("taste:bookmarks-changed", schedule);
  // The pill and the sheet settle after first paint; re-measure once they have.
  if (typeof ResizeObserver !== "undefined") {
    const ro = new ResizeObserver(layout);
    for (const id of ["ta-pill", "sheet", "rail"]) { const n = document.getElementById(id); if (n) ro.observe(n); }
    ro.observe(toggle);
    ro.observe(viewBar);
    const brandEl = document.querySelector(".top .brand, a.brand");
    if (brandEl) ro.observe(brandEl);
  }
  // The mobile sheet slides (a transform, which ResizeObserver misses) when the search gains focus or text.
  const relayout = () => requestAnimationFrame(layout);
  const sheetEl = document.getElementById("sheet");
  sheetEl?.addEventListener("transitionend", relayout);
  if (sheetEl) new MutationObserver(relayout).observe(sheetEl, { attributes: true, attributeFilter: ["class", "style"] });
  for (const ev of ["focus", "blur", "input"]) document.getElementById("q")?.addEventListener(ev, relayout);
  requestAnimationFrame(layout);
  setTimeout(layout, 400);
  refresh();
  sync();
  return {
    setLens, refresh, registerPanel, layout,
    get lens() { return sh.state.lens; },
    destroy() { unsub(); unbindSearch?.(); },
  };
}
