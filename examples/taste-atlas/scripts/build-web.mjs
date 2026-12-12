#!/usr/bin/env node
// Build the Vercel static output (dist/): landing page at /, Radial Taste Atlas at /atlas, engine, src and media.
// Zero dependencies. Env: TASTE_SKIP_VIDEO_DOWNLOAD=1 skips fetching the demo video; TASTE_DEMO_VIDEO=<path> overrides the local copy.
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync, createWriteStream } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { homedir } from "node:os";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { validateDist } from "./zero-leak-rules.mjs";

const app = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const dist = join(app, "dist");
const VIDEO_URL = "https://github.com/kvnloo/taste-skill/releases/download/v0.1-demo/taste-canvas-github.mp4";
const LOCAL_VIDEOS = [
  process.env.TASTE_DEMO_VIDEO,
  join(app, "public/media/taste-canvas-demo.mp4"),
  join(homedir(), ".hermes/kanban/attachments/t_8903285e/taste-canvas-github.mp4"),
].filter(Boolean);

const log = (m) => console.log(`[build-web] ${m}`);

function resolveEngine() {
  const cands = [
    process.env.ATLAS_ENGINE_DIR,
    join(app, "node_modules/atlas-engine"),
    resolve(app, "../../node_modules/atlas-engine"),
  ].filter(Boolean);
  const hit = cands.find((d) => existsSync(join(d, "src/app/app.js")));
  if (!hit) throw new Error(`atlas-engine not found (tried ${cands.join(", ")}). Run \`npm install\` in examples/taste-atlas.`);
  return hit;
}

async function fetchVideo(out) {
  const res = await fetch(VIDEO_URL, { redirect: "follow" });
  if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
  await pipeline(Readable.fromWeb(res.body), createWriteStream(out));
}

async function main() {
  const engine = resolveEngine();
  rmSync(dist, { recursive: true, force: true });
  mkdirSync(join(dist, "media"), { recursive: true });

  // Pages. landing.html is the site root; index.html (the atlas shell) is served at /atlas via a rewrite.
  cpSync(join(app, "landing.html"), join(dist, "index.html"));
  cpSync(join(app, "index.html"), join(dist, "atlas.html"));
  cpSync(join(app, "src"), join(dist, "src"), { recursive: true });

  // Evolution Board specimens (generated photographs, thumbs, bloom clips).
  if (existsSync(join(app, "public/evolution"))) cpSync(join(app, "public/evolution"), join(dist, "evolution"), { recursive: true });

  // Engine: only what the browser loads.
  mkdirSync(join(dist, "engine"), { recursive: true });
  cpSync(join(engine, "src"), join(dist, "engine/src"), { recursive: true });
  cpSync(join(engine, "package.json"), join(dist, "engine/package.json"));

  // The engine and adapter probe optional local-data files (`/data/*.atlas.json`, `/share.json`). Hosted mode ships NO data
  // files at all: vercel.json rewrites `/data/:path*` to this one JSON `null` (same as "absent" to every reader), so the
  // deploy never contains a *.atlas.json and the console stays free of 404s.
  writeFileSync(join(dist, "empty.json"), "null\n");
  writeFileSync(join(dist, "share.json"), "null\n");

  // Media. The poster is committed; the 5MB+ demo video never is.
  const poster = join(app, "assets/taste-canvas-poster.jpg");
  if (!existsSync(poster)) throw new Error("missing assets/taste-canvas-poster.jpg");
  cpSync(poster, join(dist, "media/taste-canvas-poster.jpg"));
  const videoOut = join(dist, "media/taste-canvas-demo.mp4");
  const local = LOCAL_VIDEOS.find((p) => existsSync(p));
  if (local) { cpSync(local, videoOut); log(`video copied from ${local}`); }
  else if (process.env.TASTE_SKIP_VIDEO_DOWNLOAD === "1") log("video skipped (TASTE_SKIP_VIDEO_DOWNLOAD=1); landing falls back to the poster");
  else {
    try { await fetchVideo(videoOut); log(`video downloaded from ${VIDEO_URL}`); }
    catch (err) { rmSync(videoOut, { force: true }); log(`video download failed (${err.message}); landing falls back to the poster`); }
  }

  // Marker the smoke tests read.
  const eng = JSON.parse(readFileSync(join(engine, "package.json"), "utf8"));
  writeFileSync(join(dist, "build.json"), JSON.stringify({ app: "taste-atlas", engine: `${eng.name}@${eng.version}`, builtAt: new Date().toISOString() }, null, 2));
  const size = (p) => (existsSync(p) ? `${Math.round(statSync(p).size / 1024)}KB` : "missing");
  // Zero-leak gate: every file in dist/ must be on the allowlist and none may match a forbidden pattern.
  const { files, problems } = validateDist(dist);
  log(`dist manifest (${files.length} files):`);
  const top = new Map();
  for (const f of files) { const k = f.includes("/") ? `${f.split("/")[0]}/` : f; top.set(k, (top.get(k) ?? 0) + 1); }
  for (const [k, n] of [...top].sort()) log(`  ${k}${k.endsWith("/") ? ` (${n} files)` : ""}`);
  if (problems.length) throw new Error(`zero-leak gate failed:\n  - ${problems.join("\n  - ")}`);
  log("zero-leak gate passed");
  log(`dist ready: index.html ${size(join(dist, "index.html"))}, atlas.html ${size(join(dist, "atlas.html"))}, video ${size(videoOut)}, poster ${size(join(dist, "media/taste-canvas-poster.jpg"))}`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e) => { console.error(`[build-web] ${e.message}`); process.exit(1); });
}
