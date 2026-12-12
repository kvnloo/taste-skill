// Wave 4A (Public Collaboration Layer) browser acceptance: Open Source & Public Context in the Focus Drawer, Copy Maker ID,
// Export Maker IDs (taste-atlas.handoff.v1), a zero-private-network guard, and ?film=1 isolation.
// Serves the built `dist/` with a tiny static server, so run `TASTE_SKIP_VIDEO_DOWNLOAD=1 npm run build` first.
//
//   node e2e/wave4.e2e.mjs                      # uses `playwright`, falls back to `playwright-core`
//   PW_MODULE=/abs/path/to/playwright-core CHROME_PATH=/path/to/chrome node e2e/wave4.e2e.mjs
//
// The page may only talk to this test server's own origin. Any request or WebSocket to localhost, 127.x, private ranges,
// Tailscale (100.64/10, *.ts.net) or *.local other than that one origin fails the run.
import http from "node:http";
import { readFile, stat } from "node:fs/promises";
import { existsSync } from "node:fs";
import { dirname, extname, join, normalize, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const dist = resolve(here, "..", "dist");
if (!existsSync(join(dist, "atlas.html"))) { console.error("dist/ missing: run `TASTE_SKIP_VIDEO_DOWNLOAD=1 npm run build` first"); process.exit(2); }

async function loadChromium() {
  const tries = [process.env.PW_MODULE, "playwright", "playwright-core"].filter(Boolean);
  for (const t of tries) {
    try { const m = await import(t.startsWith("/") ? pathToFileURL(t.endsWith(".js") || t.endsWith(".mjs") ? t : join(t, "index.mjs")).href : t); return (m.chromium ?? m.default?.chromium); } catch { /* next */ }
  }
  throw new Error("playwright not found (set PW_MODULE)");
}
const chromium = await loadChromium();
const SYSTEM_CHROME = [process.env.CHROME_PATH, "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "/usr/bin/google-chrome", "/usr/bin/chromium"].filter(Boolean).find((p) => existsSync(p));

const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp", ".woff2": "font/woff2", ".mp4": "video/mp4" };
const server = http.createServer(async (req, res) => {
  try {
    let p = decodeURIComponent(new URL(req.url, "http://x").pathname);
    if (p === "/api/auth/session") { res.writeHead(200, { "content-type": "application/json", "cache-control": "no-store" }); res.end('{"connections":{}}'); return; }
    if (p === "/atlas" || p === "/atlas/") p = "/atlas.html";
    else if (p === "/" || p === "/import" || p === "/connect") p = "/index.html";
    else if (p.startsWith("/data/")) p = "/empty.json";
    const file = normalize(join(dist, p));
    if (!file.startsWith(dist)) { res.writeHead(403).end(); return; }
    const s = await stat(file).catch(() => null);
    if (!s?.isFile()) { res.writeHead(404).end("nf"); return; }
    res.writeHead(200, { "content-type": TYPES[extname(file)] ?? "application/octet-stream", "cache-control": "no-store" });
    res.end(await readFile(file));
  } catch { res.writeHead(500).end(); }
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const base = `http://127.0.0.1:${server.address().port}`;

let pass = 0, fail = 0;
const check = (name, ok, extra = "") => { console.log(`${ok ? "ok" : "FAIL"} - ${name}${extra ? " · " + extra : ""}`); ok ? pass++ : fail++; };

const browser = await chromium.launch(SYSTEM_CHROME ? { executablePath: SYSTEM_CHROME, headless: true } : { headless: true });

async function seed(pg) {
  await pg.evaluate(async () => {
    const store = await import("/src/bookmark-store.js");
    const { multiSourceSample } = await import("/src/sample-bookmarks.js");
    const s = multiSourceSample();
    await store.upsertBookmarks(s.bookmarks);
    await store.upsertGraph(s.graph);
  });
}
const overflowX = (pg) => pg.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const settle = (pg, ms = 350) => pg.waitForTimeout(ms);
const focusState = (pg) => pg.evaluate(() => window.__tasteShell?.state?.focus ?? null);


// ---- network guard: nothing but the test server's own origin may be a private/local destination
const PRIVATE_HOST = /^(localhost|.*\.localhost|.*\.local|.*\.ts\.net|.*\.internal|::1|\[::1\]|127\..*|10\..*|192\.168\..*|169\.254\..*|172\.(1[6-9]|2\d|3[01])\..*|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\..*|0\.0\.0\.0)$/i;
const ownHost = new URL(base).host;
const guard = (pg, sink) => {
  pg.on("request", (r) => { try { const u = new URL(r.url()); if (/^https?:|^wss?:/.test(u.protocol) && u.host !== ownHost && PRIVATE_HOST.test(u.hostname)) sink.push(`${r.method()} ${r.url()}`); } catch { /* data:, blob: */ } });
  pg.on("websocket", (w) => { try { const u = new URL(w.url()); if (u.host !== ownHost) sink.push(`WS ${w.url()}`); else sink.push(`WS(own origin) ${w.url()}`); } catch { sink.push(`WS ${w.url()}`); } });
};
const overlapsOf = (pg, ids) => pg.evaluate((ids) => {
  const rs = ids.map((i) => [i, document.querySelector(i)?.getBoundingClientRect()]).filter(([, r]) => r && r.width > 0 && r.height > 0);
  const hit = [];
  for (let a = 0; a < rs.length; a++) for (let b = a + 1; b < rs.length; b++) {
    const A = rs[a][1], B = rs[b][1];
    if (A.left < B.right - 1 && B.left < A.right - 1 && A.top < B.bottom - 1 && B.top < A.bottom - 1) hit.push(`${rs[a][0]}x${rs[b][0]}`);
  }
  return hit;
}, ids);

async function run(label, viewport) {
  console.log(`\n== ${label} ${viewport.width}x${viewport.height} ==`);
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 1, hasTouch: viewport.width < 600, acceptDownloads: true });
  await ctx.grantPermissions(["clipboard-read", "clipboard-write"], { origin: base }).catch(() => {});
  const pg = await ctx.newPage();
  const errs = [], priv = [];
  guard(pg, priv);
  pg.on("console", (m) => { if (m.type() === "error") errs.push(m.text()); });
  pg.on("pageerror", (e) => errs.push(String(e.message ?? e)));
  pg.on("response", (r) => { if (r.status() === 404) errs.push("404 " + r.url()); });

  await pg.goto(`${base}/atlas`, { waitUntil: "networkidle" });
  await pg.waitForFunction(() => window.__tasteShell && document.getElementById("ta-library"), null, { timeout: 20000 });
  await seed(pg);
  await pg.reload({ waitUntil: "networkidle" });
  await pg.waitForFunction(() => window.__tasteShell && document.getElementById("ta-library"), null, { timeout: 20000 });
  await settle(pg, 600);

  // --- surface budget unchanged
  const surface = await pg.evaluate(async () => { const nav = await import("/src/nav.js"); return { v: nav.VIEWS.length, o: nav.OVERLAYS.length, btns: document.querySelectorAll("#ta-view [data-view]").length }; });
  check("VIEWS === 2, overlays <= 2, view bar has Atlas + Library", surface.v === 2 && surface.o <= 2 && surface.btns === 2, JSON.stringify(surface));

  // --- Maker Focus (GitHub owner): Open Source & Public Context with canonical links only
  await pg.evaluate(() => window.__tasteShell.set({ focus: "github:pmndrs" }));
  await pg.waitForSelector("aside#ta-focus.on", { timeout: 5000 });
  await pg.waitForFunction(() => /Maker/.test(document.querySelector("#ta-focus .fd-kind")?.textContent ?? ""));
  const oss = await pg.evaluate(() => {
    const sec = document.querySelector('#ta-focus [data-sec="oss"]');
    const links = sec ? [...sec.querySelectorAll("a[href]")].map((a) => ({ href: a.href, label: a.textContent.trim(), rel: a.rel, target: a.target })) : [];
    return { has: !!sec, head: sec?.querySelector("h3")?.textContent ?? "", links, text: sec?.textContent ?? "" };
  });
  check("Maker Focus shows 'Open Source & Public Context'", oss.has && /Open Source & Public Context/.test(oss.head), oss.head);
  check("OSS links: Repo / Issues / Pull requests / Contributing, canonical github.com/<owner>/<repo>", oss.links.length >= 4 && oss.links.length % 4 === 0
    && oss.links.every((l) => /^https:\/\/github\.com\/[A-Za-z0-9-]+\/[A-Za-z0-9._-]+(\/(issues|pulls|blob\/HEAD\/CONTRIBUTING\.md))?$/.test(l.href))
    && ["Repo", "Issues", "Pull requests", "Contributing"].every((n) => oss.links.some((l) => l.label === n)), JSON.stringify(oss.links.slice(0, 4)));
  check("OSS links open safely (_blank + noopener noreferrer)", oss.links.every((l) => l.target === "_blank" && /noopener/.test(l.rel) && /noreferrer/.test(l.rel)));
  check("OSS section has zero relationship/CRM vocabulary", !/warm intro|mutual|outreach|nexus|relationship|readiness|reachab|score/i.test(await pg.evaluate(() => document.getElementById("ta-focus").textContent)));

  // --- Artifact Focus (starred repo) also gets it
  await pg.evaluate(() => window.__tasteShell.set({ focus: "gh-msample-1" }));
  await pg.waitForFunction(() => /Saved item/.test(document.querySelector("#ta-focus .fd-kind")?.textContent ?? ""));
  check("Artifact Focus (a saved repo) shows the section with repo links", await pg.evaluate(() => {
    const sec = document.querySelector('#ta-focus [data-sec="oss"]');
    return !!sec && sec.querySelectorAll('a[href^="https://github.com/"]').length >= 4;
  }));

  // --- a maker with no public repo says so, no invented links
  await pg.evaluate(() => window.__tasteShell.set({ focus: "x:craftnotes" }));
  await pg.waitForFunction(() => /Maker/.test(document.querySelector("#ta-focus .fd-kind")?.textContent ?? ""));
  check("a maker without public repos shows none (no fabricated links)", await pg.evaluate(() => {
    const sec = document.querySelector('#ta-focus [data-sec="oss"]');
    return !!sec && sec.querySelectorAll("a[href]").length === 0 && /No public repos saved/.test(sec.textContent);
  }));

  // --- Copy Maker ID
  await pg.click('#ta-focus [data-act="copy-maker-id"]');
  await pg.waitForFunction(() => document.querySelector('#ta-focus [data-act="copy-maker-id"]')?.dataset.state, null, { timeout: 5000 });
  const copyState = await pg.evaluate(() => ({ state: document.querySelector('#ta-focus [data-act="copy-maker-id"]').dataset.state, label: document.querySelector('#ta-focus [data-act="copy-maker-id"]').textContent, msg: document.querySelector("#ta-focus .fd-msg")?.textContent ?? "" }));
  check("Copy Maker ID gives visual feedback (Copied ✓)", copyState.state === "copied" && /Copied/.test(copyState.label) && /Copied/.test(copyState.msg), JSON.stringify(copyState));
  const clip = await pg.evaluate(() => navigator.clipboard.readText()).catch(() => null);
  const clipOk = clip ? await pg.evaluate(async (t) => { const H = await import("/src/handoff.js"); const o = JSON.parse(t); const v = H.validateHandoff(o); return { ok: v.ok, n: o.entities.length, id: o.entities[0]?.id, schema: o.schema }; }, clip) : null;
  check("clipboard holds a valid single-entity taste-atlas.handoff.v1", !!clipOk && clipOk.ok && clipOk.n === 1 && clipOk.id === "x:craftnotes" && clipOk.schema === "taste-atlas.handoff.v1", JSON.stringify(clipOk));
  check("Copy button shows no alert/overlay (still one drawer)", (await pg.locator("aside#ta-focus").count()) === 1);
  await pg.evaluate(() => window.__tasteShell.set({ focus: null }));

  // --- Follow, then Export Maker IDs from the Makers controls
  await pg.evaluate(async () => { const s = await import("/src/bookmark-store.js"); await s.setFollow("x:craftnotes", true); });
  await pg.click('#ta-lens button:has-text("Makers")');
  await settle(pg, 500);
  const exportBtn = pg.locator('#ta-makers [data-act="export-maker-ids"]');
  await exportBtn.waitFor({ timeout: 5000 });
  const box = await exportBtn.boundingBox();
  check("Export Maker IDs is visible inside the viewport", !!box && box.x >= 0 && box.y >= 0 && box.x + box.width <= viewport.width && box.y + box.height <= viewport.height, JSON.stringify(box));
  check("no top-bar / makers-panel overlap with the export control", (await overlapsOf(pg, ["#ta-view", "#ta-lens", "#ta-theme", "#ta-pill", "#ta-makers .mk-tools"])).length === 0, (await overlapsOf(pg, ["#ta-view", "#ta-lens", "#ta-theme", "#ta-pill", "#ta-makers .mk-tools"])).join(","));
  check("Makers panel has no horizontal overflow", await pg.evaluate(() => { const p = document.getElementById("ta-makers"); return p.scrollWidth <= p.clientWidth + 1; }));
  const [dl] = await Promise.all([pg.waitForEvent("download", { timeout: 8000 }), exportBtn.click()]);
  check("download is named taste-atlas-makers.handoff.json", dl.suggestedFilename() === "taste-atlas-makers.handoff.json", dl.suggestedFilename());
  const fs = await import("node:fs/promises");
  const text = await fs.readFile(await dl.path(), "utf8");
  const json = JSON.parse(text);
  const verdict = await pg.evaluate(async (o) => { const H = await import("/src/handoff.js"); return H.validateHandoff(o); }, json);
  check("export validates as taste-atlas.handoff.v1", verdict.ok && json.schema === "taste-atlas.handoff.v1", verdict.errors.join(";"));
  check("export keys are exactly the allowlist", json.entities.length >= 2 && json.entities.every((e) => Object.keys(e).join() === "id,kind,platform,handle,label,url,followed"));
  check("export keeps exact-case YouTube UC ids", json.entities.some((e) => e.platform === "youtube" && /^UC[A-Za-z0-9_-]{22}$/.test(e.handle) && e.id === `youtube:${e.handle}`));
  check("export carries no private vocabulary", !/warm|outreach|connected_on|nexus|crm|score|email|localhost|127\.0\.0\.1|ts\.net/i.test(text));
  await pg.waitForFunction(() => /Exported \d+ maker ID/.test(document.querySelector("#ta-makers .mk-msg")?.textContent ?? ""));
  check("export shows a status message", true);
  check("still <= 2 overlays and one drawer", await pg.evaluate(() => document.querySelectorAll("aside#ta-focus").length === 1 && document.querySelectorAll("#ta-focus.on, #ta-import.on").length <= 2));

  // --- rest state: no overlaps, no overflow
  await pg.evaluate(() => window.__tasteShell.set({ view: "atlas", lens: "technique", focus: null }));
  await settle(pg, 400);
  check("no top-bar overlaps at rest", (await overlapsOf(pg, ["#ta-view", "#ta-lens", "#ta-theme", "#ta-pill"])).length === 0);
  check("no horizontal overflow at rest", (await overflowX(pg)) <= 0);
  check("ZERO requests/WebSockets to localhost, 127.x, private, Tailscale or *.local hosts (own origin excluded)", priv.length === 0, priv.slice(0, 3).join(" | "));
  check("0 console/page errors", errs.length === 0, errs.slice(0, 3).join(" | "));
  await ctx.close();
}

async function film() {
  console.log("\n== ?film=1 isolation ==");
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const pg = await ctx.newPage();
  const errs = [], priv = [];
  guard(pg, priv);
  pg.on("console", (m) => { if (m.type() === "error") errs.push(m.text()); });
  pg.on("pageerror", (e) => errs.push(String(e.message ?? e)));
  await pg.goto(`${base}/atlas`, { waitUntil: "networkidle" });
  await pg.waitForFunction(() => window.__tasteShell, null, { timeout: 20000 });
  await seed(pg);
  await pg.goto(`${base}/atlas?film=1&focus=github:pmndrs&lens=makers`, { waitUntil: "networkidle" });
  await pg.waitForTimeout(1200);
  const f = await pg.evaluate(() => ({
    drawer: !!document.getElementById("ta-focus"), makers: !!document.getElementById("ta-makers"), exp: !!document.querySelector('[data-act="export-maker-ids"],[data-act="copy-maker-id"]'),
    shell: !!window.__tasteShell, atlasFilm: typeof window.__atlasFilm, wait: typeof window.__atlasWaitSettled,
  }));
  check("film: no drawer, no makers panel, no export/copy controls, no shell", !f.drawer && !f.makers && !f.exp && !f.shell, JSON.stringify(f));
  check("film: window.__atlasFilm + __atlasWaitSettled intact", f.atlasFilm !== "undefined" && f.wait === "function", `${f.atlasFilm}/${f.wait}`);
  check("film: ZERO private-network requests", priv.length === 0, priv.slice(0, 3).join(" | "));
  check("film: 0 console/page errors", errs.length === 0, errs.slice(0, 3).join(" | "));
  await ctx.close();
}

try {
  await run("desktop", { width: 1440, height: 900 });
  await run("mobile", { width: 390, height: 844 });
  await film();
} catch (e) {
  fail++;
  console.log("FAIL - e2e threw: " + (e?.stack ?? e));
} finally {
  await browser.close();
  await new Promise((r) => server.close(r));
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
