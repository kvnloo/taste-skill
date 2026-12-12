// Wave 3 explicit library ownership: multi-provider attach, conflicting account switch (never silently merged),
// disconnect keeps saves, sign-out boundary, library clear/delete. Plus the session API additions.
import test from "node:test";
import assert from "node:assert/strict";

const mem = new Map();
globalThis.localStorage = {
  getItem: (k) => (mem.has(k) ? mem.get(k) : null),
  setItem: (k, v) => { mem.set(k, String(v)); },
  removeItem: (k) => { mem.delete(k); },
  clear: () => mem.clear(),
};

const Meta = await import("../src/library-meta.js");
const O = await import("../src/library-ownership.js");
const S = await import("../src/bookmark-store.js");
const { multiSourceSample } = await import("../src/sample-bookmarks.js");

const session = (conns) => ({ connections: Object.fromEntries(Object.entries(conns).map(([p, [accountId, handle]]) => [p, { provider: p, accountId, handle }])) });
async function reset() { mem.clear(); Meta._resetMeta(); }
async function seed() {
  const s = multiSourceSample({ importedAt: "2026-12-01T00:00:00.000Z" });
  await S.upsertBookmarks(s.bookmarks);
  await S.upsertGraph(s.graph);
  return s;
}
const fakeFetch = (log, ok = true) => async (url, init) => { log.push({ url, method: init?.method }); return { ok, json: async () => ({ authenticated: false, connections: {} }) }; };

test("1. multi-provider attach: each sign-in attaches (provider, accountId) to the active library, never to a new one", async () => {
  await reset();
  const r = O.syncSession(session({ github: ["g1", "octo"], google: ["y1", "me"], x: ["x1", "xme"] }));
  assert.deepEqual(r.attached.map((a) => a.provider).sort(), ["github", "google", "x"]);
  assert.equal(r.pending.length, 0);
  const lib = Meta.getLibrary();
  assert.equal(lib.libraryId, "local-default");
  assert.equal(lib.attachedAccounts.length, 3);
  assert.ok(lib.attachedAccounts.every((a) => a.attachedAt && a.accountId));
  assert.equal(Meta.listLibraries().length, 1);
  // Same accounts again: idempotent.
  assert.equal(O.syncSession(session({ github: ["g1", "octo2"] })).already.length, 1);
  assert.equal(Meta.getLibrary().attachedAccounts.length, 3);
});

test("2. conflicting account switch is surfaced as a choice and never silently merged", async () => {
  await reset();
  await seed();
  O.syncSession(session({ github: ["g1", "octo"] }));
  const before = (await S.listBookmarks()).length;
  const r = O.syncSession(session({ github: ["g2", "someone-else"] }));
  assert.equal(r.attached.length, 0);
  assert.equal(r.pending.length, 1);
  assert.equal(r.pending[0].status, "conflict");
  assert.equal(r.pending[0].existing.accountId, "g1");
  // Nothing changed behind the person's back.
  assert.equal(Meta.getLibrary().attachedAccounts.find((a) => a.provider === "github").accountId, "g1");
  assert.equal(Meta.listLibraries().length, 1);
  // "separate" creates a NEW empty library; the original keeps its saves.
  const res = O.settlePending("separate", r.pending[0]);
  assert.equal(res.created, true);
  assert.notEqual(Meta.activeLibraryId(), "local-default");
  assert.equal((await S.listBookmarks()).length, 0);
  Meta.setActiveLibrary("local-default");
  assert.equal((await S.listBookmarks()).length, before);
});

test("2b. an account owned by another library is never absorbed; switch is explicit, replace refuses", async () => {
  await reset();
  O.syncSession(session({ github: ["g1", "octo"] }));
  const other = Meta.createLibrary("Work");
  const r = O.syncSession(session({ github: ["g1", "octo"] }), other.libraryId);
  assert.equal(r.pending[0].status, "owned-elsewhere");
  assert.equal(r.pending[0].owner, "local-default");
  assert.equal(O.settlePending("replace", r.pending[0], other.libraryId).status, "owned-elsewhere");
  assert.equal(Meta.getLibrary(other.libraryId).attachedAccounts.length, 0);
  assert.equal(O.settlePending("switch", r.pending[0], other.libraryId).status, "switched");
  assert.equal(Meta.activeLibraryId(), "local-default");
});

test("2c. deliberate replace swaps the account and keeps the saves", async () => {
  await reset();
  await seed();
  O.syncSession(session({ github: ["g1", "octo"] }));
  const total = (await S.listBookmarks()).length;
  const p = O.syncSession(session({ github: ["g2", "new"] })).pending[0];
  assert.equal(O.settlePending("replace", p).status, "attached");
  assert.equal(Meta.getLibrary().attachedAccounts.find((a) => a.provider === "github").accountId, "g2");
  assert.equal((await S.listBookmarks()).length, total);
});

test("3. disconnect one provider: server call is per-provider, detaches only it, saves are preserved", async () => {
  await reset();
  await seed();
  O.syncSession(session({ github: ["g1", "octo"], google: ["y1", "me"] }));
  const total = (await S.listBookmarks()).length;
  const log = [];
  const r = await O.disconnectProvider("github", { fetchImpl: fakeFetch(log) });
  assert.equal(log[0].url, "/api/auth/session?provider=github");
  assert.equal(log[0].method, "DELETE");
  assert.equal(r.local, "detached");
  assert.deepEqual(Meta.getLibrary().attachedAccounts.map((a) => a.provider), ["google"]);
  assert.equal((await S.listBookmarks()).length, total);
  // A server failure still detaches locally and says so.
  const bad = await O.disconnectProvider("google", { fetchImpl: fakeFetch([], false) });
  assert.equal(bad.serverOk, false);
  assert.equal(bad.local, "detached");
});

test("4. sign-out boundary: default keeps the local library; shared-device option clears it", async () => {
  await reset();
  await seed();
  O.syncSession(session({ github: ["g1", "octo"] }));
  const total = (await S.listBookmarks()).length;
  const log = [];
  const kept = await O.signOut({ fetchImpl: fakeFetch(log) });
  assert.equal(log[0].url, "/api/auth/session");
  assert.equal(kept.keptLocal, true);
  assert.equal((await S.listBookmarks()).length, total);
  assert.equal(Meta.getLibrary().attachedAccounts.length, 1);
  assert.match(O.boundaryStatus().text, /Signing out keeps these saves here/);
  const wiped = await O.signOut({ keepLocal: false, fetchImpl: fakeFetch([]) });
  assert.equal(wiped.keptLocal, false);
  assert.equal((await S.listBookmarks()).length, 0);
  assert.equal(Meta.getLibrary().attachedAccounts.length, 0);
  assert.match(O.boundaryStatus().text, /No account is attached/);
});

test("5. clear/delete library removes artifacts, entities, identities, edges and projects for that libraryId only", async () => {
  await reset();
  await seed();
  const saved = (await S.listBookmarks()).find((b) => b.url);
  const p = await S.saveProject({ title: "Mine" });
  await S.addInspiration(p.id, saved.id);
  assert.ok((await S.listProjects()).length === 1 && (await S.listEdges()).length > 0);
  // A second library with its own data must survive.
  const other = Meta.createLibrary("Other", { activate: true });
  await S.upsertBookmarks([{ ...saved, id: "only-in-other" }]);
  Meta.setActiveLibrary("local-default");
  const res = await O.clearLibrary("local-default");
  assert.equal(res.data.cleared, true);
  assert.equal((await S.listBookmarks()).length, 0);
  assert.equal((await S.listProjects()).length, 0);
  assert.equal((await S.listEntities()).length, 0);
  assert.equal((await S.listEdges()).length, 0);
  Meta.setActiveLibrary(other.libraryId);
  assert.deepEqual((await S.listBookmarks()).map((b) => b.id), ["only-in-other"]);
  // Deleting the non-default library drops its metadata and returns to the default.
  const gone = await O.clearLibrary(other.libraryId);
  assert.equal(gone.meta.status, "deleted");
  assert.equal(Meta.activeLibraryId(), "local-default");
  assert.equal(Meta.getLibrary(other.libraryId), null);
});

test("session API: publicSession exposes accountId, withoutConnection drops one provider", async () => {
  const A = await import("../api/_lib/auth.js");
  const s = { v: 1, connections: { github: { user: { id: 42, handle: "octo", name: "O" } }, google: { user: { id: "y1", handle: "me" } } } };
  const pub = A.publicSession(s);
  assert.equal(pub.connections.github.accountId, "42");
  assert.equal(pub.connections.google.accountId, "y1");
  assert.ok(!JSON.stringify(pub).includes("access_token"));
  const next = A.withoutConnection(s, "GitHub");
  assert.deepEqual(Object.keys(next.connections), ["google"]);
  assert.deepEqual(Object.keys(s.connections).sort(), ["github", "google"], "input untouched");
});
