// Browser-side persistence. IndexedDB `taste-atlas-bookmarks-v1` (schema version 2) is the source of truth; if
// IndexedDB is unavailable (private mode, old WebView) localStorage copies are used instead. A tiny count summary is
// mirrored to localStorage so the nav pill can render before IndexedDB has opened.
//
// Version 2 adds the entity.v1 graph next to the bookmarks: `entities`, `identities` and `edges`. Bookmarks still hold
// what you saved; the graph holds who made it (proven `made_by`) and who you follow (subscriptions, pasted handles).
// Existing v1 libraries are hydrated into the graph on first open, so nobody has to re-import.
//
// Version 3 adds `projects` (things you make, kind:"project") and scopes everything to the active library (see
// library-meta.js). The default library "local-default" keeps the original database and localStorage names, so nothing
// moves for existing users; any other library gets its own database and keys. Libraries never share rows.
import { graphFromBookmarks, edgeKey, isChannelId, channelIdFromUrl, parseProfileRef, stripPrivateFields, makeEdge, followEdge, ME } from "./entities.js";
import { activeLibraryId, DEFAULT_LIBRARY } from "./library-meta.js";
import { legacyCollections, tidyCollections } from "./library-model.js";

const DB_BASE = "taste-atlas-bookmarks-v1";
const DB_VERSION = 3;
const STORE = "bookmarks";
const GRAPH_STORES = ["entities", "identities", "edges"];
const PROJECTS = "projects";
const LS_DATA = "taste-atlas:bookmarks:v1";
const LS_SUMMARY = "taste-atlas:summary:v1";
const LS_GRAPH = { entities: "taste-atlas:entities:v2", identities: "taste-atlas:identities:v2", edges: "taste-atlas:edges:v2", projects: "taste-atlas:projects:v1" };
const lib = () => activeLibraryId();
const dbName = (id = lib()) => (id === DEFAULT_LIBRARY ? DB_BASE : `${DB_BASE}:${id}`);
const scoped = (key, id = lib()) => (id === DEFAULT_LIBRARY ? key : `${key}:lib:${id}`);
const kData = (id) => scoped(LS_DATA, id);
const kSummary = (id) => scoped(LS_SUMMARY, id);
const kGraph = (name, id) => scoped(LS_GRAPH[name], id);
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

const lsMigrated = new Set();
function migrateLocal() {
  if (lsMigrated.has(lib())) return;
  lsMigrated.add(lib());
  const m = migrateGraphCase({ bookmarks: lsRead(), entities: lsList(kGraph("entities")), identities: lsList(kGraph("identities")), edges: lsList(kGraph("edges")) });
  if (!m.renamed.length && !m.changed.bookmarks) return;
  // Write the graph first and the bookmarks last; each write is a whole-array replace of a value computed in one pass.
  lsSet(kGraph("entities"), JSON.stringify(m.entities));
  lsSet(kGraph("identities"), JSON.stringify(rekey(m.identities, identityKey)));
  lsSet(kGraph("edges"), JSON.stringify(rekey(m.edges, edgeKey)));
  lsWrite(m.bookmarks);
}

const dbPromises = new Map(); // one connection per library database
function openDb() {
  if (!hasIDB()) { migrateLocal(); return Promise.resolve(null); }
  const name = dbName();
  if (dbPromises.has(name)) return dbPromises.get(name);
  const opened = new Promise((resolve) => {
    let req;
    try { req = indexedDB.open(name, DB_VERSION); } catch { migrateLocal(); resolve(null); return; }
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
      if (!db.objectStoreNames.contains(PROJECTS)) db.createObjectStore(PROJECTS, { keyPath: "id" });
    };
    req.onsuccess = async () => {
      const db = req.result;
      // Close politely if another tab upgrades later, instead of blocking it.
      try { db.onversionchange = () => { db.close(); dbPromises.delete(name); }; } catch { /* ignore */ }
      // Repair legacy lowercased YouTube ids before anyone reads the graph.
      await migrateIdb(db).catch(() => null);
      resolve(db);
      // A v1 library opened for the first time as v2: derive the graph once, in the background.
      if (upgradedFrom != null && upgradedFrom > 0 && upgradedFrom < DB_VERSION) hydrateFromBookmarks().catch(() => {});
    };
    req.onerror = () => { migrateLocal(); resolve(null); };
    req.onblocked = () => { migrateLocal(); resolve(null); };
  });
  dbPromises.set(name, opened);
  return opened;
}

/** Close this library's connection (used before deleting its database). */
async function closeDb(id = lib()) {
  const p = dbPromises.get(dbName(id));
  dbPromises.delete(dbName(id));
  try { (await p)?.close(); } catch { /* ignore */ }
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

function lsRead() { try { const v = JSON.parse(lsGet(kData()) ?? "[]"); return Array.isArray(v) ? v : []; } catch { return []; } }
function lsWrite(list) { lsSet(kData(), JSON.stringify(list)); }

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
  lsSet(kSummary(), JSON.stringify(s));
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
  const prevById = new Map((await listBookmarks()).map((b) => [b.id, b]));
  const before = new Set(prevById.keys());
  const added = incoming.filter((b) => !before.has(b.id)).length;
  // Re-importing a file must not wipe the collections you filed an item under.
  for (let i = 0; i < incoming.length; i++) {
    const old = prevById.get(incoming[i].id);
    if (old?.collections && !incoming[i].collections) incoming[i] = { ...incoming[i], collections: old.collections };
  }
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

/** Empty the ACTIVE library: saved items, makers, identities, edges and projects. Other libraries are untouched. */
export async function clearAll() {
  const db = await openDb();
  if (db) for (const name of [STORE, ...GRAPH_STORES, PROJECTS]) await tx(db, "readwrite", (s) => s.clear(), name);
  lsWrite([]);
  for (const name of Object.keys(LS_GRAPH)) lsSet(kGraph(name), "[]");
  await mirrorSummary([]);
  return { total: 0 };
}

/** Wipe one library's data entirely (default: the active one) and drop its database. Returns what was removed. */
export async function deleteLibraryData(id = lib()) {
  const before = id === lib() ? { items: (await listBookmarks()).length, projects: (await listProjects()).length, entities: (await listEntities()).length, edges: (await listEdges()).length } : null;
  if (id === lib()) await clearAll();
  await closeDb(id);
  if (hasIDB() && id !== DEFAULT_LIBRARY) { try { await new Promise((r) => { const q = indexedDB.deleteDatabase(dbName(id)); q.onsuccess = q.onerror = q.onblocked = () => r(); }); } catch { /* ignore */ } }
  for (const key of [LS_DATA, LS_SUMMARY, ...Object.values(LS_GRAPH)]) { try { if (id === DEFAULT_LIBRARY) lsSet(key, key === LS_SUMMARY ? "null" : "[]"); else globalThis.localStorage?.removeItem(scoped(key, id)); } catch { /* ignore */ } }
  return { cleared: true, before };
}

// ---- entity.v1 graph -------------------------------------------------------------------------------------------------
async function getAll(name) {
  const db = await openDb();
  if (!db) return lsList(kGraph(name));
  return new Promise((resolve) => {
    try { const r = db.transaction(name, "readonly").objectStore(name).getAll(); r.onsuccess = () => resolve(r.result ?? []); r.onerror = () => resolve([]); } catch { resolve([]); }
  });
}
async function putAll(name, rows, keyOf) {
  const keyed = rows.filter(Boolean).map((r) => (name === "entities" || name === PROJECTS ? r : { ...r, key: keyOf(r) }));
  if (!keyed.length) return 0;
  const db = await openDb();
  if (db) await tx(db, "readwrite", (s) => { for (const r of keyed) s.put(r); }, name);
  else {
    const k = name === "entities" || name === PROJECTS ? (r) => r.id : (r) => r.key;
    const map = new Map(lsList(kGraph(name)).map((r) => [k(r), r]));
    for (const r of keyed) map.set(k(r), name === "entities" && map.has(r.id) ? mergeEntity(map.get(r.id), r) : r);
    lsSet(kGraph(name), JSON.stringify([...map.values()]));
  }
  return keyed.length;
}
// A proven link (unlinked:false) is never downgraded by a later import of the same maker.
const mergeEntity = (prev, next) => ({ ...prev, ...next, unlinked: prev.unlinked === false || next.unlinked === false ? false : next.unlinked ?? prev.unlinked });

async function removeFromGraph({ entityIds = new Set(), artifactIds = new Set() }) {
  // A project's inspired_by edge points at the artifact or maker that inspired it: when either goes, the edge goes too.
  const edges = (await getAll("edges")).filter((e) => entityIds.has(e.src) || entityIds.has(e.dst) || artifactIds.has(e.src) || (e.kind === "inspired_by" && artifactIds.has(e.dst)));
  const ids = (await getAll("identities")).filter((i) => entityIds.has(i.entity_id));
  const db = await openDb();
  if (db) {
    await tx(db, "readwrite", (s) => { for (const id of entityIds) s.delete(id); }, "entities");
    await tx(db, "readwrite", (s) => { for (const e of edges) s.delete(e.key); }, "edges");
    await tx(db, "readwrite", (s) => { for (const i of ids) s.delete(i.key); }, "identities");
  } else {
    const dropE = new Set(edges.map((e) => e.key)), dropI = new Set(ids.map((i) => i.key));
    lsSet(kGraph("entities"), JSON.stringify(lsList(kGraph("entities")).filter((e) => !entityIds.has(e.id))));
    lsSet(kGraph("edges"), JSON.stringify(lsList(kGraph("edges")).filter((e) => !dropE.has(e.key))));
    lsSet(kGraph("identities"), JSON.stringify(lsList(kGraph("identities")).filter((i) => !dropI.has(i.key))));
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
  try { return JSON.parse(lsGet(kSummary()) ?? "null") ?? { total: 0, bySource: {} }; } catch { return { total: 0, bySource: {} }; }
}

export async function getSummary() {
  const s = summarize(await listBookmarks(), await followCount().catch(() => 0));
  lsSet(kSummary(), JSON.stringify(s));
  return s;
}


// ---- collections ------------------------------------------------------------------------------------------------------
/**
 * One-time (idempotent) read migration: older libraries kept a folder name in `tags`, or a board in `group`. Derive
 * `collections` from them once and keep the originals untouched, so nothing is lost and a second run changes nothing.
 */
export async function migrateLegacyCollections() {
  const need = (await listBookmarks()).filter((b) => !Array.isArray(b.collections));
  if (!need.length) return { migrated: 0 };
  const rows = need.map((b) => ({ ...b, collections: legacyCollections(b) }));
  const db = await openDb();
  if (db) await tx(db, "readwrite", (st) => { for (const b of rows) st.put(b); });
  else { const map = new Map(lsRead().map((b) => [b.id, b])); for (const b of rows) map.set(b.id, b); lsWrite([...map.values()]); }
  graphChanged({ collections: rows.length });
  return { migrated: rows.length, withCollection: rows.filter((b) => b.collections.length).length };
}

/** Replace an item's collection tags (a saved item or a project). */
export async function setCollections(id, collections) {
  const next = tidyCollections(collections);
  const project = (await getAll(PROJECTS)).find((p) => p.id === id);
  if (project) { await putAll(PROJECTS, [{ ...project, collections: next, updatedAt: nowIso() }]); graphChanged({ projects: 1 }); return next; }
  const b = (await listBookmarks()).find((x) => String(x.id) === String(id));
  if (!b) return null;
  const row = { ...b, collections: next };
  const db = await openDb();
  if (db) await tx(db, "readwrite", (st) => { st.put(row); });
  else { const map = new Map(lsRead().map((x) => [x.id, x])); map.set(row.id, row); lsWrite([...map.values()]); }
  graphChanged({ collections: 1 });
  return next;
}

// ---- projects: things you make, and what inspired them ----------------------------------------------------------------
const nowIso = () => new Date().toISOString();
export const newProjectId = () => `project:${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
const httpUrl = (v) => { try { const u = new URL(String(v ?? "").trim()); return u.protocol === "http:" || u.protocol === "https:" ? u.href : ""; } catch { return ""; } };
const oneLine = (v, max) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max);

async function dropEdges(pred) {
  const doomed = (await getAll("edges")).filter(pred);
  if (!doomed.length) return 0;
  const db = await openDb();
  if (db) await tx(db, "readwrite", (st) => { for (const e of doomed) st.delete(e.key); }, "edges");
  else { const drop = new Set(doomed.map((e) => e.key)); lsSet(kGraph("edges"), JSON.stringify(lsList(kGraph("edges")).filter((e) => !drop.has(e.key)))); }
  return doomed.length;
}

/** A project with its inspirations read back from the edges (the edge is the truth, so nothing can dangle). */
function withInspirations(p, edges) {
  const mine = edges.filter((e) => e.kind === "inspired_by" && e.src === p.id);
  return { ...p, inspiredBy: mine.map((e) => e.dst), inspirations: mine.map((e) => ({ id: e.dst, evidence_url: e.evidence_url, provenance: e.provenance ?? "user_asserted" })) };
}

export async function listProjects() {
  const [rows, edges] = await Promise.all([getAll(PROJECTS), listEdges({ kind: "inspired_by" })]);
  return rows.filter((p) => p && p.kind === "project" && (p.libraryId ?? lib()) === lib())
    .map((p) => withInspirations(p, edges))
    .sort((a, b) => String(b.updatedAt ?? "").localeCompare(String(a.updatedAt ?? "")));
}
export async function getProject(id) { return (await listProjects()).find((p) => p.id === id) ?? null; }

/**
 * Create or update a project. Inspirations are managed separately (addInspiration / removeInspiration) so every
 * inspired_by edge carries real evidence.
 */
export async function saveProject(input = {}) {
  const title = oneLine(input.title, 140);
  if (!title) throw new Error("a project needs a title");
  const prev = input.id ? (await getAll(PROJECTS)).find((p) => p.id === input.id) : null;
  const now = nowIso();
  const rec = {
    id: prev?.id ?? input.id ?? newProjectId(), kind: "project", libraryId: lib(), title,
    notes: String(input.notes ?? prev?.notes ?? "").slice(0, 4000),
    repoUrl: input.repoUrl !== undefined ? httpUrl(input.repoUrl) : prev?.repoUrl ?? "",
    liveUrl: input.liveUrl !== undefined ? httpUrl(input.liveUrl) : prev?.liveUrl ?? "",
    collections: tidyCollections(input.collections ?? prev?.collections ?? []),
    draftRefs: prev?.draftRefs ?? [],
    createdAt: prev?.createdAt ?? now, updatedAt: now,
  };
  await putAll(PROJECTS, [rec]);
  graphChanged({ projects: 1 });
  return getProject(rec.id);
}

/** Look a saved item or maker up by id and say what URL (if any) proves it. */
async function resolveRef(refId) {
  const id = String(refId ?? "");
  const b = (await listBookmarks()).find((x) => String(x.id) === id);
  if (b) return { id, kind: "artifact", title: b.title ?? b.url ?? id, url: httpUrl(b.url) };
  const e = (await listEntities()).find((x) => x.id === id);
  if (e) return { id, kind: "entity", title: e.label ?? e.handle ?? id, url: httpUrl(e.url) };
  return null;
}

/**
 * "This project was inspired by <saved item or maker>". With a canonical URL we write an inspired_by edge whose
 * evidence_url is that URL and provenance is user_asserted. Without one we keep a local draft reference on the project
 * instead: an edge never gets a made-up or empty evidence_url.
 */
export async function addInspiration(projectId, refId, { note = "" } = {}) {
  const p = (await getAll(PROJECTS)).find((x) => x.id === projectId);
  if (!p) return { status: "no-project" };
  const ref = await resolveRef(refId);
  if (!ref) return { status: "missing" };
  if (ref.url) {
    const edge = makeEdge({ src: p.id, dst: ref.id, kind: "inspired_by", evidence_url: ref.url, ts: nowIso(), provenance: "user_asserted" });
    await upsertEdges([edge], { quiet: true });
    await putAll(PROJECTS, [{ ...p, draftRefs: (p.draftRefs ?? []).filter((d) => d.ref_id !== ref.id), updatedAt: nowIso() }]);
    graphChanged({ projects: 1, edges: 1 });
    return { status: "edge", edge };
  }
  const draft = { ref_id: ref.id, ref_kind: ref.kind, title: oneLine(ref.title, 140), note: oneLine(note, 280), createdAt: nowIso() };
  const draftRefs = [...(p.draftRefs ?? []).filter((d) => d.ref_id !== ref.id), draft];
  await putAll(PROJECTS, [{ ...p, draftRefs, updatedAt: nowIso() }]);
  graphChanged({ projects: 1 });
  return { status: "draft", draft };
}

export async function removeInspiration(projectId, refId) {
  const p = (await getAll(PROJECTS)).find((x) => x.id === projectId);
  if (!p) return { removed: 0 };
  const gone = await dropEdges((e) => e.kind === "inspired_by" && e.src === projectId && e.dst === String(refId));
  const draftRefs = (p.draftRefs ?? []).filter((d) => d.ref_id !== String(refId));
  const drafts = (p.draftRefs ?? []).length - draftRefs.length;
  if (drafts) await putAll(PROJECTS, [{ ...p, draftRefs, updatedAt: nowIso() }]);
  graphChanged({ projects: 1, edges: gone });
  return { removed: gone + drafts };
}

/** Delete a project and every edge it owns (no dangling inspired_by). */
export async function deleteProject(projectId) {
  const edges = await dropEdges((e) => e.src === projectId || e.dst === projectId);
  const db = await openDb();
  if (db) await tx(db, "readwrite", (st) => { st.delete(projectId); }, PROJECTS);
  else lsSet(kGraph("projects"), JSON.stringify(lsList(kGraph("projects")).filter((p) => p.id !== projectId)));
  graphChanged({ projects: 1, edges });
  return { deleted: true, edges };
}

/** Projects whose inspired_by edge points at this saved item or maker. */
export async function projectsInspiredBy(refId) {
  const id = String(refId);
  return (await listProjects()).filter((p) => p.inspiredBy.includes(id) || p.draftRefs?.some((d) => d.ref_id === id));
}

/** Is the maker followed? (A `follows` edge from you with a proof URL.) */
export async function isFollowing(entityId) {
  const id = String(entityId);
  return (await listEdges({ kind: "follows" })).some((e) => e.src === ME && e.dst === id);
}

/**
 * Follow / unfollow a maker. Following needs a public proof URL (the entity's own profile), so an entity without
 * one returns {status:"no-proof"} instead of writing an unevidenced edge.
 */
export async function setFollow(entityId, on = true) {
  const id = String(entityId);
  if (!on) {
    const n = await dropEdges((e) => e.kind === "follows" && e.src === ME && e.dst === id);
    if (n) graphChanged({ edges: n });
    return { status: "unfollowed", removed: n };
  }
  const entity = (await listEntities()).find((e) => e.id === id);
  if (!entity) return { status: "missing" };
  if (!entity.url) return { status: "no-proof" };
  await upsertEdges([followEdge(entity)]);
  return { status: "following" };
}

export async function exportJson() {
  const items = await listBookmarks();
  const [entities, edges, projects] = await Promise.all([listEntities(), listEdges(), listProjects()]);
  // Defence in depth: private relationship fields can never reach an export, even if something wrote them to the store.
  const out = stripPrivateFields({ app: "taste-atlas", version: 2, schema: "entity.v1", exportedAt: new Date().toISOString(), count: items.length, items, entities, edges, projects });
  return JSON.stringify(out, null, 2);
}
