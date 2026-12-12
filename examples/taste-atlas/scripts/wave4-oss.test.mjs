// Wave 4A Open Source & Public Context: canonical github.com repo links only, public facts only, and the zero-probing boundary.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

const mem = new Map();
globalThis.localStorage = {
  getItem: (k) => (mem.has(k) ? mem.get(k) : null),
  setItem: (k, v) => { mem.set(k, String(v)); },
  removeItem: (k) => { mem.delete(k); },
  clear: () => mem.clear(),
};
const root = new URL("..", import.meta.url).pathname;
const { githubRepoLinks, buildFocus } = await import("../src/focus-drawer.js");
const { VIEWS, OVERLAYS } = await import("../src/nav.js");
const S = await import("../src/bookmark-store.js");
const { multiSourceSample } = await import("../src/sample-bookmarks.js");

test("githubRepoLinks: canonical repo URLs give exactly four deterministic links", () => {
  const r = githubRepoLinks("https://github.com/pmndrs/zustand");
  assert.equal(r.key, "pmndrs/zustand");
  assert.deepEqual(r.links.map((l) => l.label), ["Repo", "Issues", "Pull requests", "Contributing"]);
  assert.deepEqual(r.links.map((l) => l.url), [
    "https://github.com/pmndrs/zustand",
    "https://github.com/pmndrs/zustand/issues",
    "https://github.com/pmndrs/zustand/pulls",
    "https://github.com/pmndrs/zustand/blob/HEAD/CONTRIBUTING.md",
  ]);
  for (const ok of ["https://github.com/pmndrs/zustand/", "https://www.github.com/pmndrs/zustand", "https://github.com/pmndrs/zustand.git", "https://github.com/pmndrs/zustand/issues/12", "https://github.com/pmndrs/zustand/tree/main/src?x=1#y"]) {
    assert.equal(githubRepoLinks(ok)?.links[0].url, "https://github.com/pmndrs/zustand", ok);
  }
});

test("githubRepoLinks: profiles, site pages, spoofed hosts and tricks are rejected", () => {
  for (const bad of [
    "https://github.com/pmndrs", "https://github.com/pmndrs/", "https://github.com/", "https://github.com",
    "https://github.com/orgs/pmndrs/people", "https://github.com/settings/profile", "https://github.com/topics/react", "https://github.com/sponsors/ada",
    "https://github.com/pmndrs/zustand/secret/deep", "https://github.com/pmndrs/..", "https://github.com/-bad/repo", "https://github.com/a b/repo",
    "http://github.com/pmndrs/zustand",
    "https://github.com.evil.example/pmndrs/zustand", "https://evilgithub.com/pmndrs/zustand", "https://notgithub.com/a/b", "https://github.io/a/b",
    "https://gist.github.com/a/b", "https://raw.githubusercontent.com/a/b/main/x", "https://gitlab.com/a/b",
    "https://user:pw@github.com/a/b", "https://github.com:8443/a/b", "https://github.com@evil.example/a/b",
    "javascript:alert(1)", "data:text/html,x", "//github.com/a/b", "github.com/a/b", "", null, undefined, 42,
  ]) assert.equal(githubRepoLinks(bad), null, String(bad));
});

const maker = { id: "github:acme", kind: "company", platform: "github", handle: "acme", label: "Acme", url: "https://github.com/acme" };
const repoEnt = { id: "github:acme/widgets", kind: "repo", platform: "github", handle: "acme/widgets", label: "acme/widgets", url: "https://github.com/acme/widgets" };
const bm = (id, url, extra = {}) => ({ id, url, title: `t-${id}`, sourceApp: "github", technique: "x", createdAt: "2026-11-01T00:00:00.000Z", ...extra });
const edgesOf = (...pairs) => pairs.map(([kind, src, dst]) => ({ kind, src, dst }));

test("maker focus: oss repos come only from this maker's own graph and saves, deduped, with validated links", () => {
  const d = {
    bookmarks: [bm("b1", "https://github.com/acme/widgets"), bm("b2", "https://github.com/acme"), bm("b3", "https://github.com.evil.example/acme/trap"), bm("b4", "https://github.com/other/thing")],
    entities: [maker, repoEnt],
    edges: edgesOf(["maintains", "github:acme", "github:acme/widgets"], ["made_by", "b1", "github:acme"], ["made_by", "b2", "github:acme"], ["made_by", "b3", "github:acme"]),
    projects: [], identities: [],
  };
  const f = buildFocus("github:acme", d);
  assert.equal(f.kind, "maker");
  assert.equal(f.entityKind, "company");
  assert.deepEqual(f.oss.repos.map((r) => r.key), ["acme/widgets"], "profile, spoofed host and other owners are excluded; edge + save dedupe");
  assert.equal(f.oss.repos[0].savedId, "b1");
  assert.ok(f.oss.repos[0].links.every((l) => l.url.startsWith("https://github.com/acme/widgets")));
  assert.ok(!JSON.stringify(f.oss).includes("evil.example"));
});

test("oss context also carries the user's own projects and other works, from the real sample library", async () => {
  mem.clear();
  const s = multiSourceSample({ importedAt: "2026-12-01T00:00:00.000Z" });
  await S.upsertBookmarks(s.bookmarks);
  await S.upsertGraph(s.graph);
  const p = await S.saveProject({ title: "Pmndrs study" });
  const g = await S.loadGraph();
  const gh = g.bookmarks.find((b) => b.id === "gh-msample-1");
  assert.ok(gh, "sample star exists");
  await S.addInspiration(p.id, gh.id);
  const d = { bookmarks: (await S.loadGraph()).bookmarks, entities: g.entities, edges: (await S.loadGraph()).edges, projects: await S.listProjects(), identities: await S.listIdentities() };
  const art = buildFocus(gh.id, d);
  assert.equal(art.kind, "artifact");
  assert.ok(art.oss.repos.length >= 1 && art.oss.repos.every((r) => r.links.every((l) => l.url.startsWith("https://github.com/"))), "a starred repo gets repo links");
  assert.deepEqual(art.oss.projects.map((x) => x.id), [p.id], "your project inspired by this artifact");
  const mk = buildFocus(art.maker.id, d);
  assert.ok(mk.oss.projects.some((x) => x.id === p.id), "and by its maker");
  assert.ok(Array.isArray(mk.oss.otherWorks));
  const x = buildFocus("x:craftnotes", d);
  assert.deepEqual(x.oss.repos, [], "a maker with no public repo shows none, never a guess");
});

test("oss model has no relationship fields", () => {
  const d = { bookmarks: [bm("b1", "https://github.com/acme/widgets")], entities: [maker], edges: edgesOf(["made_by", "b1", "github:acme"]), projects: [], identities: [] };
  const text = JSON.stringify(buildFocus("github:acme", d).oss);
  assert.ok(!/warm|outreach|intro|mutual|crm|nexus|score|readiness/i.test(text));
});

// ---- zero-probing boundary --------------------------------------------------------------------------------------------
const walk = (dir) => readdirSync(dir).flatMap((n) => { const p = join(dir, n); return statSync(p).isDirectory() ? walk(p) : /\.(js|mjs|css|html)$/.test(n) ? [p] : []; });
const PROBE = /localhost|127\.0\.0\.1|tailscale|ts\.net/i;

test("src/ has zero localhost / 127.0.0.1 / tailscale / ts.net", () => {
  const hits = walk(join(root, "src")).filter((f) => PROBE.test(readFileSync(f, "utf8")));
  assert.deepEqual(hits.map((f) => f.replace(root, "")), []);
});

test("api/: those names appear only in the existing OAuth dev-origin helpers, never next to a network or navigation sink", () => {
  const SINK = /\b(fetch|WebSocket|EventSource|XMLHttpRequest|sendBeacon|connect|request|get|post)\s*\(|location\.|window\.open|redirect/i;
  const hits = [];
  for (const f of walk(join(root, "api"))) {
    readFileSync(f, "utf8").split("\n").forEach((line, i) => { if (PROBE.test(line)) hits.push({ f: f.replace(root, ""), line: line.trim(), i: i + 1 }); });
  }
  const allowed = new Set(["api/_lib/auth.js", "api/auth/session.js", "api/auth/providers.js"]) // pre-existing: local dev-origin detection for sign-in cookies, string comparison only;
  assert.ok(hits.every((h) => allowed.has(h.f)), `unexpected files: ${hits.filter((h) => !allowed.has(h.f)).map((h) => h.f)}`);
  assert.deepEqual(hits.filter((h) => SINK.test(h.line) && !/new URL\(/.test(h.line) && !/hostname|\.host\b/.test(h.line)), [], "no probe target is ever passed to a network sink");
});

test("the handoff and drawer sources open no connection and navigate nowhere on their own", () => {
  const NET = /\bfetch\s*\(|WebSocket|EventSource|XMLHttpRequest|sendBeacon|location\s*\.\s*(href|assign|replace)\s*=|location\.(assign|replace)\s*\(|window\.open|import\s*\(\s*["'`]http/;
  for (const f of ["src/handoff.js", "src/focus-drawer.js"]) assert.ok(!NET.test(readFileSync(join(root, f), "utf8")), `${f} has no network or navigation sink`);
  const lens = readFileSync(join(root, "src/makers-lens.js"), "utf8");
  assert.ok(!NET.test(lens), "makers-lens.js has no network or navigation sink");
});

test("export and copy are explicit user actions: no listener calls them on load", () => {
  const drawer = readFileSync(join(root, "src/focus-drawer.js"), "utf8");
  const lens = readFileSync(join(root, "src/makers-lens.js"), "utf8");
  assert.match(drawer, /b\.addEventListener\("click"[\s\S]*?handoffText/);
  assert.match(lens, /data-act": "export-maker-ids"[\s\S]*?onclick[\s\S]*?downloadHandoff/);
  assert.ok(!/(DOMContentLoaded|setInterval|requestAnimationFrame)[^\n]*downloadHandoff/.test(lens), "never auto-exported");
});

test("surface budget unchanged: VIEWS === 2 and at most 2 overlays", () => {
  assert.equal(VIEWS.length, 2);
  assert.deepEqual(VIEWS.map((v) => v[0]), ["atlas", "library"]);
  assert.ok(OVERLAYS.length <= 2);
  assert.deepEqual([...OVERLAYS], ["import-sheet", "focus-drawer"]);
});

test("film isolation: ?film=1 neither mounts the drawer nor loads the handoff export path", () => {
  const lens = readFileSync(join(root, "src/makers-lens.js"), "utf8");
  assert.match(lens, /isFilm\(\)\s*\|\|\s*document\.getElementById\("ta-lens"\)/, "lens mount stays a no-op under film");
  assert.match(readFileSync(join(root, "src/focus-drawer.js"), "utf8"), /isFilm\(/);
});
