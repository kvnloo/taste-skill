// Taste Atlas adapter for radial-atlas (atlas-engine).
// Wires Iris-grade taxonomy exploration (Radial / Waterfall Tree / Gallery Wall, cross-cutting
// "Any variable" filters, 4-level metro breadcrumb, schematic vector icons, multi-select Dissect
// strategy reconstruction, light/dark themes) + Sound Atlas / Fable Advisor magic (liquid-glass
// sort lenses, held-chip silk wave, held-finger visual loupe, live visual dimension sliders,
// tactile haptics, spring sheet, fullscreen swipe lightbox).
import { OPERATIONS, DOMAINS, TECHNIQUES, LEVELS, MODE, opById } from "./taxonomy.js";
import { brief, briefMarkdown, techById } from "./brief.js";
import {
  VISUAL_VARIABLES, DOMAIN_LIST, TECH_META, ANIMATED_FAMILIES, LAYER_NAMES,
  buildTasteCatalog, computeCrossLinks, dissectSharedNodeIds, dissectAnalysis, varById, domainById,
} from "./taste-data.js";
import { THEORY_SCHOOLS, AI_ROLES, STACK_SURFACES, theoryById, aiRoleById, surfaceById, surfaceRecipe } from "./first-principles.js";
import { drawNodeIcon, iconSVG, iconKeyForNode } from "./icons.js";
import { specimenMarkup, createSpecimenCache } from "./specimen-cache.js";
import { parseUrlOrJsonInput, classifyBookmark, stableHash } from "./taste-classifier.js";
import { listBookmarks, getSummary, upsertBookmarks, upsertGraph } from "./bookmark-store.js";
import { seedTrendingDemoIfEmpty } from "./demo-feed.js";
import { assertSafePublicImport } from "./entities.js";

const RAMPS = {
  contrast: [[70, 92, 110], [95, 211, 220], [255, 214, 102], [255, 110, 150]],
  density:  [[64, 120, 220], [95, 211, 220], [236, 232, 223], [244, 178, 90], [234, 92, 84]],
  warmth:   [[64, 120, 220], [95, 211, 220], [236, 232, 223], [244, 178, 90], [234, 92, 84]],
  kinetic:  [[92, 104, 120], [95, 211, 220], [79, 214, 154], [255, 191, 77]],
};

// Curated 1-tap Dissect pairings so anyone can try reverse-dissection immediately.
const DISSECT_PRESETS = [
  { id: "editorial-hud", label: "Swiss Poster × Telemetry HUD", ids: ["genre-quotation--1", "instrument-language--2", "shared-grid--1"] },
  { id: "quiet-pop", label: "Quiet Space × Color Isolation", ids: ["isolation--1", "color-isolation--1", "warm-neutrals--1"] },
  { id: "living-ui", label: "Ease Settle × Morph × Alive Canvas", ids: ["ease-settle--1", "morph--2", "alive-canvas--1"] },
];

const getJson = (url) => fetch(url, { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).catch(() => null);

// Normalize URLs/JSON/CSV/HTML/X-archive text dropped or pasted into the Import modal into browser-local Taste
// specimens. Classification is delegated to taste-classifier.js (deterministic, no network). The result is an Array of
// items that also carries `{ matched, added }`, the shape radial-atlas expects from `importer.parse`.
function toImportedItem(c, idx = 0) {
  if (!c) return null;
  const t = techById.get(c.technique) ?? TECHNIQUES[0];
  const op = opById[t.op] ?? OPERATIONS[0];
  const domName = DOMAINS[t.domain]?.name ?? t.domain;
  const meta = TECH_META[t.id] ?? { variable: "structure", m: { contrast: 60, density: 50, warmth: 50, kinetic: 20 }, also: [] };
  const vObj = varById[meta.variable] ?? VISUAL_VARIABLES[0];
  const name = String(c.title ?? c.text ?? c.url ?? t.name).trim().slice(0, 96);
  return {
    id: `imp-${c.id ?? `${Date.now().toString(36)}-${idx}`}`,
    kind: "bookmark",
    layer: "ref",
    name,
    sub: `${t.name} \u00b7 Imported`,
    path: [[op.id, op.name, OPERATIONS.indexOf(op)], [t.domain, domName, 0], [t.id, t.name, TECHNIQUES.indexOf(t)]],
    op: op.id,
    domain: t.domain,
    techId: t.id,
    techName: t.name,
    variable: meta.variable,
    variableName: vObj.name,
    family: t.family,
    seed: 1 + (idx % 4),
    animated: false,
    sourceApp: c.sourceApp ?? "web",
    imported: true,
    thumb: c.thumb ?? null,
    hires: c.hires ?? c.thumb ?? null,
    quote: c.thumb ? null : (c.text ?? name),
    author: c.author ?? null,
    url: c.url ?? null,
    mech: t.mech,
    ui: t.ui,
    also: meta.also ?? [],
    m: { ...meta.m },
    links: c.url ? [{ label: "Source", url: c.url }] : [],
    text: `${name} ${c.text ?? ""} ${t.name} ${domName} ${vObj.name}`,
  };
}

function parseTasteImport(text) {
  // Same zero-leak membrane as the Import Sheet: the engine's own paste box and file drop land here, and its toast shows
  // only the fixed LEAK_MESSAGE (never the payload).
  assertSafePublicImport(text);
  const s = String(text ?? "").trim();
  const opts = { importedAt: new Date().toISOString() };
  let recs;
  if (!s) recs = [];
  else if (/^[\[{<]|^window\.YTD\./.test(s) || /<a\s[^>]*href/i.test(s)) recs = parseUrlOrJsonInput(s, opts);
  else {
    // Line mode keeps order: URLs / status links go through the classifier, "Title | technique | note" lines are manual specimens.
    recs = s.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).flatMap((line) => {
      if (/^https?:\/\//i.test(line) || !/\||\t/.test(line)) return parseUrlOrJsonInput(line, opts);
      const [title, tech, note] = line.split(/\s*\|\s*|\t/);
      return [classifyBookmark({ id: `manual-${stableHash(line)}`, sourceApp: "web", title, technique: tech, text: note ?? title }, opts)];
    });
  }
  const items = recs.map(toImportedItem).filter(Boolean);
  return Object.assign(items, { matched: [], added: items });
}

export function createTasteAdapter({ onImageReady, thumbCacheFactory, namespaceSVGFn } = {}) {
  const cache = createSpecimenCache({ onReady: onImageReady, thumbCacheFactory, namespaceSVGFn });
  let catalog = buildTasteCatalog();
  // Keep a mutable array reference for facets so radial-atlas sees both static and private layers seamlessly.
  const facets = [...catalog.facets];

  const groups = OPERATIONS.map((o) => ({
    id: o.id,
    name: o.name,
    color: o.color,
    night: o.night ?? o.color,
    ask: o.ask ?? "",
  }));

  const lenses = [
    { id: "path", name: "Operations" },
    { id: "domain", name: "Domains", legend: "Cross-operation property", groups: DOMAIN_LIST, of: (t) => t.domain },
    { id: "variable", name: "Variables", legend: "Bertin visual variable", groups: VISUAL_VARIABLES, of: (t) => t.variable },
    { id: "theory", name: "Theory", legend: "First-principles school", groups: THEORY_SCHOOLS, of: (t) => t.theory },
    { id: "airole", name: "AI Role", legend: "AI-native paradigm role", groups: AI_ROLES, of: (t) => t.aiRole },
    { id: "contrast", name: "Contrast", legend: "Quiet → Stark", key: "contrast", bands: ["Quiet", "Balanced", "Bold", "Stark"], stops: RAMPS.contrast, color: true },
    { id: "density", name: "Density", legend: "Airy → Dense", key: "density", bands: ["Airy", "Open", "Structured", "Dense"], stops: RAMPS.density, color: true },
    { id: "warmth", name: "Warmth", legend: "Cool → Warm", key: "warmth", bands: ["Clinical", "Neutral", "Warm", "Tactile"], stops: RAMPS.warmth, color: true },
    { id: "kinetic", name: "Kinetic", legend: "Still → Alive", key: "kinetic", bands: ["Still", "Composed", "Responsive", "Alive"], stops: RAMPS.kinetic, color: true },
  ];

  const meters = [
    { key: "contrast", label: "Contrast", lo: "quiet", hi: "stark", format: (v) => `${Math.round(v)}/100` },
    { key: "density",  label: "Density",  lo: "airy",  hi: "dense", format: (v) => `${Math.round(v)}/100` },
    { key: "warmth",   label: "Warmth",   lo: "cool",  hi: "warm",  format: (v) => `${Math.round(v)}/100` },
    { key: "kinetic",  label: "Kinetic",  lo: "still", hi: "alive", format: (v) => `${Math.round(v)}/100` },
  ];

  const scorers = [
    {
      id: "also", w: 0.34,
      score: (a, b) => {
        if (a.techId === b.techId) return 0.55;
        const sa = new Set([a.techId, ...(a.also ?? [])]);
        const sb = new Set([b.techId, ...(b.also ?? [])]);
        let hit = 0;
        for (const x of sa) if (sb.has(x)) hit++;
        return Math.min(1, hit / 2);
      },
      why: (a, b) => {
        if (a.techId === b.techId) return `sibling ${a.techName} execution`;
        const sa = new Set([a.techId, ...(a.also ?? [])]);
        const shared = [b.techId, ...(b.also ?? [])].find((x) => sa.has(x));
        const name = techById.get(shared)?.name ?? shared;
        return shared ? `shares ${name}` : "shared mechanism";
      },
    },
    {
      id: "domain", w: 0.22,
      score: (a, b) => (a.domain === b.domain ? (a.op !== b.op ? 1 : 0.72) : 0),
      why: (a, b) => (a.op !== b.op ? `cross-operation ${DOMAINS[b.domain]?.name ?? b.domain}` : `same ${DOMAINS[b.domain]?.name ?? b.domain} domain`),
    },
    {
      id: "variable", w: 0.18,
      score: (a, b) => (a.variable === b.variable ? 1 : 0),
      why: (a, b) => `same ${b.variableName ?? b.variable} variable`,
    },
    {
      id: "profile", w: 0.26,
      score: (a, b) => {
        if (!a.m || !b.m) return null;
        const keys = ["contrast", "density", "warmth", "kinetic"];
        const d = Math.sqrt(keys.reduce((s, k) => s + ((a.m[k] - b.m[k]) / 100) ** 2, 0) / keys.length);
        return Math.exp(-d * 3.1);
      },
      why: () => "matching visual signature",
    },
  ];

  const pins = [
    { id: "animated", label: "Animated", test: (t) => !!t.animated },
    { id: "multi", label: "Cross-op", test: (t) => (t.also ?? []).some((aid) => techById.get(aid)?.op !== t.op) },
  ];

  const browse = [
    { id: "domains", name: "Domains", key: (t) => DOMAINS[t.domain]?.name ?? t.domain, kind: "chips" },
    { id: "variables", name: "Variables", key: (t) => t.variableName ?? t.variable, kind: "chips" },
    { id: "techniques", name: "Techniques", key: (t) => t.techName ?? t.path[2]?.[1] ?? "" },
  ];

  const portfolio = {
    defaultSort: { col: "contrast", dir: -1 },
    columns: [
      { id: "domain", label: "Domain", value: (t) => DOMAINS[t.domain]?.name ?? t.domain },
      { id: "tech", label: "Technique", value: (t) => t.techName },
      { id: "variable", label: "Variable", value: (t) => t.variableName, mono: true },
      { id: "contrast", label: "Contrast", value: (t) => t.m?.contrast ?? null, numeric: true },
      { id: "density", label: "Density", value: (t) => t.m?.density ?? null, numeric: true },
      { id: "warmth", label: "Warmth", value: (t) => t.m?.warmth ?? null, numeric: true },
      { id: "kinetic", label: "Kinetic", value: (t) => t.m?.kinetic ?? null, numeric: true },
    ],
  };

  function cardHero(t, { esc }) {
    const vObj = varById[t.variable];
    const thObj = theoryById[t.theory];
    const roleObj = aiRoleById[t.aiRole];
    return `
      <div class="ta-hero" data-lightbox="${esc(t.id)}" role="button" tabindex="0" aria-label="Open full screen visual">
        <div class="ta-art">${specimenMarkup(t, { hires: true, fit: "meet" })}</div>
        <div class="ta-hero-meta">
          <span class="ta-pill" style="--tc:${vObj?.night ?? "var(--c)"}">${iconSVG(t.techId, 13)} ${esc(vObj?.name ?? t.variable)}</span>
          ${thObj ? `<span class="ta-pill" style="--tc:${thObj.night}">${esc(thObj.name)}</span>` : ""}
          ${roleObj ? `<span class="ta-pill" style="--tc:${roleObj.night}">${esc(roleObj.name)}</span>` : ""}
          ${t.animated ? `<span class="ta-pill live">LIVE MOTION</span>` : ""}
          ${t.layer && t.layer !== "specimen" ? `<span class="ta-pill">${esc(LAYER_NAMES[t.layer] ?? t.layer)}</span>` : ""}
          <span class="ta-zoom">⤢ Expand</span>
        </div>
      </div>
      <div class="cbody ta-body">
        <div class="ta-note">
          <div class="ta-k">WHY IT WORKS</div>
          <p>${esc(t.mech)}</p>
        </div>
        <div class="ta-note recipe">
          <div class="ta-k">UI RECIPE · BUILD IT</div>
          ${t.techId === "alive-canvas"
            ? `<div class="ta-rules">
                <span class="ta-rule"><b>MAX 1</b> live focal canvas</span>
                <span class="ta-rule"><b>BG #141414</b> accent #e8654f / #d7b986</span>
                <span class="ta-rule"><b>0 CHROME</b> no borders or idle spinners</span>
                <span class="ta-rule"><b>STATE SYNC</b> 60fps voice-bound motion</span>
              </div>`
            : `<p>${esc(t.ui)}</p>`}
        </div>
      </div>`;
  }

  function card(t, { esc }) {
    const alsoHTML = (t.also ?? []).map((aid) => {
      const at = techById.get(aid); if (!at) return "";
      const aop = opById[at.op];
      return `<button type="button" class="ta-chip" data-act="goto-tech" data-tech="${esc(aid)}" style="--tc:${aop?.night ?? "var(--c)"}">${iconSVG(aid, 14)}<span>${esc(at.name)}</span><small>${esc(aop?.name ?? "")}</small></button>`;
    }).filter(Boolean).join("");

    const surfHTML = STACK_SURFACES.map((s) => {
      const strong = (t.surfaces ?? []).includes(s.id);
      return `<button type="button" class="ta-surf${strong ? " hit" : ""}" data-act="brief-surface" data-surface="${esc(s.id)}" style="--sc:${s.color}" title="Copy executable ${esc(s.name)} contract">${esc(s.name)}</button>`;
    }).join("");

    const refsHTML = (t.refs ?? []).length
      ? `<div class="ta-sec"><h4>Recorded examples <small>${t.refsCount ?? t.refs.length}</small></h4><div class="ta-refs">${t.refs.slice(0, 6).map((r) => `
          <a class="ta-ref" href="${esc(r.url ?? "#")}" target="_blank" rel="noopener">
            ${r.thumb ? `<img src="${esc(r.thumb)}" alt="" loading="lazy" referrerpolicy="no-referrer" />` : `<span class="ta-ref-ph">${esc((r.author ?? r.title ?? "•").slice(0, 2).toUpperCase())}</span>`}
            <span><b>${esc(r.title || (r.author ? `@${r.author}` : "Reference"))}</b><small>${esc(r.why ?? r.subject ?? "")}</small></span>
          </a>`).join("")}</div></div>`
      : "";

    return `
      <div class="cbody ta-body">
        ${alsoHTML ? `<div class="ta-sec"><h4>Cross-cutting mechanisms <small>co-occurring</small></h4><div class="ta-chips">${alsoHTML}</div></div>` : ""}
        <div class="ta-sec"><h4>Ship contract <small>copy targeted brief</small></h4><div class="ta-surfs">${surfHTML}</div></div>
        <div class="ta-brief-row">
          <button type="button" class="ta-brief-btn" data-act="brief-site">Copy site brief</button>
          <button type="button" class="ta-brief-btn" data-act="brief-comp">Copy component brief</button>
        </div>
        ${refsHTML}
      </div>`;
  }

  const dissect = {
    sharedNodes: (items, graph) => [...dissectSharedNodeIds(graph, items)],
    crossLinks: (items, graph) => computeCrossLinks({ graph, dissectItems: items }),
    render(items, { esc, sel }) {
      if (!items.length) {
        return `<div class="dx-empty">
          <div class="dx-eyebrow">REVERSE DISSECTION</div>
          <h3>Compare visuals to reconstruct their visual strategy.</h3>
          <p>Select 2 or more specimens (Shift-click on the canvas, tap <b>+ Dissect</b> on any card, or pick a curated pair below). Shared techniques light up in gold with live reverse-trace arcs across operations.</p>
          ${sel ? `<button type="button" class="dx-cta" data-act="dx-add-sel">+ Add “${esc(sel.name)}” to Dissect</button>` : ""}
          <div class="dx-presets">
            <div class="ta-k">TRY A CURATED DISSECTION</div>
            ${DISSECT_PRESETS.map((p) => `<button type="button" class="dx-preset" data-act="dx-preset" data-preset="${esc(p.id)}"><b>${esc(p.label)}</b><small>${p.ids.length} specimens →</small></button>`).join("")}
          </div>
        </div>`;
      }
      const res = dissectAnalysis(items, { refsFor: (tid) => catalog.refsByTech.get(tid) ?? [] });
      const strip = items.map((it, i) => `
        <div class="dx-card" style="--c:${opById[it.op]?.night ?? "#d7b986"}">
          <button type="button" class="dx-card-go" data-id="${esc(it.id)}">
            <span class="dx-num">${i + 1}</span>
            <span class="dx-thumb">${specimenMarkup(it)}</span>
            <span class="dx-lbl"><b>${esc(it.name)}</b><small>${esc(it.techName)}</small></span>
          </button>
          <button type="button" class="dx-rm" data-dx="${esc(it.id)}" aria-label="Remove from dissect">×</button>
        </div>`).join("");

      const techPill = (t, isShared) => `
        <button type="button" class="dx-tech ${isShared ? "shared" : ""}" data-act="goto-tech" data-tech="${esc(t.id)}" style="--tc:${t.color}">
          <span class="dx-tic">${iconSVG(t.id, 15)}</span>
          <span class="dx-tt"><b>${esc(t.name)}</b><small>${esc(t.opName)} › ${esc(t.domainName)}</small></span>
          <span class="dx-cnt">${t.count}/${res.count}</span>
        </button>`;

      const bars = ["contrast", "density", "warmth", "kinetic"].map((k) => {
        const label = k[0].toUpperCase() + k.slice(1);
        const v = res.avg[k];
        return `<div class="dx-bar"><span>${label}</span><i><b style="width:${v}%"></b></i><code>${v}</code></div>`;
      }).join("");

      return `<div class="dx-studio">
        <div class="dx-head">
          <div><div class="dx-eyebrow">STRATEGY DISSECTION</div><h3>${res.count} selected ${res.count === 1 ? "visual" : "visuals"}</h3></div>
          <button type="button" class="dx-clear" data-act="dx-clear">Clear</button>
        </div>
        <div class="dx-strip">${strip}</div>
        <div class="dx-summary">
          <div class="ta-k">RECONSTRUCTED STRATEGY</div>
          <p>${esc(res.summary)}</p>
        </div>
        <div class="dx-bars">${bars}</div>
        ${res.sharedTechs.length ? `<div class="dx-sec"><h4>Shared mechanisms <small>${res.sharedTechs.length} converging</small></h4><div class="dx-techs">${res.sharedTechs.map((t) => techPill(t, true)).join("")}</div></div>` : ""}
        ${res.uniqueTechs.length ? `<div class="dx-sec"><h4>Distinct accents <small>${res.uniqueTechs.length}</small></h4><div class="dx-techs">${res.uniqueTechs.map((t) => techPill(t, false)).join("")}</div></div>` : ""}
        <div class="dx-sec"><h4>Ship strategy to surface <small>one-tap contract</small></h4><div class="ta-surfs">${STACK_SURFACES.map((s) => `<button type="button" class="ta-surf hit" data-act="dx-surface" data-surface="${esc(s.id)}" style="--sc:${s.color}">${esc(s.name)}</button>`).join("")}</div></div>
        <div class="dx-export">
          <button type="button" class="ta-brief-btn primary" data-act="dx-copy-md">Copy Strategy Brief (MD)</button>
          <button type="button" class="ta-brief-btn" data-act="dx-copy-json">Copy JSON</button>
        </div>
      </div>`;
    },
  };

  async function loadData() {
    let [bookmarks, sources, history, links, work, workLinks] = MODE
      ? [null, await getJson(`./data/${MODE}.atlas.json`), null, null, null, null]
      : await Promise.all([
        getJson("./data/bookmarks.atlas.json"),
        getJson("./data/sources.atlas.json"),
        getJson("./data/history.atlas.json"),
        getJson("./data/links.atlas.json"),
        getJson("./data/work.atlas.json"),
        getJson("./data/work-links.json"),
      ]);
    // Merge bookmarks imported on the landing page (IndexedDB) so they appear in the atlas without a server.
    let imported = await listBookmarks().catch(() => []);
    if (!imported.length && !(bookmarks?.items?.length) && typeof location !== "undefined") {
      const q = new URLSearchParams(location.search);
      const wantsDemo = q.get("film") !== "1" && (q.get("demo") === "1" || location.protocol === "https:");
      if (wantsDemo) {
        const res = await seedTrendingDemoIfEmpty({ getSummary, upsertBookmarks, upsertGraph }).catch(() => null);
        if (res?.seeded) imported = await listBookmarks().catch(() => []);
      }
    }
    if (imported.length) bookmarks = { ...(bookmarks ?? {}), items: [...(bookmarks?.items ?? []), ...imported] };
    catalog = buildTasteCatalog({ bookmarks, sources, history, links, work, workLinks });
    // Sync dynamic facets (e.g., private source layers if present) onto the shared array.
    facets.length = 0;
    facets.push(...catalog.facets);
    cache.prewarm(catalog.items);
    const projects = catalog.projects.map((p) => ({
      ...p,
      summaryHTML: ({ esc }) => `<div class="ta-proj-banner"><b>${esc(p.name)}</b><small>${esc(p.desc)}</small></div>`,
    }));
    return { items: catalog.items, projects };
  }

  async function onAction(act, el, ctx) {
    const { item, dissect: dxItems, all, copy, toast, select, toggleDissect } = ctx;
    if (act === "brief-site" || act === "brief-comp") {
      if (!item) return true;
      const target = act === "brief-comp" ? "component" : "site";
      const b = brief([item.techId, ...(item.also ?? []).slice(0, 2)], { refsFor: (tid) => catalog.refsByTech.get(tid) ?? [], target });
      await copy(briefMarkdown(b));
      toast(`Copied ${target} brief for ${item.techName}`);
      return true;
    }
    if (act === "goto-tech") {
      const tid = el?.dataset?.tech;
      const targetItem = all.find((x) => x.techId === tid);
      if (targetItem) select(targetItem.id, { fly: true, view: "track" });
      return true;
    }
    if (act === "dx-add-sel") {
      if (item) toggleDissect(item.id);
      return true;
    }
    if (act === "dx-clear") {
      window.__atlas?.clearDissect?.();
      toast("Cleared Dissect selection");
      return true;
    }
    if (act === "dx-preset") {
      const p = DISSECT_PRESETS.find((x) => x.id === el?.dataset?.preset);
      if (!p) return true;
      window.__atlas?.clearDissect?.();
      for (const id of p.ids) if (ctx.byId.has(id)) toggleDissect(id);
      window.__atlas?.setView?.("dissect");
      return true;
    }
    if (act === "brief-surface" || act === "dx-surface") {
      const sid = el?.dataset?.surface;
      const surf = surfaceById[sid];
      if (!surf) return true;
      const ids = act === "dx-surface" && dxItems?.length
        ? [...new Set(dxItems.flatMap((x) => [x.techId, ...(x.also ?? []).slice(0, 1)]))]
        : item ? [item.techId, ...(item.also ?? []).slice(0, 2)] : [];
      const b = brief(ids, { refsFor: (tid) => catalog.refsByTech.get(tid) ?? [], target: "site" });
      const md = [
        `# ${surf.name} (${surf.repo}) · Targeted Design Contract`,
        "",
        `> ${surf.role}`,
        "",
        "## Surface Constraints",
        ...surf.constraints.map((c) => `- ${c}`),
        "",
        ...b.techniques.flatMap((t) => [
          `## ${t.name} (${t.lineage.operation} → ${t.lineage.domain})`,
          `- Why it works: ${t.mechanism}`,
          `- Build it: ${t.ui}`,
          `- **${surf.name} contract**: ${surfaceRecipe(t.id, surf.id)}`,
          "",
        ]),
      ].join("\n");
      await copy(md);
      toast(`Copied ${surf.name} design contract`);
      return true;
    }
    if (act === "dx-copy-md" || act === "dx-copy-json") {
      const res = dissectAnalysis(dxItems, { refsFor: (tid) => catalog.refsByTech.get(tid) ?? [] });
      if (!res.count) return true;
      await copy(act === "dx-copy-json" ? JSON.stringify(res.briefObj, null, 2) : res.briefMd);
      toast(act === "dx-copy-json" ? "Copied Dissect brief JSON" : "Copied Dissect strategy brief");
      return true;
    }
    return false;
  }

  return {
    title: MODE ? `${MODE[0].toUpperCase() + MODE.slice(1)} Atlas` : "Taste Atlas",
    noun: ["specimen", "specimens"],
    levels: LEVELS.map((s) => s[0] + s.slice(1).toLowerCase()),
    groups,
    lenses,
    facets,
    facetLabel: "Any variable",
    meters,
    scorers,
    pins,
    browse,
    portfolio,
    dissect,
    layouts: ["radial", "tree", "wall"],
    defaultLayout: "radial",
    commandMenu: true,
    menuPillLabel: "Atlas",
    menuLabels: { lenses: "Deconstruct by", filter: "Filter & Theory", ship: "Ship to surface", scope: "Scope & Motion", shipToast: "Surface lens" },
    themes: true,
    defaultTheme: "dark",
    metroCard: true,
    media: false,
    embedMissing: false,
    fullscreenHint: false,
    emptyTitle: "Tap a specimen",
    tapHint: "or hold map to magnify",
    idleHint: "Drag the map to wander · tap ATLAS to slice",
    layout: { share: "sqrt" },
    tabs: ["track", "similar", "library", "dissect", "portfolio"],
    views: { track: "Inspect", similar: "Related", library: "Library", dissect: "Dissect", portfolio: "Catalog" },
    picks: { label: "Saved", add: "♥ Save", on: "♥ Saved" },
    searchPlaceholder: "Search a technique, visual variable, or mood…",
    motionLabel: "Animate motion specimens and map drift",
    ariaMap: "Taste Atlas: visual design techniques organized by operation, domain, technique, and specimen",
    radius: (t) => t.m?.contrast ?? null,
    rowSub: (t) => `${t.techName} · ${DOMAINS[t.domain]?.name ?? t.domain} · ${t.variableName}`,
    leafImage: (item, pxSize, nowMs) => cache.leafImage(item, pxSize, nowMs),
    leafCard: { ratio: 1.25 },
    animatedItem: (item) => !!item?.animated,
    drawIcon: (ctx, node, r, color, ink) => drawNodeIcon(ctx, node, r, color, ink),
    iconSVG: (node) => iconSVG(iconKeyForNode(node), 15),
    thumbHTML: (item) => specimenMarkup(item, { fit: "slice" }),
    lightbox: (item) => `<div class="ta-lbx-art">${specimenMarkup(item, { hires: true, fit: "meet" })}</div>`,
    itemLinks: (item, graph) => computeCrossLinks({ graph, focusedItem: item }),
    cardHero,
    card,
    onAction,
    data: loadData,
    importer: {
      cta: "+ Import visuals",
      title: "Import references or URLs",
      hint: "Paste URLs (one per line), JSON items, or Title | technique-id | note. Items join the map immediately on this device.",
      placeholder: "https://example.com/editorial-poster\nSwiss grid layout | shared-grid | crisp 12-column rhythm",
      parse: parseTasteImport,
    },
  };
}
