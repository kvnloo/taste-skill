// First-Principles UX / UI / Art / Design & AI-Native Paradigm Matrix.
// Pure ES module (zero DOM or npm dependencies): grounds Taste Atlas's taxonomy in perceptual,
// semiotic, ergonomic, and AI-native theory, and compiles techniques into concrete recipes for
// Kevin's 5 interactive surfaces (Ripple, Elements, z0live, Glide, Hermes Meetings).

export const THEORY_SCHOOLS = [
  { id: "gestalt",    name: "Gestalt & Arnheim",       color: "#2f6fd6", night: "#6ea8ff", thinkers: "Wertheimer, Koffka, Arnheim (1954)", core: "Perception is visual thinking: proximity, similarity, closure, continuity, figure-ground, and visual weight vectors." },
  { id: "bertin",     name: "Bertin Visual Variables", color: "#d6453d", night: "#ff6b5f", thinkers: "Jacques Bertin (1967), MacEachren",  core: "Retinal encoding channels (position, size, value, texture, hue, orientation, shape) matched to associative, selective, ordered, or quantitative data." },
  { id: "rhetoric",   name: "Visual Rhetoric & Type",  color: "#7b3fa0", night: "#c38bff", thinkers: "Müller-Brockmann, Rand, Munari",     core: "Metaphor, synecdoche, contrast, editorial voice, and strict grid systems that argue and persuade without decoration." },
  { id: "tufte-rams", name: "Tufte & Rams Restraint",  color: "#c2457a", night: "#ff86b8", thinkers: "Edward Tufte, Dieter Rams",          core: "Maximize data-ink ratio; eliminate chartjunk and clashing control clusters; 'less, but better'; honest materiality." },
  { id: "ergonomics", name: "Fitts, Hick & Thumb UX",  color: "#c27c0e", night: "#ffbf4d", thinkers: "Fitts, Hick-Hyman, Norman, Apple/M3", core: "High-frequency triggers live in the natural lower thumb arc (44-48px); power filters disclose progressively in multi-level command menus." },
  { id: "ai-native",  name: "AI-Native Malleable UI",  color: "#1f8a5b", night: "#4fd69a", thinkers: "Bret Victor, C. Alexander, GenUI",   core: "Software as a plastic medium: ephemeral surfaces arrive for intent, allow direct manipulation, encode live agent state in motion, and dissolve into receipts." },
];
export const theoryById = Object.fromEntries(THEORY_SCHOOLS.map((s) => [s.id, s]));

export const AI_ROLES = [
  { id: "ephemeral-arrival", name: "Ephemeral Arrival",  color: "#1f8a5b", night: "#4fd69a", ask: "surfaces arrive on intent and dissolve into receipts" },
  { id: "spatial-context",   name: "Spatial Context",    color: "#2f6fd6", night: "#6ea8ff", ask: "whole picture at once on a pan/zoom canvas" },
  { id: "agent-state",       name: "Agent State Motion", color: "#c27c0e", night: "#ffbf4d", ask: "speed, rhythm, and glow encode real activity" },
  { id: "evidence-receipt",  name: "Evidence & Receipt", color: "#7b3fa0", night: "#c38bff", ask: "verbatim sources, telemetry, and honest provenance" },
  { id: "direct-steering",   name: "Direct Steering",    color: "#d6453d", night: "#ff6b5f", ask: "point, drag, loupe, or slide to steer AI outputs" },
  { id: "tactile-trust",     name: "Tactile Calm",       color: "#c2457a", night: "#ff86b8", ask: "warm dark / archival paper surfaces with gold focus rim" },
];
export const aiRoleById = Object.fromEntries(AI_ROLES.map((r) => [r.id, r]));

// Kevin's 5 unified interactive surfaces — Taste Atlas compiles deconstructed mechanisms directly to these contracts.
export const STACK_SURFACES = [
  {
    id: "ripple",
    name: "Ripple",
    repo: "kvnloo/ripple",
    role: "Infinite P2P CRDT spatial canvas, MCP Apps (SEP-1865) host, S25 S-Pen live annotation & ripple.review/v1",
    color: "#5fd3dc",
    constraints: [
      "Spatial canvas stays uncluttered; dock + menus tuck into thumb-reachable lower chrome.",
      "Every MCP App card has one focal hero, clean gold selection rim, and zero generic dashboard boilerplate.",
      "S-Pen / pointer gestures anchor directly to coordinates and emit structured spen.defect/v1 receipts.",
    ],
    techs: ["shared-grid", "common-region", "proximity", "leading-lines", "morph", "isolation", "instrument-language", "scale-jump", "ease-settle", "closure"],
  },
  {
    id: "elements",
    name: "Elements",
    repo: "kvnloo/elements",
    role: "Mobile-first Android Window Glass + 50+ ephemeral-ui card kinds + OpenUI charts + Dash gestures + lanes-kit orbs",
    color: "#d7b986",
    constraints: [
      "Phone-first natural thumb arc: bottom sheet + multi-level pill menus, 44-48px touch targets, zero top-bar stretching.",
      "Window Glass / Living Night ground (#0d1112) with gold (#d7b986) rim for selection only.",
      "Ephemeral cards mirror each source app's authentic visual language and collapse cleanly into receipts.",
    ],
    techs: ["tactile-surface", "ease-settle", "stagger", "morph", "color-isolation", "value-hierarchy", "common-region", "warm-neutrals", "scale-jump", "reading-path"],
  },
  {
    id: "z0live",
    name: "z0live",
    repo: "kvnloo/z0live + z0live-tv",
    role: "Realtime voice conductor, multi-tier fast/slow answer lanes, thinking-orbs state motion, 10-foot 85\" TV hero + 4x4 grid",
    color: "#4fd69a",
    constraints: [
      "Motion encodes real state: fast lane moves fast, slow lane moves slowly; hold readable states >= 1.5s (T7).",
      "One orb = one agent presence (thinking-orbs); never add silly decorative orbiting indicators (H10).",
      "10-foot TV legibility: one full-res hero beside crisp labelled 4x4 grid; zero microscopic text.",
    ],
    techs: ["alive-canvas", "ticker", "ease-settle", "stagger", "continuity", "instrument-language", "scale-jump", "figure-ground", "color-isolation", "parallax-depth"],
  },
  {
    id: "glide",
    name: "Glide",
    repo: "kvnloo/glide",
    role: "Tern desktop agent workspace, local corrections memory, focus blocks & digests, Socratic council, LLM ephemeral-ui cards",
    color: "#c38bff",
    constraints: [
      "Command-palette flow (Zeron anchor A07): type intent -> instant result, zero maze navigation.",
      "Corrections memory & digests stay scannable: editorial serif headlines + mono provenance stamps.",
      "Cards compile from ephemeral-ui schema contracts so LLMs never hallucinate arbitrary CSS.",
    ],
    techs: ["editorial-serif", "value-hierarchy", "reading-path", "shared-grid", "semantic-contrast", "instrument-language", "warm-neutrals", "proximity", "similarity", "genre-quotation"],
  },
  {
    id: "hermes-meetings",
    name: "Hermes Meetings",
    repo: "kvnloo/hermes-meetings",
    role: "LiveKit multi-person rooms, Google Meet shell, listening mode & z0live bridge, strict owner vs guest proposal boundary",
    color: "#ff86b8",
    constraints: [
      "Owner authority vs guest proposals must be unmistakable visually (distinct color/badge + verbatim provenance).",
      "Listening-mode ghost cards arrive quietly without stealing focus from live speakers (T3, T6).",
      "Shared canvas embeds Ripple cleanly; zero duplicate canvas chrome in the Meet shell.",
    ],
    techs: ["similarity", "common-region", "figure-ground", "semantic-contrast", "continuity", "isolation", "visual-metaphor", "synecdoche", "closure", "texture-break"],
  },
];
export const surfaceById = Object.fromEntries(STACK_SURFACES.map((s) => [s.id, s]));

// First-principles + AI-native metadata for all 30 Taste Atlas techniques.
export const TECHNIQUE_THEORY = {
  "color-isolation":       { theory: "bertin",     aiRole: "direct-steering",   cognitiveLoad: "low",    surfaces: ["elements", "z0live", "ripple"] },
  "scale-jump":            { theory: "bertin",     aiRole: "evidence-receipt",  cognitiveLoad: "low",    surfaces: ["z0live", "elements", "ripple"] },
  "texture-break":         { theory: "bertin",     aiRole: "tactile-trust",     cognitiveLoad: "medium", surfaces: ["elements", "hermes-meetings"] },
  "semantic-contrast":     { theory: "rhetoric",   aiRole: "evidence-receipt",  cognitiveLoad: "low",    surfaces: ["glide", "hermes-meetings", "ripple"] },
  "isolation":             { theory: "tufte-rams", aiRole: "tactile-trust",     cognitiveLoad: "low",    surfaces: ["ripple", "elements", "hermes-meetings"] },
  "complementary-pairing": { theory: "bertin",     aiRole: "direct-steering",   cognitiveLoad: "medium", surfaces: ["elements", "z0live"] },

  "visual-metaphor":       { theory: "rhetoric",   aiRole: "agent-state",       cognitiveLoad: "medium", surfaces: ["z0live", "hermes-meetings", "ripple"] },
  "form-substitution":     { theory: "rhetoric",   aiRole: "ephemeral-arrival", cognitiveLoad: "medium", surfaces: ["elements", "ripple"] },
  "synecdoche":            { theory: "rhetoric",   aiRole: "ephemeral-arrival", cognitiveLoad: "low",    surfaces: ["elements", "hermes-meetings"] },
  "closure":               { theory: "gestalt",    aiRole: "spatial-context",   cognitiveLoad: "low",    surfaces: ["ripple", "hermes-meetings"] },
  "genre-quotation":       { theory: "rhetoric",   aiRole: "tactile-trust",     cognitiveLoad: "medium", surfaces: ["glide", "elements"] },
  "instrument-language":   { theory: "tufte-rams", aiRole: "evidence-receipt",  cognitiveLoad: "medium", surfaces: ["z0live", "ripple", "glide"] },

  "proximity":             { theory: "gestalt",    aiRole: "spatial-context",   cognitiveLoad: "low",    surfaces: ["ripple", "glide", "elements"] },
  "similarity":            { theory: "gestalt",    aiRole: "spatial-context",   cognitiveLoad: "low",    surfaces: ["hermes-meetings", "glide", "ripple"] },
  "common-region":         { theory: "gestalt",    aiRole: "ephemeral-arrival", cognitiveLoad: "low",    surfaces: ["elements", "ripple", "hermes-meetings"] },
  "continuity":            { theory: "gestalt",    aiRole: "agent-state",       cognitiveLoad: "low",    surfaces: ["z0live", "hermes-meetings", "ripple"] },
  "shared-grid":           { theory: "rhetoric",   aiRole: "spatial-context",   cognitiveLoad: "medium", surfaces: ["ripple", "glide", "z0live"] },

  "leading-lines":         { theory: "ergonomics", aiRole: "direct-steering",   cognitiveLoad: "low",    surfaces: ["ripple", "z0live"] },
  "reading-path":          { theory: "ergonomics", aiRole: "direct-steering",   cognitiveLoad: "low",    surfaces: ["glide", "elements"] },
  "figure-ground":         { theory: "gestalt",    aiRole: "evidence-receipt",  cognitiveLoad: "low",    surfaces: ["z0live", "hermes-meetings", "elements"] },
  "value-hierarchy":       { theory: "tufte-rams", aiRole: "evidence-receipt",  cognitiveLoad: "low",    surfaces: ["glide", "elements", "z0live"] },

  "ease-settle":           { theory: "ai-native",  aiRole: "ephemeral-arrival", cognitiveLoad: "low",    surfaces: ["elements", "ripple", "z0live"] },
  "stagger":               { theory: "ai-native",  aiRole: "ephemeral-arrival", cognitiveLoad: "low",    surfaces: ["elements", "z0live", "glide"] },
  "morph":                 { theory: "ai-native",  aiRole: "direct-steering",   cognitiveLoad: "low",    surfaces: ["ripple", "elements"] },
  "parallax-depth":        { theory: "ergonomics", aiRole: "spatial-context",   cognitiveLoad: "medium", surfaces: ["z0live", "ripple"] },
  "ticker":                { theory: "ai-native",  aiRole: "agent-state",       cognitiveLoad: "low",    surfaces: ["z0live", "glide"] },

  "tactile-surface":       { theory: "tufte-rams", aiRole: "tactile-trust",     cognitiveLoad: "low",    surfaces: ["elements", "ripple"] },
  "warm-neutrals":         { theory: "tufte-rams", aiRole: "tactile-trust",     cognitiveLoad: "low",    surfaces: ["elements", "glide"] },
  "editorial-serif":       { theory: "rhetoric",   aiRole: "tactile-trust",     cognitiveLoad: "low",    surfaces: ["glide", "elements"] },
  "alive-canvas":          { theory: "ai-native",  aiRole: "agent-state",       cognitiveLoad: "low",    surfaces: ["z0live", "ripple"] },
};

// AI-Native Paradigm Evolution: how classical visual principles transform for human+agent software.
export const AI_PARADIGM_SHIFTS = [
  {
    id: "static-to-ephemeral",
    from: "Static pre-compiled screens & deep nav trees",
    to: "Ephemeral intent surfaces that arrive on demand and dissolve into receipts",
    firstPrinciple: "Tufte Data-Ink + Norman Progressive Disclosure (T3)",
    appliesTo: ["elements", "ripple", "hermes-meetings"],
  },
  {
    id: "imitate-to-deconstruct",
    from: "Static moodboards & surface visual imitation",
    to: "First-principles deconstruction into composable, re-combinable mechanism primitives",
    firstPrinciple: "Christopher Alexander Pattern Language + Bertin Visual Variables",
    appliesTo: ["ripple", "elements", "glide"],
  },
  {
    id: "top-chrome-to-thumb-palette",
    from: "Top-bar toolbars & flat pill bloat",
    to: "Serene canvas + thumb-anchored multi-level liquid-glass command menu",
    firstPrinciple: "Fitts's Thumb Arc + Hick-Hyman Progressive Disclosure + Rams Restraint (T1, T9, H12)",
    appliesTo: ["elements", "ripple", "glide"],
  },
  {
    id: "decorative-to-state-motion",
    from: "Decorative spinners & idle looping flair",
    to: "State-encoded kinetic language (lane speed, listening/thinking orb, settling physics)",
    firstPrinciple: "Arnheim Visual Dynamics + Bret Victor Immediate Feedback (T6, T7)",
    appliesTo: ["z0live", "elements", "ripple"],
  },
  {
    id: "chat-only-to-direct-steering",
    from: "Pure text chat prompts disconnected from visual artifacts",
    to: "Direct manipulation + voice/pen pointing (loupe, live meters, S-Pen crops, Dissect) feeding back into agent constraints",
    firstPrinciple: "Bret Victor Malleable Media + EnriTarta 'Speak, Point, Ship' (T2, A02)",
    appliesTo: ["ripple", "z0live", "hermes-meetings", "elements"],
  },
];

// Compile a stack-targeted implementation recipe for a technique + surface pair.
export function surfaceRecipe(techId, surfaceId) {
  const surf = surfaceById[surfaceId];
  const meta = TECHNIQUE_THEORY[techId];
  if (!surf || !meta) return "";
  const th = theoryById[meta.theory];
  const role = aiRoleById[meta.aiRole];
  const map = {
    ripple: `Render on the Ripple spatial canvas (${surf.repo}) as a composable MCP App card or canvas cue — honor ${th.name} (${role.name}); zero competing chrome.`,
    elements: `Implement as an Android Window Glass / ephemeral-ui card primitive (${surf.repo}) within the lower thumb arc — honor ${th.name} (${role.name}) with gold #d7b986 selection rim.`,
    z0live: `Bind to live voice/lane state (${surf.repo}) so motion/contrast reflects actual fast/slow lane latency and holds >= 1.5s at 10-foot TV legibility (${role.name}).`,
    glide: `Emit as a schema-backed Tern workspace block (${surf.repo}) triggered from command palette — pair editorial serif header with mono provenance (${th.name}).`,
    "hermes-meetings": `Apply inside LiveKit room / Meet shell (${surf.repo}) with explicit owner-vs-guest provenance markers and non-intrusive arrival (${role.name}).`,
  };
  return map[surfaceId] ?? "";
}

// Compute coverage & blind-spot diagnostics for the Research Engine and Taste Atlas audit.
export function researchMatrix(techniques) {
  const byTheory = new Map(THEORY_SCHOOLS.map((s) => [s.id, []]));
  const byRole = new Map(AI_ROLES.map((r) => [r.id, []]));
  const bySurface = new Map(STACK_SURFACES.map((s) => [s.id, []]));

  for (const t of techniques) {
    const m = TECHNIQUE_THEORY[t.id];
    if (!m) continue;
    byTheory.get(m.theory)?.push(t.id);
    byRole.get(m.aiRole)?.push(t.id);
    for (const s of m.surfaces) bySurface.get(s)?.push(t.id);
  }
  return {
    schools: THEORY_SCHOOLS.map((s) => ({ ...s, count: byTheory.get(s.id).length, techniques: byTheory.get(s.id) })),
    aiRoles: AI_ROLES.map((r) => ({ ...r, count: byRole.get(r.id).length, techniques: byRole.get(r.id) })),
    surfaces: STACK_SURFACES.map((s) => ({ ...s, count: bySurface.get(s.id).length, techniques: bySurface.get(s.id) })),
    shifts: AI_PARADIGM_SHIFTS,
  };
}
