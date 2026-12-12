// Import Sheet: one guarded path for every way taste comes in (connect X / GitHub / YouTube, one-click multi-source
// sample, drop a file, paste text). The pure half (sniffImport / ingestText / loadSample) is shared by the landing hub and
// the /atlas overlay sheet, so every import passes the same zero-leak membrane: LinkedIn exports and relationship
// (warmth) data are refused before parsing and never stored. Everything lands in this browser's IndexedDB; the hosted
// origin only talks to its own /api/* routes.
import { assertSafePublicImport, detectPrivateImport, LEAK_MESSAGE, isTakeoutSubscriptions, parseTakeoutSubscriptions, parsePastedRefs, parseProfileRef } from "./entities.js";
import { parseUrlOrJsonInput } from "./taste-classifier.js";
import { multiSourceSample } from "./sample-bookmarks.js";

export const ACCEPT = ".csv,.html,.htm,.json,.js,.txt";
export { LEAK_MESSAGE };

/** What kind of import is this text? private | takeout | bookmarks-html | json | csv-unsupported | refs | empty. */
export function sniffImport(text, { name = "" } = {}) {
  const s = String(text ?? "");
  if (detectPrivateImport(s, { name })) return "private";
  const t = s.replace(/^﻿/, "").trim();
  if (!t) return "empty";
  if (isTakeoutSubscriptions(t)) return "takeout";
  if (/<a\s[^>]*href\s*=|<!doctype\s+netscape-bookmark/i.test(t)) return "bookmarks-html";
  if (/^window\.YTD\./.test(t) || /^[\[{]/.test(t)) return "json";
  if (/\.csv$/i.test(name) || /^[^\n,]+(,[^\n,]+){2,}\r?\n/.test(t)) return "csv-unsupported";
  return "refs";
}

const plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;
async function defaultStore() { return import("./bookmark-store.js"); }

/**
 * Parse and store one import. Returns { ok, kind, message, bookmarks, entities, follows, skipped } and never throws:
 * a refused private import comes back as { ok:false, kind:"private", message: LEAK_MESSAGE } with nothing stored.
 */
export async function ingestText(text, { name = "", store = null, sourceApp = null, now = new Date().toISOString() } = {}) {
  const kind = sniffImport(text, { name });
  const base = { ok: false, kind, bookmarks: 0, entities: 0, follows: 0, skipped: 0 };
  if (kind === "private") return { ...base, message: LEAK_MESSAGE };
  if (kind === "empty") return { ...base, message: "Nothing to import." };
  if (kind === "csv-unsupported") return { ...base, message: "Only YouTube Takeout subscriptions.csv is supported as CSV." };
  try {
    assertSafePublicImport(text, { name });
    const st = store ?? (await defaultStore());
    if (kind === "takeout") {
      const g = parseTakeoutSubscriptions(text, { now });
      if (!g.entities.length) return { ...base, message: "No channels found in that Takeout file." };
      await st.upsertGraph(g);
      return { ...base, ok: true, entities: g.entities.length, follows: g.edges.length, message: `Followed ${plural(g.entities.length, "YouTube channel")} from Takeout.` };
    }
    const bookmarks = parseUrlOrJsonInput(text, { sourceApp: sourceApp ?? undefined, importedAt: now });
    let follows = 0, entities = 0, skipped = 0;
    if (kind === "refs") {
      // Profile refs (github.com/user, youtube.com/@chan, x.com/user) become followed makers; plain links become saves.
      const g = parsePastedRefs(text, { now });
      const fol = g.edges.filter((e) => e.kind === "follows");
      skipped = g.skipped?.ambiguous ?? 0;
      if (fol.length) {
        const keep = new Set(fol.map((e) => e.dst));
        const ents = g.entities.filter((e) => keep.has(e.id));
        await st.upsertGraph({ entities: ents, edges: fol });
        follows = fol.length; entities = ents.length;
      }
    }
    // A profile URL is a follow, not a save: drop it from the bookmark list so it is not double-counted.
    const isProfile = (u) => { const r = u ? parseProfileRef(u) : null; return Boolean(r && !r.ambiguous); };
    const saves = kind === "refs" ? bookmarks.filter((b) => !isProfile(b.url)) : bookmarks;
    if (saves.length) await st.upsertBookmarks(saves);
    if (!saves.length && !follows) return { ...base, skipped, message: skipped ? `Bare @handles are ambiguous: paste a full profile URL (x.com/…, github.com/…, youtube.com/@…).` : "No links or profiles found in that input." };
    const parts = [];
    if (saves.length) parts.push(`saved ${plural(saves.length, "item")}`);
    if (follows) parts.push(`followed ${plural(follows, "maker")}`);
    if (skipped) parts.push(`skipped ${skipped} ambiguous @handle${skipped === 1 ? "" : "s"}`);
    const msg = parts.join(", ");
    return { ...base, ok: true, bookmarks: saves.length, entities, follows, skipped, message: msg[0].toUpperCase() + msg.slice(1) + "." };
  } catch (e) {
    if (e?.code === "PRIVATE_DATA_REFUSED") return { ...base, kind: "private", message: LEAK_MESSAGE };
    return { ...base, message: e?.message ? `Could not read that: ${e.message}` : "Could not read that input." };
  }
}

/** One-click multi-source sample: X posts, GitHub stars, a YouTube video + channel follows, web links. */
export async function loadSample(store = null, { now = new Date().toISOString() } = {}) {
  const st = store ?? (await defaultStore());
  const s = multiSourceSample({ importedAt: now });
  const r = await st.upsertBookmarks(s.bookmarks);
  await st.upsertGraph(s.graph);
  return { ok: true, bookmarks: s.bookmarks.length, follows: s.graph.edges.length, added: r.added, message: `Loaded the multi-source sample: ${s.bookmarks.length} saves across X, GitHub, YouTube and the web, plus ${plural(s.graph.edges.length, "followed channel")}.` };
}

/** Read File objects through ingestText, one by one. Returns the per-file results. */
export async function ingestFiles(files, opts = {}) {
  const out = [];
  for (const f of [...(files ?? [])]) {
    // Name-only check first so a LinkedIn export is refused without even reading it.
    if (detectPrivateImport("", { name: f.name })) { out.push({ ok: false, kind: "private", name: f.name, message: LEAK_MESSAGE }); continue; }
    if (f.size > 25e6) { out.push({ ok: false, kind: "too-big", name: f.name, message: `${f.name} is over 25 MB.` }); continue; }
    out.push({ ...(await ingestText(await f.text(), { ...opts, name: f.name })), name: f.name });
  }
  return out;
}

export function summarizeResults(results) {
  const refused = results.find((r) => r.kind === "private");
  if (refused) return { ok: false, private: true, message: LEAK_MESSAGE };
  const ok = results.filter((r) => r.ok);
  if (!ok.length) return { ok: false, message: results[0]?.message ?? "Nothing imported." };
  return { ok: true, message: ok.map((r) => r.message).join(" ") };
}

// ---- server connectors (same-origin /api/* only) ---------------------------------------------------------------------
async function api(path, init) {
  try {
    const r = await fetch(path, { credentials: "same-origin", headers: { Accept: "application/json", ...(init?.body ? { "Content-Type": "application/json" } : {}) }, ...init });
    const ct = r.headers.get("content-type") ?? "";
    const j = ct.includes("json") ? await r.json().catch(() => null) : null;
    return { status: r.status, ok: r.ok, json: j };
  } catch {
    return { status: 0, ok: false, json: null };
  }
}

/** Server importers, keyed by connector id. Each `run(state)` imports one capped batch and returns the next cursor. */
export const SERVER_IMPORTS = {
  x: {
    label: "X bookmarks", provider: "x", connect: "/api/auth/x/start",
    async run(cursor, st) {
      const r = await api("/api/import/x", { method: "POST", body: JSON.stringify({ maxPages: 2, paginationToken: cursor ?? undefined }) });
      if (!r.json?.ok) return { ok: false, status: r.status, message: r.json?.message ?? r.json?.error ?? "X import failed.", code: r.json?.error };
      const items = r.json.items ?? [];
      if (items.length) await st.upsertBookmarks(items);
      return { ok: true, n: items.length, next: r.json.nextToken ?? null, pausedAfter: r.json.pausedAfter ?? null, capReason: r.json.capReason ?? null };
    },
  },
  github: {
    label: "GitHub stars", provider: "github", connect: "/api/auth/github/start",
    async run(cursor, st) {
      const r = await api("/api/import/github", { method: "POST", body: JSON.stringify({ maxPages: 3, page: cursor ?? 1 }) });
      if (!r.json?.ok) return { ok: false, status: r.status, message: r.json?.message ?? r.json?.error ?? "GitHub import failed.", code: r.json?.error };
      const items = r.json.items ?? [];
      if (items.length) await st.upsertBookmarks(items);
      return { ok: true, n: items.length, next: r.json.nextPage ?? null, pausedAfter: r.json.nextPage ? items.length : null };
    },
  },
  youtube: {
    label: "YouTube subscriptions", provider: "google", connect: "/api/auth/google/start?scope=youtube",
    async run(cursor, st) {
      const r = await api("/api/import/youtube", { method: "POST", body: JSON.stringify({ maxPages: 4, maxItems: 200, pageToken: cursor ?? undefined }) });
      if (!r.json?.ok) return { ok: false, status: r.status, message: r.json?.message ?? r.json?.error ?? "YouTube import failed.", code: r.json?.error, connect: r.json?.connect };
      await st.upsertGraph({ entities: r.json.entities ?? [], edges: r.json.edges ?? [] });
      return { ok: true, n: (r.json.entities ?? []).length, next: r.json.nextPageToken ?? null, pausedAfter: r.json.pausedAfter ?? null, capReason: r.json.capReason ?? null, follows: true };
    },
  },
};

export function batchLine(id, res, total) {
  const what = id === "youtube" ? "channels followed" : id === "github" ? "stars saved" : "bookmarks saved";
  const tail = res.next ? ` Paused after ${res.pausedAfter ?? res.n} (cap: ${res.capReason ?? "batch"}). Load more to continue.` : " All caught up.";
  return `${total} ${what}.${tail}`;
}

// ---- DOM: the /atlas overlay sheet ----------------------------------------------------------------------------------
const CSS = `
#ta-import{position:fixed;inset:0;z-index:70;display:none;align-items:flex-start;justify-content:center;padding:64px 16px 24px;background:color-mix(in srgb,var(--bg) 62%,transparent);backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px);overflow:auto;overscroll-behavior:contain}
#ta-import.on{display:flex}
#ta-import .is-card{box-sizing:border-box;width:min(560px,100%);max-width:100%;border:1px solid var(--line2);border-radius:16px;background:var(--panel);color:var(--ink);box-shadow:0 24px 64px rgba(0,0,0,.28);padding:18px 18px 16px;font:400 14px/1.5 "Instrument Sans",system-ui,sans-serif}
#ta-import h2{margin:0;font:400 26px/1.1 "Instrument Serif",serif;letter-spacing:-.01em}
#ta-import .is-head{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:4px}
#ta-import .is-x{width:32px;height:32px;border-radius:999px;border:1px solid var(--line2);background:transparent;color:var(--ink);font-size:18px;cursor:pointer}
#ta-import .is-p{margin:0 0 12px;color:var(--mute);font-size:13px}
#ta-import .is-sec{border-top:1px solid var(--line);padding:12px 0 2px}
#ta-import .is-l{display:block;margin:0 0 8px;font:500 10.5px/1 "IBM Plex Mono",monospace;letter-spacing:.08em;text-transform:uppercase;color:var(--mute)}
#ta-import .is-row{display:flex;flex-wrap:wrap;gap:8px}
#ta-import .is-btn{display:inline-flex;align-items:center;gap:6px;min-height:34px;padding:0 13px;border-radius:999px;border:1px solid var(--line2);background:var(--panel2);color:var(--ink);font:600 12.5px "Instrument Sans",sans-serif;cursor:pointer;text-decoration:none}
#ta-import .is-btn:hover{border-color:var(--acc)}
#ta-import .is-btn.solid{background:var(--acc);border-color:var(--acc);color:#fff}
#ta-import .is-btn[disabled]{opacity:.5;cursor:default}
#ta-import .is-btn .dot{width:7px;height:7px;border-radius:999px;background:var(--mute)}
#ta-import .is-btn.live .dot{background:#4fd69a}
#ta-import .is-conn{display:grid;gap:8px}
#ta-import .is-c{display:flex;flex-wrap:wrap;align-items:center;gap:8px;padding:8px 10px;border:1px solid var(--line);border-radius:12px;background:var(--panel2)}
#ta-import .is-c b{flex:1 1 140px;font-weight:600;font-size:13px}
#ta-import .is-c small{flex:1 1 100%;color:var(--mute);font:400 11.5px/1.45 "IBM Plex Mono",monospace;overflow-wrap:anywhere}
#ta-import .is-setup{flex:1 1 100%;margin:2px 0 0;padding:8px 10px;border-radius:10px;border:1px dashed var(--line2);color:var(--mute);font:400 11.5px/1.5 "IBM Plex Mono",monospace;overflow-wrap:anywhere}
#ta-import .is-setup code{color:var(--ink)}
#ta-import .is-drop{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;min-height:88px;border:1.5px dashed var(--line2);border-radius:12px;color:var(--mute);text-align:center;cursor:pointer;padding:10px}
#ta-import .is-drop b{color:var(--ink);font-weight:600}
#ta-import .is-drop i{font:normal 11px "IBM Plex Mono",monospace}
#ta-import .is-drop.over{border-color:var(--acc);background:color-mix(in srgb,var(--acc) 8%,transparent)}
#ta-import textarea{box-sizing:border-box;width:100%;min-height:72px;resize:vertical;border:1px solid var(--line2);border-radius:10px;background:var(--bg);color:var(--ink);padding:8px 10px;font:400 12px/1.5 "IBM Plex Mono",monospace}
#ta-import .is-status{min-height:20px;margin:10px 0 0;font-size:12.5px;color:var(--mute)}
#ta-import .is-status.ok{color:var(--ink)}
#ta-import .is-status.err{color:var(--acc)}
#ta-import .is-foot{margin:10px 0 0;color:var(--mute);font-size:11.5px}
@media (max-width:640px){#ta-import{padding:56px 8px 16px}#ta-import .is-card{padding:14px 12px}}
`;

function el(tag, attrs = {}, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === "text") n.textContent = v;
    else if (k.startsWith("on")) n.addEventListener(k.slice(2), v);
    else n.setAttribute(k, v === true ? "" : v);
  }
  for (const k of kids.flat()) if (k != null) n.append(k);
  return n;
}

const CONNECTORS = [
  { id: "x", name: "X", what: "bookmarks", provider: "x" },
  { id: "github", name: "GitHub", what: "stars", provider: "github" },
  { id: "youtube", name: "YouTube", what: "subscriptions", provider: "google" },
];

/** Mount the overlay Import Sheet (used on /atlas). Opens on #import, ?import=1, or a click on #ta-pill. */
export function mountImportSheet({ surface = "atlas", store = null } = {}) {
  if (typeof document === "undefined") return null;
  const q = new URLSearchParams(location.search);
  if (q.get("film") === "1" || document.getElementById("ta-import")) return null;
  document.head.append(el("style", { id: "ta-import-css", text: CSS }));

  const getStore = () => store ?? defaultStore();
  const cursors = {}, totals = {};
  let providers = null, session = null;

  const status = el("p", { class: "is-status", role: "status", "aria-live": "polite" });
  const say = (msg, tone = "") => { status.textContent = msg; status.className = `is-status ${tone}`; };
  const conn = el("div", { class: "is-conn" });
  const file = el("input", { type: "file", accept: ACCEPT, multiple: true, hidden: true });
  const drop = el("label", { class: "is-drop", tabindex: "0" }, file, el("b", { text: "Drop a file" }), el("i", { text: "YouTube Takeout subscriptions.csv · bookmarks .html · .json export" }));
  const text = el("textarea", { "aria-label": "Paste links or profiles", placeholder: "https://… links, or profiles like github.com/user, youtube.com/@channel, x.com/user" });
  const closeBtn = el("button", { type: "button", class: "is-x", "aria-label": "Close import", text: "×", onclick: () => close() });
  const card = el("div", { class: "is-card", role: "dialog", "aria-modal": "true", "aria-labelledby": "ta-import-title" },
    el("div", { class: "is-head" }, el("h2", { id: "ta-import-title", text: "Bring your taste in" }), closeBtn),
    el("p", { class: "is-p", text: "Everything stays in this browser. Connections are read-only." }),
    el("div", { class: "is-sec" }, el("span", { class: "is-l", text: "Connect" }), conn),
    el("div", { class: "is-sec" }, el("span", { class: "is-l", text: "Try it" }), el("div", { class: "is-row" },
      el("button", { type: "button", class: "is-btn solid", "data-act": "sample", text: "Load multi-source sample", onclick: () => sample() }))),
    el("div", { class: "is-sec" }, el("span", { class: "is-l", text: "Drop" }), drop),
    el("div", { class: "is-sec" }, el("span", { class: "is-l", text: "Paste" }), text,
      el("div", { class: "is-row", style: "margin-top:8px" }, el("button", { type: "button", class: "is-btn", "data-act": "paste", text: "Import pasted", onclick: () => paste() }))),
    status,
    el("p", { class: "is-foot", text: `${LEAK_MESSAGE}: they are refused here, never uploaded.` }));
  const root = el("div", { id: "ta-import", "aria-hidden": "true", onclick: (e) => { if (e.target === root) close(); } }, card);
  document.body.append(root);

  let lastFocus = null;
  function open() {
    if (root.classList.contains("on")) return;
    lastFocus = document.activeElement;
    root.classList.add("on"); root.setAttribute("aria-hidden", "false");
    renderConnectors();
    loadAuth().then(renderConnectors);
    setTimeout(() => closeBtn.focus(), 0);
  }
  function close() {
    root.classList.remove("on"); root.setAttribute("aria-hidden", "true");
    if (location.hash === "#import") history.replaceState(null, "", location.pathname + location.search);
    lastFocus?.focus?.();
  }
  addEventListener("keydown", (e) => { if (e.key === "Escape" && root.classList.contains("on")) close(); });
  addEventListener("hashchange", () => { if (location.hash === "#import") open(); });

  async function loadAuth() {
    const [p, s] = await Promise.all([api("/api/auth/providers"), api("/api/auth/session")]);
    providers = p.json?.providers ?? null;
    session = s.json ?? null;
  }

  function renderConnectors() {
    conn.replaceChildren(...CONNECTORS.map((c) => {
      const p = providers?.[c.provider];
      const live = Boolean(session?.connections?.[c.provider]);
      const row = el("div", { class: "is-c", "data-connector": c.id }, el("b", { text: `${c.name} ${c.what}` }));
      if (live) {
        row.append(el("button", { type: "button", class: "is-btn live", "data-act": `import-${c.id}`, onclick: () => runImport(c.id) }, el("span", { class: "dot" }), cursors[c.id] ? "Load more" : `Import ${c.what}`));
      } else if (providers && p && !p.configured) {
        row.append(el("button", { type: "button", class: "is-btn", "data-act": `setup-${c.id}`, "aria-expanded": "false", onclick: (e) => {
          const box = row.querySelector(".is-setup");
          box.hidden = !box.hidden; e.currentTarget.setAttribute("aria-expanded", String(!box.hidden));
        } }, el("span", { class: "dot" }), "Set up"));
        const env = (p.envVars ?? []).map((v) => el("code", { text: v }));
        const box = el("div", { class: "is-setup", hidden: true },
          `${c.name} is not configured on this deployment. Register an app with callback `, el("code", { text: p.callbackUrl ?? "" }), ", then set ",
          ...env.flatMap((n, i) => (i ? [", ", n] : [n])), ". Until then, use the sample, a file, or paste.");
        row.append(box);
      } else {
        row.append(el("a", { class: "is-btn", "data-act": `connect-${c.id}`, href: SERVER_IMPORTS[c.id].connect }, el("span", { class: "dot" }), `Connect ${c.name}`));
      }
      return row;
    }));
  }

  async function runImport(id) {
    const btn = conn.querySelector(`[data-act="import-${id}"]`);
    if (btn) btn.disabled = true;
    say(`Importing ${SERVER_IMPORTS[id].label}…`);
    const st = await getStore();
    const res = await SERVER_IMPORTS[id].run(cursors[id], st);
    if (!res.ok) {
      say(res.message, "err");
      if (res.connect && (res.status === 401 || res.status === 403)) {
        const row = conn.querySelector(`[data-connector="${id}"]`);
        row?.append(el("a", { class: "is-btn", href: res.connect, text: "Reconnect with read-only access" }));
      }
      if (btn) btn.disabled = false;
      return;
    }
    totals[id] = (totals[id] ?? 0) + res.n;
    cursors[id] = res.next;
    say(batchLine(id, res, totals[id]), "ok");
    renderConnectors();
  }

  async function sample() {
    say("Loading sample…");
    const r = await loadSample(await getStore());
    say(r.message, "ok");
  }
  async function paste() {
    const r = await ingestText(text.value, { store: await getStore() });
    say(r.message, r.ok ? "ok" : "err");
    if (r.ok) text.value = "";
  }
  async function files(fileList) {
    // Snapshot synchronously: the input's live FileList is emptied by `file.value = ""` before any await resolves.
    const list = [...(fileList ?? [])];
    if (!list.length) return;
    const s = summarizeResults(await ingestFiles(list, { store: await getStore() }));
    say(s.message, s.ok ? "ok" : "err");
  }
  file.addEventListener("change", () => { files(file.files); file.value = ""; });
  drop.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); file.click(); } });
  for (const ev of ["dragenter", "dragover"]) drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add("over"); });
  for (const ev of ["dragleave", "drop"]) drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.remove("over"); });
  drop.addEventListener("drop", (e) => files(e.dataTransfer?.files));

  // The account pill's "Import" link opens this sheet in place instead of leaving the atlas.
  document.addEventListener("click", (e) => {
    const a = e.target.closest?.('#ta-pill a[href$="#import"], a[href="#import"]');
    if (!a) return;
    e.preventDefault();
    open();
  }, true);

  if (location.hash === "#import" || q.get("import") === "1") open();
  if (q.get("connected") === "youtube") { open(); loadAuth().then(() => { renderConnectors(); say("YouTube connected. Import your subscriptions.", "ok"); }); }
  if (q.get("setup")) { open(); }

  return { open, close, surface, ingest: async (t, o) => ingestText(t, { store: await getStore(), ...o }) };
}
