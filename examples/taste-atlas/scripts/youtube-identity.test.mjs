// YouTube identity: exact-case channel ids, @handle aliases, repeat-import dedupe and the legacy lowercase migration.
import test from "node:test";
import assert from "node:assert/strict";

// bookmark-store falls back to localStorage when IndexedDB is missing (as in Node). Stub it before the module loads.
const mem = new Map();
globalThis.localStorage = {
  getItem: (k) => (mem.has(k) ? mem.get(k) : null),
  setItem: (k, v) => { mem.set(k, String(v)); },
  removeItem: (k) => { mem.delete(k); },
  clear: () => mem.clear(),
};

const E = await import("../src/entities.js");
const { makeEntity, parseProfileRef, profileUrl, entityId, parseTakeoutSubscriptions, subscriptionsToGraph, dedupeGraph, attribute, isChannelId } = E;

const A = "UCabcdefghijklmnopqrstuv";
const A_UP = "UCABCDEFGHIJKLMNOPQRSTUV"; // same letters, different case: a different channel
const B = "UCzyxwvutsrqponmlkjihgfe";

test("channel id validation is exact: UC + 22 url-safe chars, case preserved", () => {
  assert.ok(isChannelId(A));
  assert.ok(isChannelId("UC-_0123456789abcdefABCD"));
  for (const bad of ["uc" + A.slice(2), A.slice(0, -1), A + "x", "@" + A, "UC1", "", null, 42]) assert.equal(isChannelId(bad), false, String(bad));
});

test("(a) case-distinct channel ids stay distinct entities", () => {
  const a = makeEntity({ kind: "channel", platform: "youtube", handle: A });
  const b = makeEntity({ kind: "channel", platform: "youtube", handle: A_UP });
  assert.equal(a.id, `youtube:${A}`);
  assert.equal(b.id, `youtube:${A_UP}`);
  assert.notEqual(a.id, b.id);
  const csv = `Channel Id,Channel Url,Channel Title\n${A},http://www.youtube.com/channel/${A},Lower\n${A_UP},http://www.youtube.com/channel/${A_UP},Upper\n`;
  const g = parseTakeoutSubscriptions(csv);
  assert.deepEqual(g.entities.map((e) => e.id).sort(), [`youtube:${A_UP}`, `youtube:${A}`].sort());
  assert.equal(g.edges.length, 2);
});

test("@handle is an alias namespace, never a channel key, and a display name is never a key", () => {
  const h = makeEntity({ kind: "channel", platform: "youtube", handle: "@TypeAndGrid" });
  assert.equal(h.id, "youtube:@typeandgrid");
  assert.equal(h.url, "https://www.youtube.com/@TypeAndGrid");
  // A handle that happens to look like an id but was written as @ stays an alias.
  assert.equal(makeEntity({ kind: "channel", platform: "youtube", handle: `@${A}` }).id, `youtube:@${A.toLowerCase()}`);
  assert.equal(entityId("youtube", A), `youtube:${A}`);
  assert.equal(entityId("youtube", A, { alias: true }), `youtube:@${A.toLowerCase()}`);
  // A video whose only channel evidence is a title stays unplaced.
  const r = attribute({ id: "v1", url: "https://www.youtube.com/watch?v=abc123def45", sourceApp: "youtube", channelTitle: "Some Channel" });
  assert.equal(r.reason, "video-without-channel");
  // A malformed (lowercased) channel id is not proof either.
  const r2 = attribute({ id: "v2", url: "https://www.youtube.com/watch?v=abc123def45", sourceApp: "youtube", channelId: A.toLowerCase() });
  assert.equal(r2.reason, "video-without-channel");
  // An exact id plus an @-URL keys on the id; the URL is kept as given.
  const r3 = attribute({ id: "v3", url: "https://www.youtube.com/watch?v=abc123def45", sourceApp: "youtube", channelId: A, channelUrl: "https://www.youtube.com/@TypeAndGrid" });
  assert.equal(r3.artifact.made_by, `youtube:${A}`);
});

test("(b) URL -> entity -> URL round-trips exactly", () => {
  for (const url of [`https://www.youtube.com/channel/${A}`, `https://www.youtube.com/channel/${A_UP}`, "https://www.youtube.com/@TypeAndGrid"]) {
    const ref = parseProfileRef(url);
    assert.ok(ref, url);
    const e = makeEntity({ kind: ref.kind, platform: ref.platform, handle: ref.handle, alias: ref.alias, url: ref.url });
    assert.equal(e.url, url);
    assert.equal(profileUrl("youtube", e.handle, { alias: Boolean(ref.alias) }), url);
    assert.equal(parseProfileRef(e.url).handle, ref.handle);
  }
  // A /channel/ path with a malformed id is not a channel reference.
  assert.equal(parseProfileRef(`https://www.youtube.com/channel/${A.toLowerCase()}`), null);
});

test("(c) repeated Takeout and OAuth imports dedupe to one entity and one follow per channel", () => {
  const csv = `Channel Id,Channel Url,Channel Title\n${A},http://www.youtube.com/channel/${A},Lower\n${B},http://www.youtube.com/channel/${B},Other\n`;
  const api = [{ snippet: { title: "Lower", resourceId: { channelId: A } } }, { snippet: { title: "Other", resourceId: { channelId: B } } }];
  const t1 = parseTakeoutSubscriptions(csv), t2 = parseTakeoutSubscriptions(csv), o1 = subscriptionsToGraph(api), o2 = subscriptionsToGraph(api);
  const all = dedupeGraph({ entities: [t1, t2, o1, o2].flatMap((g) => g.entities), edges: [t1, t2, o1, o2].flatMap((g) => g.edges), artifacts: [] });
  assert.deepEqual(all.entities.map((e) => e.id).sort(), [`youtube:${A}`, `youtube:${B}`].sort());
  assert.equal(all.edges.filter((e) => e.kind === "follows").length, 2);
  // A Takeout row whose URL names a different-case id is rebuilt from the id, not trusted.
  const bad = parseTakeoutSubscriptions(`Channel Id,Channel Url,Channel Title\n${A},http://www.youtube.com/channel/${A_UP},X\n`);
  assert.equal(bad.entities[0].url, `https://www.youtube.com/channel/${A}`);
});

// ---- migration ----------------------------------------------------------------------------------------------------
const S = await import("../src/bookmark-store.js");
const { migrateGraphCase } = S;

const legacyGraph = () => {
  const lcA = `youtube:${A.toLowerCase()}`;
  const lcLost = `youtube:${"UCnoEvidenceAtAllHereXYZ".toLowerCase()}`;
  const lcAmb = `youtube:${B.toLowerCase()}`;
  return {
    bookmarks: [
      { id: "vid-1", url: "https://www.youtube.com/watch?v=aaaaaaaaaaa", sourceApp: "youtube", channelId: A.toLowerCase(), made_by: lcA },
      { id: "vid-2", url: "https://www.youtube.com/watch?v=bbbbbbbbbbb", sourceApp: "youtube", made_by: lcLost },
    ],
    entities: [
      { id: lcA, kind: "channel", platform: "youtube", handle: A.toLowerCase(), label: "Lower", url: `https://www.youtube.com/channel/${A.toLowerCase()}`, unlinked: true },
      { id: lcLost, kind: "channel", platform: "youtube", handle: lcLost.slice(8), label: "Lost", unlinked: true },
      { id: lcAmb, kind: "channel", platform: "youtube", handle: lcAmb.slice(8), label: "Ambiguous", unlinked: true },
      { id: "youtube:typeandgrid", kind: "channel", platform: "youtube", handle: "typeandgrid", label: "@TypeAndGrid", url: "https://www.youtube.com/@TypeAndGrid", unlinked: true },
      { id: "github:octo", kind: "person", platform: "github", handle: "octo", label: "octo", url: "https://github.com/octo", unlinked: true },
    ],
    identities: [{ entity_id: lcA, platform: "youtube", handle_or_url: A, proof_url: `https://www.youtube.com/channel/${A}` }],
    edges: [
      { src: "vid-1", dst: lcA, kind: "made_by", evidence_url: "https://www.youtube.com/watch?v=aaaaaaaaaaa", ts: null },
      { src: "me", dst: lcA, kind: "follows", evidence_url: `https://www.youtube.com/channel/${A}`, ts: null },
      { src: "vid-2", dst: lcLost, kind: "made_by", evidence_url: "https://www.youtube.com/watch?v=bbbbbbbbbbb", ts: null },
      // Two conflicting exact-case candidates for the same lowercased id: ambiguous, so untouched.
      { src: "me", dst: lcAmb, kind: "follows", evidence_url: `https://www.youtube.com/channel/${B}`, ts: null },
      { src: "me", dst: lcAmb, kind: "inspired_by", evidence_url: `https://www.youtube.com/channel/${B.toUpperCase().replace(/^UC/, "UC")}`, ts: null },
      { src: "me", dst: "youtube:typeandgrid", kind: "follows", evidence_url: "https://www.youtube.com/@TypeAndGrid", ts: null },
    ],
  };
};

const danglingRefs = (g) => {
  const ids = new Set([...g.entities.map((e) => e.id), ...g.bookmarks.map((b) => String(b.id)), "me", "unattributed"]);
  return [
    ...g.edges.flatMap((d) => [d.src, d.dst]).filter((x) => !ids.has(x)),
    ...g.identities.map((i) => i.entity_id).filter((x) => !ids.has(x)),
    ...g.bookmarks.map((b) => b.made_by).filter((x) => x && !ids.has(x)),
  ];
};

test("(d) migration recovers case only from evidence, rewrites every ref, keeps unrecoverable records", () => {
  const before = legacyGraph();
  const frozen = JSON.stringify(before);
  const m = migrateGraphCase(before);
  assert.equal(JSON.stringify(before), frozen, "inputs are not mutated");
  const ids = m.entities.map((e) => e.id);
  assert.ok(ids.includes(`youtube:${A}`), "recovered exact case from evidence URLs");
  assert.ok(!ids.includes(`youtube:${A.toLowerCase()}`));
  assert.equal(m.entities.find((e) => e.id === `youtube:${A}`).url, `https://www.youtube.com/channel/${A}`);
  assert.ok(ids.includes("youtube:@typeandgrid"), "@-URL legacy record moved to the alias space");
  // Unrecoverable and ambiguous records are preserved exactly, never deleted or merged.
  for (const keep of before.entities.filter((e) => /noevidence|zyxw/.test(e.id))) assert.deepEqual(m.entities.find((e) => e.id === keep.id), keep);
  assert.equal(m.entities.length, before.entities.length);
  assert.deepEqual(danglingRefs(m), []);
  assert.equal(m.bookmarks.find((b) => b.id === "vid-1").made_by, `youtube:${A}`);
  assert.equal(m.bookmarks.find((b) => b.id === "vid-1").channelId, A);
  assert.equal(m.bookmarks.find((b) => b.id === "vid-2").made_by, before.bookmarks[1].made_by);
  assert.equal(m.identities[0].entity_id, `youtube:${A}`);
  assert.equal(m.edges.length, before.edges.length);
  assert.deepEqual(m.renamed.map((r) => r.to).sort(), [`youtube:${A}`, "youtube:@typeandgrid"].sort());
});

test("(d) alias collisions are not merged", () => {
  const g = legacyGraph();
  g.entities.push({ id: "youtube:@typeandgrid", kind: "channel", platform: "youtube", handle: "TypeAndGrid", label: "@TypeAndGrid", url: "https://www.youtube.com/@TypeAndGrid", unlinked: true });
  const m = migrateGraphCase(g);
  assert.ok(m.entities.some((e) => e.id === "youtube:typeandgrid"), "legacy alias kept when the target already exists");
  assert.deepEqual(danglingRefs(m), []);
});

test("(e) a second run is a no-op with zero diff", () => {
  const once = migrateGraphCase(legacyGraph());
  const twice = migrateGraphCase(once);
  assert.deepEqual(twice.changed, { entities: 0, identities: 0, edges: 0, bookmarks: 0 });
  assert.deepEqual(twice.renamed, []);
  assert.equal(JSON.stringify({ ...twice, changed: 0, renamed: 0 }), JSON.stringify({ ...once, changed: 0, renamed: 0 }));
});

test("store: legacy localStorage graph is migrated on first open; export never carries private fields", async () => {
  const g = legacyGraph();
  const keyed = (rows, k) => rows.map((r) => ({ ...r, key: k(r) }));
  mem.set("taste-atlas:bookmarks:v1", JSON.stringify(g.bookmarks.map((b, i) => (i === 0 ? { ...b, [["warmth", "score"].join("_")]: 0.9, meta: { connected_on: "2020" } } : b))));
  mem.set("taste-atlas:entities:v2", JSON.stringify(g.entities));
  mem.set("taste-atlas:identities:v2", JSON.stringify(keyed(g.identities, (i) => `${i.entity_id}|${i.platform}|${i.proof_url}`)));
  mem.set("taste-atlas:edges:v2", JSON.stringify(keyed(g.edges, (e) => `${e.kind}|${e.src}|${e.dst}`)));
  const ents = await S.listEntities();
  assert.ok(ents.some((e) => e.id === `youtube:${A}`));
  const edges = await S.listEdges();
  assert.ok(edges.some((e) => e.dst === `youtube:${A}` && e.kind === "follows"));
  // Re-importing the same subscription after migration does not create a second entity or follow.
  await S.upsertGraph(parseTakeoutSubscriptions(`Channel Id,Channel Url,Channel Title\n${A},http://www.youtube.com/channel/${A},Lower\n`));
  assert.equal((await S.listEntities()).filter((e) => e.id.toLowerCase() === `youtube:${A.toLowerCase()}`).length, 1);
  assert.equal((await S.listEdges({ kind: "follows" })).filter((e) => e.dst === `youtube:${A}`).length, 1);
  const out = await S.exportJson();
  assert.ok(!/warmth|connected_on/i.test(out), "export strips private relationship fields");
  assert.ok(JSON.parse(out).items.length === 2);
});
