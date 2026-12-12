#!/usr/bin/env node
// CI zero-leak gate: `npm run check:privacy`. Fails (exit 1) if the public Taste Atlas could leak private data.
//   1. no git-tracked file in examples/taste-atlas is a private-data or retired-feature file (rules: zero-leak-rules.mjs)
//   2. no forbidden string (people/warmth/LinkedIn/nexus markers) in src/ or api/ (tests that assert rejection are excluded)
//   3. if dist/ has been built, every file in it is on the allowlist and clean
// Zero dependencies; needs `git` only for check 1 (skipped with a warning outside a git checkout).
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { validateDist, validateSource, validateTracked, walk } from "./zero-leak-rules.mjs";

const app = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const problems = [];

// 1. tracked files
let tracked = null;
try {
  tracked = execFileSync("git", ["ls-files", "-z", "--", "."], { cwd: app, encoding: "utf8" }).split("\0").filter(Boolean);
  problems.push(...validateTracked(tracked));
  console.log(`[zero-leak] tracked: ${tracked.length} files checked`);
} catch {
  console.warn("[zero-leak] WARNING: not a git checkout, skipped the tracked-files check");
}

// 2. source text. The rules module and *.test.mjs files legitimately name the forbidden strings.
const sources = [];
for (const dir of ["src", "api"]) {
  if (!existsSync(join(app, dir))) continue;
  for (const f of walk(join(app, dir))) {
    if (!/\.(js|mjs|css|html|json)$/i.test(f) || /\.test\.mjs$/.test(f)) continue;
    sources.push({ path: `${dir}/${f}`, text: readFileSync(join(app, dir, f), "utf8") });
  }
}
problems.push(...validateSource(sources));
console.log(`[zero-leak] source: ${sources.length} files in src/ and api/ scanned`);

// 3. built output
if (existsSync(join(app, "dist"))) {
  const d = validateDist(join(app, "dist"));
  problems.push(...d.problems);
  console.log(`[zero-leak] dist: ${d.files.length} files checked`);
} else {
  console.log("[zero-leak] dist: not built, skipped (run `npm run build` to include it)");
}

if (problems.length) {
  console.error(`[zero-leak] FAILED (${problems.length}):\n  - ${problems.join("\n  - ")}`);
  process.exit(1);
}
console.log("[zero-leak] OK");
