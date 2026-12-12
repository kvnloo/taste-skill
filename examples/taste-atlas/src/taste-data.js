// Pure Taste Atlas data enrichment, cross-cutting variable facets, multi-technique graph,
// project lenses, and Iris-style multi-select Dissect strategy reconstruction.
// Zero DOM / npm dependencies so Node tests run directly without bundling.
import { OPERATIONS, DOMAINS, TECHNIQUES, opById } from "./taxonomy.js";
import { brief, briefMarkdown, techById } from "./brief.js";
import {
  THEORY_SCHOOLS, AI_ROLES, STACK_SURFACES, TECHNIQUE_THEORY,
  theoryById, aiRoleById, surfaceById, surfaceRecipe,
} from "./first-principles.js";
// Circular with taste-classifier.js (it reads TECH_META); both only touch the other's exports at call time.
import { classifyBookmark } from "./taste-classifier.js";

export const ANIMATED_FAMILIES = new Set(["ease", "stagger", "morph", "parallax", "ticker", "alive"]);

// Visual variables (cross-cutting Iris "Any variable" filter + Variables sort lens).
export const VISUAL_VARIABLES = [
  { id: "color", name: "Color", color: "#d6453d", night: "#ff6b5f", ask: "hue, contrast, warmth" },
  { id: "scale", name: "Scale", color: "#c27c0e", night: "#ffbf4d", ask: "size jump and weight" },
  { id: "space", name: "Space", color: "#2f6fd6", night: "#6ea8ff", ask: "whitespace, grid, depth" },
  { id: "structure", name: "Structure", color: "#3d7ea6", night: "#5fd3dc", ask: "clusters, borders, alignment" },
  { id: "metaphor", name: "Metaphor", color: "#7b3fa0", night: "#c38bff", ask: "symbols, inference, tropes" },
  { id: "direction", name: "Direction", color: "#b85d19", night: "#ff9b52", ask: "eye path and convergence" },
  { id: "motion", name: "Motion", color: "#1f8a5b", night: "#4fd69a", ask: "physics, stagger, live loops" },
  { id: "material", name: "Material", color: "#c2457a", night: "#ff86b8", ask: "surface, grain, typography" },
];
export const varById = Object.fromEntries(VISUAL_VARIABLES.map((v) => [v.id, v]));

export const DOMAIN_LIST = [
  { id: "feature", name: "Feature", color: "#d6453d", night: "#ff6b5f", ask: "hue, scale, value, texture" },
  { id: "semantic", name: "Semantic", color: "#7b3fa0", night: "#c38bff", ask: "meaning, metaphor, contrast" },
  { id: "space", name: "Space", color: "#2f6fd6", night: "#6ea8ff", ask: "whitespace, grid, perspective" },
  { id: "grouping", name: "Grouping", color: "#2e8b8b", night: "#5fd3dc", ask: "Gestalt clusters, closure, figure" },
  { id: "cultural", name: "Cultural", color: "#c27c0e", night: "#ffbf4d", ask: "editorial, Swiss, instrument grammar" },
  { id: "time", name: "Time", color: "#1f8a5b", night: "#4fd69a", ask: "easing, rhythm, live drift" },
  { id: "material", name: "Material", color: "#c2457a", night: "#ff86b8", ask: "tactile finish and grain" },
];
export const domainById = Object.fromEntries(DOMAIN_LIST.map((d) => [d.id, d]));

// Per-technique enrichment:
//   variable: cross-cutting visual variable id
//   m: { contrast, density, warmth, kinetic } on 0..100 for measurement lenses + live visual steering meters
//   also: cross-operation secondary techniques that co-occur in real executions (powers Iris cross-links & Dissect!)
export const TECH_META = {
  "color-isolation":       { variable: "color",     m: { contrast: 84, density: 44, warmth: 58, kinetic: 14 }, also: ["figure-ground", "value-hierarchy"] },
  "scale-jump":            { variable: "scale",     m: { contrast: 88, density: 32, warmth: 46, kinetic: 18 }, also: ["value-hierarchy", "isolation"] },
  "texture-break":         { variable: "material",  m: { contrast: 68, density: 62, warmth: 64, kinetic: 12 }, also: ["tactile-surface", "similarity"] },
  "semantic-contrast":     { variable: "metaphor",  m: { contrast: 92, density: 48, warmth: 44, kinetic: 16 }, also: ["figure-ground", "common-region"] },
  "isolation":             { variable: "space",     m: { contrast: 62, density: 10, warmth: 66, kinetic: 8  }, also: ["scale-jump", "warm-neutrals"] },
  "complementary-pairing": { variable: "color",     m: { contrast: 95, density: 46, warmth: 62, kinetic: 28 }, also: ["color-isolation", "figure-ground"] },

  "visual-metaphor":       { variable: "metaphor",  m: { contrast: 60, density: 42, warmth: 64, kinetic: 34 }, also: ["form-substitution", "closure"] },
  "form-substitution":     { variable: "metaphor",  m: { contrast: 72, density: 58, warmth: 54, kinetic: 22 }, also: ["visual-metaphor", "texture-break"] },
  "synecdoche":            { variable: "scale",     m: { contrast: 76, density: 28, warmth: 50, kinetic: 20 }, also: ["scale-jump", "closure"] },
  "closure":               { variable: "structure", m: { contrast: 66, density: 26, warmth: 46, kinetic: 16 }, also: ["figure-ground", "continuity"] },
  "genre-quotation":       { variable: "material",  m: { contrast: 74, density: 56, warmth: 68, kinetic: 18 }, also: ["shared-grid", "editorial-serif"] },
  "instrument-language":   { variable: "structure", m: { contrast: 78, density: 72, warmth: 18, kinetic: 36 }, also: ["shared-grid", "ticker"] },

  "proximity":             { variable: "space",     m: { contrast: 48, density: 42, warmth: 52, kinetic: 12 }, also: ["isolation", "similarity"] },
  "similarity":            { variable: "structure", m: { contrast: 58, density: 66, warmth: 48, kinetic: 16 }, also: ["color-isolation", "shared-grid"] },
  "common-region":         { variable: "structure", m: { contrast: 54, density: 60, warmth: 50, kinetic: 10 }, also: ["proximity", "shared-grid"] },
  "continuity":            { variable: "direction", m: { contrast: 56, density: 54, warmth: 46, kinetic: 42 }, also: ["leading-lines", "stagger"] },
  "shared-grid":           { variable: "space",     m: { contrast: 52, density: 70, warmth: 40, kinetic: 10 }, also: ["common-region", "instrument-language"] },

  "leading-lines":         { variable: "direction", m: { contrast: 74, density: 46, warmth: 38, kinetic: 36 }, also: ["continuity", "parallax-depth"] },
  "reading-path":          { variable: "direction", m: { contrast: 62, density: 50, warmth: 48, kinetic: 22 }, also: ["value-hierarchy", "shared-grid"] },
  "figure-ground":         { variable: "color",     m: { contrast: 94, density: 34, warmth: 42, kinetic: 14 }, also: ["semantic-contrast", "closure"] },
  "value-hierarchy":       { variable: "scale",     m: { contrast: 82, density: 52, warmth: 48, kinetic: 12 }, also: ["scale-jump", "reading-path"] },

  "ease-settle":           { variable: "motion",    m: { contrast: 54, density: 32, warmth: 62, kinetic: 78 }, also: ["morph", "isolation"] },
  "stagger":               { variable: "motion",    m: { contrast: 62, density: 64, warmth: 52, kinetic: 86 }, also: ["continuity", "shared-grid"] },
  "morph":                 { variable: "motion",    m: { contrast: 68, density: 38, warmth: 54, kinetic: 90 }, also: ["ease-settle", "form-substitution"] },
  "parallax-depth":        { variable: "space",     m: { contrast: 60, density: 66, warmth: 56, kinetic: 82 }, also: ["leading-lines", "alive-canvas"] },
  "ticker":                { variable: "motion",    m: { contrast: 76, density: 62, warmth: 24, kinetic: 84 }, also: ["instrument-language", "scale-jump"] },

  "tactile-surface":       { variable: "material",  m: { contrast: 50, density: 44, warmth: 84, kinetic: 20 }, also: ["warm-neutrals", "texture-break"] },
  "warm-neutrals":         { variable: "color",     m: { contrast: 32, density: 26, warmth: 92, kinetic: 8  }, also: ["isolation", "tactile-surface"] },
  "editorial-serif":       { variable: "material",  m: { contrast: 64, density: 28, warmth: 82, kinetic: 10 }, also: ["warm-neutrals", "scale-jump"] },
  "alive-canvas":          { variable: "motion",    m: { contrast: 66, density: 48, warmth: 64, kinetic: 94 }, also: ["isolation", "parallax-depth"] },
};

// Target surfaces from Kevin's unified stack (Ripple, Elements, z0live, Glide, Hermes Meetings)
// serve as first-class Project Lenses out of the box; merges seamlessly with private work.atlas.json products.
export const SHOWCASE_PROJECTS = STACK_SURFACES.map((s) => ({
  id: s.id,
  name: s.name,
  repo: s.repo,
  desc: s.role,
  color: s.color,
  techs: s.techs,
}));

const clamp = (v, lo = 4, hi = 98) => Math.round(Math.max(lo, Math.min(hi, v)));

// Deterministic subtle jitter per execution seed so sibling specimens don't stack at identical coordinates.
function seedScores(base, seed = 1, idx = 0) {
  const s = (seed * 31 + idx * 17) % 13 - 6;
  const s2 = (seed * 19 + idx * 29) % 11 - 5;
  return {
    contrast: clamp(base.contrast + s * 1.4),
    density: clamp(base.density + s2 * 1.6),
    warmth: clamp(base.warmth + ((seed % 2 ? 1 : -1) * 4)),
    kinetic: clamp(base.kinetic + (seed - 2) * 2),
  };
}

export const LAYER_NAMES = {
  specimen: "Specimens",
  saved: "X bookmarks",
  portfolio: "Portfolio",
  ask: "Asked about",
  film: "Films",
  ref: "Studied",
  project: "Projects",
  idea: "Ideas",
  youtube: "YouTube",
  github: "GitHub stars",
  web: "Web bookmarks",
};

const LAYER_COLORS = {
  specimen: "#d7b986",
  saved: "#ff6b5f",
  portfolio: "#4fd69a",
  ask: "#6ea8ff",
  film: "#ffbf4d",
  ref: "#c38bff",
  project: "#5fd3dc",
  idea: "#ff86b8",
  youtube: "#e62117",
  github: "#a98bff",
  web: "#d7a04a",
};

// Build unified radial-atlas catalog items from built-in taxonomy specimens + optional private layers.
export function buildTasteCatalog({
  operations = OPERATIONS,
  domains = DOMAINS,
  techniques = TECHNIQUES,
  bookmarks = null,
  sources = null,
  history = null,
  links = null,
  work = null,
  workLinks = null,
} = {}) {
  const opMap = Object.fromEntries(operations.map((o, i) => [o.id, { ...o, rank: i }]));
  const domOrder = Object.keys(domains);
  const tMap = new Map(techniques.map((t) => [t.id, t]));
  const items = [];
  const refsByTech = new Map(techniques.map((t) => [t.id, []]));

  // Collect optional private records (never required; graceful when null)
  const privateRecords = [];
  if (bookmarks?.items?.length) {
    for (const b of bookmarks.items) privateRecords.push({ layer: "saved", ...b });
  }
  if (sources?.items?.length) {
    for (const b of sources.items) privateRecords.push({ layer: b.layer ?? "ref", ...b });
  }
  if (history?.items?.length) {
    for (const b of history.items) privateRecords.push({ layer: b.layer ?? "youtube", ...b });
  }
  if (links?.items?.length) {
    for (const b of links.items) privateRecords.push({ layer: b.layer ?? "web", ...b });
  }
  // Imported records (X / GitHub / browser / sample) may arrive without a technique: classify, never drop.
  for (let i = 0; i < privateRecords.length; i++) {
    const r = privateRecords[i];
    if (r.technique && tMap.has(r.technique)) continue;
    if (r.imported || r.sourceApp) {
      const c = classifyBookmark(r);
      privateRecords[i] = { ...r, ...c, thumb: r.thumb ?? c.thumb ?? null, layer: r.layer ?? c.layer };
    }
  }
  for (const r of privateRecords) {
    if (r.technique && refsByTech.has(r.technique)) refsByTech.get(r.technique).push(r);
  }
  for (const list of refsByTech.values()) {
    list.sort((a, b) => Number(!a.thumb) - Number(!b.thumb) || (b.score ?? 0) - (a.score ?? 0));
  }

  // 1) Built-in procedural specimens (always present, rich & inspectable immediately)
  for (let ti = 0; ti < techniques.length; ti++) {
    const t = techniques[ti];
    const op = opMap[t.op] ?? { id: t.op, name: t.op, color: "#8f8a80", night: "#8f8a80", ask: "", rank: ti };
    const domName = domains[t.domain]?.name ?? t.domain;
    const domRank = Math.max(0, domOrder.indexOf(t.domain));
    const meta = TECH_META[t.id] ?? { variable: "structure", m: { contrast: 55, density: 50, warmth: 50, kinetic: 20 }, also: [] };
    const thMeta = TECHNIQUE_THEORY[t.id] ?? { theory: "gestalt", aiRole: "spatial-context", cognitiveLoad: "low", surfaces: ["ripple"] };
    const thObj = theoryById[thMeta.theory] ?? THEORY_SCHOOLS[0];
    const roleObj = aiRoleById[thMeta.aiRole] ?? AI_ROLES[0];
    const refs = refsByTech.get(t.id) ?? [];

    t.executions.forEach((ex, ei) => {
      const scores = seedScores(meta.m, ex.seed ?? ei + 1, ei);
      const also = (meta.also ?? []).filter((id) => tMap.has(id) && id !== t.id);
      const vObj = varById[meta.variable] ?? VISUAL_VARIABLES[0];
      items.push({
        id: ex.id,
        kind: "specimen",
        layer: "specimen",
        name: ex.title,
        sub: `${t.name} · ${domName}`,
        path: [
          [op.id, op.name, op.rank],
          [t.domain, domName, domRank],
          [t.id, t.name, ti],
        ],
        op: op.id,
        domain: t.domain,
        techId: t.id,
        techName: t.name,
        variable: meta.variable,
        variableName: vObj.name,
        theory: thMeta.theory,
        theoryName: thObj.name,
        aiRole: thMeta.aiRole,
        aiRoleName: roleObj.name,
        cognitiveLoad: thMeta.cognitiveLoad,
        surfaces: thMeta.surfaces,
        family: ex.family ?? t.family,
        seed: ex.seed ?? ei + 1,
        animated: ANIMATED_FAMILIES.has(ex.family ?? t.family),
        mech: t.mech,
        ui: t.ui,
        also,
        m: scores,
        refsCount: refs.length,
        refs: refs.slice(0, 8),
        sort: ei,
        text: `${ex.title} ${t.name} ${op.name} ${op.ask} ${domName} ${vObj.name} ${thObj.name} ${roleObj.name} ${thMeta.surfaces.join(" ")} ${t.mech} ${t.ui} ${also.join(" ")}`,
      });
    });
  }

  // 2) Add classified private visual bookmarks (capped sensibly if huge, prioritized by thumb & score)
  // Legacy private records still need a visual; imported records are always placed (typographic/schematic fallback).
  const placedBookmarks = privateRecords.filter((r) => r.technique && tMap.has(r.technique) && (r.thumb || r.image || r.imported || r.sourceApp));
  const typoFallback = (r) => r.text ?? r.title ?? null;
  const seenIds = new Set(items.map((x) => x.id));
  for (let i = 0; i < Math.min(placedBookmarks.length, 320); i++) {
    const b = placedBookmarks[i];
    const id = seenIds.has(String(b.id)) ? `bm-${b.id}` : String(b.id);
    seenIds.add(id);
    const t = tMap.get(b.technique);
    const op = opMap[t.op] ?? operations[0];
    const domName = domains[t.domain]?.name ?? t.domain;
    const domRank = Math.max(0, domOrder.indexOf(t.domain));
    const meta = TECH_META[t.id] ?? { variable: "structure", m: { contrast: 60, density: 55, warmth: 52, kinetic: 24 }, also: [] };
    const thMeta = TECHNIQUE_THEORY[t.id] ?? { theory: "gestalt", aiRole: "spatial-context", cognitiveLoad: "low", surfaces: ["ripple"] };
    const thObj = theoryById[thMeta.theory] ?? THEORY_SCHOOLS[0];
    const roleObj = aiRoleById[thMeta.aiRole] ?? AI_ROLES[0];
    const vObj = varById[meta.variable] ?? VISUAL_VARIABLES[0];
    const also = [...new Set([...(b.also ?? []), ...(meta.also ?? [])])].filter((x) => tMap.has(x) && x !== t.id);
    const label = b.title || (b.author ? `@${b.author}` : t.name);
    items.push({
      id,
      kind: "bookmark",
      layer: b.layer ?? "saved",
      name: label,
      sub: `${t.name} · ${LAYER_NAMES[b.layer ?? "saved"] ?? b.layer}`,
      path: [
        [op.id, op.name, op.rank],
        [t.domain, domName, domRank],
        [t.id, t.name, techniques.indexOf(t)],
      ],
      op: op.id,
      domain: t.domain,
      techId: t.id,
      techName: t.name,
      variable: meta.variable,
      variableName: vObj.name,
      theory: thMeta.theory,
      theoryName: thObj.name,
      aiRole: thMeta.aiRole,
      aiRoleName: roleObj.name,
      cognitiveLoad: thMeta.cognitiveLoad,
      surfaces: thMeta.surfaces,
      family: t.family,
      seed: 1 + (i % 4),
      animated: false,
      thumb: b.thumb ?? b.image ?? null,
      hires: b.hires ?? b.orig ?? b.thumb ?? b.image ?? null,
      sourceApp: b.sourceApp ?? null,
      imported: Boolean(b.imported || b.sourceApp),
      quote: (b.thumb ?? b.image) ? null : typoFallback(b),
      url: b.url ?? null,
      author: b.author ?? null,
      subject: b.subject ?? null,
      why: b.why ?? null,
      mech: t.mech,
      ui: t.ui,
      also,
      m: seedScores(meta.m, (i % 7) + 1, i),
      links: b.url ? [{ label: "Source", url: b.url }] : [],
      sort: 100 + i,
      text: `${label} ${b.text ?? ""} ${b.why ?? ""} ${b.author ?? ""} ${b.subject ?? ""} ${t.name} ${domName} ${vObj.name} ${thObj.name} ${roleObj.name} ${t.mech}`,
    });
  }

  // Build project lenses: private work.atlas.json products (if loaded) + curated showcase lenses
  const projects = [];
  if (work?.products?.length) {
    const linkList = workLinks?.links ?? [];
    for (const p of work.products) {
      const linkedItems = new Set(linkList.filter((l) => l.node === p.id || l.node.startsWith(`${p.id}/`)).map((l) => l.item));
      const match = (it) => linkedItems.has(it.id) || (p.techniques ?? []).includes(it.techId);
      const itemIds = items.filter(match).map((it) => it.id);
      if (itemIds.length) {
        projects.push({
          id: p.id,
          name: p.name,
          desc: p.summary ?? `${p.components?.length ?? 0} areas`,
          itemIds,
          match,
        });
      }
    }
  }
  for (const sp of SHOWCASE_PROJECTS) {
    const set = new Set(sp.techs);
    const match = (it) => set.has(it.techId) || (it.also ?? []).some((a) => set.has(a));
    projects.push({
      id: sp.id,
      name: sp.name,
      desc: sp.desc,
      itemIds: items.filter(match).map((it) => it.id),
      match,
    });
  }

  // Build cross-cutting facets for Iris's "Any variable ▾" dropdown
  const facets = [];
  for (const d of DOMAIN_LIST) {
    if (!domains[d.id]) continue;
    const test = (it) => it.domain === d.id;
    facets.push({
      id: `d:${d.id}`,
      group: "02 · Cross-operation domains",
      name: d.name,
      color: d.night,
      test,
      match: test,
      crossLinks: (graph) => computeCrossLinks({ graph, facetId: `d:${d.id}` }),
    });
  }
  for (const v of VISUAL_VARIABLES) {
    const test = (it) => it.variable === v.id;
    facets.push({
      id: `v:${v.id}`,
      group: "Visual variables",
      name: v.name,
      color: v.night,
      test,
      match: test,
      crossLinks: (graph) => computeCrossLinks({ graph, facetId: `v:${v.id}` }),
    });
  }
  for (const th of THEORY_SCHOOLS) {
    const test = (it) => it.theory === th.id;
    facets.push({
      id: `th:${th.id}`,
      group: "First-principles theory",
      name: th.name,
      color: th.night,
      test,
      match: test,
      crossLinks: (graph) => computeCrossLinks({ graph, facetId: `th:${th.id}` }),
    });
  }
  for (const role of AI_ROLES) {
    const test = (it) => it.aiRole === role.id;
    facets.push({
      id: `ai:${role.id}`,
      group: "AI-native role",
      name: role.name,
      color: role.night,
      test,
      match: test,
      crossLinks: (graph) => computeCrossLinks({ graph, facetId: `ai:${role.id}` }),
    });
  }
  const activeLayers = [...new Set(items.map((x) => x.layer))];
  if (activeLayers.length > 1) {
    for (const l of activeLayers) {
      const test = (it) => it.layer === l;
      facets.push({
        id: `l:${l}`,
        group: "Source layers",
        name: LAYER_NAMES[l] ?? l,
        color: LAYER_COLORS[l] ?? "#8f8a80",
        test,
        match: test,
      });
    }
  }

  return { items, refsByTech, projects, facets, layers: activeLayers };
}

// Compute cross-cutting canvas silk curves:
//  - When a cross-operation Domain facet ("d:grouping") is active -> connect every operation's instance of that domain (Iris f_004!)
//  - When a Visual Variable facet ("v:color") is active -> connect techniques sharing that variable across operations
//  - When a single item is focused -> trace dashed curves to its secondary (`also[]`) techniques across operations
export function computeCrossLinks({ graph, facetId, focusedItem, dissectItems }) {
  if (!graph) return [];
  const links = [];

  // 1) Multi-select Reverse Dissection (Iris DeAgopZBrUW f_048/f_049):
  //    Trace solid/dashed golden arcs UP from every dissected visual to its primary + secondary techniques!
  if (dissectItems?.length) {
    const techUse = new Map();
    for (const it of dissectItems) {
      for (const tid of [it.techId, ...(it.also ?? [])]) techUse.set(tid, (techUse.get(tid) ?? 0) + 1);
    }
    const techNodeOf = (tid) => graph.wedges.find((w) => w.group === tid || w.id.endsWith(":" + tid));
    for (const it of dissectItems) {
      const pNode = techNodeOf(it.techId);
      if (pNode) {
        const shared = (techUse.get(it.techId) ?? 0) > 1;
        links.push({ from: it.id, to: pNode.id, color: shared ? "#d7b986" : "#5fd3dc", dashed: false, alpha: shared ? 0.92 : 0.6, width: shared ? 2.1 : 1.3 });
      }
      for (const aid of it.also ?? []) {
        const aNode = techNodeOf(aid);
        if (!aNode) continue;
        const shared = (techUse.get(aid) ?? 0) > 1;
        links.push({ from: it.id, to: aNode.id, color: shared ? "#d7b986" : "#8f8a80", dashed: true, alpha: shared ? 0.85 : 0.42, width: shared ? 1.8 : 1.1 });
      }
    }
    return links;
  }

  // 2) Active cross-operation Domain facet: link all level-2 domain nodes carrying that domain id
  if (facetId?.startsWith("d:")) {
    const domId = facetId.slice(2);
    const col = domainById[domId]?.night ?? "#5fd3dc";
    const domNodes = [...graph.byId.values()].filter((n) => n.level === 2 && n.mid === domId);
    for (let i = 0; i < domNodes.length; i++) {
      for (let j = i + 1; j < domNodes.length; j++) {
        links.push({ from: domNodes[i].id, to: domNodes[j].id, color: col, dashed: true, alpha: 0.78, width: 1.7 });
      }
    }
    return links;
  }

  // 3) Active Visual Variable / Theory / AI-Native Role facet: link matching wedges across operations
  if (facetId?.startsWith("v:") || facetId?.startsWith("th:") || facetId?.startsWith("ai:")) {
    const [prefix, val] = facetId.split(":");
    const col = prefix === "v" ? (varById[val]?.night ?? "#d7b986")
      : prefix === "th" ? (theoryById[val]?.night ?? "#6ea8ff")
      : (aiRoleById[val]?.night ?? "#4fd69a");
    const matchWedges = graph.wedges.filter((w) => {
      if (prefix === "v") return (TECH_META[w.group]?.variable) === val;
      if (prefix === "th") return (TECHNIQUE_THEORY[w.group]?.theory) === val;
      return (TECHNIQUE_THEORY[w.group]?.aiRole) === val;
    });
    for (let i = 0; i < matchWedges.length - 1; i++) {
      links.push({ from: matchWedges[i].id, to: matchWedges[i + 1].id, color: col, dashed: true, alpha: 0.65, width: 1.4 });
    }
    return links;
  }

  // 4) Focused single item: link softly to its secondary cross-operation techniques (`also[]`)
  if (focusedItem?.also?.length) {
    for (const aid of focusedItem.also) {
      const target = graph.wedges.find((w) => w.group === aid || w.id.endsWith(":" + aid));
      if (target) links.push({ from: focusedItem.id, to: target.id, color: "#d7b986", dashed: true, alpha: 0.62, width: 1.35 });
    }
  }
  return links;
}

// Compute shared node IDs on the current graph for Dissect golden halos.
export function dissectSharedNodeIds(graph, dissectItems) {
  const out = new Set();
  if (!graph || !dissectItems?.length) return out;
  const techCounts = new Map();
  const domCounts = new Map();
  const opCounts = new Map();
  for (const it of dissectItems) {
    opCounts.set(it.op, (opCounts.get(it.op) ?? 0) + 1);
    domCounts.set(it.domain, (domCounts.get(it.domain) ?? 0) + 1);
    for (const tid of new Set([it.techId, ...(it.also ?? [])])) {
      techCounts.set(tid, (techCounts.get(tid) ?? 0) + 1);
    }
  }
  const threshold = dissectItems.length > 1 ? 2 : 1;
  for (const n of graph.byId.values()) {
    if (n.level === 3 && (techCounts.get(n.group) ?? 0) >= threshold) out.add(n.id);
    if (n.level === 2 && (domCounts.get(n.mid) ?? 0) >= threshold) out.add(n.id);
    if (n.level === 1 && (opCounts.get(n.top) ?? 0) >= threshold) out.add(n.id);
  }
  return out;
}

// Iris Multi-Select Reverse Dissection & Strategy Reconstruction analysis.
export function dissectAnalysis(selectedItems, { refsFor = () => [] } = {}) {
  const items = selectedItems ?? [];
  if (!items.length) {
    return { count: 0, items: [], sharedTechs: [], uniqueTechs: [], sharedOps: [], sharedDomains: [], sharedVars: [], avg: null, summary: "", briefObj: null, briefMd: "" };
  }
  const n = items.length;
  const techHits = new Map(); // techId -> { count, primary, items }
  const opHits = new Map();
  const domHits = new Map();
  const varHits = new Map();

  for (const it of items) {
    opHits.set(it.op, (opHits.get(it.op) ?? 0) + 1);
    domHits.set(it.domain, (domHits.get(it.domain) ?? 0) + 1);
    varHits.set(it.variable, (varHits.get(it.variable) ?? 0) + 1);
    const seen = new Set();
    for (const [tid, isPrimary] of [[it.techId, true], ...(it.also ?? []).map((a) => [a, false])]) {
      if (seen.has(tid)) continue;
      seen.add(tid);
      const cur = techHits.get(tid) ?? { id: tid, count: 0, primary: 0, items: [] };
      cur.count++;
      if (isPrimary) cur.primary++;
      cur.items.push(it.id);
      techHits.set(tid, cur);
    }
  }

  const enrichTech = (entry) => {
    const t = techById.get(entry.id);
    const op = t ? opById[t.op] : null;
    return {
      ...entry,
      name: t?.name ?? entry.id,
      op: t?.op ?? "",
      opName: op?.name ?? "",
      color: op?.night ?? op?.color ?? "#d7b986",
      domain: t?.domain ?? "",
      domainName: DOMAINS[t?.domain]?.name ?? t?.domain ?? "",
      mech: t?.mech ?? "",
      ui: t?.ui ?? "",
    };
  };

  const rankedTechs = [...techHits.values()]
    .map(enrichTech)
    .sort((a, b) => b.count - a.count || b.primary - a.primary || a.name.localeCompare(b.name));

  const sharedTechs = n > 1 ? rankedTechs.filter((t) => t.count >= 2) : rankedTechs.filter((t) => t.primary > 0);
  const uniqueTechs = n > 1 ? rankedTechs.filter((t) => t.count < 2) : rankedTechs.filter((t) => t.primary === 0);

  const sharedOps = [...opHits.entries()].map(([id, count]) => ({ id, count, ...(opById[id] ?? { name: id, night: "#d7b986" }) })).sort((a, b) => b.count - a.count);
  const sharedDomains = [...domHits.entries()].map(([id, count]) => ({ id, count, ...(domainById[id] ?? { name: id, night: "#5fd3dc" }) })).sort((a, b) => b.count - a.count);
  const sharedVars = [...varHits.entries()].map(([id, count]) => ({ id, count, ...(varById[id] ?? { name: id, night: "#d7b986" }) })).sort((a, b) => b.count - a.count);

  const avg = { contrast: 0, density: 0, warmth: 0, kinetic: 0 };
  for (const it of items) {
    for (const k of Object.keys(avg)) avg[k] += it.m?.[k] ?? 50;
  }
  for (const k of Object.keys(avg)) avg[k] = Math.round(avg[k] / n);

  const leadTechs = (sharedTechs.length ? sharedTechs : rankedTechs).slice(0, 4);
  const toneWord = avg.warmth >= 64 ? "warm, tactile" : avg.warmth <= 38 ? "cool, technical" : "balanced neutral";
  const densityWord = avg.density >= 62 ? "information-dense" : avg.density <= 36 ? "airy, restrained" : "structured";
  const motionWord = avg.kinetic >= 65 ? "kinetically alive" : avg.kinetic <= 25 ? "composed and still" : "subtly responsive";
  const contrastWord = avg.contrast >= 75 ? "high-contrast" : avg.contrast <= 45 ? "low-contrast" : "measured contrast";

  const summary = n === 1
    ? `Single specimen profile: ${contrastWord}, ${densityWord}, ${toneWord}, and ${motionWord} — anchored by ${leadTechs.map((t) => t.name).join(" + ")}. Add 1 or more visuals to triangulate shared strategy.`
    : `Reconstructed strategy across ${n} visuals: ${contrastWord}, ${densityWord}, ${toneWord}, and ${motionWord}. ${sharedTechs.length ? `Converges on ${sharedTechs.slice(0, 3).map((t) => t.name).join(", ")}` : `Combines complementary mechanisms (${leadTechs.slice(0, 3).map((t) => t.name).join(", ")})`} across ${sharedOps.map((o) => o.name).join(" & ")}.`;

  const briefIds = [...new Set([...sharedTechs.map((t) => t.id), ...items.map((it) => it.techId)])].slice(0, 8);
  const briefObj = brief(briefIds, { refsFor, target: n > 1 ? "site" : "component" });
  const briefMd = [
    `# Reconstructed Visual Strategy (${n} ${n === 1 ? "specimen" : "specimens"}) · Taste Atlas`,
    "",
    `> ${summary}`,
    "",
    `Visual signature: Contrast ${avg.contrast}/100 · Density ${avg.density}/100 · Warmth ${avg.warmth}/100 · Kinetic ${avg.kinetic}/100`,
    "",
    briefMarkdown(briefObj),
  ].join("\n");

  return { count: n, items, sharedTechs, uniqueTechs, sharedOps, sharedDomains, sharedVars, avg, summary, briefObj, briefMd };
}
