// Wave 3 privacy: aesthetic palette metrics `m.warmth` (visual colour temperature) must survive export and re-import,
// while every relationship-warmth shape stays refused and stripped. Private markers are assembled from fragments.
import test from "node:test";
import assert from "node:assert/strict";

const mem = new Map();
globalThis.localStorage = {
  getItem: (k) => (mem.has(k) ? mem.get(k) : null),
  setItem: (k, v) => { mem.set(k, String(v)); },
  removeItem: (k) => { mem.delete(k); },
  clear: () => mem.clear(),
};

const E = await import("../src/entities.js");
const S = await import("../src/bookmark-store.js");
const { classifyBookmark } = await import("../src/taste-classifier.js");
const J = (...p) => p.join("");

test("m.warmth palette metrics: classifier output passes the membrane and survives stripPrivateFields", () => {
  const item = classifyBookmark({ id: "x-1", url: "https://x.com/ada/status/1", title: "Swiss grid poster", text: "swiss grid poster" });
  assert.equal(typeof item.m.warmth, "number");
  assert.equal(E.detectPrivateImport({ items: [item] }), null);
  assert.doesNotThrow(() => E.assertSafePublicImport({ items: [item] }));
  assert.deepEqual(E.stripPrivateFields({ items: [item] }).items[0].m, item.m);
  assert.deepEqual(E.stripPrivateFields(item).m, item.m);
});

test("export round-trip: exportJson keeps m.warmth and the app's own export is accepted back", async () => {
  mem.clear();
  const item = classifyBookmark({ id: "x-2", url: "https://x.com/ada/status/2", title: "Mono type", text: "monospace type" });
  await S.upsertBookmarks([item]);
  const out = await S.exportJson();
  const parsed = JSON.parse(out);
  assert.deepEqual(parsed.items[0].m, item.m, "m.warmth is preserved in the export");
  assert.doesNotThrow(() => E.assertSafePublicImport(out), "string export re-import");
  assert.doesNotThrow(() => E.assertSafePublicImport(parsed), "parsed export re-import");
});

test("relationship warmth stays refused and stripped in every other shape", () => {
  const w = "warmth";
  const refused = [
    { people: [{ [J(w, "_score")]: 0.9 }] },
    { m: { [J("nexus_", w)]: 50 } },
    { m: { [J(w, "_tier")]: "hot" } },
    { [w]: 50 },                                             // bare, top-level
    { person: { name: "Ada", [w]: 50 } },                    // bare, on a person
    { contact: { [w]: 50, contrast: 10 } },                  // not under m
    { entity: { id: "x:ada", metrics: { [w]: 50 } } },       // warmth with no aesthetic sibling
    { m: { [w]: 50 } },                                      // lone warmth is not a palette
    { m: { [w]: "hot", contrast: 10 } },                     // non-numeric
    { m: { [w]: 50, contrast: 10, [J("connected", "_on")]: "2024" } }, // extra private key inside m
    { m: { [w]: 50, contrast: 10, email: "a@b.c" } },       // extra non-aesthetic key
    { [w]: 50, [J("connected", "_on")]: "2024" },            // mixed
    JSON.stringify({ items: [{ person: { [w]: 3 } }] }),     // JSON string
    JSON.stringify({ items: [{ note: JSON.stringify({ [w]: 3 }) }] }), // nested JSON string
  ];
  for (const bad of refused) {
    assert.ok(E.detectPrivateImport(bad), `refused: ${JSON.stringify(bad)}`);
    assert.throws(() => E.assertSafePublicImport(bad), (e) => e.code === "PRIVATE_DATA_REFUSED");
  }
  // Strip: warmth survives only inside a valid palette object.
  assert.equal(E.stripPrivateFields({ [w]: 50, a: 1 })[w], undefined);
  assert.equal(E.stripPrivateFields({ person: { [w]: 50, n: 1 } }).person[w], undefined);
  assert.equal(E.stripPrivateFields({ m: { [w]: 50, [J("connected", "_on")]: "x", contrast: 1 } }).m[w], undefined);
  assert.equal(E.stripPrivateFields({ m: { [w]: "hot", contrast: 1 } }).m[w], undefined);
  assert.equal(E.stripPrivateFields({ m: { [w]: 50 } }).m[w], undefined);
  assert.equal(E.stripPrivateFields({ m: { [J(w, "_score")]: 1, contrast: 1 } }).m[J(w, "_score")], undefined);
});

test("CSV header 'warmth' and LinkedIn exports stay refused", () => {
  assert.ok(E.detectPrivateImport("name,warmth,url\nAda,50,https://x.com/ada\n"));
  assert.ok(E.detectPrivateImport(`First Name,Last Name,URL,Email Address,Company,Position,Connected On\nA,B,https://www.linkedin.com/in/a,,C,D,01 Jan 2026\n`));
});

test("numeric palette still allowed alongside public facts; relationship words elsewhere still trip", () => {
  const ok = { items: [{ id: "a", m: { contrast: 10, density: 20, warmth: 30, kinetic: 40 }, tags: ["warm palette"] }] };
  assert.equal(E.detectPrivateImport(ok), null);
  assert.ok(E.detectPrivateImport({ items: [{ id: "a", m: { contrast: 1, warmth: 2 }, [J("out", "reach")]: "x" }] }));
});
