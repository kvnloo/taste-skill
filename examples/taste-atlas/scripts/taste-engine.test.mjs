// Pure-Node unit tests for Taste Atlas's radial-atlas adapter, geometric icons, visual catalog,
// cross-cutting facets, and Iris-style multi-select Dissect strategy reconstruction.
import test from "node:test";
import assert from "node:assert/strict";
import { OPERATIONS, DOMAINS, TECHNIQUES } from "../src/taxonomy.js";
import { ICONS, iconSVG, drawNodeIcon, iconKeyForNode } from "../src/icons.js";
import {
  VISUAL_VARIABLES, DOMAIN_LIST, buildTasteCatalog,
  computeCrossLinks, dissectSharedNodeIds, dissectAnalysis,
} from "../src/taste-data.js";
import { createTasteAdapter } from "../src/taste-adapter.js";
import { THEORY_SCHOOLS, AI_ROLES, STACK_SURFACES, TACTILE_MECHANISMS, researchMatrix, tactileContract } from "../src/first-principles.js";
import { decomposeTopic, compileSurfaceBrief, auditShell } from "./research-engine.mjs";

test("icons.js provides bespoke geometric schematic icons for every operation, domain, and technique", () => {
  const keys = [
    ...OPERATIONS.map((o) => o.id),
    ...Object.keys(DOMAINS),
    ...TECHNIQUES.map((t) => t.id),
  ];
  assert.equal(keys.length, 6 + 7 + 30);
  const calls = [];
  const mockCtx = {
    globalAlpha: 1, lineCap: "", lineJoin: "", lineWidth: 1, fillStyle: "", strokeStyle: "",
    save() {}, restore() {}, scale() {}, setLineDash() {}, beginPath() {}, closePath() {},
    moveTo() {}, lineTo() {}, bezierCurveTo() {}, quadraticCurveTo() {},
    arc() {}, rect() {}, roundRect() {}, fill() { calls.push("fill"); }, stroke() { calls.push("stroke"); },
  };
  for (const k of keys) {
    assert.ok(Array.isArray(ICONS[k]) && ICONS[k].length > 0, `missing icon shapes for ${k}`);
    const svg = iconSVG(k, 16);
    assert.match(svg, /^<svg viewBox="-10 -10 20 20"/, `valid svg for ${k}`);
    assert.equal(drawNodeIcon(mockCtx, k, 18, "#ff6b5f", "#ece8df"), true, `canvas draw succeeds for ${k}`);
  }
  assert.ok(calls.length > 100);
  assert.equal(iconKeyForNode({ id: "s:differentiate:feature:color-isolation", group: "color-isolation" }), "color-isolation");
  assert.equal(iconKeyForNode({ id: "a:infer:semantic", mid: "semantic" }), "semantic");
  assert.equal(iconKeyForNode({ id: "f:evoke", top: "evoke" }), "evoke");
});

test("buildTasteCatalog enriches all specimens with visual variables, 4D scores, cross-cutting links, facets, and projects", () => {
  const cat = buildTasteCatalog();
  const expectedSpecimens = TECHNIQUES.reduce((s, t) => s + t.executions.length, 0);
  assert.equal(cat.items.length, expectedSpecimens);
  assert.equal(cat.projects.length, STACK_SURFACES.length);
  for (const p of cat.projects) assert.ok(p.itemIds.length > 0, `surface lens ${p.id} matches items`);
  const domFacets = cat.facets.filter((f) => f.id.startsWith("d:"));
  const varFacets = cat.facets.filter((f) => f.id.startsWith("v:"));
  const thFacets = cat.facets.filter((f) => f.id.startsWith("th:"));
  const aiFacets = cat.facets.filter((f) => f.id.startsWith("ai:"));
  assert.equal(domFacets.length, DOMAIN_LIST.length);
  assert.equal(varFacets.length, VISUAL_VARIABLES.length);
  assert.equal(thFacets.length, THEORY_SCHOOLS.length);
  assert.equal(aiFacets.length, AI_ROLES.length);
  for (const f of cat.facets) {
    assert.equal(typeof f.test, "function");
    assert.ok(cat.items.some(f.test), `facet ${f.id} matches at least one item`);
  }
  for (const it of cat.items) {
    assert.equal(it.path.length, 3);
    for (const k of ["contrast", "density", "warmth", "kinetic"]) {
      assert.ok(it.m[k] >= 0 && it.m[k] <= 100, `${it.id} metric ${k} in 0..100`);
    }
    assert.ok(VISUAL_VARIABLES.some((v) => v.id === it.variable), `${it.id} has valid variable`);
  }
});

test("buildTasteCatalog merges optional private bookmarks, sources, and work projects cleanly", () => {
  const cat = buildTasteCatalog({
    bookmarks: { items: [{ id: "bm1", title: "Swiss Grid Poster", technique: "shared-grid", thumb: "/img/1.jpg", author: "designer" }] },
    work: { products: [{ id: "alpha", name: "Alpha App", summary: "Flagship", techniques: ["instrument-language", "shared-grid"] }] },
    workLinks: { links: [{ item: "bm1", node: "alpha" }] },
  });
  const bm = cat.items.find((x) => x.id === "bm1");
  assert.ok(bm && bm.layer === "saved" && bm.thumb === "/img/1.jpg");
  assert.equal(cat.refsByTech.get("shared-grid").length, 1);
  assert.ok(cat.facets.some((f) => f.id === "l:saved"), "adds source layer facet when private data present");
  const alpha = cat.projects.find((p) => p.id === "alpha");
  assert.ok(alpha && alpha.itemIds.includes("bm1"));
});

test("dissectAnalysis triangulates shared vs unique mechanisms and builds a strategy brief", () => {
  const cat = buildTasteCatalog();
  assert.equal(dissectAnalysis([]).count, 0);
  const a = cat.items.find((x) => x.id === "genre-quotation--1"); // shared-grid in also[]
  const b = cat.items.find((x) => x.id === "instrument-language--2"); // shared-grid in also[]
  const c = cat.items.find((x) => x.id === "shared-grid--1");
  const res = dissectAnalysis([a, b, c]);
  assert.equal(res.count, 3);
  assert.ok(res.sharedTechs.some((t) => t.id === "shared-grid" && t.count === 3), "shared-grid converges 3/3");
  assert.ok(res.avg.contrast > 0 && res.avg.density > 0);
  assert.match(res.summary, /Reconstructed strategy across 3 visuals/);
  assert.equal(res.briefObj.kind, "taste-atlas.brief.v1");
  assert.match(res.briefMd, /Shared grid/);

  // Cross-links + shared halos on a minimal synthetic graph
  const graph = {
    byId: new Map([
      ["f:infer", { id: "f:infer", level: 1, top: "infer" }],
      ["a:infer:cultural", { id: "a:infer:cultural", level: 2, mid: "cultural" }],
      ["a:evoke:cultural", { id: "a:evoke:cultural", level: 2, mid: "cultural" }],
      ["s:group:space:shared-grid", { id: "s:group:space:shared-grid", level: 3, group: "shared-grid" }],
      ["s:infer:cultural:genre-quotation", { id: "s:infer:cultural:genre-quotation", level: 3, group: "genre-quotation" }],
    ]),
    wedges: [
      { id: "s:group:space:shared-grid", level: 3, group: "shared-grid" },
      { id: "s:infer:cultural:genre-quotation", level: 3, group: "genre-quotation" },
    ],
  };
  const domainLinks = computeCrossLinks({ graph, facetId: "d:cultural" });
  assert.equal(domainLinks.length, 1);
  assert.equal(domainLinks[0].dashed, true);
  const dxLinks = computeCrossLinks({ graph, dissectItems: [a, b, c] });
  assert.ok(dxLinks.some((l) => l.to === "s:group:space:shared-grid" && l.color === "#d7b986"));
  const sharedIds = dissectSharedNodeIds(graph, [a, b, c]);
  assert.ok(sharedIds.has("s:group:space:shared-grid"));
});

test("createTasteAdapter satisfies the radial-atlas adapter contract, rendering, and import parser", () => {
  const AD = createTasteAdapter();
  assert.equal(AD.title, "Taste Atlas");
  assert.equal(AD.levels.length, 4);
  assert.equal(AD.groups.length, 6);
  assert.equal(AD.lenses[0].id, "path");
  assert.equal(AD.lenses.length, 9);
  assert.equal(AD.commandMenu, true);
  assert.deepEqual(AD.layouts, ["radial", "tree", "wall"]);
  assert.equal(AD.meters.length, 4);
  assert.equal(AD.scorers.length, 4);
  assert.equal(AD.media, false);
  assert.equal(AD.metroCard, true);

  const cat = buildTasteCatalog();
  const item = cat.items[0];
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const heroHtml = AD.cardHero(item, { esc });
  assert.match(heroHtml, /WHY IT WORKS/);
  assert.match(heroHtml, /UI RECIPE/);
  const cardHtml = AD.card(item, { esc });
  assert.match(cardHtml, /Copy site brief/);

  const dxEmpty = AD.dissect.render([], { esc, sel: item });
  assert.match(dxEmpty, /REVERSE DISSECTION/);
  assert.doesNotMatch(dxEmpty, /IRIS REVERSE DISSECTION/);
  const orbItem = cat.items.find((x) => x.id === "alive-canvas--1");
  const orbHero = AD.cardHero(orbItem, { esc });
  assert.match(orbHero, /MAX 1/);
  assert.match(orbHero, /#141414/);
  const dxFull = AD.dissect.render([cat.items[0], cat.items[5]], { esc, sel: item });
  assert.match(dxFull, /RECONSTRUCTED STRATEGY/);
  assert.match(dxFull, /Copy Strategy Brief/);

  const imported = AD.importer.parse("https://example.com/poster\nWarm Clay | warm-neutrals | tactile paper");
  assert.equal(imported.length, 2);
  assert.equal(imported[0].url, "https://example.com/poster");
  assert.equal(imported[1].techId, "warm-neutrals");
});

test("first-principles research engine maps all techniques, compiles stack-targeted briefs, and audits shell ergonomics", () => {
  const m = researchMatrix(TECHNIQUES);
  assert.equal(m.schools.reduce((s, x) => s + x.count, 0), TECHNIQUES.length);
  assert.equal(m.aiRoles.reduce((s, x) => s + x.count, 0), TECHNIQUES.length);
  assert.equal(m.surfaces.length, 5);
  const dec = decomposeTopic("spatial canvas direct steering color isolation", { surface: "ripple" });
  assert.equal(dec.surface.id, "ripple");
  assert.ok(dec.mechanisms.length >= 2 && dec.mechanisms[0].surfaceRecipe.includes("kvnloo/ripple"));
  const sb = compileSurfaceBrief(["ease-settle", "tactile-surface"], "elements");
  assert.match(sb.markdown, /Elements \(kvnloo\/elements\)/);
  assert.match(sb.markdown, /Window Glass/);
  assert.equal(auditShell({ topControls: 5, railControls: 11, thumbReachablePct: 55, hiddenPowerControls: 1 }).pass, false);
  assert.equal(auditShell({ topControls: 1, railControls: 4, thumbReachablePct: 92, hiddenPowerControls: 8 }).pass, true);
  assert.equal(TACTILE_MECHANISMS.length, 6);
  const tc = tactileContract("elements");
  assert.equal(tc.kind, "taste-atlas.tactile-contract.v1");
  assert.match(tc.surfaceDirective, /S25HapticEngine/);
  assert.match(tc.hardwareProfile.s25Ultra, /COMPOSE_EFFECTS/);
});
