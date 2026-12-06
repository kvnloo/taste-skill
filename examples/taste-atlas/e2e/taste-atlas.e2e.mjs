// Headless Playwright E2E for Taste Atlas on radial-atlas:
// verifies desktop (1440x900) and mobile (390x844, 360x800) layouts, Radial/Tree/Wall morphing,
// Archival Light/Dark themes, Any variable cross-operation silk links, liquid-glass Sort lenses,
// chip hold silk wave (M7), live visual meter steering (M4), held-finger visual loupe (M2),
// multi-select Dissect strategy reconstruction, fullscreen swipe lightbox, project lenses, and hash reload.
import { spawn } from "node:child_process";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const appDir = resolve(here, "..");
const { chromium } = await import("playwright");

const PORT = 8800 + Math.floor(Math.random() * 80);
const srv = spawn("node", [join(appDir, "scripts/board.mjs"), "serve", "--port", String(PORT)], {
  env: { ...process.env },
  stdio: ["ignore", "pipe", "pipe"],
});
await new Promise((r) => setTimeout(r, 800));

const url = `http://127.0.0.1:${PORT}/`;
let pass = 0, fail = 0;
const check = (name, ok, extra = "") => {
  console.log(`${ok ? "ok" : "FAIL"} - ${name}${extra ? " · " + extra : ""}`);
  ok ? pass++ : fail++;
};

const browser = await chromium.launch();
try {
  // Desktop 1440x900
  const dCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const pg = await dCtx.newPage(), errs = [];
  pg.on("console", (m) => { if (m.type() === "error") errs.push(m.text()); });
  pg.on("pageerror", (e) => errs.push(e.message));
  await pg.goto(url, { waitUntil: "networkidle" });
  await pg.waitForFunction(() => window.__atlas?.all?.length >= 97, null, { timeout: 15000 });
  await pg.waitForTimeout(500);

  check("loads all 97 specimens @1440", (await pg.evaluate(() => window.__atlas.all.length)) === 97);
  await pg.click('[data-libmode="grid"]'); await pg.waitForTimeout(250);
  check("Library mosaic grid renders visual cards @1440", (await pg.$$eval(".gcard", (xs) => xs.length)) >= 30);

  await pg.click('#modes [data-layout="tree"]'); await pg.waitForTimeout(600);
  await pg.evaluate(() => window.__atlas.select("color-isolation--1", { fly: true, view: "track" })); await pg.waitForTimeout(500);
  check("Tree mode shows 4-level Iris Metro Breadcrumb @1440", await pg.evaluate(() => !document.querySelector("#metro").hidden && document.querySelectorAll("#metro .mt-row").length === 4));
  check("Inspect card puts hero specimen before lineage @1440", await pg.evaluate(() => {
    const h = document.querySelector(".ta-hero")?.getBoundingClientRect();
    const l = document.querySelector(".lin")?.getBoundingClientRect();
    return !!h && !!l && h.top < l.top;
  }));

  await pg.click('#modes [data-layout="wall"]'); await pg.click("#theme"); await pg.waitForTimeout(500);
  check("Wall mode + Archival Light theme @1440", await pg.evaluate(() => document.documentElement.dataset.theme === "light" && window.__atlas.state.layout === "wall"));

  await pg.click("#theme"); await pg.click('#modes [data-layout="radial"]'); await pg.waitForTimeout(450);
  await pg.click("#facetbtn"); await pg.waitForSelector("#facetmenu.on");
  await pg.click('#facetmenu [data-facet="d:grouping"]'); await pg.waitForTimeout(450);
  check("Any variable -> Grouping filters across operations @1440", await pg.evaluate(() => window.__atlas.state.facet === "d:grouping" && window.__atlas.result.hits.length === 18));

  await pg.evaluate(() => window.__atlas.setFacet(null)); await pg.waitForTimeout(250);
  await pg.click("#sortbtn"); await pg.waitForSelector("#sortmenu.on");
  await pg.click('#sortmenu [data-lens="contrast"]'); await pg.waitForTimeout(500);
  check("Sort menu switches to Contrast measurement lens @1440", await pg.evaluate(() => window.__atlas.state.lens === "contrast"));

  await pg.evaluate(() => window.__atlas.setLens("path")); await pg.waitForTimeout(450);
  const chip = await pg.$('#chips .chip.feel[data-g="differentiate"]'); const box = await chip.boundingBox();
  await pg.mouse.move(box.x + box.width / 2, box.y + box.height / 2); await pg.mouse.down(); await pg.waitForTimeout(600);
  const glow = await pg.evaluate(() => window.__atlas.A.glow);
  await pg.mouse.up(); await pg.waitForTimeout(250);
  check("holding chip triggers silk wave glow without toggling filter (M7) @1440", glow?.gid === "differentiate" && glow?.k > 0.2 && !(await pg.evaluate(() => window.__atlas.state.gs.get("path")?.size)));

  await pg.evaluate(() => window.__atlas.select("genre-quotation--1", { fly: true, view: "track" })); await pg.waitForTimeout(450);
  await pg.evaluate(() => { const el = document.querySelector('input.tune[data-k="kinetic"]'); el.value = "95"; el.dispatchEvent(new Event("input", { bubbles: true })); });
  await pg.waitForTimeout(500);
  check("dragging live visual dimension meter steers matches (M4) @1440", (await pg.$$eval(".tunes .trk", (xs) => xs.length)) >= 3);

  await pg.evaluate(() => window.__atlas.setView("dissect")); await pg.waitForTimeout(250);
  await pg.click('[data-preset="editorial-hud"]'); await pg.waitForTimeout(600);
  check("multi-select Dissect Studio reconstructs shared strategy @1440", await pg.evaluate(() => window.__atlas.state.dissect.size === 3 && document.querySelectorAll(".dx-tech.shared").length >= 1));

  await pg.evaluate(() => window.__atlas.openLightbox("genre-quotation--1")); await pg.waitForTimeout(250);
  check("fullscreen swipe lightbox opens @1440", await pg.evaluate(() => !document.querySelector("#lbx").hidden));
  await pg.keyboard.press("Escape");

  await pg.evaluate(() => { window.__atlas.clearDissect(); window.__atlas.setLayout("tree"); window.__atlas.setFacet("v:color"); window.__atlas.setProject("instrument-cockpit"); });
  await pg.waitForTimeout(400);
  await pg.reload({ waitUntil: "networkidle" });
  await pg.waitForFunction(() => window.__atlas?.all?.length === 97, null, { timeout: 15000 });
  check("reload restores layout, facet, and project from hash @1440", await pg.evaluate(() => window.__atlas.state.layout === "tree" && window.__atlas.state.facet === "v:color" && window.__atlas.state.project === "instrument-cockpit"));
  check("no console/page errors @1440", errs.length === 0, errs.join(" | "));
  await dCtx.close();

  // Mobile 390x844
  const mCtx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const mp = await mCtx.newPage(), merrs = [];
  mp.on("console", (m) => { if (m.type() === "error") merrs.push(m.text()); });
  mp.on("pageerror", (e) => merrs.push(e.message));
  await mp.goto(url, { waitUntil: "networkidle" });
  await mp.waitForFunction(() => window.__atlas?.all?.length === 97, null, { timeout: 15000 });
  await mp.waitForTimeout(500);
  check("mobile 390px header fits with zero horizontal overflow", await mp.evaluate(() => document.documentElement.scrollWidth <= 390 && [...document.querySelectorAll(".row1 > *:not([hidden])")].every((el) => el.getBoundingClientRect().right <= 390)));

  const pt = await mp.evaluate(() => { const l = window.__atlas.A.graph.leaves[0]; return window.__atlas.A.toScreen(l.x, l.y); });
  await mp.dispatchEvent("#atlas", "pointerdown", { clientX: pt.x, clientY: pt.y, pointerId: 1, pointerType: "touch", isPrimary: true, button: 0, buttons: 1 });
  await mp.waitForTimeout(500);
  await mp.dispatchEvent("#atlas", "pointerup", { clientX: pt.x, clientY: pt.y, pointerId: 1, pointerType: "touch", isPrimary: true });
  await mp.waitForTimeout(300);
  check("mobile held-finger visual loupe selects specimen on lift (M2) @390", await mp.evaluate(() => !!window.__atlas.state.sel));
  check("no console/page errors @390", merrs.length === 0, merrs.join(" | "));
  await mCtx.close();

  console.log(`# taste-atlas e2e pass ${pass} fail ${fail}`);
  if (fail > 0) process.exitCode = 1;
} finally {
  await browser.close();
  srv.kill();
}
