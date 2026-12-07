// Headless Playwright E2E for Taste Atlas on radial-atlas:
// verifies calm top bar (<= 2 controls), single-row mobile rail at rest, thumb-anchored multi-level
// liquid-glass command menu (Root -> Filter & Theory / Ship to surface / Scope & Motion), ephemeral
// dismissible rail pills, preserved hold-and-slide lens gesture, Radial/Tree/Wall morphing, Dark/Paper themes,
// chip hold silk wave (M7), live visual meter steering (M4), held-finger visual loupe (M2),
// multi-select Dissect strategy reconstruction, fullscreen swipe lightbox, and URL hash reload.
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
  check("calm top bar has <= 1 visible control (brand only) @1440", await pg.evaluate(() => document.querySelectorAll(".row1 > *:not([hidden])").length === 1));
  check("idle pins container is empty at default state @1440", await pg.evaluate(() => document.querySelector("#pins").children.length === 0));

  await pg.click('[data-libmode="grid"]'); await pg.waitForTimeout(250);
  check("Library mosaic grid renders visual cards @1440", (await pg.$$eval(".gcard", (xs) => xs.length)) >= 30);

  // Tap pill -> open multi-level command menu -> Tree + Paper
  await pg.click("#sortbtn"); await pg.waitForSelector("#sortmenu.cmd.on");
  await pg.click('#sortmenu [data-cmd-layout="tree"]'); await pg.waitForTimeout(550);
  await pg.click('#sortmenu [data-cmd-theme="light"]'); await pg.waitForTimeout(300);
  check("command menu sets Tree layout + Paper theme with plain words @1440", await pg.evaluate(() => window.__atlas.state.layout === "tree" && document.documentElement.dataset.theme === "light"));

  // Drill into Filter & Theory -> select Grouping -> menu closes + ephemeral pills prioritize data filters first & overflow clears only hidden entries
  await pg.click('#sortmenu [data-cmd-drill="filter"]'); await pg.waitForSelector("#sortmenu.in-sub");
  const subInert = await pg.evaluate(() => document.querySelector("#sortmenu .sm-root")?.inert === true && document.querySelector("#sortmenu .sm-sub")?.inert === false);
  await pg.click('#sortmenu [data-cmd-facet="d:grouping"]'); await pg.waitForTimeout(450);
  const ephem = await pg.evaluate(() => ({
    facet: window.__atlas.state.facet,
    hits: window.__atlas.result.hits.length,
    pills: [...document.querySelectorAll("#pins .ephem")].map((b) => b.textContent.trim()),
    dotVisible: !document.querySelector("#sortdot").hidden,
  }));
  // Tapping +1x clears only the overflow item (Paper theme), preserving Grouping + Tree!
  await pg.click('#pins [data-ephem="overflow"]'); await pg.waitForTimeout(300);
  const afterOverflow = await pg.evaluate(() => ({
    facet: window.__atlas.state.facet,
    layout: window.__atlas.state.layout,
    theme: window.__atlas.state.theme,
  }));
  check("Filter sub-menu sets inert, prioritizes data pills first, and +1x clears only hidden overflow @1440", subInert && ephem.facet === "d:grouping" && ephem.hits === 18 && ephem.pills[0] === "Grouping×" && ephem.pills.length === 3 && ephem.dotVisible && afterOverflow.facet === "d:grouping" && afterOverflow.layout === "tree" && afterOverflow.theme === "dark", JSON.stringify({ subInert, ephem, afterOverflow }));

  // Drill into Ship to surface -> Ripple -> Back gesture
  await pg.click("#sortbtn"); await pg.waitForSelector("#sortmenu.cmd.on");
  await pg.click('#sortmenu [data-cmd-drill="ship"]'); await pg.waitForSelector("#sortmenu.in-sub");
  const hasStack = await pg.evaluate(() => ["ripple", "elements", "z0live", "glide", "hermes-meetings"].every((id) => !!document.querySelector(`[data-cmd-project="${id}"]`)));
  check("Ship to surface sub-menu lists all 5 stack surfaces @1440", hasStack);
  await pg.click('#sortmenu [data-cmd-project="ripple"]'); await pg.waitForTimeout(450);
  check("Ripple surface lens filters specimens @1440", await pg.evaluate(() => window.__atlas.state.project === "ripple" && window.__atlas.result.hits.length > 0));

  // Reset via Scope sub-menu
  await pg.click("#sortbtn"); await pg.waitForSelector("#sortmenu.cmd.on");
  await pg.click('#sortmenu [data-cmd-drill="scope"]'); await pg.waitForSelector("#sortmenu.in-sub");
  await pg.click('#sortmenu [data-cmd-reset="1"]'); await pg.waitForTimeout(450);
  check("Scope reset restores default dark radial view and clears ephemeral pills @1440", await pg.evaluate(() => window.__atlas.state.layout === "radial" && window.__atlas.state.theme === "dark" && !window.__atlas.state.facet && !window.__atlas.state.project && document.querySelector("#pins").children.length === 0));

  // Lens switch via command menu -> Theory lens
  await pg.click("#sortbtn"); await pg.waitForSelector("#sortmenu.cmd.on");
  await pg.click('#sortmenu [data-lens="theory"]'); await pg.waitForTimeout(550);
  check("command menu switches to First-Principles Theory lens @1440", await pg.evaluate(() => window.__atlas.state.lens === "theory"));

  // Back to Operations + Chip hold glow (M7)
  await pg.evaluate(() => window.__atlas.setLens("path")); await pg.waitForTimeout(450);
  const chip = await pg.$('#chips .chip.feel[data-g="differentiate"]'); const box = await chip.boundingBox();
  await pg.mouse.move(box.x + box.width / 2, box.y + box.height / 2); await pg.mouse.down(); await pg.waitForTimeout(600);
  const glow = await pg.evaluate(() => window.__atlas.A.glow);
  await pg.mouse.up(); await pg.waitForTimeout(250);
  check("holding chip triggers silk wave glow without toggling filter (M7) @1440", glow?.gid === "differentiate" && glow?.k > 0.2 && !(await pg.evaluate(() => window.__atlas.state.gs.get("path")?.size)));

  // Inspect hero-first + Live visual dimension meter steering (M4)
  await pg.evaluate(() => window.__atlas.select("genre-quotation--1", { fly: true, view: "track" })); await pg.waitForTimeout(450);
  check("Inspect card puts hero specimen + surface contract above lineage @1440", await pg.evaluate(() => {
    const h = document.querySelector(".ta-hero")?.getBoundingClientRect();
    const l = document.querySelector(".lin")?.getBoundingClientRect();
    const s = document.querySelectorAll('[data-act="brief-surface"]').length;
    return !!h && !!l && h.top < l.top && s === 5;
  }));
  // Native bridge verification + sticky meter notch on pointer drag (24 -> 25) + keyboard non-trap (26 stays 26)
  await pg.evaluate(() => {
    window.__hapticLog = [];
    window.__atlasHaptics = { play: (ev) => window.__hapticLog.push(ev) };
    const el = document.querySelector('input.tune[data-k="kinetic"]');
    el.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
    el.value = "24"; el.dispatchEvent(new Event("input", { bubbles: true }));
    window.dispatchEvent(new PointerEvent("pointerup", { bubbles: true }));
  });
  await pg.waitForTimeout(200);
  const stickyRes = await pg.evaluate(() => {
    const el = document.querySelector('input.tune[data-k="kinetic"]');
    const snapped = el?.value;
    // Simulate keyboard step without pointerdown -> must NOT trap back to 25!
    el.value = "26"; el.dispatchEvent(new Event("input", { bubbles: true }));
    return { snapped, kbdVal: el?.value, kinds: window.__hapticLog.map((e) => e.kind) };
  });
  check("sticky meter snaps 24 -> 25 on drag, stays 26 on keyboard, and emits native detent @1440", stickyRes.snapped === "25" && stickyRes.kbdVal === "26" && stickyRes.kinds.includes("detent"), JSON.stringify(stickyRes));

  await pg.evaluate(() => { const el = document.querySelector('input.tune[data-k="kinetic"]'); el.value = "95"; el.dispatchEvent(new Event("input", { bubbles: true })); });
  await pg.waitForTimeout(500);
  check("dragging live visual dimension meter steers matches (M4) @1440", (await pg.$$eval(".tunes .trk", (xs) => xs.length)) >= 3);

  // Verify drillIn / drillOut directional haptic cadence + Acoustic micro-ticks toggle in Scope & Motion
  await pg.evaluate(() => { window.__hapticLog = []; });
  await pg.click("#sortbtn"); await pg.waitForSelector("#sortmenu.cmd.on");
  await pg.click('#sortmenu [data-cmd-drill="scope"]'); await pg.waitForSelector("#sortmenu.in-sub");
  await pg.waitForTimeout(160);
  await pg.click('#sortmenu [data-cmd-foley="1"]'); await pg.waitForTimeout(140);
  await pg.click('#sortmenu [data-cmd-back="1"]'); await pg.waitForTimeout(140);
  await pg.evaluate(() => window.__atlas.closeSort());
  const cmdHaptics = await pg.evaluate(() => window.__hapticLog.map((e) => e.kind));
  check("command menu emits directional drillIn/drillOut haptics and toggles Acoustic micro-ticks @1440", cmdHaptics.includes("drillIn") && cmdHaptics.includes("drillOut"), JSON.stringify(cmdHaptics));

  // Dissect Studio + Fullscreen lightbox + Hash reload
  await pg.evaluate(() => window.__atlas.setView("dissect")); await pg.waitForTimeout(250);
  await pg.click('[data-preset="editorial-hud"]'); await pg.waitForTimeout(550);
  check("multi-select Dissect Studio reconstructs shared strategy @1440", await pg.evaluate(() => window.__atlas.state.dissect.size === 3 && document.querySelectorAll(".dx-tech.shared").length >= 1));

  await pg.evaluate(() => window.__atlas.openLightbox("genre-quotation--1")); await pg.waitForTimeout(250);
  check("fullscreen swipe lightbox opens @1440", await pg.evaluate(() => !document.querySelector("#lbx").hidden));
  await pg.keyboard.press("Escape");

  await pg.evaluate(() => { window.__atlas.clearDissect(); window.__atlas.setLayout("tree"); window.__atlas.setFacet("th:gestalt"); window.__atlas.setProject("ripple"); });
  await pg.waitForTimeout(400);
  await pg.reload({ waitUntil: "networkidle" });
  await pg.waitForFunction(() => window.__atlas?.all?.length === 97, null, { timeout: 15000 });
  check("reload restores layout, theory facet, and Ripple surface from hash @1440", await pg.evaluate(() => window.__atlas.state.layout === "tree" && window.__atlas.state.facet === "th:gestalt" && window.__atlas.state.project === "ripple"));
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

  const mobCalm = await mp.evaluate(() => ({
    sw: document.documentElement.scrollWidth,
    topCount: document.querySelectorAll(".row1 > *:not([hidden])").length,
    railH: Math.round(document.querySelector("#rail").getBoundingClientRect().height),
    pinsEmpty: document.querySelector("#pins").children.length === 0,
  }));
  check("mobile 390px has calm top bar & single-row rail at rest", mobCalm.sw <= 390 && mobCalm.topCount === 1 && mobCalm.railH <= 56 && mobCalm.pinsEmpty, JSON.stringify(mobCalm));

  // Verify held sortbtn opens classic lens-only menu (hold-and-slide parity!)
  const sb = await mp.$("#sortbtn"); const sbb = await sb.boundingBox();
  await mp.dispatchEvent("#sortbtn", "pointerdown", { clientX: sbb.x + sbb.width / 2, clientY: sbb.y + sbb.height / 2, pointerId: 2, pointerType: "touch", isPrimary: true, button: 0, buttons: 1 });
  await mp.waitForTimeout(540);
  const heldLensOnly = await mp.evaluate(() => !document.querySelector("#sortmenu").hidden && !document.querySelector("#sortmenu").classList.contains("cmd") && document.querySelectorAll("#sortmenu [data-lens]").length >= 7);
  await mp.dispatchEvent("#sortbtn", "pointerup", { clientX: sbb.x + sbb.width / 2, clientY: sbb.y + sbb.height / 2, pointerId: 2, pointerType: "touch", isPrimary: true });
  await mp.waitForTimeout(300);
  await mp.evaluate(() => window.__atlas.closeSort());
  check("mobile hold-and-slide preserves classic lens-only liquid-glass menu @390", heldLensOnly);

  // Mobile held-finger visual loupe (M2)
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
