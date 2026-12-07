#!/usr/bin/env node
// First-Principles UX / UI / Art / Design & AI-Native Research Engine for Taste Atlas.
// Node 22+, zero external dependencies.
//
// Usage:
//   node scripts/research-engine.mjs matrix [--json]
//   node scripts/research-engine.mjs query "<topic>" [--surface ripple|elements|z0live|glide|hermes-meetings] [--live] [--json]
//   node scripts/research-engine.mjs brief <tech-id...> [--surface ripple|elements|z0live|glide|hermes-meetings] [--json]
//   node scripts/research-engine.mjs tactile [--surface ripple|elements|z0live|glide|hermes-meetings] [--json]
//   node scripts/research-engine.mjs audit [--top-controls N] [--rail-controls N] [--thumb-reachable-pct N] [--json]
import { realpathSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { TECHNIQUES, OPERATIONS, DOMAINS, opById } from "../src/taxonomy.js";
import { brief, briefMarkdown, suggest, techById } from "../src/brief.js";
import {
  THEORY_SCHOOLS, AI_ROLES, STACK_SURFACES, TECHNIQUE_THEORY, AI_PARADIGM_SHIFTS,
  TACTILE_MECHANISMS, theoryById, aiRoleById, surfaceById, surfaceRecipe, researchMatrix, tactileContract,
} from "../src/first-principles.js";

const MCP = process.env.TASTE_SEARCH_MCP ?? "https://mcp.exa.ai/mcp";
const UA = "Mozilla/5.0 (compatible; TasteAtlasResearchEngine/1.0)";

const argv = process.argv.slice(2);
const cmd = argv[0] ?? "matrix";
const rest = argv.slice(1);
const hasFlag = (f) => rest.includes(f);
const opt = (f) => { const i = rest.indexOf(f); return i >= 0 ? rest[i + 1] : null; };
const pos = rest.filter((a, i) => !a.startsWith("--") && !(rest[i - 1]?.startsWith("--") && !["--json", "--live"].includes(rest[i - 1])));

// Live internet deep research via Exa keyless MCP (same zero-key endpoint as scripts/board.mjs).
export async function liveSearch(query, numResults = 6) {
  const res = await fetch(MCP, {
    method: "POST",
    signal: AbortSignal.timeout(25000),
    headers: { "content-type": "application/json", accept: "application/json, text/event-stream", "user-agent": UA },
    body: JSON.stringify({
      jsonrpc: "2.0", id: 1, method: "tools/call",
      params: { name: "web_search_exa", arguments: { query, numResults } },
    }),
  });
  if (!res.ok) throw new Error(`Exa MCP HTTP ${res.status}`);
  const raw = await res.text();
  const payload = JSON.parse(raw.match(/^data: (.+)$/m)?.[1] ?? raw);
  if (payload.error) throw new Error(payload.error.message);
  const text = (payload.result?.content ?? []).map((c) => c.text ?? "").join("\n");
  const sources = [];
  for (const block of text.split(/(?=^Title: )/m)) {
    const title = block.match(/^Title: (.+)$/m)?.[1]?.trim();
    const url = block.match(/^URL: (https?:\/\/\S+)$/m)?.[1]?.trim();
    const snippet = block.replace(/^Title: .+\n|^URL: .+\n|^Published Date: .+\n|^Author: .+\n/gm, "").trim().slice(0, 360);
    if (title || url) sources.push({ title: title ?? url, url: url ?? "", snippet });
  }
  return sources.slice(0, numResults);
}

// Decompose a topic / reference / research synthesis into first-principles mechanisms & target surface recipes.
export function decomposeTopic(topic, { surface = null, sources = [] } = {}) {
  const combined = `${topic} ${sources.map((s) => `${s.title} ${s.snippet}`).join(" ")}`;
  const ranked = suggest(combined, 8).map((r) => {
    const t = techById.get(r.id);
    const meta = TECHNIQUE_THEORY[r.id];
    const op = opById[t.op];
    return {
      id: t.id,
      name: t.name,
      score: r.score,
      lineage: `${op.name} -> ${DOMAINS[t.domain].name} -> ${t.name}`,
      mechanism: t.mech,
      ui: t.ui,
      theory: meta ? theoryById[meta.theory]?.name : "",
      aiRole: meta ? aiRoleById[meta.aiRole]?.name : "",
      cognitiveLoad: meta?.cognitiveLoad ?? "medium",
      surfaces: meta?.surfaces ?? [],
      surfaceRecipe: surface ? surfaceRecipe(t.id, surface) : null,
    };
  });
  const matchedSchools = [...new Set(ranked.map((r) => r.theory).filter(Boolean))];
  const matchedRoles = [...new Set(ranked.map((r) => r.aiRole).filter(Boolean))];
  const target = surface ? surfaceById[surface] : null;
  return {
    kind: "taste-atlas.research.v1",
    topic,
    surface: target ? { id: target.id, name: target.name, repo: target.repo, constraints: target.constraints } : null,
    firstPrinciples: matchedSchools,
    aiNativeRoles: matchedRoles,
    mechanisms: ranked,
    relevantShifts: AI_PARADIGM_SHIFTS.filter((sh) => !surface || sh.appliesTo.includes(surface)),
    sources,
  };
}

// Compile a Stack-Targeted Design Brief (Deconstruct -> Recombine -> Ship).
export function compileSurfaceBrief(ids, surfaceId) {
  const base = brief(ids, { target: "site" });
  const surf = surfaceId ? surfaceById[surfaceId] : null;
  const enriched = base.techniques.map((t) => {
    const meta = TECHNIQUE_THEORY[t.id];
    return {
      ...t,
      theory: meta ? theoryById[meta.theory]?.name : null,
      aiRole: meta ? aiRoleById[meta.aiRole]?.name : null,
      cognitiveLoad: meta?.cognitiveLoad ?? "medium",
      surfaceRecipe: surf ? surfaceRecipe(t.id, surf.id) : null,
    };
  });
  const md = [
    `# ${surf ? `${surf.name} (${surf.repo})` : "Taste Atlas"} · Executable Design Contract`,
    "",
    ...(surf ? [`> Surface role: ${surf.role}`, "", "## Non-negotiable Surface Constraints", ...surf.constraints.map((c) => `- ${c}`), ""] : []),
    "## Deconstructed Mechanisms & Build Recipes",
    "",
    ...enriched.flatMap((t) => [
      `### ${t.name}  ·  ${t.lineage.operation} → ${t.lineage.domain}`,
      `- First principle: ${t.theory ?? "—"} · AI-native role: ${t.aiRole ?? "—"} · Cognitive load: ${t.cognitiveLoad}`,
      `- Why it works: ${t.mechanism}`,
      `- Generic UI recipe: ${t.ui}`,
      ...(t.surfaceRecipe ? [`- **${surf.name} target contract**: ${t.surfaceRecipe}`] : []),
      "",
    ]),
    "## Verification Gate (Process over Outcomes)",
    "- Capture before/after renders on desktop (1440×900) and mobile (390×844).",
    "- Verify T1 (one focal hero), T4 (every glyph has plain words), T6 (motion encodes real state), T9 (calm dark/paper + gold selection rim), H12 (no clashing control clusters).",
  ].join("\n");
  return { kind: "taste-atlas.surface-brief.v1", surface: surf, techniques: enriched, markdown: md };
}

// Quantitative First-Principles UX Shell Audit (Tufte Data-Ink + Fitts Thumb Zone + Hick Menu Load + Kevin T1-T12).
export function auditShell({ topControls = 2, railControls = 5, thumbReachablePct = 85, hiddenPowerControls = 6 } = {}) {
  const checks = [
    {
      id: "T1_H12_TOP_CALM",
      principle: "Dieter Rams Restraint + Fitts Thumb Arc (T1, H12)",
      pass: topControls <= 2,
      measured: `${topControls} controls in top bar (target <= 2: brand + subtle utility)`,
      fix: topControls > 2 ? "Move layout/theme/filter controls out of top bar into thumb-anchored multi-level command menu." : "Clean, calm top bar.",
    },
    {
      id: "HICK_RAIL_DENSITY",
      principle: "Hick-Hyman Law + Tufte Data-Ink Ratio (H5, H12)",
      pass: railControls <= 6,
      measured: `${railControls} idle controls on bottom rail (target <= 6: 1 command pill + primary lens chips)`,
      fix: railControls > 6 ? "Collapse secondary filters/projects/attributes into sub-menus; surface active filter chips ephemerally only when enabled." : "Calm, scannable thumb rail.",
    },
    {
      id: "FITTS_THUMB_ZONE",
      principle: "Mobile Ergonomics (Apple HIG / Material 3 Natural Thumb Arc)",
      pass: thumbReachablePct >= 80,
      measured: `${thumbReachablePct}% of primary actions within bottom 35% thumb arc (target >= 80%)`,
      fix: thumbReachablePct < 80 ? "Anchor primary view/filter/organize menu to bottom-left pill above the bottom sheet." : "Primary ergonomics in natural thumb arc.",
    },
    {
      id: "PROGRESSIVE_DISCLOSURE",
      principle: "Norman Progressive Disclosure (T3 Ephemeral UI)",
      pass: hiddenPowerControls >= 4,
      measured: `${hiddenPowerControls} power modes tucked in drill-in sub-menus without deletion`,
      fix: hiddenPowerControls < 4 ? "Group advanced slices (Variables, Theory, AI Role, Surface, Theme, Layout) into multi-level command sub-menus." : "Zero features deleted; power disclosed cleanly on demand.",
    },
  ];
  const score = Math.round((checks.filter((c) => c.pass).length / checks.length) * 100);
  return { kind: "taste-atlas.ux-audit.v1", score, pass: checks.every((c) => c.pass), checks };
}

// CLI execution when run directly (symlink- and relative-path-safe)
const isMain = !!process.argv[1] && (() => {
  try { return realpathSync(fileURLToPath(import.meta.url)) === realpathSync(resolve(process.argv[1])); }
  catch { return import.meta.url === `file://${resolve(process.argv[1])}`; }
})();
if (isMain) {
  const asJson = hasFlag("--json");
  if (cmd === "matrix") {
    const m = researchMatrix(TECHNIQUES);
    if (asJson) { console.log(JSON.stringify(m, null, 2)); }
    else {
      console.log("# First-Principles UX / Art / AI-Native Coverage Matrix\n");
      console.log("## 1. Foundational Theory Schools");
      for (const s of m.schools) console.log(`- ${s.name} (${s.count} techniques) — ${s.thinkers}: ${s.core}`);
      console.log("\n## 2. AI-Native Interface Roles");
      for (const r of m.aiRoles) console.log(`- ${r.name} (${r.count} techniques) — ${r.ask}`);
      console.log("\n## 3. Kevin's 5 Target Surfaces");
      for (const s of m.surfaces) console.log(`- ${s.name} [${s.repo}] (${s.count} core techniques) — ${s.role}`);
      console.log("\n## 4. AI-Native Paradigm Shifts");
      for (const sh of m.shifts) console.log(`- ${sh.from}  ==>  ${sh.to}  [${sh.firstPrinciple}]`);
    }
  } else if (cmd === "query") {
    const topic = pos.join(" ").trim();
    if (!topic) { console.error("Usage: research-engine.mjs query \"<topic>\" [--surface ...] [--live]"); process.exit(2); }
    const surface = opt("--surface");
    let sources = [];
    if (hasFlag("--live")) {
      try { sources = await liveSearch(`${topic} UX UI design first principles AI-native interface`, 5); }
      catch (e) { console.error(`live search fallback: ${e.message}`); }
    }
    const res = decomposeTopic(topic, { surface, sources });
    if (asJson) console.log(JSON.stringify(res, null, 2));
    else {
      console.log(`# Research Decomposition: ${res.topic}\n`);
      if (res.surface) console.log(`Target surface: ${res.surface.name} (${res.surface.repo})\n`);
      console.log(`First principles: ${res.firstPrinciples.join(" · ") || "—"}`);
      console.log(`AI-native roles:  ${res.aiNativeRoles.join(" · ") || "—"}\n`);
      console.log("## Matching Composable Mechanisms");
      for (const m of res.mechanisms.slice(0, 6)) {
        console.log(`- **${m.name}** (${m.lineage}) [${m.theory} · ${m.aiRole}]`);
        console.log(`  Why: ${m.mechanism}`);
        console.log(`  Build: ${m.surfaceRecipe ?? m.ui}`);
      }
      if (sources.length) {
        console.log("\n## Live Web Sources");
        for (const s of sources) console.log(`- ${s.title} (${s.url})`);
      }
    }
  } else if (cmd === "brief") {
    const surface = opt("--surface");
    const ids = pos.length ? pos : (surface && surfaceById[surface]?.techs.slice(0, 4)) || ["shared-grid", "ease-settle", "color-isolation"];
    const out = compileSurfaceBrief(ids, surface);
    console.log(asJson ? JSON.stringify(out, null, 2) : out.markdown);
  } else if (cmd === "tactile") {
    const out = tactileContract(opt("--surface"));
    if (asJson) console.log(JSON.stringify(out, null, 2));
    else {
      console.log(`# Multisensory Tactile & Haptic Architecture${out.surface ? ` · ${out.surface.name} (${out.surface.repo})` : ""}\n`);
      console.log(`> ${out.surfaceDirective}\n`);
      console.log("## Hardware Calibration");
      console.log(`- **S25 Ultra (Android):** ${out.hardwareProfile.s25Ultra}`);
      console.log(`- **iOS:** ${out.hardwareProfile.ios}`);
      console.log(`- **Web / Desktop:** ${out.hardwareProfile.web}\n`);
      console.log("## 6 Sensory & Attention Mechanisms");
      for (const m of out.mechanisms) {
        console.log(`- **${m.name}** (${m.events.join(", ")})`);
        console.log(`  Biology: ${m.biology}`);
        console.log(`  Hardware: ${m.hardware}`);
        console.log(`  Attention loop: ${m.attentionEffect}`);
      }
    }
  } else if (cmd === "audit") {
    const res = auditShell({
      topControls: +(opt("--top-controls") ?? 2),
      railControls: +(opt("--rail-controls") ?? 5),
      thumbReachablePct: +(opt("--thumb-reachable-pct") ?? 85),
      hiddenPowerControls: +(opt("--hidden-power") ?? 6),
    });
    console.log(JSON.stringify(res, null, 2));
  } else {
    console.error(`Unknown command: ${cmd}. Use matrix | query | brief | tactile | audit`);
    process.exit(2);
  }
}
