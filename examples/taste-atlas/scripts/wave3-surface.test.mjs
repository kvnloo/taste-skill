// Wave 3 surface budget: exactly 2 primary views (Atlas, Library), at most 2 overlays (Import Sheet, Focus Drawer),
// /history and /boards folded into Library, shared shell state, and the Library filter/sort model.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const mem = new Map();
globalThis.localStorage = {
  getItem: (k) => (mem.has(k) ? mem.get(k) : null),
  setItem: (k, v) => { mem.set(k, String(v)); },
  removeItem: (k) => { mem.delete(k); },
  clear: () => mem.clear(),
};
const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

const { VIEWS, OVERLAYS, viewOf } = await import("../src/nav.js");
const SS = await import("../src/shell-state.js");
const { visibleRows } = await import("../src/library-view.js");
const M = await import("../src/library-model.js");
const S = await import("../src/bookmark-store.js");
const { multiSourceSample } = await import("../src/sample-bookmarks.js");
const { conflictChoices } = await import("../src/taste-account.js");

test("VIEWS === 2 and OVERLAYS <= 2, frozen", () => {
  assert.equal(VIEWS.length, 2);
  assert.deepEqual(VIEWS.map((v) => v[0]), ["atlas", "library"]);
  assert.ok(OVERLAYS.length <= 2);
  assert.deepEqual([...OVERLAYS], ["import-sheet", "focus-drawer"]);
  assert.ok(Object.isFrozen(VIEWS) && Object.isFrozen(OVERLAYS));
  assert.throws(() => { "use strict"; VIEWS.push(["x", "/x", "X"]); });
  assert.ok(!VIEWS.some((v) => /history|boards/.test(v[1])), "no /history or /boards in the primary nav");
});

test("viewOf folds the retired routes into Library and leaves live session boards alone", () => {
  for (const p of ["/library", "/history", "/boards"]) assert.equal(viewOf(p, ""), "library", p);
  assert.equal(viewOf("/atlas", "?view=library"), "library");
  assert.equal(viewOf("/atlas", ""), "atlas");
  assert.equal(viewOf("/atlas", "?lens=makers"), "atlas");
  assert.equal(viewOf("/s/abc123/", ""), "boards");
  assert.equal(viewOf("/onboard", ""), "onboard");
});

test("history.html and boards.html redirect into /atlas?view=library; live board.html is untouched", () => {
  for (const f of ["history.html", "boards.html"]) {
    const h = read(f);
    assert.match(h, /\/atlas\?view=library/);
    assert.match(h, /location\.replace/);
    assert.doesNotMatch(h, /<script[^>]+src=/, "no page script left behind");
  }
  assert.match(read("board.html"), /board\.js/, "session boards (/s/:id) still use board.js");
});

test("parseState / buildSearch: defaults omitted, unknown params (film) kept, legacy paths normalised", () => {
  const s = SS.parseState("?view=library&lens=makers&focus=x:craftnotes&c=sample&src=github&sort=maker&tab=projects", "/atlas");
  assert.deepEqual({ ...s }, { view: "library", lens: "makers", focus: "x:craftnotes", collection: "sample", source: "github", sort: "maker", tab: "projects", q: "" });
  assert.equal(SS.parseState("", "/library").view, "library");
  assert.equal(SS.parseState("", "/history").view, "library");
  assert.equal(SS.parseState("", "/boards").view, "library");
  assert.equal(SS.parseState("?view=bogus&lens=zzz&sort=nope&tab=nah", "/atlas").view, "atlas");
  assert.equal(SS.parseState("?sort=nope", "/atlas").sort, "newest");
  assert.equal(SS.buildSearch(SS.parseState("", "/atlas"), ""), "", "all defaults leave a clean URL");
  assert.equal(SS.buildSearch({ ...SS.DEFAULTS, view: "library" }, "?film=1&deck=2"), "?film=1&deck=2&view=library");
  assert.equal(SS.buildSearch({ ...SS.DEFAULTS }, "?view=library&focus=a"), "");
  assert.equal(SS.isFilm("?film=1"), true);
  assert.equal(SS.isFilm("?film=0"), false);
});

test("createShellState writes the URL, never for q, and notifies subscribers", () => {
  const writes = [];
  const loc = { search: "", pathname: "/library", hash: "" };
  const hist = { state: null, pushState: (_s, _t, u) => writes.push(["push", u]), replaceState: (_s, _t, u) => writes.push(["replace", u]) };
  const shell = SS.createShellState({ location: loc, history: hist, listen: false });
  assert.equal(shell.state.view, "library", "/library path starts in Library");
  const seen = [];
  shell.subscribe((n) => seen.push(n.q || n.focus || n.lens));
  shell.set({ q: "grid" });
  assert.equal(writes.length, 0, "a search change never touches the URL");
  shell.set({ lens: "makers", focus: "x:craftnotes" });
  assert.equal(writes.at(-1)[1], "/atlas?view=library&lens=makers&focus=x%3Acraftnotes", "path normalised to /atlas, view kept");
  assert.match(writes.at(-1)[1], /^\/atlas\?/);
  assert.equal(shell.set({ lens: "makers" }).lens, "makers");
  const n = writes.length;
  shell.set({ lens: "makers" });
  assert.equal(writes.length, n, "no-op set does not write");
  shell.set({ nonsense: 1 });
  assert.equal(shell.state.nonsense, undefined);
  assert.ok(seen.length >= 2);
  shell.destroy();
});

async function seed() {
  mem.clear();
  const s = multiSourceSample({ importedAt: "2026-12-01T00:00:00.000Z" });
  await S.upsertBookmarks(s.bookmarks);
  await S.upsertGraph(s.graph);
  return s;
}
const rowsOf = async () => {
  const g = await S.loadGraph();
  return M.libraryRows({ bookmarks: g.bookmarks, projects: await S.listProjects(), entities: g.entities, edges: g.edges });
};

test("visibleRows: tab, source, collection, search and sort compose", async () => {
  await seed();
  const p = await S.saveProject({ title: "Grid experiment", collections: ["studies"] });
  const rows = await rowsOf();
  assert.ok(rows.length > 10);
  assert.equal(visibleRows(rows, { tab: "projects" }).length, 1);
  assert.equal(visibleRows(rows, { tab: "projects" })[0].id, p.id);
  assert.equal(visibleRows(rows, { tab: "saved" }).length, rows.length - 1);
  assert.equal(visibleRows(rows, { collection: "studies" }).length, 1);
  assert.ok(visibleRows(rows, { collection: "sample" }).length >= rows.length - 1, "legacy tags became the sample collection");
  const gh = visibleRows(rows, { source: "github" });
  assert.ok(gh.length > 0 && gh.every((r) => r.source === "github"));
  assert.equal(visibleRows(rows, { q: "grid experiment" }).some((r) => r.id === p.id), true);
  assert.equal(visibleRows(rows, { q: "zzzz-no-such" }).length, 0);
  const newest = visibleRows(rows, { sort: "newest" }).map((r) => r.ts || "");
  assert.deepEqual(newest, [...newest].sort().reverse(), "Newest is chronological, descending");
  const oldest = visibleRows(rows, { sort: "oldest" }).map((r) => r.ts || "");
  assert.deepEqual(oldest.filter(Boolean), [...oldest.filter(Boolean)].sort());
  assert.deepEqual(M.SORT_MODES, ["newest", "oldest", "maker", "technique"]);
});

test("setFollow / isFollowing: follow needs a public proof url, unfollow removes only the follow edge", async () => {
  await seed();
  assert.equal(await S.isFollowing("x:craftnotes"), false);
  assert.equal((await S.setFollow("x:craftnotes", true)).status, "following");
  assert.equal(await S.isFollowing("x:craftnotes"), true);
  const edge = (await S.listEdges({ kind: "follows" })).find((e) => e.dst === "x:craftnotes");
  assert.ok(edge.evidence_url.startsWith("https://"), "follow edge carries evidence");
  assert.equal((await S.setFollow("nope:nobody", true)).status, "missing");
  assert.equal((await S.setFollow("x:craftnotes", false)).status, "unfollowed");
  assert.equal(await S.isFollowing("x:craftnotes"), false);
  assert.ok((await S.listEdges({ kind: "made_by" })).length > 0, "made_by edges untouched");
});

test("conflictChoices names the accounts and never offers a silent merge", () => {
  const a = conflictChoices({ status: "conflict", provider: "github", accountId: "2", handle: "bob", existing: { provider: "github", accountId: "1", handle: "alice" } });
  assert.match(a.text, /Nothing was merged/);
  assert.deepEqual(a.choices.map((c) => c[0]), ["separate", "replace"]);
  const b = conflictChoices({ status: "owned-elsewhere", provider: "google", accountId: "9", handle: "carol" });
  assert.match(b.text, /another library/);
  assert.deepEqual(b.choices.map((c) => c[0]), ["switch", "separate"]);
  for (const c of [a, b]) assert.ok(!c.choices.some((x) => /merge|combine/i.test(x[0])));
});
