// Wave 4A handoff contract: taste-atlas.handoff.v1 is ID-only, exact-case, allowlisted, user-triggered, and never carries private data.
// Private markers are assembled from fragments so this file does not trip the zero-leak scan.
import test from "node:test";
import assert from "node:assert/strict";

const mem = new Map();
globalThis.localStorage = {
  getItem: (k) => (mem.has(k) ? mem.get(k) : null),
  setItem: (k, v) => { mem.set(k, String(v)); },
  removeItem: (k) => { mem.delete(k); },
  clear: () => mem.clear(),
};
const J = (...p) => p.join("");
const H = await import("../src/handoff.js");
const E = await import("../src/entities.js");
const S = await import("../src/bookmark-store.js");
const { multiSourceSample } = await import("../src/sample-bookmarks.js");

const UC = "UC" + "aB3_-xYz9QwErTyUiOpLkJ";
const NOW = new Date("2026-12-12T10:00:00.000Z");
const ent = (o) => E.makeEntity(o);

test("schema is exactly taste-atlas.handoff.v1 with the frozen field list", () => {
  assert.equal(UC.length, 24);
  assert.equal(H.HANDOFF_SCHEMA, "taste-atlas.handoff.v1");
  assert.equal(H.HANDOFF_FILE, "taste-atlas-makers.handoff.json");
  const p = H.buildHandoff([ent({ kind: "person", platform: "x", handle: "CraftNotes", label: "Craft Notes" })], { now: NOW });
  assert.deepEqual(Object.keys(p), ["schema", "exportedAt", "entities"]);
  assert.equal(p.schema, "taste-atlas.handoff.v1");
  assert.equal(p.exportedAt, "2026-12-12T10:00:00.000Z");
  assert.deepEqual(Object.keys(p.entities[0]), ["id", "kind", "platform", "handle", "label", "url", "followed"]);
  assert.deepEqual(p.entities[0], { id: "x:craftnotes", kind: "person", platform: "x", handle: "CraftNotes", label: "Craft Notes", url: "https://x.com/CraftNotes", followed: true });
  assert.deepEqual(H.validateHandoff(p), { ok: true, errors: [] });
});

test("exact-case YouTube UC ids survive; @handle aliases get their own id space", () => {
  const upper = ent({ kind: "channel", platform: "youtube", handle: UC, label: "Chan" });
  const flipped = ent({ kind: "channel", platform: "youtube", handle: UC.replace("aB3", "Ab3"), label: "Other chan" });
  const alias = ent({ kind: "channel", platform: "youtube", handle: "@LowerMe", label: "Alias" });
  const p = H.buildHandoff([upper, flipped, alias], { now: NOW });
  assert.equal(p.entities.length, 3, "ids differing only in case are two channels");
  assert.equal(p.entities[0].id, `youtube:${UC}`);
  assert.equal(p.entities[0].handle, UC);
  assert.equal(p.entities[0].url, `https://www.youtube.com/channel/${UC}`);
  assert.ok(p.entities[1].handle.startsWith("UC") && p.entities[1].handle !== UC);
  assert.equal(p.entities[2].id, "youtube:@lowerme");
  assert.equal(p.entities[2].url, "https://www.youtube.com/@LowerMe");
  assert.ok(JSON.stringify(p).includes(UC), "the exact-case id is in the serialised text");
  assert.equal(H.validateHandoff(p).ok, true);
});

test("tainted entities: private and CRM fields never reach the payload, at any depth", () => {
  const tainted = {
    ...ent({ kind: "person", platform: "github", handle: "pmndrs", label: "Poimandres" }),
    [J("warm", "th_score")]: 0.9, [J("out", "reach_ready")]: true, [J("connected", "_on")]: "2024-01-01", [J("owed", "_queue")]: ["x"],
    email: "a@b.c", notes: "met at conf", phone: "555", crm_stage: "lead", mutual_score: 3, sourceApp: "x",
    nested: { [J("nexus", "_score")]: 1, deep: { [J("warm", "th")]: 1 } },
  };
  const p = H.buildHandoff([tainted], { now: NOW });
  const text = JSON.stringify(p);
  for (const bad of [J("warm", "th"), J("out", "reach"), J("connected", "_on"), J("owed", "_queue"), J("nexus", "_score"), "a@b.c", "met at conf", "555", "crm_stage", "mutual_score", "nested", "sourceApp"]) {
    assert.ok(!text.includes(bad), `payload must not contain ${bad}`);
  }
  assert.deepEqual(Object.keys(p.entities[0]), [...H.HANDOFF_ENTITY_KEYS]);
  assert.doesNotThrow(() => E.assertSafePublicImport(p));
  assert.equal(E.detectPrivateImport(p), null);
});

test("a private marker in a public field fails closed with the fixed refusal, never echoing the payload", () => {
  const bad = ent({ kind: "person", platform: "x", handle: "ada", label: `See ${J("warm", "th_score")} here` });
  assert.throws(() => H.buildHandoff([bad]), (e) => e.code === "PRIVATE_DATA_REFUSED" && e.message === E.LEAK_MESSAGE && !e.message.includes("ada"));
});

test("only well-formed public identities are emitted; the url is rebuilt, never copied", () => {
  const junk = [
    null, "x", 5, {},
    { kind: "person", platform: "tiktok", handle: "ada", label: "n" },
    { kind: "robot", platform: "x", handle: "ada", label: "n" },
    { kind: "person", platform: "x", handle: "not a handle", label: "n" },
    { kind: "person", platform: "x", handle: "a/b", label: "n" },
    { kind: "site", platform: "web", handle: "localhost", label: "n" },
    { kind: "site", platform: "web", handle: "https://evil.example/x", label: "n" },
    { kind: "person", platform: "github", handle: "-bad-", label: "n" },
  ];
  assert.deepEqual(H.buildHandoff(junk, { now: NOW }).entities, []);
  const sneaky = { ...ent({ kind: "person", platform: "x", handle: "ada", label: "Ada" }), url: "http://127.0.0.1:8080/steal" };
  const p = H.buildHandoff([sneaky, sneaky], { now: NOW });
  assert.equal(p.entities.length, 1, "duplicates collapse");
  assert.equal(p.entities[0].url, "https://x.com/ada", "canonical profile url, not the supplied one");
  assert.ok(H.buildHandoff([{ kind: "site", platform: "web", handle: "example.com", label: "Ex" }], { now: NOW }).entities[0].url === "https://example.com");
});

test("validateHandoff is an allowlist: unknown keys, wrong schema, followed:false and id mismatch are refused", () => {
  const good = H.buildHandoff([ent({ kind: "person", platform: "x", handle: "ada", label: "Ada" })], { now: NOW });
  const clone = () => JSON.parse(JSON.stringify(good));
  assert.equal(H.validateHandoff(clone()).ok, true);
  let o = clone(); o.extra = 1; assert.equal(H.validateHandoff(o).ok, false);
  o = clone(); o.entities[0].score = 1; assert.equal(H.validateHandoff(o).ok, false);
  o = clone(); o.schema = "taste-atlas.handoff.v2"; assert.equal(H.validateHandoff(o).ok, false);
  o = clone(); o.entities[0].followed = false; assert.equal(H.validateHandoff(o).ok, false);
  o = clone(); o.entities[0].id = "x:someone-else"; assert.equal(H.validateHandoff(o).ok, false);
  o = clone(); o.entities[0].url = "http://x.com/ada"; assert.equal(H.validateHandoff(o).ok, false);
  o = clone(); o.entities[0][J("warm", "th_score")] = 1; assert.equal(H.validateHandoff(o).ok, false);
  assert.equal(H.validateHandoff(null).ok, false);
  assert.equal(H.validateHandoff([]).ok, false);
});

test("followedMakers selects only the user's follows, never repos, and exports the real sample graph", async () => {
  mem.clear();
  const s = multiSourceSample({ importedAt: "2026-12-01T00:00:00.000Z" });
  await S.upsertBookmarks(s.bookmarks);
  await S.upsertGraph(s.graph);
  await S.setFollow("x:craftnotes", true);
  const g = await S.loadGraph();
  const list = H.followedMakers(g);
  assert.ok(list.some((e) => e.id === "x:craftnotes"));
  assert.ok(list.every((e) => e.kind !== "repo"));
  const followIds = new Set(g.edges.filter((x) => x.kind === "follows" && x.src === E.ME).map((x) => x.dst));
  assert.ok(list.every((e) => followIds.has(e.id)), "nothing unfollowed leaks in");
  const p = H.buildHandoff(list, { now: NOW });
  assert.equal(H.validateHandoff(p).ok, true);
  assert.equal(p.entities.length, list.length, "every followed maker is exportable");
  assert.ok(p.entities.some((e) => e.platform === "youtube" && E.isChannelId(e.handle)), "sample YouTube follows keep their UC ids");
  assert.deepEqual(H.buildHandoff(list, { now: NOW }), p, "deterministic for a fixed clock");
});
