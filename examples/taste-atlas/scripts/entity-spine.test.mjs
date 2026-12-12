// Pure-Node tests for the entity spine (entity.v1), the zero-leak membrane, the YouTube importer, Takeout / pasted
// profile parsing, the Makers lens grouping + Unplaced reasons, the Import Sheet ingest path and toEntityV1.
// No network, no browser, no node_modules. CSV fixtures are inline strings; private markers are assembled from
// fragments so this file never carries them verbatim.
import test from "node:test";
import assert from "node:assert/strict";

process.env.SESSION_SECRET = "test-secret-please-ignore-0123456789";
process.env.APP_URL = "https://taste.example.test";

const auth = await import("../api/_lib/auth.js");
const yt = await import("../api/import/youtube.js");
const ytHandler = yt.default;
const E = await import("../src/entities.js");
const { groupMakers, filterMakers, classifyUnplaced, whyUnplaced, LENS_SOURCES } = await import("../src/makers-lens.js");
const { sniffImport, ingestText, loadSample, ingestFiles, summarizeResults, isFollowsOnly, MAKERS_HREF, previewPaste } = await import("../src/import-sheet.js");
const { multiSourceSample, sampleBookmarks } = await import("../src/sample-bookmarks.js");
const { toEntityV1 } = await import("./entities.mjs");

const J = (...p) => p.join("");
const NOW = Date.parse("2026-12-11T12:00:00Z");
const NOW_ISO = new Date(NOW).toISOString();

// ---- tiny mocks -------------------------------------------------------------------------------------------------------
function mockRes() {
  const headers = {};
  return {
    statusCode: 200, headers, body: "",
    setHeader(k, v) { headers[k.toLowerCase()] = v; },
    getHeader(k) { return headers[k.toLowerCase()]; },
    end(b) { this.body = b ?? ""; },
    json() { return JSON.parse(this.body); },
  };
}
const mockReq = (opts = {}) => ({ method: opts.method ?? "POST", headers: { host: "taste.example.test", ...(opts.headers ?? {}) }, body: opts.body });
function sessionReq(connections, body = {}) {
  const cookie = auth.sessionCookie({ v: 1, connections }, mockReq(), process.env, Date.now()).split(";")[0];
  return mockReq({ headers: { cookie }, body });
}
const jsonResp = (status, body) => ({ ok: status >= 200 && status < 300, status, headers: { get: () => null }, json: async () => body });
const googleConn = { user: { id: "g1", name: "G" }, accessToken: "AT-google-secret", expiresAt: Date.now() + 3_600_000 };
const sub = (i) => ({ snippet: { title: `Channel ${i}`, publishedAt: "2026-01-01T00:00:00Z", resourceId: { kind: "youtube#channel", channelId: `UC${String(i).padStart(17, "0")}xyzAB` } } });
const subsPage = (from, n, next, total = 999) => ({ items: Array.from({ length: n }, (_, k) => sub(from + k)), nextPageToken: next, pageInfo: { totalResults: total } });

function memStore() {
  const s = { bookmarks: [], graphs: [] };
  return {
    s,
    async upsertBookmarks(list) { s.bookmarks.push(...list); return { added: list.length }; },
    async upsertGraph(g) { s.graphs.push(g); return { added: g.entities?.length ?? 0 }; },
  };
}

// ---- entity invariants ------------------------------------------------------------------------------------------------
test("no evidence, no edge; no self-published proof, no identity link", () => {
  assert.throws(() => E.makeEdge({ src: "me", dst: "x:a", kind: "follows" }), /evidence_url/);
  assert.throws(() => E.makeEdge({ src: "me", dst: "x:a", kind: "likes", evidence_url: "https://x.com/a" }), /edge kind/);
  const ok = E.makeEdge({ src: "me", dst: "x:a", kind: "follows", evidence_url: "https://x.com/a", ts: NOW_ISO });
  assert.equal(ok.evidence_url, "https://x.com/a");

  const gh = E.makeEntity({ kind: "person", platform: "github", handle: "ada", url: "https://github.com/ada" });
  const x = E.makeEntity({ kind: "person", platform: "x", handle: "ada", url: "https://x.com/ada" });
  assert.equal(gh.id, "github:ada");
  assert.throws(() => E.linkEntities(gh, x), /proof_url/);
  assert.throws(() => E.linkEntities(gh, x, "https://someblog.example/ada-is-ada"), /own pages/);
  const linked = E.linkEntities(gh, x, "https://github.com/ada");
  assert.equal(linked.identities.length, 2);
  assert.ok(linked.entities.every((e) => e.unlinked === false));
});

test("attribution only from platform proof; unproven records carry a reason and a plain Why", () => {
  const post = E.attribute({ id: "p1", url: "https://x.com/craftnotes/status/123", sourceApp: "x" });
  assert.equal(post.reason, null);
  assert.ok(post.edges.some((e) => e.kind === "made_by" && e.dst === "x:craftnotes"));
  const repo = E.attribute({ id: "r1", url: "https://github.com/ada/engine", sourceApp: "github" });
  assert.equal(repo.reason, null);
  assert.ok(repo.edges.some((e) => e.kind === "made_by" && e.dst === "github:ada"));
  assert.equal(E.attribute({ id: "n1", url: null }).reason, "no-proof-url");
  assert.equal(E.attribute({ id: "v1", url: "https://www.youtube.com/watch?v=abc", sourceApp: "youtube" }).reason, "video-without-channel");
  assert.equal(E.attribute({ id: "v2", url: "https://www.youtube.com/watch?v=abc", sourceApp: "youtube", channelId: "UCabcdefghijklmnopqrstuv", channelTitle: "C" }).reason, null);
  for (const code of Object.keys(E.WHY)) assert.ok(E.whyText(code).length > 20);
  assert.match(E.whyText("never-seen"), /stays unplaced/);
});

// ---- zero-leak membrane -----------------------------------------------------------------------------------------------
const LI_CSV = `Notes:\n"When exporting your connection data..."\n\nFirst Name,Last Name,URL,Email Address,Company,Position,Connected On\nAda,L,https://www.linkedin.com/in/x,,Co,Eng,01 Jan 2026\n`;

test("relationship / LinkedIn data is refused before any parsing or storage", async () => {
  assert.ok(E.detectPrivateImport(LI_CSV));
  assert.ok(E.detectPrivateImport("", { name: J("Connec", "tions.csv") }));
  assert.ok(E.detectPrivateImport("", { name: J("nexus", ".atlas", ".json") }));
  assert.ok(E.detectPrivateImport({ people: [{ [J("warmth", "_score")]: 0.9 }] }));
  assert.ok(E.detectPrivateImport(JSON.stringify({ [J("linkedin", "_org_bridges")]: [] })));
  assert.equal(E.detectPrivateImport("https://github.com/ada https://x.com/ada"), null);
  assert.throws(() => E.assertSafePublicImport(LI_CSV), (e) => e.code === "PRIVATE_DATA_REFUSED" && e.message === E.LEAK_MESSAGE);

  assert.equal(sniffImport(LI_CSV), "private");
  const store = memStore();
  const r = await ingestText(LI_CSV, { store, name: "export.csv" });
  assert.deepEqual([r.ok, r.kind, r.message], [false, "private", E.LEAK_MESSAGE]);
  assert.equal(store.s.bookmarks.length + store.s.graphs.length, 0);

  const files = [{ name: J("Connec", "tions.csv"), size: 10, text: async () => { throw new Error("must not be read"); } }];
  const fr = await ingestFiles(files, { store });
  assert.equal(fr[0].kind, "private");
  assert.deepEqual([summarizeResults(fr).ok, summarizeResults(fr).private, summarizeResults(fr).message], [false, true, E.LEAK_MESSAGE]);
  assert.equal(store.s.bookmarks.length + store.s.graphs.length, 0);
});

// ---- YouTube OAuth scope + importer -----------------------------------------------------------------------------------
test("YouTube connect asks for youtube.readonly only when requested", () => {
  assert.equal(auth.YOUTUBE_SCOPE, "https://www.googleapis.com/auth/youtube.readonly");
  assert.deepEqual(auth.googleScopesFor({ scope: "youtube" }), [auth.YOUTUBE_SCOPE]);
  assert.deepEqual(auth.googleScopesFor({ youtube: "1" }), [auth.YOUTUBE_SCOPE]);
  assert.deepEqual(auth.googleScopesFor({}), []);
  assert.equal(yt.CONNECT_URL, "/api/auth/google/start?scope=youtube");
});

test("YouTube import: POST only, needs Google connected", async () => {
  const r1 = mockRes(); await ytHandler(mockReq({ method: "GET" }), r1, { fetch: async () => { throw new Error("no"); } });
  assert.equal(r1.statusCode, 405);
  const r2 = mockRes(); await ytHandler(mockReq(), r2, { fetch: async () => { throw new Error("no"); } });
  assert.equal(r2.statusCode, 401);
  assert.equal(r2.json().error, "YOUTUBE_NOT_CONNECTED");
});

test("YouTube import paginates into channel entities + follows edges, without leaking the token", async () => {
  const calls = [];
  const fetch = async (url, init) => {
    calls.push({ url, auth: init.headers.Authorization });
    const tok = new URL(url).searchParams.get("pageToken");
    return jsonResp(200, tok ? subsPage(50, 3, undefined, 53) : subsPage(0, 50, "P2", 53));
  };
  const res = mockRes();
  await ytHandler(sessionReq({ google: googleConn }, { maxPages: 4, maxItems: 200 }), res, { fetch });
  const j = res.json();
  assert.equal(res.statusCode, 200);
  assert.equal(calls.length, 2);
  assert.ok(calls.every((c) => c.auth === "Bearer AT-google-secret"));
  assert.ok(calls[0].url.includes("mine=true") && calls[0].url.includes("part=snippet"));
  assert.deepEqual([j.ok, j.schema, j.totalFetched, j.totalResults, j.pagesFetched, j.hasMore, j.capReason, j.pausedAfter, j.nextPageToken], [true, "entity.v1", 53, 53, 2, false, null, null, null]);
  assert.equal(j.entities.length, 53);
  assert.ok(j.entities.every((e) => e.kind === "channel" && e.platform === "youtube"));
  assert.ok(j.edges.every((e) => e.kind === "follows" && e.src === "me" && e.evidence_url.startsWith("https://www.youtube.com/channel/UC")));
  assert.ok(!res.body.includes("AT-google-secret"));
});

test("YouTube import stops at maxPages / maxItems and says which cap hit", async () => {
  let n = 0;
  const fetch = async () => jsonResp(200, subsPage((n++) * 50, 50, `P${n + 1}`));
  const res = mockRes();
  await ytHandler(sessionReq({ google: googleConn }, { maxPages: 2, maxItems: 500 }), res, { fetch });
  let j = res.json();
  assert.deepEqual([j.pagesFetched, j.totalFetched, j.hasMore, j.capReason, j.pausedAfter, j.nextPageToken], [2, 100, true, "maxPages", 100, "P3"]);

  n = 0;
  const res2 = mockRes();
  await ytHandler(sessionReq({ google: googleConn }, { maxPages: 10, maxItems: 70 }), res2, { fetch });
  j = res2.json();
  assert.deepEqual([j.pagesFetched, j.totalFetched, j.hasMore, j.capReason, j.pausedAfter], [2, 70, true, "maxItems", 70]);

  // Caps are clamped server-side.
  n = 0;
  const res3 = mockRes();
  await ytHandler(sessionReq({ google: googleConn }, { maxPages: 999, maxItems: 99999 }), res3, { fetch });
  j = res3.json();
  assert.ok(j.pagesFetched <= yt.MAX_PAGES_CAP && j.totalFetched <= yt.MAX_ITEMS_CAP);
  assert.equal(j.totalFetched, yt.MAX_ITEMS_CAP);
});

test("YouTube import maps upstream failures and keeps partial results", async () => {
  const run = async (fetch) => { const r = mockRes(); await ytHandler(sessionReq({ google: googleConn }), r, { fetch }); return r; };
  let r = await run(async () => jsonResp(403, { error: {} }));
  assert.deepEqual([r.statusCode, r.json().error, r.json().connect], [403, "YOUTUBE_SCOPE_REQUIRED", yt.CONNECT_URL]);
  r = await run(async () => jsonResp(401, {}));
  assert.equal(r.json().error, "YOUTUBE_SCOPE_REQUIRED");
  r = await run(async () => jsonResp(429, {}));
  assert.deepEqual([r.statusCode, r.json().error], [429, "YOUTUBE_RATE_LIMITED"]);
  r = await run(async () => jsonResp(500, {}));
  assert.deepEqual([r.statusCode, r.json().error], [502, "YOUTUBE_API_ERROR"]);
  r = await run(async () => { throw new Error("offline"); });
  assert.equal(r.statusCode, 502);
  let k = 0;
  r = await run(async () => (k++ === 0 ? jsonResp(200, subsPage(0, 50, "P2")) : jsonResp(500, {})));
  assert.equal(r.statusCode, 200);
  assert.equal(r.json().totalFetched, 50);
});

// ---- Takeout + pasted profiles ----------------------------------------------------------------------------------------
const TAKEOUT = "﻿Channel Id,Channel Url,Channel Title\nUCabcdefghijklmnopqrstuv,http://www.youtube.com/channel/UCabcdefghijklmnopqrstuv,\"Motion, Notes\"\nUCzyxwvutsrqponmlkjihgfe,http://www.youtube.com/channel/UCzyxwvutsrqponmlkjihgfe,Type Lab\nbadrow,,Nope\n";

test("Takeout subscriptions.csv becomes followed channels (https, quoted titles, junk rows skipped)", async () => {
  assert.ok(E.isTakeoutSubscriptions(TAKEOUT));
  const g = E.parseTakeoutSubscriptions(TAKEOUT, { now: NOW_ISO });
  assert.equal(g.entities.length, 2);
  assert.equal(g.entities[0].label, "Motion, Notes");
  assert.ok(g.entities.every((e) => e.url.startsWith("https://www.youtube.com/channel/UC")));
  assert.ok(g.edges.every((e) => e.kind === "follows" && e.src === "me"));

  assert.equal(sniffImport(TAKEOUT, { name: "subscriptions.csv" }), "takeout");
  const store = memStore();
  const r = await ingestText(TAKEOUT, { store, name: "subscriptions.csv", now: NOW_ISO });
  assert.deepEqual([r.ok, r.kind, r.entities, r.follows], [true, "takeout", 2, 2]);
  assert.equal(store.s.graphs.length, 1);
  assert.equal(store.s.bookmarks.length, 0);
  // Follows-only success points at the Makers lens instead of an empty atlas.
  assert.equal(isFollowsOnly(r), true);
  const sum = summarizeResults([r]);
  assert.deepEqual([sum.ok, sum.bookmarks, sum.follows, isFollowsOnly(sum)], [true, 0, 2, true]);
  assert.equal(MAKERS_HREF, "/atlas?lens=makers");
  assert.equal(isFollowsOnly({ ok: true, bookmarks: 3, follows: 2 }), false);
  assert.equal(isFollowsOnly({ ok: false, follows: 2 }), false);
  assert.equal(isFollowsOnly({ ok: true, n: 4, follows: true }), true, "YouTube subscription batches are follows");
  assert.equal(isFollowsOnly({ ok: true, n: 0, follows: true }), false);

  const other = await ingestText("a,b,c\n1,2,3\n", { store: memStore(), name: "other.csv" });
  assert.deepEqual([other.ok, other.kind], [false, "csv-unsupported"]);
});

test("profile refs: URLs become follows, bare @handles are never guessed", () => {
  assert.deepEqual(E.parseProfileRef("https://github.com/ada"), { platform: "github", handle: "ada", kind: "person", url: "https://github.com/ada" });
  assert.equal(E.parseProfileRef("youtube.com/@typelab").platform, "youtube");
  assert.equal(E.parseProfileRef("https://www.youtube.com/channel/UCabcdefghijklmnopqrstuv").handle, "UCabcdefghijklmnopqrstuv");
  assert.equal(E.parseProfileRef("https://twitter.com/craftnotes").url, "https://x.com/craftnotes");
  assert.equal(E.parseProfileRef("https://github.com/topics"), null);
  assert.equal(E.parseProfileRef("https://x.com/home"), null);
  assert.equal(E.parseProfileRef("@ada").ambiguous, true);
  assert.equal(E.parseProfileRef("@ada", { platform: "github" }).url, "https://github.com/ada");

  const g = E.parsePastedRefs("https://github.com/ada @someone https://x.com/craftnotes https://example.com/post https://github.com/ada", { now: NOW_ISO });
  assert.equal(g.edges.filter((e) => e.kind === "follows").length, 2);
  assert.equal(g.skipped.ambiguous, 1);
  assert.equal(g.artifacts.length, 1);
  assert.throws(() => E.parsePastedRefs(LI_CSV), (e) => e.code === "PRIVATE_DATA_REFUSED");
});

test("pasting into the Import Sheet stores follows and saves separately", async () => {
  const store = memStore();
  const r = await ingestText("https://github.com/ada\nhttps://example.com/essay\n@maybe", { store, now: NOW_ISO });
  assert.equal(r.ok, true);
  assert.equal(r.kind, "refs");
  assert.deepEqual([r.follows, r.bookmarks, r.skipped], [1, 1, 1]);
  assert.equal(store.s.bookmarks.length, 1);
  assert.equal(store.s.bookmarks[0].url, "https://example.com/essay");
  const bare = await ingestText("@only", { store: memStore() });
  assert.equal(bare.ok, false);
  assert.match(bare.message, /ambiguous/);
  assert.equal((await ingestText("   ", { store: memStore() })).kind, "empty");
});

test("bare @handle picker: preview separates declared follows, links and unresolved handles", () => {
  const txt = "https://github.com/ada @grace https://example.com/essay @bad.handle! @typelab";
  const p0 = previewPaste(txt);
  assert.equal(p0.kind, "refs");
  assert.deepEqual(p0.declared.map((r) => r.url), ["https://github.com/ada"]);
  assert.deepEqual(p0.links, ["https://example.com/essay"]);
  assert.deepEqual(p0.unresolved, ["grace", "bad.handle!", "typelab"]);
  assert.equal(p0.resolved.length, 0);
  const gh = previewPaste(txt, { platform: "github" });
  assert.deepEqual(gh.resolved.map((r) => r.url), ["https://github.com/grace", "https://github.com/typelab"]);
  assert.deepEqual(gh.unresolved, ["bad.handle!"]);
  // A handle that cannot exist on the chosen platform stays unresolved (X handles have no dots, max 15 chars).
  assert.equal(E.parseProfileRef("@a.b", { platform: "x" }).ambiguous, true);
  assert.equal(E.parseProfileRef("@a.b", { platform: "youtube" }).url, "https://www.youtube.com/@a.b");
  // Generic CSV and private exports never reach the preview rows.
  assert.equal(previewPaste("a,b,c\n1,2,3\n").kind, "csv-unsupported");
  const priv = previewPaste(LI_CSV);
  assert.equal(priv.kind, "private");
  assert.equal(priv.declared.length + priv.links.length + priv.unresolved.length, 0);
});

test("bare @handle picker: ingestText with a platform follows the handles, without one it skips them", async () => {
  const store = memStore();
  const r = await ingestText("@ada @grace https://x.com/craftnotes", { store, platform: "x", now: NOW_ISO });
  assert.equal(r.ok, true);
  assert.deepEqual([r.follows, r.bookmarks, r.skipped], [3, 0, 0]);
  assert.ok(store.s.graphs.flatMap((g) => g.entities).some((e) => e.id === "x:ada"));
  const none = await ingestText("@ada @grace", { store: memStore(), now: NOW_ISO });
  assert.deepEqual([none.ok, none.skipped], [false, 2]);
  assert.match(none.message, /pick X, YouTube or GitHub/);
  assert.equal((await ingestText("@ada", { store: memStore(), platform: "linkedin" })).ok, false);
  assert.equal((await ingestText("a,b,c\n1,2,3\n", { store: memStore(), platform: "x" })).kind, "csv-unsupported");
});

// ---- multi-source sample + Makers lens --------------------------------------------------------------------------------
test("one-click sample loads X, GitHub, YouTube and web saves plus channel follows", async () => {
  const store = memStore();
  const r = await loadSample(store, { now: NOW_ISO });
  assert.equal(r.ok, true);
  const sources = new Set(store.s.bookmarks.map((b) => E.attribute(b).artifact.source));
  for (const s of ["x", "github", "youtube", "web"]) assert.ok(sources.has(s), `sample covers ${s}`);
  assert.ok(store.s.graphs[0].edges.length >= 2);
  assert.equal(r.follows, store.s.graphs[0].edges.length);
  assert.ok(store.s.graphs[0].edges.every((e) => e.evidence_url.startsWith("https://www.youtube.com/channel/UC")), "channel ids resolve to /channel/ URLs, not /@handles");
});

test("Makers lens groups by proven maker across sources and explains every Unplaced item", () => {
  const s = multiSourceSample({ importedAt: NOW_ISO });
  const all = groupMakers({ bookmarks: s.bookmarks, entities: s.graph.entities, edges: s.graph.edges });
  assert.deepEqual(LENS_SOURCES.map((x) => x.id), ["all", "x", "github", "youtube", "web"]);
  for (const src of ["x", "github", "youtube", "web"]) assert.ok(all.counts.bySource[src].makers > 0, `makers from ${src}`);
  assert.ok(all.makers.every((m) => m.kind !== "repo"));
  assert.ok(all.makers.some((m) => m.followed && m.platform === "youtube"));
  assert.equal(all.counts.total, all.counts.placed + all.counts.unplaced);
  assert.equal(all.counts.unplaced, 2);
  assert.ok(all.counts.unplacedPct > 0 && all.counts.unplacedPct < 15);
  assert.ok(all.unplaced.every((u) => u.reason && u.why === whyUnplaced(u.reason)));
  assert.deepEqual(all.unplaced.map((u) => u.reason).sort(), ["no-proof-url", "video-without-channel"]);

  const ghOnly = groupMakers({ bookmarks: s.bookmarks, entities: s.graph.entities, edges: s.graph.edges }, { source: "github" });
  assert.ok(ghOnly.makers.length > 0 && ghOnly.makers.every((m) => m.source === "github"));
  assert.equal(ghOnly.counts.unplaced, 0);

  // Exact invariants of the default demo (loadSample → multiSourceSample): 22 saves, 21 makers, and 23 lens cards
  // (21 maker cards + 2 Unplaced cards). A change here is a product change, not drift.
  assert.equal(s.bookmarks.length, 22);
  assert.equal(all.counts.total, 22);
  assert.equal(all.makers.length, 21);
  assert.equal(all.counts.makers, 21);
  assert.equal(all.makers.length + all.unplaced.length, 23);
  assert.equal(all.counts.followed, 3);

  // Legacy sample X rows have no status URL, so nothing is credited by guesswork: 100% Unplaced, never the default demo.
  const legacy = sampleBookmarks();
  assert.ok(legacy.length > 0);
  assert.ok(legacy.every((b) => classifyUnplaced(b) === "no-proof-url"));
  const lg = groupMakers({ bookmarks: legacy, entities: [], edges: [] });
  assert.deepEqual([lg.makers.length, lg.counts.unplaced, lg.counts.unplacedPct], [0, legacy.length, 100]);
  assert.equal(classifyUnplaced(null), "no-proof-url");
});

test("Makers lens shares the atlas search: name/platform keeps the maker, title narrows its work", () => {
  const s = multiSourceSample({ importedAt: NOW_ISO });
  const all = groupMakers({ bookmarks: s.bookmarks, entities: s.graph.entities, edges: s.graph.edges });
  assert.equal(filterMakers(all, ""), all);
  assert.equal(filterMakers(all, "   "), all);

  const m = all.makers.find((x) => x.artifacts.length > 0);
  const byName = filterMakers(all, m.label.toUpperCase());
  const hit = byName.makers.find((x) => x.id === m.id);
  assert.ok(hit, "case-insensitive maker-name match");
  assert.equal(hit.artifacts.length, m.artifacts.length, "a matching maker keeps all of its work");

  const yt = filterMakers(all, "youtube");
  assert.ok(yt.makers.length > 0 && yt.makers.every((x) => x.platform === "youtube" || x.artifacts.length > 0));

  const t = m.artifacts[0].title;
  const byTitle = filterMakers(all, t);
  assert.ok(byTitle.makers.every((x) => x.artifacts.length > 0));
  assert.ok(byTitle.makers.some((x) => x.artifacts.some((a) => a.title === t)));

  const none = filterMakers(all, "zz-no-such-maker-zz");
  assert.deepEqual([none.makers.length, none.unplaced.length], [0, 0]);
  assert.equal(none.counts, all.counts, "counts describe the whole lens, not the search");
  assert.equal(all.makers.length, 21, "filtering never mutates the source view");
});

// ---- toEntityV1 bridge ------------------------------------------------------------------------------------------------
test("toEntityV1 maps trace graphs to repo entities and attributed artifacts without inventing owners", () => {
  const graph = {
    nodes: [
      { id: "r1", type: "repo", label: "a", url: "https://github.com/kvn/a" },
      { id: "b", type: "repo", label: "b" },
      { id: "s1", type: "site", label: "Site", url: "https://kvn.example/a", repo: "kvn/a" },
      { id: "v1", type: "video", label: "Clip" },
    ],
    edges: [],
  };
  const out = toEntityV1(graph, { now: NOW_ISO });
  assert.equal(out.schema, "entity.v1");
  const repos = out.entities.filter((e) => e.kind === "repo");
  assert.deepEqual(repos.map((e) => [e.id, e.url ?? undefined]), [["github:kvn/a", "https://github.com/kvn/a"], ["github:b", undefined]]);
  const site = out.artifacts.find((a) => a.url === "https://kvn.example/a");
  assert.equal(site.made_by, "github:kvn/a");
  assert.equal(site.source, "web");
  const clip = out.artifacts.find((a) => a.kind === "video");
  assert.equal(clip.made_by, "unattributed");
  assert.equal(clip.source, "trace");
});
