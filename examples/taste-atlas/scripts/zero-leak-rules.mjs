// Zero-leak rules shared by build-web.mjs (deploy output gate), check-zero-leak.mjs (CI gate) and their tests.
// Pure functions, zero dependencies. The public Taste Atlas never ships people rows, warmth scores, LinkedIn exports or
// local databases: this file is the single place that says what "never" means.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";

/** File names (any directory) that must never be in dist/ or tracked in git. */
export const FORBIDDEN_NAME = [
  /\.atlas\.json$/i,
  /(^|\/)connections\.csv$/i,
  /\.csv$/i,
  /\.db$/i,
  /\.sqlite/i,
  /\.env(\.|$)/i,
  /(^|\/)mission[^/]*$/i,
  /(^|\/)mission\//i,
  /reach-private/i,
  /(^|\/)(data|scripts|e2e|canvas|node_modules)\//i,
];

/** Strings that must never appear inside shipped text files (dist/) or in src/ and api/. */
export const FORBIDDEN_CONTENT = [
  "reach-private",
  "nexus.atlas.json",
  "network.atlas.json",
  "linkedin_connections",
  "linkedin_org_bridges",
  "warmth_score",
  "Connections.csv",
];

/** The only files a deploy may contain. Anything else fails the build. Paths are posix, relative to dist/. */
export const DIST_ALLOWLIST = [
  /^(index|atlas)\.html$/,
  /^(build|share|empty)\.json$/,
  /^media\/[^/]+\.(jpg|jpeg|png|webp|mp4)$/,
  /^assets\/[^/]+\.(jpg|jpeg|png|webp|svg|ico)$/,
  /^evolution\/evolution\.json$/,
  /^evolution\/(full|thumb|tiny)\/[^/]+\.webp$/,
  /^evolution\/video\/[^/]+\.mp4$/,
  /^src\/[^/]+\.(js|css)$/,
  /^engine\/package\.json$/,
  /^engine\/src\/.+\.(js|css)$/,
];

/** Git-tracked paths (relative to examples/taste-atlas) that must not exist. */
export const FORBIDDEN_TRACKED = [
  /(^|\/)Connections\.csv$/i,
  /(^|\/)network\.atlas\.json$/i,
  /(^|\/)nexus\.atlas\.json$/i,
  /\.db$/i,
  /\.sqlite/i,
  /^network\.html$/,
  /^scripts\/network\.mjs$/,
  /^src\/network\.js$/,
  /^mission\.html$/,
  /^src\/mission\//,
];

const TEXT_EXT = /\.(html|js|mjs|css|json|svg|txt|md)$/i;
const posix = (p) => p.split(sep).join("/");

export function walk(root) {
  const out = [];
  const go = (dir) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const p = join(dir, e.name);
      if (e.isDirectory()) go(p);
      else out.push(posix(relative(root, p)));
    }
  };
  go(root);
  return out.sort();
}

/** Validate a list of dist-relative file paths (and optionally their text). Returns problem strings; empty means clean. */
export function validateDistFiles(files, readText = null) {
  const problems = [];
  for (const f of files) {
    const bad = FORBIDDEN_NAME.find((re) => re.test(f));
    if (bad) problems.push(`forbidden file in dist: ${f} (matches ${bad})`);
    else if (!DIST_ALLOWLIST.some((re) => re.test(f))) problems.push(`file outside the dist allowlist: ${f}`);
    if (readText && TEXT_EXT.test(f)) {
      const text = readText(f);
      for (const s of FORBIDDEN_CONTENT) if (text.includes(s)) problems.push(`forbidden string "${s}" in dist/${f}`);
    }
  }
  return problems;
}

/** Walk a built dist/ directory and validate it. */
export function validateDist(distDir) {
  const files = walk(distDir);
  return { files, problems: validateDistFiles(files, (f) => readFileSync(join(distDir, f), "utf8")) };
}

/** Validate tracked paths from `git ls-files`. */
export function validateTracked(paths) {
  return paths.filter((p) => FORBIDDEN_TRACKED.some((re) => re.test(p))).map((p) => `forbidden tracked file: ${p}`);
}

/** Scan source text (src/ and api/) for forbidden strings. `files` is [{path, text}]. Test files are excluded by the caller. */
export function validateSource(files) {
  const problems = [];
  for (const { path, text } of files) for (const s of FORBIDDEN_CONTENT) if (text.includes(s)) problems.push(`forbidden string "${s}" in ${path}`);
  return problems;
}

export const fileSize = (p) => statSync(p).size;
