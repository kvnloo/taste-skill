// Browser-side persistence. IndexedDB `taste-atlas-bookmarks-v1` (schema version 2) is the source of truth; if
// IndexedDB is unavailable (private mode, old WebView) localStorage copies are used instead. A tiny count summary is
// mirrored to localStorage so the nav pill can render before IndexedDB has opened.
//
// Version 2 adds the entity.v1 graph next to the bookmarks: `entities`, `identities` and `edges`. Bookmarks still hold
// what you saved; the graph holds who made it (proven `made_by`) and who you follow (subscriptions, pasted handles).
// Existing v1 libraries are hydrated into the graph on first open, so nobody has to re-import.
import { graphFromBookmarks, edgeKey, isChannelId, channelIdFromUrl, parseProfileRef, stripPrivateFields } from "./entities.js";

const DB_NAME = "taste-atlas-bookmarks-v1";
const DB_VERSION = 2;
const STORE = "bookmarks";
const GRAPH_STORES = ["entities", "identities", "edges"];
const LS_DATA = "taste-atlas:bookmarks:v1";
const LS_SUMMARY = "taste-atlas:summary:v1";
const LS_GRAPH = { entities: "taste-atlas:entities:v2", identities: "taste-atlas:identities:v2", edges: "taste-atlas:edges:v2" };
const identityKey = (i) => `${i.entity_id}|${i.platform ?? ""}|${i.proof_url}`;

const hasIDB = () => { try { return typeof indexedDB !== "undefined" && indexedDB !== null; } catch { return false; } };
const lsGet = (k) => { try { return globalThis.localStorage?.getItem(k) ?? null; } catch { return null; } };
const lsSet = (k, v) => { try { globalThis.localStorage?.setItem(k, v); return true; } catch { return false; } };

// ---- YouTube exact-case migration ------------------------------------------------------------------------------------
// Earlier builds lowercased every entity id, which folded case-distinct YouTube channel ids ("UCab…" vs "UCAb…") into one
// key and broke /channel/ round-trips. `migrateGraphCase` repairs a stored graph without guessing:
//   - a lowercased `youtube:uc…` entity gets its exact case back only when the evidence (its own URL, the proof URLs of
//     its edges and identities, and the channel URL of the bookmarks it was derived from) names exactly one exact-case
//     channel id with that spelling. No candidate, or two conflicting ones, leaves the record untouched;
//   - a legacy YouTube entity whose URL is an /@handle, /c/ or /user/ address moves to the `youtube:@handle` alias space;
//   - entities, identities, edges and bookmark refs are rewritten together, so no edge points at an id that is gone.
// It is pure (inputs are not mutated) and idempotent: a second run reports zero changes.
const LEGACY_UC = /^youtube:(uc[a-z0-9_-]{22})$/;
const rekey = (rows, keyOf) => rows.map((r) => ("key" in r ? { ...r, key: keyOf(r) } : r));

function planYoutubeRenames({ bookmarks, entities, identities, edges }) {
  const renames = new Map();
  const ids = new Set(entities.map((e) => e.id));
  const bookmarkById = new Map(bookmarks.map((b) => [String(b.id), b]));
  for (const e of entities) {
    if (e?.platform !== "youtube" || typeof e.id !== "string") continue;
    const suffix = e.id.slice("youtube:".length);
    if (isChannelId(suffix) || suffix.startsWith("@")) continue; // already in the current key space
    const lc = e.id.match(LEGACY_UC)?.[1];
    if (lc) {
      const evidence = [e.url];
      for (const d of edges) if (d.src === e.id || d.dst === e.id) {
        evidence.push(d.evidence_url);
        const b = bookmarkById.get(String(d.src === e.id ? d.dst : d.src));
        if (b) evidence.push(b.channelUrl, b.channel?.url);
      }
      for (const i of identities) if (i.entity_id === e.id) evidence.push(i.proof_url);
      const found = new Set(evidence.map(channelIdFromUrl).filter((x) => x && x.toLowerCase() === lc));
      if (found.size === 1) renames.set(e.id, { to: `youtube:${[...found][0]}`, handle: [...found][0] });
      continue; // unrecoverable or ambiguous: preserved as is
    }
    const ref = e.url ? parseProfileRef(e.url) : null;
    if (ref?.platform === "youtube" && ref.alias) {
      const to = `youtube:@${ref.handle.toLowerCase()}`;
      if (to !== e.id) renames.set(e.id, { to, handle: ref.handle });
    }
  }
  // Two legacy records that would land on the same new id are only merged when they are the same exact-case channel
  // id; alias collisions are ambiguous and stay put.
  const byTarget = new Map();
  for (const [from, r] of renames) byTarget.set(r.to, [...(byTarget.get(r.to) ?? []), from]);
  for (const [to, froms] of byTarget) {
    const alias = to.startsWith("youtube:@");
    if (alias && (froms.length > 1 || ids.has(to))) for (const f of froms) renames.delete(f);
  }
  return renames;
}

export function migrateGraphCase({ bookmarks = [], entities = [], identities = [], edges = [] } = {}) {
  const renames = planYoutubeRenames({ bookmarks, entities, identities, edges });
  const changed = { entities: 0, identities: 0, edges: 0, bookmarks: 0 };
  if (!renames.size) return { bookmarks, entities, identities, edges, changed, renamed: [] };
  const mapId = (id) => renames.get(id)?.to ?? id;

  const ent = new Map();
  for (const e of entities) {
    const r = renames.get(e.id);
    const next = r ? { ...e, id: r.to, handle: r.handle, url: r.to.startsWith("youtube:@") ? e.url : `https://www.youtube.com/channel/${r.handle}` } : e;
    if (r) changed.entities++;
    const prev = ent.get(next.id);
    ent.set(next.id, prev ? mergeEntity(prev, next) : next);
  }
  const idt = new Map();
  for (const i of identities) {
    const next = renames.has(i.entity_id) ? { ...i, entity_id: mapId(i.entity_id) } : i;
    if (next !== i) changed.identities++;
    const k = identityKey(next);
    if (!idt.has(k)) idt.set(k, "key" in next ? { ...next, key: k } : next);
  }
  const edg = new Map();
  for (const d of edges) {
    const next = renames.has(d.src) || renames.has(d.dst) ? { ...d, src: mapId(d.src), dst: mapId(d.dst) } : d;
    if (next !== d) changed.edges++;
    const k = edgeKey(next);
    if (!edg.has(k)) edg.set(k, "key" in next ? { ...next, key: k } : next);
  }
  const lcToExact = new Map([...renames.values()].filter((r) => isChannelId(r.handle)).map((r) => [r.handle.toLowerCase(), r.handle]));
  const bms = bookmarks.map((b) => {
    let next = b;
    const fix = (k) => { if (typeof next[k] === "string" && renames.has(next[k])) next = { ...next, [k]: mapId(next[k]) }; };
    fix("made_by"); fix("entity_id");
    const exact = typeof b.channelId === "string" ? lcToExact.get(b.channelId.toLowerCase()) : null;
    if (exact && b.channelId !== exact && !isChannelId(b.channelId)) next = { ...next, channelId: exact };
    if (next !== b) changed.bookmarks++;
    return next;
  });
  return { bookmarks: bms, entities: [...ent.values()], identities: [...idt.values()], edges: [...edg.values()], changed, renamed: [...renames].map(([from, r]) => ({ from, to: r.to })) };
}

/** Apply the migration to every IndexedDB store inside ONE readwrite transaction: all of it lands, or none of it. */
function migrateIdb(db) {
  const names = [STORE, ...GRAPH_STORES];
  return new Promise((resolve) => {
    let t;
    try { t = db.transaction(names, "readwrite"); } catch { resolve(null); return; }
    const got = {};
    let pending = names.length;
    let result = null;
    const write = () => {
      const m = migrateGraphCase({ bookmarks: got[STORE], entities: got.entities, identities: got.identities, edges: got.edges });
      result = m;
      if (!m.renamed.length && !m.changed.bookmarks) return;
      const replace = (name, rows) => { const s = t.objectStore(name); s.clear(); for (const r of rows) s.put(r); };
      replace(STORE, m.bookmarks);
      replace("entities", m.entities);
      replace("identities", rekey(m.identities, identityKey));
      replace("edges", rekey(m.edges, edgeKey));
    };
    for (const name of names) {
      const r = t.objectStore(name).getAll();
      r.onsuccess = () => { got[name] = r.result ?? []; if (--pending === 0) { try { write(); } catch { try { t.abort(); } catch { /* already done */ } } } };
    }
    t.oncomplete = () => resolve(result);
    t.onerror = () => resolve(null);
    t.onabort = () => resolve(null);
  });
}

let lsMigrated = false;
function migrateLocal() {
  if (lsMigrated) return;
  lsMigrated = true;
  const m = migrateGraphCase({ bookmarks: lsRead(), entities: lsList(LS_GRAPH.entities), identities: lsList(LS_GRAPH.identities), edges: lsList(LS_GRAPH.edges) });
  if (!m.renamed.length && !m.changed.bookmarks) return;
  // Write the graph first and the bookmarks last; each write is a whole-array replace of a value computed in one pass.
  lsSet(LS_GRAPH.entities, JSON.stringify(m.entities));
  lsSet(LS_GRAPH.identities, JSON.stringify(rekey(m.identities, identityKey)));
  lsSet(LS_GRAPH.edges, JSON.stringify(rekey(m.edges, edgeKey)));
  lsWrite(m.bookmarks);
}

let dbPromise = null;
function openDb() {
  if (!hasIDB()) { migrateLocal(); return Promise.resolve(null); }
  dbPromise ??= new Promise((resolve) => {
    let req;
    try { req = indexedDB.open(DB_NAME, DB_VERSION); } catch { migrateLocal(); resolve(null); return; }
    let upgradedFrom = null;
    req.onupgradeneeded = (ev) => {
      const db = req.result;
      upgradedFrom = ev?.oldVersion ?? 0;
      if (!db.objectStoreNames.contains(STORE)) {
        const s = db.createObjectStore(STORE, { keyPath: "id" });
        s.createIndex("sourceApp", "sourceApp");
      }
      if (!db.objectStoreNames.contains("entities")) db.createObjectStore("entities", { keyPath: "id" }).createIndex("platform", "platform");
      if (!db.objectStoreNames.contains("identities")) db.createObjectStore("identities", { keyPath: "key" });
      if (!db.objectStoreNames.contains("edges")) db.createObjectStore("edges", { keyPath: "key" }).createIndex("kind", "kind");
    };
    req.onsuccess = async () => {
      const db = req.result;
      // Close politely if another tab upgrades later, instead of blocking it.
      try { db.onversionchange = () => { db.close(); dbPromise = null; }; } catch { /* ignore */ }
      // Repair legacy lowercased YouTube ids before anyone reads the graph.
      await migrateIdb(db).catch(() => null);
      resolve(db);
      // A v1 library opened for the first time as v2: derive the graph once, in the background.
      if (upgradedFrom != null && upgradedFrom > 0 && upgradedFrom < DB_VERSION) hydrateFromBookmarks().catch(() => {});
    };
    req.onerror = () => { migrateLocal(); resolve(null); };
    req.onblocked = () => { migrateLocal(); resolve(null); };
  });
  return dbPromise;
}

const tx = (db, mode, fn, storeName = STORE) => new Promise((resolve, reject) => {
  const t = db.transaction(storeName, mode);
  const store = t.objectStore(storeName);
  let out;
  try { out = fn(store); } catch (e) { reject(e); return; }
  t.oncomplete = () => resolve(out?.result ?? out);
  t.onerror = () => reject(t.error);
  t.onabort = () => reject(t.error);
});

function lsRead() { try { const v = JSON.parse(lsGet(LS_DATA) ?? "[]"); return Array.isArray(v) ? v : []; } catch { return []; } }
function lsWrite(list) { lsSet(LS_DATA, JSON.stringify(list)); }

function lsList(key) { try { const v = JSON.parse(lsGet(key) ?? "[]"); return Array.isArray(v) ? v : []; } catch { return []; } }

/**
 * `total` counts everything in the library: saved items plus makers you follow (subscriptions, pasted handles).
 * `saved` and `follows` break it down; `bySource` counts saved items per source app.
 */
export function summarize(list, follows = 0) {
  const bySource = {};
  for (const b of list) bySource[b.sourceApp ?? "web"] = (bySource[b.sourceApp ?? "web"] ?? 0) + 1;
  return { total: list.length + follows, saved: list.length, follows, bySource, updatedAt: new Date().toISOString() };
}
async function followCount() { return (await listEdges({ kind: "follows" })).length; }
async function mirrorSummary(list) {
  const s = summarize(list, await followCount().catch(() => 0));
  lsSet(LS_SUMMARY, JSON.stringify(s));
  try { globalThis.dispatchEvent?.(new CustomEvent("taste:bookmarks-changed", { detail: s })); } catch { /* not a browser */ }
  return s;
}

export async function listBookmarks({ sourceApp = null } = {}) {
  const db = await openDb();
  let list;
  if (db) {
    list = await new Promise((resolve) => {
      try { const r = db.transaction(STORE, "readonly").objectStore(STORE).getAll(); r.onsuccess = () => resolve(r.result ?? []); r.onerror = () => resolve([]); } catch { resolve([]); }
    });
  } else list = lsRead();
  list = list.filter(Boolean).sort((a, b) => String(b.importedAt ?? "").localeCompare(String(a.importedAt ?? "")));
  return sourceApp ? list.filter((b) => b.sourceApp === sourceApp) : list;
}

/** Insert or replace by id. Returns { added, updated, total }. */
export async function upsertBookmarks(items) {
  const incoming = (items ?? []).filter((b) => b && b.id);
  const before = new Set((await listBookmarks()).map((b) => b.id));
  const added = incoming.filter((b) => !before.has(b.id)).length;
  const db = await openDb();
  if (db) await tx(db, "readwrite", (s) => { for (const b of incoming) s.put(b); });
  else { const map = new Map(lsRead().map((b) => [b.id, b])); for (const b of incoming) map.set(b.id, b); lsWrite([...map.values()]); }
  await hydrateFromBookmarks({ items: incoming, quiet: true });
  const list = await listBookmarks();
  const s = await mirrorSummary(list);
  return { added, updated: incoming.length - added, total: s.total };
}

export async function clearSource(sourceApp) {
  const list = await listBookmarks();
  const drop = list.filter((b) => b.sourceApp === sourceApp);
  const db = await openDb();
  if (db) await tx(db, "readwrite", (s) => { for (const b of drop) s.delete(b.id); });
  else lsWrite(lsRead().filter((b) => b.sourceApp !== sourceApp));
  // Drop that platform's makers and every edge touching them, then re-derive what the remaining bookmarks prove.
  const platform = sourceApp === "browser" ? "web" : sourceApp;
  const gone = new Set((await listEntities()).filter((e) => e.platform === platform).map((e) => e.id));
  await removeFromGraph({ entityIds: gone, artifactIds: new Set(drop.map((b) => String(b.id))) });
  await hydrateFromBookmarks({ quiet: true });
  const rest = await listBookmarks();
  const s = await mirrorSummary(rest);
  return { removed: drop.length, total: s.total };
}

export async function clearAll() {
  const db = await openDb();
  if (db) for (const name of [STORE, ...GRAPH_STORES]) await tx(db, "readwrite", (s) => s.clear(), name);
  lsWrite([]);
  for (const k of Object.values(LS_GRAPH)) lsSet(k, "[]");
  await mirrorSummary([]);
  return { total: 0 };
}

// ---- entity.v1 graph -------------------------------------------------------------------------------------------------
async function getAll(name) {
  const db = await openDb();
  if (!db) return lsList(LS_GRAPH[name]);
  return new Promise((resolve) => {
    try { const r = db.transaction(name, "readonly").objectStore(name).getAll(); r.onsuccess = () => resolve(r.result ?? []); r.onerror = () => resolve([]); } catch { resolve([]); }
  });
}
async function putAll(name, rows, keyOf) {
  const keyed = rows.filter(Boolean).map((r) => (name === "entities" ? r : { ...r, key: keyOf(r) }));
  if (!keyed.length) return 0;
  const db = await openDb();
  if (db) await tx(db, "readwrite", (s) => { for (const r of keyed) s.put(r); }, name);
  else {
    const k = name === "entities" ? (r) => r.id : (r) => r.key;
    const map = new Map(lsList(LS_GRAPH[name]).map((r) => [k(r), r]));
    for (const r of keyed) map.set(k(r), name === "entities" && map.has(r.id) ? mergeEntity(map.get(r.id), r) : r);
    lsSet(LS_GRAPH[name], JSON.stringify([...map.values()]));
  }
  return keyed.length;
}
// A proven link (unlinked:false) is never downgraded by a later import of the same maker.
const mergeEntity = (prev, next) => ({ ...prev, ...next, unlinked: prev.unlinked === false || next.unlinked === false ? false : next.unlinked ?? prev.unlinked });

async function removeFromGraph({ entityIds = new Set(), artifactIds = new Set() }) {
  const edges = (await getAll("edges")).filter((e) => entityIds.has(e.src) || entityIds.has(e.dst) || artifactIds.has(e.src));
  const ids = (await getAll("identities")).filter((i) => entityIds.has(i.entity_id));
  const db = await openDb();
  if (db) {
    await tx(db, "readwrite", (s) => { for (const id of entityIds) s.delete(id); }, "entities");
    await tx(db, "readwrite", (s) => { for (const e of edges) s.delete(e.key); }, "edges");
    await tx(db, "readwrite", (s) => { for (const i of ids) s.delete(i.key); }, "identities");
  } else {
    const dropE = new Set(edges.map((e) => e.key)), dropI = new Set(ids.map((i) => i.key));
    lsSet(LS_GRAPH.entities, JSON.stringify(lsList(LS_GRAPH.entities).filter((e) => !entityIds.has(e.id))));
    lsSet(LS_GRAPH.edges, JSON.stringify(lsList(LS_GRAPH.edges).filter((e) => !dropE.has(e.key))));
    lsSet(LS_GRAPH.identities, JSON.stringify(lsList(LS_GRAPH.identities).filter((i) => !dropI.has(i.key))));
  }
}

function graphChanged(detail) {
  try { globalThis.dispatchEvent?.(new CustomEvent("taste:graph-changed", { detail })); } catch { /* not a browser */ }
}

export async function upsertEntities(entities, { quiet = false } = {}) {
  const incoming = (entities ?? []).filter((e) => e && e.id);
  if (!incoming.length) return { upserted: 0 };
  const db = await openDb();
  let rows = incoming;
  if (db) {
    const prev = new Map((await getAll("entities")).map((e) => [e.id, e]));
    rows = incoming.map((e) => (prev.has(e.id) ? mergeEntity(prev.get(e.id), e) : e));
  }
  const n = await putAll("entities", rows);
  if (!quiet) { graphChanged({ entities: n }); await mirrorSummary(await listBookmarks()); }
  return { upserted: n };
}

export async function upsertEdges(edges, { quiet = false } = {}) {
  const n = await putAll("edges", (edges ?? []).filter((e) => e && e.src && e.dst && e.kind && e.evidence_url), edgeKey);
  if (!quiet) { graphChanged({ edges: n }); await mirrorSummary(await listBookmarks()); }
  return { upserted: n };
}

export async function upsertIdentities(identities) {
  return { upserted: await putAll("identities", (identities ?? []).filter((i) => i && i.entity_id && i.proof_url), identityKey) };
}

/** Store a whole {entities, edges, identities?} batch (one import) and announce it once. */
export async function upsertGraph(g = {}) {
  const e = await upsertEntities(g.entities, { quiet: true });
  const d = await upsertEdges(g.edges, { quiet: true });
  if (g.identities?.length) await upsertIdentities(g.identities);
  graphChanged({ entities: e.upserted, edges: d.upserted });
  const s = await mirrorSummary(await listBookmarks());
  return { entities: e.upserted, edges: d.upserted, total: s.total };
}

const stripKey = ({ key, ...r }) => r;
export async function listEntities({ platform = null } = {}) {
  const all = await getAll("entities");
  return platform ? all.filter((e) => e.platform === platform) : all;
}
export async function listEdges({ kind = null } = {}) {
  const all = (await getAll("edges")).map(stripKey);
  return kind ? all.filter((e) => e.kind === kind) : all;
}
export async function listIdentities() { return (await getAll("identities")).map(stripKey); }

/**
 * Derive made_by / maintains edges and maker entities from saved bookmarks (all of them, or `items`) and store them.
 * Idempotent: running it twice changes nothing. Returns the derivation's counts.
 */
export async function hydrateFromBookmarks({ items = null, quiet = false } = {}) {
  const list = items ?? (await listBookmarks());
  const g = graphFromBookmarks(list);
  await upsertEntities(g.entities, { quiet: true });
  await upsertEdges(g.edges, { quiet: true });
  if (!quiet) graphChanged({ hydrated: g.artifacts.length });
  return { artifacts: g.artifacts.length, entities: g.entities.length, edges: g.edges.length, unplaced: g.unplaced.length };
}

/** Everything the Makers lens needs in one call. */
export async function loadGraph() {
  let [bookmarks, entities, edges] = await Promise.all([listBookmarks(), listEntities(), listEdges()]);
  // A v1 library kept in the localStorage fallback has no graph yet: derive it once, lazily.
  if (bookmarks.length && !entities.length) {
    await hydrateFromBookmarks({ items: bookmarks, quiet: true });
    [entities, edges] = await Promise.all([listEntities(), listEdges()]);
  }
  return { bookmarks, entities, edges };
}

/** Fast, synchronous count for first paint (from the localStorage mirror). */
export function cachedSummary() {
  try { return JSON.parse(lsGet(LS_SUMMARY) ?? "null") ?? { total: 0, bySource: {} }; } catch { return { total: 0, bySource: {} }; }
}

export async function getSummary() {
  const s = summarize(await listBookmarks(), await followCount().catch(() => 0));
  lsSet(LS_SUMMARY, JSON.stringify(s));
  return s;
}

export async function exportJson() {
  const items = await listBookmarks();
  const [entities, edges] = await Promise.all([listEntities(), listEdges()]);
  // Defence in depth: private relationship fields can never reach an export, even if something wrote them to the store.
  const out = stripPrivateFields({ app: "taste-atlas", version: 2, schema: "entity.v1", exportedAt: new Date().toISOString(), count: items.length, items, entities, edges });
  return JSON.stringify(out, null, 2);
}
