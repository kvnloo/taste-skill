// Browser-side bookmark persistence. IndexedDB `taste-atlas-bookmarks-v1` is the source of truth; if IndexedDB is
// unavailable (private mode, old WebView) a localStorage copy is used instead. A tiny count summary is mirrored to
// localStorage so the nav pill can render before IndexedDB has opened.
const DB_NAME = "taste-atlas-bookmarks-v1";
const STORE = "bookmarks";
const LS_DATA = "taste-atlas:bookmarks:v1";
const LS_SUMMARY = "taste-atlas:summary:v1";

const hasIDB = () => { try { return typeof indexedDB !== "undefined" && indexedDB !== null; } catch { return false; } };
const lsGet = (k) => { try { return globalThis.localStorage?.getItem(k) ?? null; } catch { return null; } };
const lsSet = (k, v) => { try { globalThis.localStorage?.setItem(k, v); return true; } catch { return false; } };

let dbPromise = null;
function openDb() {
  if (!hasIDB()) return Promise.resolve(null);
  dbPromise ??= new Promise((resolve) => {
    let req;
    try { req = indexedDB.open(DB_NAME, 1); } catch { resolve(null); return; }
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) {
        const s = db.createObjectStore(STORE, { keyPath: "id" });
        s.createIndex("sourceApp", "sourceApp");
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => resolve(null);
    req.onblocked = () => resolve(null);
  });
  return dbPromise;
}

const tx = (db, mode, fn) => new Promise((resolve, reject) => {
  const t = db.transaction(STORE, mode);
  const store = t.objectStore(STORE);
  let out;
  try { out = fn(store); } catch (e) { reject(e); return; }
  t.oncomplete = () => resolve(out?.result ?? out);
  t.onerror = () => reject(t.error);
  t.onabort = () => reject(t.error);
});

function lsRead() { try { const v = JSON.parse(lsGet(LS_DATA) ?? "[]"); return Array.isArray(v) ? v : []; } catch { return []; } }
function lsWrite(list) { lsSet(LS_DATA, JSON.stringify(list)); }

export function summarize(list) {
  const bySource = {};
  for (const b of list) bySource[b.sourceApp ?? "web"] = (bySource[b.sourceApp ?? "web"] ?? 0) + 1;
  return { total: list.length, bySource, updatedAt: new Date().toISOString() };
}
function mirrorSummary(list) {
  const s = summarize(list);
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
  const list = await listBookmarks();
  mirrorSummary(list);
  return { added, updated: incoming.length - added, total: list.length };
}

export async function clearSource(sourceApp) {
  const list = await listBookmarks();
  const drop = list.filter((b) => b.sourceApp === sourceApp);
  const db = await openDb();
  if (db) await tx(db, "readwrite", (s) => { for (const b of drop) s.delete(b.id); });
  else lsWrite(lsRead().filter((b) => b.sourceApp !== sourceApp));
  const rest = await listBookmarks();
  mirrorSummary(rest);
  return { removed: drop.length, total: rest.length };
}

export async function clearAll() {
  const db = await openDb();
  if (db) await tx(db, "readwrite", (s) => s.clear());
  lsWrite([]);
  mirrorSummary([]);
  return { total: 0 };
}

/** Fast, synchronous count for first paint (from the localStorage mirror). */
export function cachedSummary() {
  try { return JSON.parse(lsGet(LS_SUMMARY) ?? "null") ?? { total: 0, bySource: {} }; } catch { return { total: 0, bySource: {} }; }
}

export async function getSummary() {
  const s = summarize(await listBookmarks());
  lsSet(LS_SUMMARY, JSON.stringify(s));
  return s;
}

export async function exportJson() {
  const items = await listBookmarks();
  return JSON.stringify({ app: "taste-atlas", version: 1, exportedAt: new Date().toISOString(), count: items.length, items }, null, 2);
}
