// Unit tests for the pre-loaded public Trending UI/UX demo feed.
import test from "node:test";
import assert from "node:assert/strict";

const {
  TRENDING_UI_UX_RAW,
  DEMO_CLEARED_KEY,
  trendingUiUxDemo,
  isDemoDismissed,
  setDemoDismissed,
  seedTrendingDemoIfEmpty,
} = await import("../src/demo-feed.js");
const { TECHNIQUES, OPERATIONS } = await import("../src/taxonomy.js");
const { buildTasteCatalog } = await import("../src/taste-data.js");
const { assertSafePublicImport, graphFromBookmarks } = await import("../src/entities.js");
const { validateHandoff, followedMakers } = await import("../src/handoff.js");

function memStorage() {
  const m = new Map();
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: (k) => m.delete(k),
  };
}

function memStore(initial = { bookmarks: [], entities: [], edges: [] }) {
  const bms = new Map(initial.bookmarks.map((b) => [b.id, b]));
  const ents = new Map(initial.entities.map((e) => [e.id, e]));
  const edges = [...initial.edges];
  return {
    bms, ents, edges,
    async getSummary() { return { saved: bms.size, follows: edges.filter((e) => e.kind === "follows").length }; },
    async upsertBookmarks(list) { for (const b of list) bms.set(b.id, b); return { added: list.length, total: bms.size }; },
    async upsertGraph(g) { for (const e of g.entities ?? []) ents.set(e.id, e); edges.push(...(g.edges ?? [])); },
  };
}

test("trendingUiUxDemo covers all 6 visual operations with 20 verified HTTPS references", () => {
  assert.equal(TRENDING_UI_UX_RAW.length, 20);
  const demo = trendingUiUxDemo({ importedAt: "2026-12-14T00:00:00.000Z" });
  assert.equal(demo.bookmarks.length, 20);
  assert.equal(new Set(demo.bookmarks.map((b) => b.id)).size, 20);

  const techIds = new Set(TECHNIQUES.map((t) => t.id));
  const ops = new Set();
  for (const b of demo.bookmarks) {
    assert.ok(techIds.has(b.technique), `valid technique for ${b.id}`);
    assert.ok(b.url && b.url.startsWith("https://"), `https url for ${b.id}`);
    assert.ok(b.thumb && b.thumb.startsWith("https://"), `https thumb for ${b.id}`);
    assert.equal(b.demo, true);
    assert.ok(b.tags.includes("trending-ui-ux"));
    ops.add(b.op);
  }
  assert.equal(ops.size, OPERATIONS.length, "spans all 6 operations");
});

test("trendingUiUxDemo passes zero-leak membrane, attributes every item, and produces valid handoff follows", () => {
  const demo = trendingUiUxDemo({ importedAt: "2026-12-14T00:00:00.000Z" });
  assert.doesNotThrow(() => assertSafePublicImport(demo));

  const derived = graphFromBookmarks(demo.bookmarks);
  assert.equal(derived.unplaced.length, 0, "every trending item has a verifiable maker");

  const follows = followedMakers(demo.graph);
  assert.ok(follows.length >= 5, "includes public followed UI/UX makers");
  const handoff = { schema: "taste-atlas.handoff.v1", exportedAt: "2026-12-14T00:00:00.000Z", entities: follows.map((e) => ({ id: e.id, kind: e.kind, platform: e.platform, handle: e.handle, label: e.label, url: e.url, followed: true })) };
  assert.equal(validateHandoff(handoff).ok, true);

  const cat = buildTasteCatalog({ bookmarks: { items: demo.bookmarks } });
  const placed = cat.items.filter((i) => i.kind === "bookmark");
  assert.equal(placed.length, 20);
  assert.ok(placed.every((i) => i.thumb && i.thumb.startsWith("https://")));
});

test("seedTrendingDemoIfEmpty seeds once, preserves user saves, honors dismissal, and supports forced reload", async () => {
  const storage = memStorage();
  const store = memStore();

  // First visit on empty store seeds
  const r1 = await seedTrendingDemoIfEmpty(store, { storage, importedAt: "2026-12-14T00:00:00.000Z" });
  assert.equal(r1.seeded, true);
  assert.equal(r1.bookmarks, 20);
  assert.equal(store.bms.size, 20);
  assert.equal(isDemoDismissed(storage), false);

  // Second visit on non-empty store does not overwrite
  const r2 = await seedTrendingDemoIfEmpty(store, { storage });
  assert.equal(r2.seeded, false);
  assert.equal(r2.reason, "non-empty");

  // User clears and dismisses -> stays empty on reload
  store.bms.clear();
  store.edges.length = 0;
  setDemoDismissed(true, storage);
  assert.equal(storage.getItem(DEMO_CLEARED_KEY), "1");
  const r3 = await seedTrendingDemoIfEmpty(store, { storage });
  assert.equal(r3.seeded, false);
  assert.equal(r3.reason, "dismissed");
  assert.equal(store.bms.size, 0);

  // Explicit reload forces restore and clears dismissal flag
  const r4 = await seedTrendingDemoIfEmpty(store, { force: true, storage });
  assert.equal(r4.seeded, true);
  assert.equal(store.bms.size, 20);
  assert.equal(isDemoDismissed(storage), false);

  // Existing user save is never clobbered on a fresh browser
  const userStore = memStore({ bookmarks: [{ id: "user-1", sourceApp: "web", url: "https://example.com" }], entities: [], edges: [] });
  const r5 = await seedTrendingDemoIfEmpty(userStore, { storage: memStorage() });
  assert.equal(r5.seeded, false);
  assert.equal(userStore.bms.size, 1);
});
