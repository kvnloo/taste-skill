// Wave 3 projects: kind:"project" records, evidenced inspired_by edges (evidence_url + provenance), draft refs when no
// canonical URL exists, clean cascades, collections migration, and the pure library model.
import test from "node:test";
import assert from "node:assert/strict";

const mem = new Map();
globalThis.localStorage = {
  getItem: (k) => (mem.has(k) ? mem.get(k) : null),
  setItem: (k, v) => { mem.set(k, String(v)); },
  removeItem: (k) => { mem.delete(k); },
  clear: () => mem.clear(),
};

const S = await import("../src/bookmark-store.js");
const E = await import("../src/entities.js");
const M = await import("../src/library-model.js");
const { multiSourceSample } = await import("../src/sample-bookmarks.js");

async function seed() {
  mem.clear();
  const s = multiSourceSample({ importedAt: "2026-12-01T00:00:00.000Z" });
  await S.upsertBookmarks(s.bookmarks);
  await S.upsertGraph(s.graph);
  return s;
}
const firstSaved = async () => (await S.listBookmarks()).find((b) => b.url && b.id.startsWith("gh-"));

test("saveProject needs a title, keeps only http(s) urls, and lists scoped to the library", async () => {
  await seed();
  await assert.rejects(() => S.saveProject({ title: "   " }));
  const p = await S.saveProject({ title: "Spacing study", notes: "8/32 rhythm", repoUrl: "javascript:alert(1)", liveUrl: "https://example.com/demo" });
  assert.equal(p.kind, "project");
  assert.equal(p.repoUrl, "", "non-http url dropped");
  assert.equal(p.liveUrl, "https://example.com/demo");
  assert.equal(p.libraryId, "local-default");
  assert.deepEqual((await S.listProjects()).map((x) => x.id), [p.id]);
  const u = await S.saveProject({ id: p.id, title: "Spacing study v2" });
  assert.equal(u.notes, "8/32 rhythm", "an update keeps fields it was not given");
  assert.equal(u.createdAt, p.createdAt);
});

test("addInspiration with a canonical url writes an inspired_by edge: evidence_url + user_asserted", async () => {
  await seed();
  const b = await firstSaved();
  const p = await S.saveProject({ title: "Inspired build" });
  const r = await S.addInspiration(p.id, b.id);
  assert.equal(r.status, "edge");
  assert.equal(r.edge.kind, "inspired_by");
  assert.equal(r.edge.src, p.id);
  assert.equal(r.edge.dst, String(b.id));
  assert.equal(r.edge.evidence_url, b.url.replace(/\/$/, "") === b.url ? b.url : new URL(b.url).href);
  assert.equal(r.edge.provenance, "user_asserted");
  const edges = await S.listEdges({ kind: "inspired_by" });
  assert.equal(edges.length, 1);
  assert.ok(edges.every((e) => e.evidence_url && e.provenance === "user_asserted"));
  const back = await S.getProject(p.id);
  assert.deepEqual(back.inspiredBy, [String(b.id)]);
  assert.equal(back.inspirations[0].evidence_url, edges[0].evidence_url);
  assert.deepEqual((await S.projectsInspiredBy(b.id)).map((x) => x.id), [p.id]);
});

test("a maker with a canonical url can inspire a project too", async () => {
  await seed();
  const ent = (await S.listEntities()).find((e) => e.url);
  assert.ok(ent, "sample has a maker with a url");
  const p = await S.saveProject({ title: "Maker-inspired" });
  const r = await S.addInspiration(p.id, ent.id);
  assert.equal(r.status, "edge");
  assert.equal(r.edge.dst, ent.id);
  assert.equal(r.edge.provenance, "user_asserted");
});

test("no canonical url: a draft ref on the project, never an edge with a made-up or empty evidence_url", async () => {
  await seed();
  const noProof = (await S.listBookmarks()).find((b) => b.id === "web-msample-noproof");
  assert.ok(noProof && !noProof.url);
  const p = await S.saveProject({ title: "From a screenshot" });
  const r = await S.addInspiration(p.id, noProof.id, { note: "pricing grid" });
  assert.equal(r.status, "draft");
  assert.equal((await S.listEdges({ kind: "inspired_by" })).length, 0);
  const back = await S.getProject(p.id);
  assert.equal(back.draftRefs.length, 1);
  assert.equal(back.draftRefs[0].ref_id, noProof.id);
  assert.equal(back.inspiredBy.length, 0);
  assert.equal((await S.addInspiration(p.id, "no-such-thing")).status, "missing");
  assert.equal((await S.addInspiration("project:nope", noProof.id)).status, "no-project");
});

test("removeInspiration and deleteProject leave zero dangling edges", async () => {
  await seed();
  const [b1, b2] = (await S.listBookmarks()).filter((b) => b.url).slice(0, 2);
  const p = await S.saveProject({ title: "Two inspirations" });
  await S.addInspiration(p.id, b1.id);
  await S.addInspiration(p.id, b2.id);
  assert.equal((await S.listEdges({ kind: "inspired_by" })).length, 2);
  await S.removeInspiration(p.id, b1.id);
  assert.deepEqual((await S.getProject(p.id)).inspiredBy, [String(b2.id)]);
  const d = await S.deleteProject(p.id);
  assert.equal(d.edges, 1);
  assert.equal((await S.listEdges({ kind: "inspired_by" })).length, 0);
  assert.equal((await S.listProjects()).length, 0);
});

test("removing a saved item (clearSource) drops inspired_by edges that point at it", async () => {
  await seed();
  const gh = (await S.listBookmarks()).find((b) => b.sourceApp === "github" && b.url);
  const p = await S.saveProject({ title: "Built on a repo" });
  await S.addInspiration(p.id, gh.id);
  assert.equal((await S.listEdges({ kind: "inspired_by" })).length, 1);
  await S.clearSource("github");
  assert.equal((await S.listEdges({ kind: "inspired_by" })).length, 0, "no edge to a removed artifact");
  assert.equal((await S.listProjects()).length, 1, "the project itself stays");
});

test("export carries projects with their inspirations and still passes the privacy membrane", async () => {
  await seed();
  const b = await firstSaved();
  const p = await S.saveProject({ title: "Exported" });
  await S.addInspiration(p.id, b.id);
  const out = await S.exportJson();
  const parsed = JSON.parse(out);
  assert.equal(parsed.projects.length, 1);
  assert.equal(parsed.projects[0].inspirations[0].provenance, "user_asserted");
  assert.ok(parsed.edges.some((e) => e.kind === "inspired_by" && e.evidence_url));
  assert.doesNotThrow(() => E.assertSafePublicImport(out));
});

test("clearAll empties projects and their edges", async () => {
  await seed();
  const b = await firstSaved();
  const p = await S.saveProject({ title: "Gone soon" });
  await S.addInspiration(p.id, b.id);
  await S.clearAll();
  assert.equal((await S.listProjects()).length, 0);
  assert.equal((await S.listEdges()).length, 0);
});

test("collections: one-time legacy migration keeps tags, is idempotent, and setCollections edits", async () => {
  mem.clear();
  await S.upsertBookmarks([
    { id: "a", url: "https://x.com/ada/status/1", sourceApp: "x", tags: ["Type", "extra"], importedAt: "2026-12-01T00:00:00.000Z" },
    { id: "b", url: "https://example.com/b", sourceApp: "web", group: "Moodboard", tags: [], importedAt: "2026-12-02T00:00:00.000Z" },
    { id: "c", url: "https://example.com/c", sourceApp: "web", tags: [], importedAt: "2026-12-03T00:00:00.000Z" },
  ]);
  const first = await S.migrateLegacyCollections();
  assert.equal(first.migrated, 3);
  const by = Object.fromEntries((await S.listBookmarks()).map((b) => [b.id, b]));
  assert.deepEqual(by.a.collections, ["Type"]);
  assert.deepEqual(by.a.tags, ["Type", "extra"], "tags are kept");
  assert.deepEqual(by.b.collections, ["Moodboard"]);
  assert.equal(by.b.group, "Moodboard", "group is kept");
  assert.deepEqual(by.c.collections, []);
  assert.equal((await S.migrateLegacyCollections()).migrated, 0, "second run changes nothing");
  assert.deepEqual(await S.setCollections("a", ["Type", " type ", "Posters"]), ["Type", "Posters"]);
  const p = await S.saveProject({ title: "P" });
  assert.deepEqual(await S.setCollections(p.id, ["Ship"]), ["Ship"]);
  assert.deepEqual((await S.getProject(p.id)).collections, ["Ship"]);
  assert.equal(await S.setCollections("missing", ["x"]), null);
  // a re-import of the same item must not wipe its collections
  await S.upsertBookmarks([{ id: "a", url: "https://x.com/ada/status/1", sourceApp: "x", tags: ["Type"], importedAt: "2026-12-04T00:00:00.000Z" }]);
  assert.deepEqual((await S.listBookmarks()).find((b) => b.id === "a").collections, ["Type", "Posters"]);
});

test("library model: tabs, collection filter, search, sorts, grouping and related works", async () => {
  await seed();
  const b = await firstSaved();
  const p = await S.saveProject({ title: "Spacing study", notes: "rhythm", collections: ["Ship"] });
  await S.addInspiration(p.id, b.id);
  const rows = M.libraryRows({ bookmarks: await S.listBookmarks(), projects: await S.listProjects(), entities: await S.listEntities(), edges: await S.listEdges() });
  assert.equal(rows.filter((r) => r.kind === "project").length, 1);
  assert.equal(M.filterRows(rows, { tab: "projects" }).length, 1);
  assert.equal(M.filterRows(rows, { tab: "saved" }).every((r) => r.kind === "saved"), true);
  assert.equal(M.filterRows(rows, { collection: "ship" }).length, 1);
  assert.equal(M.filterRows(rows, { q: "rhythm" }).length, 1);
  const newest = M.sortRows(rows, "newest"), oldest = M.sortRows(rows, "oldest");
  for (let i = 1; i < newest.length; i++) assert.ok(newest[i - 1].ts >= newest[i].ts, "newest is descending");
  assert.deepEqual(newest.map((r) => r.id), [...oldest].reverse().map((r) => r.id), "oldest mirrors newest");
  const byMaker = M.sortRows(rows, "maker");
  assert.equal(M.sectionOf(byMaker[byMaker.length - 1], "maker") === "" , false);
  assert.equal(M.sectionOf(rows[0], "newest"), "");
  assert.ok(M.collectionCounts(rows).some((c) => c.name === "Ship" && c.count === 1));
  const saved = rows.find((r) => r.id === String(b.id));
  assert.equal(saved.makerId != null, true, "made_by edge resolves the maker");
  const rel = M.relatedWorks(rows, saved);
  assert.ok(rel.sameMaker.every((r) => r.id !== saved.id && r.makerId === saved.makerId));
});
