// Wave 3 (Creation) browser acceptance: Focus Drawer, Library view, VIEWS = 2, ownership UI, ?film=1 isolation.
// Serves the built `dist/` with a tiny static server (same rewrites as vercel.json), so run `npm run build` first.
//
//   node e2e/wave3.e2e.mjs                      # uses `playwright`, falls back to `playwright-core`
//   PW_MODULE=/abs/path/to/playwright-core CHROME_PATH=/path/to/chrome node e2e/wave3.e2e.mjs
//
// Mandatory journey (both 1440x900 and 390x844): seeded library -> click a saved item (Focus Drawer) -> its Maker ->
// related saved works -> Create Project from this (inspired_by, user_asserted, evidence_url) -> reload -> Library ->
// recover the project and its attribution -> navigate back to the original Maker.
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

async function run(label, viewport) {
  console.log(`\n== ${label} ${viewport.width}x${viewport.height} ==`);
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 1, hasTouch: viewport.width < 600 });
  const pg = await ctx.newPage();
  const errs = [];
  pg.on("console", (m) => { if (m.type() === "error") errs.push(m.text()); });
  pg.on("pageerror", (e) => errs.push(String(e.message ?? e)));
  pg.on("response", (r) => { if (r.status() === 404) errs.push("404 " + r.url()); });

  // --- boot + seed
  await pg.goto(`${base}/atlas`, { waitUntil: "networkidle" });
  await pg.waitForFunction(() => window.__tasteShell && document.getElementById("ta-library"), null, { timeout: 20000 });
  await seed(pg);
  await pg.reload({ waitUntil: "networkidle" });
  await pg.waitForFunction(() => window.__tasteShell && document.getElementById("ta-library"), null, { timeout: 20000 });
  await settle(pg, 600);

  // --- VIEWS = 2 and <= 2 overlays (DOM + module)
  const surface = await pg.evaluate(async () => {
    const nav = await import("/src/nav.js");
    return { views: nav.VIEWS.length, overlays: nav.OVERLAYS.length, viewBtns: document.querySelectorAll("#ta-view [data-view]").length, shellViews: window.__tasteShell ? 2 : 0 };
  });
  check("VIEWS === 2 (nav.js)", surface.views === 2, String(surface.views));
  check("overlays <= 2 (nav.js)", surface.overlays <= 2, String(surface.overlays));
  check("view bar shows exactly Atlas + Library", surface.viewBtns === 2);
  check("no /history or /boards link in primary nav", await pg.evaluate(() => !document.querySelector('a[href^="/history"],a[href^="/boards"],a[href*="history.html"],a[href*="boards.html"]')));

  // --- Makers lens (Atlas) -> saved artifact -> Focus Drawer
  await pg.click('#ta-lens button:has-text("Makers")');
  await settle(pg);
  check("?lens=makers in URL", /lens=makers/.test(pg.url()), pg.url());
  const card = pg.locator('#ta-makers details.mk-card[data-maker="x:craftnotes"]');
  await card.locator("summary").click();
  const openBtn = card.locator('button.mk-open[data-id="x-msample-01"]');
  await openBtn.waitFor({ timeout: 5000 });
  await openBtn.click();
  await pg.waitForSelector("aside#ta-focus.on", { timeout: 5000 });
  check("saved artifact opens the Focus Drawer", (await focusState(pg)) === "x-msample-01" && /focus=x-msample-01/.test(pg.url()), pg.url());
  check("exactly one drawer element", (await pg.locator("aside#ta-focus").count()) === 1);
  check("artifact focus shows technique + proof link", await pg.evaluate(() => {
    const d = document.getElementById("ta-focus");
    return /color-isolation/.test(d.textContent) && !!d.querySelector('a[href^="https://"]');
  }));
  check("drawer has no horizontal overflow", await pg.evaluate(() => { const b = document.querySelector("#ta-focus .fd-body"); return b.scrollWidth <= b.clientWidth + 1; }));
  check("page has no horizontal overflow with drawer", (await overflowX(pg)) <= 0);

  // --- Escape closes, reopen via URL state
  await pg.keyboard.press("Escape");
  await settle(pg, 200);
  check("Escape closes the drawer", (await focusState(pg)) === null && (await pg.locator("aside#ta-focus.on").count()) === 0);
  await openBtn.click();
  await pg.waitForSelector("aside#ta-focus.on");

  // --- Maker chip -> Maker Focus
  await pg.click('#ta-focus [data-act="maker"]');
  await pg.waitForFunction(() => window.__tasteShell.state.focus === "x:craftnotes");
  await pg.waitForFunction(() => /Maker/.test(document.querySelector("#ta-focus .fd-kind")?.textContent ?? ""));
  const mk = await pg.evaluate(() => {
    const d = document.getElementById("ta-focus");
    return { text: d.textContent, follow: !!d.querySelector('[data-act="follow"]'), saved: d.querySelectorAll(".fd-sec .fd-item").length, links: [...d.querySelectorAll("a[href]")].map((a) => a.href) };
  });
  check("maker focus lists 'Other things you saved from this maker'", /Other things you saved from this maker/.test(mk.text) && mk.saved >= 1);
  check("maker focus has Follow toggle + only https profile links", mk.follow && mk.links.every((h) => h.startsWith("https://")));
  check("maker focus has zero private/relationship vocabulary", !/warm intro|mutual|outreach|nexus|relationship score|reachab/i.test(mk.text));
  await pg.click('#ta-focus [data-act="follow"]');
  await pg.waitForFunction(() => /Following/.test(document.querySelector('#ta-focus [data-act="follow"]')?.textContent ?? ""));
  check("Follow toggles to Following", true);
  await pg.click('#ta-focus [data-act="follow"]');
  await pg.waitForFunction(() => document.querySelector('#ta-focus [data-act="follow"]')?.textContent.trim() === "Follow");

  // --- related saved works: open one, then back
  const relBtn = pg.locator("#ta-focus .fd-item button.fd-link").first();
  const relId = await relBtn.evaluate((b) => b.textContent);
  await relBtn.click();
  await pg.waitForFunction(() => window.__tasteShell.state.focus !== "x:craftnotes");
  const relFocus = await focusState(pg);
  check("related saved work opens in the same drawer", !!relFocus && relFocus !== "x:craftnotes" && (await pg.locator("aside#ta-focus").count()) === 1, `${relId} -> ${relFocus}`);

  // --- Create Project from this
  await pg.evaluate(() => window.__tasteShell.set({ focus: "x-msample-01" }));
  await pg.waitForFunction(() => /Saved item/.test(document.querySelector("#ta-focus .fd-kind")?.textContent ?? ""));
  await pg.fill('#ta-focus input[aria-label="New project title"]', "Vermilion button study");
  await pg.click('#ta-focus [data-act="create-project"]');
  await pg.waitForFunction(() => window.__tasteShell.state.focus?.startsWith("project:"), null, { timeout: 5000 });
  const projectId = await focusState(pg);
  check("Create Project opens Project Focus", /^project:/.test(projectId ?? ""), String(projectId));
  await pg.waitForFunction(() => /Project/.test(document.querySelector("#ta-focus .fd-kind")?.textContent ?? ""));
  check("project lists Inspired by -> source artifact + maker", await pg.evaluate(() => {
    const li = document.querySelector('#ta-focus [data-inspiration="x-msample-01"]');
    return !!li && /by/.test(li.textContent) && /craftnotes|Craft/i.test(li.textContent);
  }));

  // --- persisted edge has provenance + evidence_url
  const edge = await pg.evaluate(async (pid) => {
    const store = await import("/src/bookmark-store.js");
    const edges = (await store.listEdges({ kind: "inspired_by" })).filter((e) => e.src === pid);
    return edges.map((e) => ({ dst: e.dst, provenance: e.provenance, evidence_url: e.evidence_url }));
  }, projectId);
  check("inspired_by edge: provenance user_asserted + https evidence_url", edge.length === 1 && edge[0].provenance === "user_asserted" && /^https:\/\//.test(edge[0].evidence_url ?? ""), JSON.stringify(edge));

  // --- no-proof artifact becomes a draft ref, never a fabricated URL
  await pg.evaluate(() => window.__tasteShell.set({ focus: "web-msample-noproof" }));
  await pg.waitForFunction(() => /Saved item/.test(document.querySelector("#ta-focus .fd-kind")?.textContent ?? ""));
  await pg.selectOption('#ta-focus select[aria-label="Existing project"]', projectId);
  await pg.click('#ta-focus [data-act="add-to-project"]');
  await settle(pg, 500);
  const draft = await pg.evaluate(async (pid) => {
    const store = await import("/src/bookmark-store.js");
    const p = await store.getProject(pid);
    const edges = (await store.listEdges({ kind: "inspired_by" })).filter((e) => e.src === pid);
    return { draftRefs: p.draftRefs?.length ?? 0, edges: edges.length, bad: edges.filter((e) => !e.evidence_url).length };
  }, projectId);
  check("no canonical URL -> draftRefs, not a fabricated edge", draft.draftRefs === 1 && draft.edges === 1 && draft.bad === 0, JSON.stringify(draft));

  // --- reload, then Library: recover the project + attribution
  await pg.evaluate(() => window.__tasteShell.set({ focus: null }));
  await pg.reload({ waitUntil: "networkidle" });
  await pg.waitForFunction(() => window.__tasteShell && document.getElementById("ta-library"), null, { timeout: 20000 });
  await pg.click('#ta-view [data-view="library"]');
  await pg.waitForSelector("#ta-library.on", { timeout: 5000 });
  check("?view=library in URL after switching", /view=library/.test(pg.url()), pg.url());
  await pg.waitForSelector('#ta-library .lb-row[data-kind="project"]', { timeout: 5000 });
  check("project survives reload and appears in Library", (await pg.locator('#ta-library .lb-row[data-kind="project"]').count()) >= 1);
  check("Library sub header counts saved + projects", await pg.evaluate(() => /\d+ saved · \d+ projects · showing \d+/.test(document.querySelector("#ta-library .lb-sub").textContent)));

  // --- chronological sort + collection filter + tabs
  const order = async () => pg.evaluate(() => [...document.querySelectorAll("#ta-library .lb-row")].map((r) => r.dataset.id));
  const sel = pg.locator('#ta-library select[aria-label="Sort"]');
  check("Newest is the default sort", (await sel.inputValue()) === "newest");
  const newest = await order();
  await sel.selectOption("oldest");
  await settle(pg, 150);
  const oldest = await order();
  check("Oldest reverses the saved order (chronological)", newest.length > 2 && JSON.stringify(newest.filter((i) => !i.startsWith("project:"))) === JSON.stringify(oldest.filter((i) => !i.startsWith("project:")).reverse()));
  await sel.selectOption("maker");
  await settle(pg, 150);
  check("By Maker groups with section headers", (await pg.locator("#ta-library .lb-sec").count()) >= 2);
  await sel.selectOption("technique");
  await settle(pg, 150);
  check("By Technique groups with section headers", (await pg.locator("#ta-library .lb-sec").count()) >= 2);
  await sel.selectOption("newest");
  await pg.click('#ta-library [data-tab="projects"]');
  await settle(pg, 150);
  check("Projects tab shows only projects", await pg.evaluate(() => { const r = [...document.querySelectorAll("#ta-library .lb-row")]; return r.length >= 1 && r.every((x) => x.dataset.kind === "project"); }));
  await pg.click('#ta-library [data-tab="saved"]');
  await settle(pg, 150);
  check("Saved tab shows no projects", await pg.evaluate(() => [...document.querySelectorAll("#ta-library .lb-row")].every((x) => x.dataset.kind === "saved")));
  await pg.click('#ta-library [data-tab="all"]');
  const all = (await order()).length;
  await pg.click('#ta-library [data-collection="sample"]');
  await settle(pg, 150);
  const inSample = (await order()).length;
  check("collection chip filters + URL carries ?c=", inSample >= 1 && inSample <= all && /[?&]c=sample/.test(pg.url()), `${inSample}/${all} ${pg.url()}`);
  await pg.click('#ta-library [data-collection=""]');

  // --- shared #q search across Library
  await pg.fill("#q", "vermilion");
  await settle(pg, 250);
  const hits = await order();
  check("#q search filters the Library", hits.length >= 1 && hits.length < all, `${hits.length}/${all}`);
  await pg.fill("#q", "");
  await settle(pg, 150);

  // --- open the project from Library, check attribution, go back to the Maker
  await pg.click(`#ta-library .lb-row[data-id="${projectId}"]`);
  await pg.waitForSelector("aside#ta-focus.on");
  check("Library project row opens Project Focus", (await focusState(pg)) === projectId);
  check("attribution recovered after reload (Inspired by + maker)", await pg.evaluate(() => {
    const li = document.querySelector('#ta-focus [data-inspiration="x-msample-01"]');
    return !!li && /craftnotes|Craft/i.test(li.textContent);
  }));
  await pg.click('#ta-focus [data-inspiration="x-msample-01"] button.fd-link:last-of-type');
  await pg.waitForFunction(() => window.__tasteShell.state.focus === "x:craftnotes");
  await pg.waitForFunction(() => /Maker/.test(document.querySelector("#ta-focus .fd-kind")?.textContent ?? ""));
  check("navigated back to the original Maker", true);
  check("maker focus lists the project inspired by this maker", await pg.evaluate(() => /Vermilion button study/.test(document.getElementById("ta-focus").textContent)));
  check("still exactly one drawer + <= 2 overlays visible", await pg.evaluate(() => document.querySelectorAll("aside#ta-focus").length === 1 && document.querySelectorAll("#ta-focus.on, #ta-import.on").length <= 2));
  check("no horizontal overflow (library + drawer)", (await overflowX(pg)) <= 0);

  // --- deep link to focus survives reload
  await pg.reload({ waitUntil: "networkidle" });
  await pg.waitForSelector("aside#ta-focus.on", { timeout: 10000 });
  check("?focus=<id> deep link restores the drawer", (await focusState(pg)) === "x:craftnotes");
  await pg.keyboard.press("Escape");

  // --- top bar overlap: view bar / lens / theme / engine pill must not intersect
  await pg.evaluate(() => window.__tasteShell.set({ view: "atlas", lens: "technique", focus: null }));
  await settle(pg, 400);
  const overlaps = await pg.evaluate(() => {
    const ids = ["ta-view", "ta-lens", "ta-theme", "ta-pill"];
    const rs = ids.map((i) => [i, document.getElementById(i)?.getBoundingClientRect()]).filter(([, r]) => r && r.width > 0 && r.height > 0);
    const hit = [];
    for (let a = 0; a < rs.length; a++) for (let b = a + 1; b < rs.length; b++) {
      const A = rs[a][1], B = rs[b][1];
      if (A.left < B.right - 1 && B.left < A.right - 1 && A.top < B.bottom - 1 && B.top < A.bottom - 1) hit.push(`${rs[a][0]}x${rs[b][0]}`);
    }
    return hit;
  });
  check("no top-bar overlaps", overlaps.length === 0, overlaps.join(","));
  check("no horizontal overflow at rest", (await overflowX(pg)) <= 0);

  // --- ownership UI surface lives on the landing page (account state)
  const land = await ctx.newPage();
  const lerrs = [];
  land.on("pageerror", (e) => lerrs.push(String(e.message ?? e)));
  await land.route("**/api/auth/session**", (r) => r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ connections: {} }) }));
  await land.goto(`${base}/`, { waitUntil: "networkidle" });
  await settle(land, 400);
  check("landing renders the library ownership status", (await land.locator("[data-own]").count()) >= 1 || (await land.locator("text=/local library|on this device/i").count()) >= 1);
  check("landing: no horizontal overflow", (await overflowX(land)) <= 0);
  check("landing: 0 page errors", lerrs.length === 0, lerrs.join(" | "));
  await land.close();

  check("0 console/page errors", errs.length === 0, errs.slice(0, 3).join(" | "));
  await ctx.close();
}

async function film() {
  console.log("\n== ?film=1 isolation ==");
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const pg = await ctx.newPage();
  const errs = [];
  pg.on("console", (m) => { if (m.type() === "error") errs.push(m.text()); });
  pg.on("pageerror", (e) => errs.push(String(e.message ?? e)));
  await pg.goto(`${base}/atlas`, { waitUntil: "networkidle" });
  await pg.waitForFunction(() => window.__tasteShell, null, { timeout: 20000 });
  await seed(pg);
  await pg.goto(`${base}/atlas?film=1`, { waitUntil: "networkidle" });
  await pg.waitForTimeout(1200);
  const f = await pg.evaluate(() => ({
    drawer: !!document.getElementById("ta-focus"), library: !!document.getElementById("ta-library"), makers: !!document.getElementById("ta-makers"),
    lens: !!document.getElementById("ta-lens"), view: !!document.getElementById("ta-view"), theme: !!document.getElementById("ta-theme"),
    importSheet: !!document.getElementById("ta-import") || !!document.querySelector('[data-import-sheet], #ta-import-btn'),
    shell: !!window.__tasteShell, atlasFilm: typeof window.__atlasFilm, wait: typeof window.__atlasWaitSettled,
  }));
  check("film: Focus Drawer / Library / Makers / lens / view bar / theme unmounted", !f.drawer && !f.library && !f.makers && !f.lens && !f.view && !f.theme, JSON.stringify(f));
  check("film: no shell state mounted", !f.shell);
  check("film: window.__atlasFilm + __atlasWaitSettled intact", f.atlasFilm !== "undefined" && f.wait === "function", `${f.atlasFilm}/${f.wait}`);
  check("film: ?focus= is ignored", await (async () => { await pg.goto(`${base}/atlas?film=1&focus=x-msample-01&view=library`, { waitUntil: "networkidle" }); await pg.waitForTimeout(600); return pg.evaluate(() => !document.getElementById("ta-focus") && !document.getElementById("ta-library")); })());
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
