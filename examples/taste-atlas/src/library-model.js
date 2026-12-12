// Pure data helpers for the Library view and the Focus Drawer. No DOM, no storage: everything here takes plain arrays and
// returns plain arrays, so it is unit-testable in node.
//
// A Library row is either a saved item ("saved") or a project you made ("project"). Both carry the same display fields,
// so one list, one search box and one set of sort modes serve both.

export const LIBRARY_TABS = ["all", "saved", "projects"];
export const SORT_MODES = ["newest", "oldest", "maker", "technique"];
export const SORT_LABELS = { newest: "Newest", oldest: "Oldest", maker: "By Maker", technique: "By Technique" };
export const NO_MAKER = "Unplaced";
export const NO_TECHNIQUE = "No technique";

const text = (v) => (v == null ? "" : String(v));

/** Collection names: trimmed, one line, 40 chars max, de-duplicated case-insensitively, at most 12. */
export function tidyCollections(list) {
  const out = [];
  const seen = new Set();
  for (const raw of Array.isArray(list) ? list : []) {
    const name = text(raw).replace(/\s+/g, " ").trim().slice(0, 40);
    const key = name.toLowerCase();
    if (!name || seen.has(key)) continue;
    seen.add(key);
    out.push(name);
    if (out.length >= 12) break;
  }
  return out;
}

/**
 * What an older save was filed under. Earlier builds kept a board in `group` (or `board`), or a folder name as the first
 * tag. Read once, never written back over the originals.
 */
export function legacyCollections(b = {}) {
  const first = Array.isArray(b.tags) && b.tags.length ? b.tags[0] : null;
  const picked = b.collection ?? b.group ?? b.board ?? first;
  return tidyCollections(picked == null ? [] : [picked]);
}

export const collectionsOf = (item = {}) => (Array.isArray(item.collections) ? tidyCollections(item.collections) : legacyCollections(item));

/** Maker label for a saved item, read from made_by edges only (never guessed). */
export function makerIndex(entities = [], edges = []) {
  const byId = new Map(entities.map((e) => [e.id, e]));
  const made = new Map();
  for (const e of edges) if (e.kind === "made_by" && !made.has(e.src)) made.set(e.src, byId.get(e.dst) ?? null);
  return made;
}

export function libraryRows({ bookmarks = [], projects = [], entities = [], edges = [] } = {}) {
  const makers = makerIndex(entities, edges);
  const rows = [];
  for (const b of bookmarks) {
    const id = text(b.id);
    const maker = makers.get(id) ?? null;
    rows.push({
      id, kind: "saved", title: text(b.title) || text(b.text).slice(0, 90) || text(b.url) || id,
      ts: text(b.importedAt ?? b.createdAt ?? ""), url: b.url ?? null, source: b.sourceApp ?? b.source ?? "",
      technique: b.technique ?? null, makerId: maker?.id ?? null, maker: maker?.label ?? maker?.handle ?? null,
      collections: collectionsOf(b), thumb: b.thumb ?? null, sample: !!b.sample,
    });
  }
  for (const p of projects) {
    rows.push({
      id: p.id, kind: "project", title: text(p.title), ts: text(p.updatedAt ?? p.createdAt ?? ""), url: p.liveUrl || p.repoUrl || null,
      source: "project", technique: null, makerId: null, maker: null, collections: tidyCollections(p.collections), notes: text(p.notes),
      inspiredBy: p.inspiredBy ?? [],
    });
  }
  return rows;
}

const haystack = (r) => [r.title, r.notes, r.technique, r.maker, r.source, ...(r.collections ?? [])].map(text).join(" ").toLowerCase();

export function filterRows(rows, { tab = "all", collection = "", q = "" } = {}) {
  const words = text(q).toLowerCase().split(/\s+/).filter(Boolean);
  return rows.filter((r) => {
    if (tab === "saved" && r.kind !== "saved") return false;
    if (tab === "projects" && r.kind !== "project") return false;
    if (collection && !(r.collections ?? []).some((c) => c.toLowerCase() === collection.toLowerCase())) return false;
    if (!words.length) return true;
    const h = haystack(r);
    return words.every((w) => h.includes(w));
  });
}

const byTs = (a, b) => b.ts.localeCompare(a.ts) || a.title.localeCompare(b.title) || a.id.localeCompare(b.id);
const keyOf = (r, mode) => (mode === "maker" ? (r.kind === "project" ? "~Projects" : r.maker ?? "~" + NO_MAKER) : r.technique ?? "~" + NO_TECHNIQUE);

export function sortRows(rows, mode = "newest") {
  const list = [...rows];
  if (mode === "oldest") return list.sort((a, b) => -byTs(a, b) || a.id.localeCompare(b.id));
  if (mode === "maker" || mode === "technique") return list.sort((a, b) => keyOf(a, mode).localeCompare(keyOf(b, mode), undefined, { sensitivity: "base" }) || byTs(a, b));
  return list.sort(byTs);
}

/** Section heading for a row in the grouped sorts ("" for the flat chronological ones). */
export function sectionOf(row, mode) {
  if (mode !== "maker" && mode !== "technique") return "";
  return keyOf(row, mode).replace(/^~/, "");
}

/** Collection chips: every name used, with counts, most-used first. */
export function collectionCounts(rows) {
  const n = new Map();
  for (const r of rows) for (const c of r.collections ?? []) n.set(c, (n.get(c) ?? 0) + 1);
  return [...n].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}

/** Saved works related to one item: same maker first, then same technique. Never includes the item itself. */
export function relatedWorks(rows, row, limit = 6) {
  if (!row) return { sameMaker: [], sameTechnique: [] };
  const others = rows.filter((r) => r.kind === "saved" && r.id !== row.id);
  const sameMaker = row.makerId ? others.filter((r) => r.makerId === row.makerId).sort(byTs).slice(0, limit) : [];
  const taken = new Set(sameMaker.map((r) => r.id));
  const sameTechnique = row.technique ? others.filter((r) => r.technique === row.technique && !taken.has(r.id)).sort(byTs).slice(0, limit) : [];
  return { sameMaker, sameTechnique };
}
