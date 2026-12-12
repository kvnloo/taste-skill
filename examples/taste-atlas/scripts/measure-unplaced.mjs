#!/usr/bin/env node
// Measure how much of a bookmark set the Makers lens can credit to a proven maker, and why the rest stays Unplaced.
// Prints AGGREGATE COUNTS AND PERCENTAGES ONLY: never a handle, URL, title or id, so it is safe to run on private data.
//
//   node scripts/measure-unplaced.mjs            # the bundled multi-source sample
//   node scripts/measure-unplaced.mjs --local    # also $ATLAS_DATA/{bookmarks,sources}.atlas.json (default ../data), read-only
//   node scripts/measure-unplaced.mjs --json     # machine-readable aggregates
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { groupMakers } from "../src/makers-lens.js";
import { multiSourceSample } from "../src/sample-bookmarks.js";

const here = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const pct = (n, d) => (d ? Math.round((1000 * n) / d) / 10 : 0);

/** Aggregate-only summary of one data set. Nothing row-level leaves this function. */
export function measure({ bookmarks = [], entities = [], edges = [] }) {
  const all = groupMakers({ bookmarks, entities, edges });
  const reasons = {};
  for (const u of all.unplaced) reasons[u.reason] = (reasons[u.reason] ?? 0) + 1;
  const bySource = {};
  for (const [src, c] of Object.entries(all.counts.bySource ?? {})) bySource[src] = { ...c };
  return {
    total: all.counts.total,
    placed: all.counts.placed,
    unplaced: all.counts.unplaced,
    unplacedPct: pct(all.counts.unplaced, all.counts.total),
    makers: all.counts.makers,
    followedMakers: all.counts.followed,
    reasons,
    bySource,
  };
}

function readRows(dir, file) {
  const p = join(dir, file);
  if (!existsSync(p)) return null;
  try {
    const j = JSON.parse(readFileSync(p, "utf8"));
    return Array.isArray(j) ? j : Array.isArray(j?.items) ? j.items : [];
  } catch {
    return [];
  }
}

const reports = [];
const sample = multiSourceSample({ importedAt: "2026-01-01T00:00:00Z" });
reports.push({ set: "multi-source sample", ...measure({ bookmarks: sample.bookmarks, ...sample.graph }) });

if (args.includes("--local")) {
  const dir = process.env.ATLAS_DATA ?? join(here, "..", "data");
  const files = ["bookmarks.atlas.json", "sources.atlas.json"];
  const found = files.map((f) => [f, readRows(dir, f)]).filter(([, rows]) => rows !== null);
  if (!found.length) reports.push({ set: "local", missing: true, note: `no ${files.join(" / ")} in the data dir; nothing measured` });
  for (const [f, rows] of found) reports.push({ set: `local ${f}`, ...measure({ bookmarks: rows }) });
  if (found.length > 1) reports.push({ set: "local combined", ...measure({ bookmarks: found.flatMap(([, r]) => r) }) });
}

if (args.includes("--json")) {
  console.log(JSON.stringify(reports, null, 1));
} else {
  for (const r of reports) {
    if (r.missing) { console.log(`${r.set}: ${r.note}`); continue; }
    console.log(`${r.set}: ${r.unplaced}/${r.total} Unplaced (${r.unplacedPct}%), ${r.makers} makers (${r.followedMakers} followed)`);
    for (const [reason, n] of Object.entries(r.reasons)) console.log(`  unplaced ${reason}: ${n} (${pct(n, r.total)}%)`);
    for (const [src, c] of Object.entries(r.bySource)) console.log(`  source ${src}: ${JSON.stringify(c)}`);
  }
}
