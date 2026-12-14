// Browser E2E acceptance for the zero-sign-in Trending UI/UX demo on the main page and /atlas.
// Serves built dist/ with vercel.json rewrites; verifies auto-seeding, operation filter pills,
// clicking a card into /atlas?focus=<id>, /atlas?demo=1 direct entry, Clear + Reload persistence,
// and responsive layout with zero console errors, zero 404s, and zero horizontal overflow.
import http from "node:http";
import { readFile, stat } from "node:fs/promises";
import { existsSync } from "node:fs";
import { dirname, extname, join, normalize, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const dist = resolve(here, "..", "dist");
if (!existsSync(join(dist, "index.html"))) {
  console.error("dist/ missing: run `npm run build` first");
  process.exit(2);
}

async function loadChromium() {
  const tries = [process.env.PW_MODULE, "playwright", "playwright-core"].filter(Boolean);
  for (const t of tries) {
    try {
      const m = await import(t.startsWith("/") ? pathToFileURL(t.endsWith(".js") || t.endsWith(".mjs") ? t : join(t, "index.mjs")).href : t);
      return m.chromium ?? m.default?.chromium;
    } catch { /* next */ }
  }
  throw new Error("playwright not found (set PW_MODULE)");
}
const chromium = await loadChromium();
const SYSTEM_CHROME = [process.env.CHROME_PATH, "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "/usr/bin/google-chrome", "/usr/bin/chromium"].filter(Boolean).find((p) => existsSync(p));

const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp", ".mp4": "video/mp4" };
const server = http.createServer(async (req, res) => {
  try {
    let p = decodeURIComponent(new URL(req.url, "http://x").pathname);
    if (p === "/api/auth/session") { res.writeHead(200, { "content-type": "application/json", "cache-control": "no-store" }); res.end('{"authenticated":false,"user":null,"connections":{}}'); return; }
    if (p === "/api/auth/providers") { res.writeHead(200, { "content-type": "application/json", "cache-control": "no-store" }); res.end('{"origin":"http://127.0.0.1","sessionReady":true,"providers":{"x":{"label":"X","configured":false},"github":{"label":"GitHub","configured":false},"google":{"label":"Google","configured":false},"apple":{"label":"Apple","configured":false}}}'); return; }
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
const overflowX = (pg) => pg.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

const browser = await chromium.launch(SYSTEM_CHROME ? { executablePath: SYSTEM_CHROME, headless: true } : { headless: true });

async function runViewport(label, viewport) {
  console.log(`\n== ${label} ${viewport.width}x${viewport.height} ==`);
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 1, hasTouch: viewport.width < 600 });
  const pg = await ctx.newPage();
  const errs = [];
  pg.on("console", (m) => { if (m.type() === "error") errs.push(m.text()); });
  pg.on("pageerror", (e) => errs.push(String(e.message ?? e)));
  pg.on("response", (r) => { if (r.url().startsWith(base) && r.status() === 404) errs.push("404 " + r.url()); });

  // 1. Fresh visit to main page auto-loads 20 trending UI/UX items without sign-in
  await pg.goto(`${base}/`, { waitUntil: "domcontentloaded" });
  await pg.waitForFunction(() => document.querySelectorAll("#strip .tile").length === 20, null, { timeout: 15000 });
  const counts = await pg.evaluate(() => ({
    saved: document.querySelector("#count-n")?.textContent,
    follows: document.querySelector("#count-f")?.textContent,
    tiles: document.querySelectorAll("#strip .tile").length,
    opPills: document.querySelectorAll("#op-filter .op-pill").length,
    authCollapsed: !document.querySelector("#auth-disclosure")?.open,
    openAtlasEnabled: document.querySelector("#open-atlas")?.getAttribute("aria-disabled") === "false",
  }));
  check("auto-seeds 20 trending UI/UX posts + 5 follows on first visit", counts.saved === "20" && counts.follows === "5" && counts.tiles === 20, JSON.stringify(counts));
  check("operation filter bar shows All + 6 operations", counts.opPills === 7, String(counts.opPills));
  check("unconfigured OAuth stays collapsed behind optional disclosure", counts.authCollapsed);
  check("Open in Radial Taste Atlas CTA is enabled", counts.openAtlasEnabled);
  check("no horizontal overflow on main page", (await overflowX(pg)) <= 0, String(await overflowX(pg)));

  // 2. Operation filter works live on main page
  await pg.click('#op-filter button[data-op="animate"]');
  const animCount = await pg.locator("#strip .tile").count();
  check("operation filter narrows cards live (Animate = 4)", animCount === 4, String(animCount));
  await pg.click('#op-filter button[data-op="all"]');
  check("All restores 20 cards", (await pg.locator("#strip .tile").count()) === 20);

  // 3. Clicking a trending card opens /atlas?focus=<id> with Focus Drawer open
  const firstHref = await pg.locator('#strip .tile[data-id="demo-ui-01"] a.tile-open').getAttribute("href");
  check("card links directly into /atlas?focus=demo-ui-01", firstHref === "/atlas?focus=demo-ui-01", String(firstHref));
  await pg.click('#strip .tile[data-id="demo-ui-01"] a.tile-open');
  await pg.waitForSelector("aside#ta-focus.on", { timeout: 15000 });
  const focusInfo = await pg.evaluate(() => {
    const d = document.getElementById("ta-focus");
    return {
      text: d?.textContent ?? "",
      hasLink: !!d?.querySelector('a[href="https://jakub.kr/"]'),
    };
  });
  check("clicking card opens Focus Drawer with technique + verified source link", /color-isolation|Color isolation/i.test(focusInfo.text) && focusInfo.hasLink);

  // 4. Close drawer (full-screen on mobile) -> Library and Makers lens are immediately populated without sign-in
  await pg.keyboard.press("Escape");
  await pg.waitForFunction(() => !document.querySelector("aside#ta-focus.on"), null, { timeout: 5000 });
  await pg.click('#ta-view button[data-view="library"]');
  await pg.waitForFunction(() => document.querySelectorAll("#ta-library .lb-row").length >= 20, null, { timeout: 10000 });
  check("Library view shows all 20 trending UI/UX items immediately", (await pg.locator("#ta-library .lb-row").count()) >= 20);

  // 5. Return to main page -> Clear persists across reload -> Reload demo button restores
  await pg.goto(`${base}/`, { waitUntil: "domcontentloaded" });
  await pg.waitForFunction(() => document.querySelectorAll("#strip .tile").length === 20, null, { timeout: 10000 });
  pg.once("dialog", (d) => d.accept());
  await pg.click("#clear");
  await pg.waitForFunction(() => document.querySelectorAll("#strip .tile").length === 0 && !document.querySelector("#strip-empty")?.hidden, null, { timeout: 10000 });
  await pg.reload({ waitUntil: "domcontentloaded" });
  await pg.waitForTimeout(400);
  check("Clear stays empty after reload (respects dismissal)", (await pg.locator("#strip .tile").count()) === 0 && !(await pg.locator("#reload-demo").isHidden()));
  await pg.click("#reload-demo");
  await pg.waitForFunction(() => document.querySelectorAll("#strip .tile").length === 20, null, { timeout: 10000 });
  check("Load trending UI/UX demo button restores all 20 posts", (await pg.locator("#strip .tile").count()) === 20);
  check("0 console/page/404 errors", errs.length === 0, errs.slice(0, 3).join(" | "));
  await ctx.close();
}

async function runDirectAtlasDemo() {
  console.log("\n== Direct /atlas?demo=1 fresh context ==");
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const pg = await ctx.newPage();
  await pg.goto(`${base}/atlas?demo=1&view=library`, { waitUntil: "domcontentloaded" });
  await pg.waitForFunction(() => document.querySelectorAll("#ta-library .lb-row").length >= 20, null, { timeout: 15000 });
  check("direct /atlas?demo=1 seeds library without visiting landing page", (await pg.locator("#ta-library .lb-row").count()) >= 20);
  await ctx.close();
}

try {
  await runViewport("desktop", { width: 1440, height: 900 });
  await runViewport("mobile", { width: 390, height: 844 });
  await runDirectAtlasDemo();
} catch (e) {
  fail++;
  console.log("FAIL - e2e threw: " + (e?.stack ?? e));
} finally {
  await browser.close();
  await new Promise((r) => server.close(r));
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
