// Focus Drawer model: one drawer for artifacts, makers and projects; public facts only; evidenced inspired_by.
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
const { buildFocus, kindOfFocus, platformLabel } = await import("../src/focus-drawer.js");
const { multiSourceSample } = await import("../src/sample-bookmarks.js");

async function load() {
  mem.clear();
  const s = multiSourceSample({ importedAt: "2026-12-01T00:00:00.000Z" });
  await S.upsertBookmarks(s.bookmarks);
  await S.upsertGraph(s.graph);
  const g = await S.loadGraph();
  return { g, s };
}
const data = async () => {
  const g = await S.loadGraph();
  return { bookmarks: g.bookmarks, entities: g.entities, edges: g.edges, projects: await S.listProjects(), identities: await S.listIdentities() };
};

test("kindOfFocus / buildFocus: unknown ids are null, kinds resolve", async () => {
  await load();
  const d = await data();
  assert.equal(buildFocus("nope", d), null);
  assert.equal(buildFocus("", d), null);
  assert.equal(kindOfFocus("x:craftnotes", d), "maker");
  assert.equal(kindOfFocus("x-msample-01", d), "artifact");
  assert.equal(kindOfFocus("project:zzz", d), null);
  assert.equal(platformLabel("github"), "GitHub");
});

test("artifact focus: maker chip target, related works, proof link", async () => {
  await load();
  const d = await data();
  const f = buildFocus("x-msample-01", d);
  assert.equal(f.kind, "artifact");
  assert.equal(f.maker.id, "x:craftnotes");
  assert.ok(f.url.startsWith("https://"), "proof link is https");
  assert.ok(Array.isArray(f.related.sameMaker) && Array.isArray(f.related.sameTechnique));
  assert.ok(!f.related.sameMaker.some((r) => r.id === f.id), "an item is not related to itself");
  assert.ok(f.collections.includes("sample"));
  const un = buildFocus("web-msample-noproof", d);
  assert.equal(un.url, "", "no proof url is shown as empty, never invented");
  assert.equal(un.maker, null);
});

test("maker focus: public identity, profiles, saved works, repos, follow state", async () => {
  await load();
  let d = await data();
  const m = buildFocus("github:pmndrs", d);
  assert.equal(m.kind, "maker");
  assert.equal(m.following, false);
  assert.ok(m.repos.length >= 1 && m.repos.every((r) => r.url.startsWith("https://")), "public repos only");
  assert.ok(m.profiles.every((p) => p.url.startsWith("https://")));
  const x = buildFocus("x:craftnotes", d);
  assert.ok(x.saved.length >= 1 && x.saved.every((r) => r.maker));
  await S.setFollow("x:craftnotes", true);
  d = await data();
  assert.equal(buildFocus("x:craftnotes", d).following, true);
});

test("project focus: inspirations carry user_asserted provenance + evidence_url; maker is reachable", async () => {
  await load();
  const art = (await S.listBookmarks()).find((b) => b.id === "x-msample-01");
  const p = await S.saveProject({ title: "Type study", notes: "n", repoUrl: "https://github.com/me/type", collections: ["studies"] });
  assert.equal((await S.addInspiration(p.id, art.id)).status, "edge");
  const noProof = await S.addInspiration(p.id, "web-msample-noproof");
  assert.equal(noProof.status, "draft", "no canonical url -> local draft ref, never a fabricated evidence_url");
  const d = await data();
  const f = buildFocus(p.id, d);
  assert.equal(f.kind, "project");
  assert.equal(f.title, "Type study");
  assert.equal(f.inspirations.length, 1);
  const ins = f.inspirations[0];
  assert.equal(ins.id, art.id);
  assert.equal(ins.provenance, "user_asserted");
  assert.equal(ins.evidence_url, art.url);
  assert.equal(ins.makerId, "x:craftnotes");
  assert.equal(f.draftRefs.length, 1);
  assert.equal(f.draftRefs[0].ref_id, "web-msample-noproof");
  // No inspired_by edge may exist without evidence.
  for (const e of d.edges.filter((e) => e.kind === "inspired_by")) assert.ok(e.evidence_url?.startsWith("http"), "evidence_url NOT NULL");
  // The artifact and its maker list the project back.
  assert.ok(buildFocus(art.id, d).projects.some((x) => x.id === p.id));
  assert.ok(buildFocus("x:craftnotes", d).projects.some((x) => x.id === p.id), "Projects inspired by this maker");
});

test("cascade: deleting a project or removing an inspiration leaves no dangling edge", async () => {
  await load();
  const p = await S.saveProject({ title: "Temp" });
  await S.addInspiration(p.id, "x-msample-01");
  await S.addInspiration(p.id, "github:mrdoob");
  assert.equal((await S.listEdges({ kind: "inspired_by" })).filter((e) => e.src === p.id).length, 2);
  await S.removeInspiration(p.id, "x-msample-01");
  assert.equal((await S.listEdges({ kind: "inspired_by" })).filter((e) => e.src === p.id).length, 1);
  await S.deleteProject(p.id);
  assert.equal((await S.listEdges({ kind: "inspired_by" })).filter((e) => e.src === p.id).length, 0);
  assert.equal(await S.getProject(p.id), null);
});

test("privacy: no warm-intro, mutual, outreach, inference or score keys/values in any focus model", async () => {
  await load();
  const art = (await S.listBookmarks()).find((b) => b.id === "x-msample-01");
  const p = await S.saveProject({ title: "Probe" });
  await S.addInspiration(p.id, art.id);
  // Poison every source object with private-looking fields: the whitelist must drop them all.
  const d = await data();
  d.entities = d.entities.map((e) => ({ ...e, ["warm" + "th"]: 91, nexus_tier: "A", mutual_connections: ["a"], outreach_ready: true, warm_intro: "z", score: 9, email: "a@b.c" }));
  d.bookmarks = d.bookmarks.map((b) => ({ ...b, ["warm" + "th"]: 3, outreach_ready: true, mutual: [1] }));
  const ids = [art.id, "x:craftnotes", "github:pmndrs", p.id];
  for (const id of ids) {
    const f = buildFocus(id, d);
    assert.ok(f, id);
    const json = JSON.stringify(f);
    const keys = [];
    (function walk(v) { if (Array.isArray(v)) v.forEach(walk); else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) { keys.push(k); walk(x); } })(f);
    const bad = keys.filter((k) => /warm|mutual|outreach|nexus|intro|infer|relationship|score|email|tier/i.test(k));
    assert.deepEqual(bad, [], `${f.kind} model has private keys`);
    assert.doesNotMatch(json, /a@b\.c|"nexus_tier"|"A"/, `${f.kind} model leaks a poisoned value`);
    const urls = json.match(/"(?:url|evidence_url|repoUrl|liveUrl)":"([^"]*)"/g) ?? [];
    for (const u of urls) assert.match(u, /:""$|:"https:\/\//, `non-https url in ${f.kind}: ${u}`);
  }
});
