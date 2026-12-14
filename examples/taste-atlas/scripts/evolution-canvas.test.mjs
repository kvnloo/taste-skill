// Canvas Evolution Board: pure layout / LOD / culling / camera / image-queue logic (no DOM).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { CARD_W, CARD_H, layoutNodes, lineageOf, boundsOf, frameView, pickLod, pickParentLod, visibleIds, inertiaStep, easeOutCubic, ImageQueue } from "../src/evolution-canvas.js";

const data = JSON.parse(readFileSync(new URL("../public/evolution/evolution.json", import.meta.url), "utf8"));
const nodes = data.nodes;

test("layout covers every node, exposes clades and keeps the shelf separate", () => {
  const L = layoutNodes(nodes, { showDead: true });
  assert.equal(L.pos.size, nodes.length);
  assert.ok(L.clades.length >= 2);
  assert.equal(L.clades.reduce((a, c) => a + c.ids.length, 0) + L.shelf.length, nodes.length);
  assert.ok(L.clades.some((c) => c.crowned.length));
  assert.ok(L.width > 0 && L.height > 0);
});
test("folding dead ends never grows the board", () => {
  assert.ok(layoutNodes(nodes, { showDead: false }).pos.size <= nodes.length);
});
test("lineage + bounds", () => {
  const L = layoutNodes(nodes), children = new Map();
  for (const n of nodes) for (const p of [n.parents?.body, n.parents?.traits]) if (p) (children.get(p) ?? children.set(p, []).get(p)).push(n.id);
  const c = nodes.find((n) => n.status === "crowned");
  const lin = lineageOf(c.id, L.byId, children);
  assert.ok(lin.has(c.id) && lin.size > 1);
  const b = boundsOf([...lin], L.pos);
  assert.ok(b.w >= CARD_W && b.h >= CARD_H);
});
test("frameView keeps cards legible on a phone with minK", () => {
  const v = frameView({ x: 0, y: 0, w: 6938, h: 3576 }, 390, 844, { top: 90, bottom: 60, minK: 0.3, maxK: 1 });
  assert.equal(v.k, 0.3);
  assert.ok(frameView({ x: 0, y: 0, w: 600, h: 400 }, 390, 844, { maxK: 1 }).k <= 1);
});
test("LOD ladder: tiny -> thumb -> full by physical pixel width", () => {
  assert.equal(pickLod({ k: 0.1, dpr: 1 }), "tiny");
  assert.equal(pickLod({ k: 0.5, dpr: 1 }), "thumb");
  assert.equal(pickLod({ k: 0.5, dpr: 3 }), "full");
  assert.equal(pickLod({ k: 0.05, dpr: 1, focused: true }), "full");
  assert.equal(pickParentLod({ k: 0.3, dpr: 1 }), "tiny");
  assert.equal(pickParentLod({ k: 1, dpr: 3 }), "thumb");
});
test("frustum culling returns only cards on screen", () => {
  const L = layoutNodes(nodes);
  const all = visibleIds(L.pos, { x: 0, y: 0, k: 0.05 }, 7000, 4000, 0).length;
  const few = visibleIds(L.pos, { x: 0, y: 0, k: 1 }, 390, 844, 0).length;
  assert.ok(few < all && few < 20);
});
test("inertia decays and easing is monotonic", () => {
  const a = inertiaStep(1, 16), b = inertiaStep(a.v, 16);
  assert.ok(b.v < a.v && a.d > 0);
  assert.ok(easeOutCubic(0.5) > 0.5 && easeOutCubic(1) === 1);
});
test("ImageQueue bounds concurrency, prioritises near cards and evicts old full bitmaps", async () => {
  let live = 0, peak = 0; const order = [];
  const q = new ImageQueue({ max: 3, maxFull: 2, load: async (u) => { live++; peak = Math.max(peak, live); order.push(u); await new Promise((r) => setTimeout(r, 5)); live--; return { u }; } });
  q.beginFrame();
  for (let i = 0; i < 10; i++) q.want(`thumb/${i}`, `t${i}`, 10 - i);
  q.pump();
  await new Promise((r) => setTimeout(r, 80));
  assert.ok(peak <= 3);
  assert.equal(order[0], "t9");
  assert.equal(q.count("thumb/"), 10);
  q.beginFrame();
  for (let i = 0; i < 4; i++) q.want(`full/${i}`, `f${i}`, i);
  q.pump(); await new Promise((r) => setTimeout(r, 60));
  q.beginFrame(); q.evict();
  assert.equal(q.count("full/"), 2);
  assert.ok(q.stats.evicted >= 2);
});

test("evolution reference links are canonical public HTTPS URLs", async () => {
  const { EVOLUTION_REFS } = await import("../src/evolution-view.js");
  assert.ok(EVOLUTION_REFS.length >= 3);
  for (const r of EVOLUTION_REFS) {
    assert.match(r.href, /^https:\/\//);
    assert.doesNotMatch(r.href, /127\.0\.0\.1|localhost|\.ts\.net/);
  }
  assert.ok(EVOLUTION_REFS.some((r) => r.href === "https://sketch.async.systems/26121410-shoal/"));
  assert.ok(EVOLUTION_REFS.some((r) => r.href === "https://github.com/ttillberg/codevember-2026"));
});
