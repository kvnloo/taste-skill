// Taste Atlas visual polish layer on top of radial-atlas (zero upstream engine edits required).
// Fixes:
//  1) Warm museum-grade Archival Paper palette (#ECE7DC) on canvas + pills
//  2) Tree mode: single-baseline level-1 headings with legible "&" + opaque paper pills above splines for levels 2-3
//  3) Radial mode: hover/active specimen pills radially offset clear of specimen thumbnails with leader hairlines
//  4) Right drawer header synchronized with active tab (Dissect, Library, Catalog, Related, Inspect)

import { installAccountPill } from "./taste-account.js";

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

const isLight = () => document.documentElement.dataset.theme === "light";

function mapPaperColor(v) {
  if (typeof v !== "string" || !isLight()) return v;
  const s = v.trim().toLowerCase();
  if (s === "#f4f2ed") return "#ece7dc";
  if (s === "#dcd7cd") return "#cfc8ba";
  if (s === "rgba(250,249,246,.92)" || s === "rgba(250, 249, 246, .92)" || s === "rgba(250, 249, 246, 0.92)") {
    return "rgba(245, 241, 232, .96)";
  }
  return v;
}

function overlaps(a, b, pad = 0) {
  return a.l - pad < b.r && a.r + pad > b.l && a.t - pad < b.b && a.b + pad > b.t;
}

function rebalanceTreeOps(g) {
  if (!g || g.mode !== "tree" || g.__tasteTreeNormalized) return;
  g.__tasteTreeNormalized = true;
  const ops = g.root?.children;
  if (!ops || ops.length < 2) return;
  const minBound = Math.min(-720, (g.bounds?.x0 ?? -720) + 120);
  const maxBound = Math.max(720, (g.bounds?.x1 ?? 720) - 120);
  const span = Math.max(1440, maxBound - minBound);
  const xStart = -span / 2;
  const step = span / (ops.length - 1);
  ops.forEach((op, i) => {
    const oldX = op.x;
    const nx = xStart + i * step;
    op.x = nx;
    if (Math.abs((op.dx ?? oldX) - oldX) < 1.5) op.dx = nx;
    if (Math.abs((op.vx ?? oldX) - oldX) < 1.5) op.vx = nx;
  });
  if (g.bounds) {
    g.bounds.x0 = Math.min(g.bounds.x0, xStart - 110);
    g.bounds.x1 = Math.max(g.bounds.x1, -xStart + 110);
  }
}

function drawTreeOverlayLabels(ctx, A) {
  const g = A.graph;
  if (!g || g.mode !== "tree") return;
  const lblK = A.labels ?? 1;
  if (lblK < 0.05) return;

  const cam = A.cam;
  const rg = A.region;
  const dpr = Math.min(devicePixelRatio || 1, 3);
  const W = ctx.canvas.width / dpr;
  const H = ctx.canvas.height / dpr;
  const cx = rg.x + rg.w / 2;
  const cy = rg.y + rg.h / 2;
  const s = cam.s;
  const sx = (n) => cx + ((n.vx ?? n.x) - cam.x) * s;
  const sy = (n) => cy + ((n.vy ?? n.y) - cam.y) * s;

  const light = isLight();
  const P = light
    ? { bg: "#ece7dc", ink: "#1b1a17", mute: "#5a544a", border: "rgba(27,26,23,.16)" }
    : { bg: "#0d1112", ink: "#ece8df", mute: "#9c978d", border: "rgba(236,232,223,.18)" };

  const colOfOp = (topId) => {
    const grp = A.org?.byId?.[topId];
    return (light ? grp?.color : grp?.night) ?? P.ink;
  };

  ctx.save();
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.textBaseline = "middle";
  ctx.lineJoin = "round";

  const placed = [];

  // 1) Level-1 headings: leveled onto ONE crisp horizontal baseline with legible "&" glyph
  const ops = (g.root?.children ?? []).filter((n) => (n.al ?? 1) > 0.05);
  if (ops.length) {
    const sortedOps = [...ops].sort((a, b) => sx(a) - sx(b));
    const baseY = Math.max(rg.y + 26, Math.min(...sortedOps.map((n) => sy(n))) - 28 * s - 12);
    const smallScreen = W < 600;
    let chosenSize = smallScreen ? 9.5 : 11.0;
    const minSize = smallScreen ? 8 : 8.5;
    const labels = sortedOps.map((n) => String(n.name ?? "").toUpperCase());

    for (let sz = chosenSize; sz >= minSize; sz -= 0.5) {
      ctx.font = `800 ${sz}px 'Instrument Sans', system-ui, sans-serif`;
      let ok = true;
      let prevR = -Infinity;
      for (let i = 0; i < sortedOps.length; i++) {
        const w = ctx.measureText(labels[i]).width;
        const tx = clamp(sx(sortedOps[i]), rg.x + w / 2 + 16, rg.x + rg.w - w / 2 - 18);
        const l = tx - w / 2;
        if (l < prevR + 8) {
          ok = false;
          break;
        }
        prevR = tx + w / 2;
      }
      chosenSize = sz;
      if (ok) break;
    }

    ctx.font = `800 ${chosenSize}px 'Instrument Sans', system-ui, sans-serif`;
    ctx.textAlign = "center";
    for (let i = 0; i < sortedOps.length; i++) {
      const n = sortedOps[i];
      const lab = labels[i];
      const w = ctx.measureText(lab).width;
      const tx = clamp(sx(n), rg.x + w / 2 + 16, rg.x + rg.w - w / 2 - 18);
      const a = Math.max(0.85, n.al ?? 1) * Math.max(lblK, 0.9);
      ctx.globalAlpha = a;
      ctx.strokeStyle = P.bg;
      ctx.lineWidth = 4;
      ctx.strokeText(lab, tx, baseY);
      ctx.fillStyle = colOfOp(n.top);
      ctx.fillText(lab, tx, baseY);
      placed.push({ l: tx - w / 2 - 4, r: tx + w / 2 + 4, t: baseY - 10, b: baseY + 10 });
    }
  }

  // Reserve level-2 and level-3 node icon areas so pills never obscure node glyphs
  const iconBoxes = [];
  for (const n of g.byId.values()) {
    if ((n.level !== 2 && n.level !== 3) || (n.al ?? 1) < 0.05) continue;
    const x = sx(n);
    const y = sy(n);
    const r = (n.level === 2 ? 15 : 13.5) * Math.max(0.55, Math.min(1.15, s)) + 3;
    iconBoxes.push({ l: x - r, r: x + r, t: y - r, b: y + r });
  }

  // 2) Level-2 & Level-3 axis labels: opaque paper-matched pills (padding: 2px 8px; border-radius: 999px) ABOVE splines
  const focusLin = new Set();
  for (let f = g.byId.get(A.focusId); f; f = f.parent) focusLin.add(f.id);
  const midNodes = [...g.byId.values()]
    .filter((n) => (n.level === 2 || n.level === 3) && (n.al ?? 1) > 0.05)
    .sort((a, b) => a.level - b.level || (focusLin.has(b.id) ? 1 : 0) - (focusLin.has(a.id) ? 1 : 0));

  for (const n of midNodes) {
    const x = sx(n);
    const y = sy(n);
    if (x < -80 || x > W + 80 || y < rg.y - 20 || y > rg.y + rg.h + 20) continue;
    const isL2 = n.level === 2;
    const fontPx = isL2 ? 11 : 10;
    ctx.font = isL2 ? `600 ${fontPx}px 'Instrument Sans', system-ui, sans-serif` : `500 ${fontPx}px 'IBM Plex Mono', monospace`;
    const label = String(n.name ?? "");
    const tw = ctx.measureText(label).width;
    const padX = 8;
    const padY = 2;
    const pw = Math.round(tw + padX * 2);
    const ph = Math.round(fontPx + 2 + padY * 2);
    const ly = y + (isL2 ? 15 : 14) * s + 16;
    const px = Math.round(clamp(x - pw / 2, rg.x + 6, rg.x + rg.w - pw - 6));
    const py = Math.round(ly - ph / 2);
    const box = { l: px, r: px + pw, t: py, b: py + ph };

    if (placed.some((p) => overlaps(box, p, 2))) continue;
    placed.push(box);

    ctx.globalAlpha = Math.max(0.82, n.al ?? 1) * lblK;
    ctx.fillStyle = P.bg;
    ctx.beginPath();
    ctx.roundRect(px, py, pw, ph, ph / 2);
    ctx.fill();
    ctx.strokeStyle = P.border;
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.fillStyle = isL2 ? P.ink : P.mute;
    ctx.textAlign = "center";
    ctx.fillText(label, px + pw / 2, py + ph / 2 + 0.5);
  }

  ctx.restore();
}

function drawRadialOffsetPills(ctx, A, rawPills) {
  if (!rawPills.length) return;
  const g = A.graph;
  if (!g || g.mode !== "radial") return;
  const lblK = A.labels ?? 1;
  if (lblK < 0.05) return;

  const cam = A.cam;
  const rg = A.region;
  const dpr = Math.min(devicePixelRatio || 1, 3);
  const cx = rg.x + rg.w / 2;
  const cy = rg.y + rg.h / 2;
  const s = cam.s;
  const sx = (n) => cx + ((n.vx ?? n.x) - cam.x) * s;
  const sy = (n) => cy + ((n.vy ?? n.y) - cam.y) * s;

  const light = isLight();
  const P = light
    ? { panel: "rgba(245, 241, 232, .96)", ink: "#1b1a17" }
    : { panel: "rgba(16, 21, 22, .92)", ink: "#ece8df" };

  // Match captured pill strings back to leaf nodes, keeping focus/hover first
  const leafByName = new Map();
  for (const n of g.leaves) {
    const trunc = n.name.length > 30 ? n.name.slice(0, 29) + "…" : n.name;
    if (!leafByName.has(trunc)) leafByName.set(trunc, []);
    leafByName.get(trunc).push(n);
  }

  const ordered = [];
  const usedIds = new Set();
  const pushNode = (n, color) => {
    if (!n || usedIds.has(n.id)) return;
    usedIds.add(n.id);
    ordered.push({ n, color });
  };

  for (const priorityId of [A.focusId, A.hoverId]) {
    if (!priorityId || priorityId === "root") continue;
    const node = g.byId.get(priorityId);
    if (node?.level !== 4) continue;
    const trunc = node.name.length > 30 ? node.name.slice(0, 29) + "…" : node.name;
    const capMatch = rawPills.find((p) => p.label === trunc);
    pushNode(node, capMatch?.color ?? null);
  }
  for (const p of rawPills) {
    const candidates = leafByName.get(p.label) ?? [];
    const node = candidates.find((c) => !usedIds.has(c.id)) ?? candidates[0];
    if (node) pushNode(node, p.color);
  }
  if (!ordered.length) return;

  // Build collision boxes for ALL visible specimen thumbnail cards on screen
  const leafBoxes = [];
  for (const n of g.leaves) {
    if ((n.al ?? 1) < 0.08) continue;
    const lx = sx(n);
    const ly = sy(n);
    if (lx < rg.x - 60 || lx > rg.x + rg.w + 60 || ly < rg.y - 60 || ly > rg.y + rg.h + 60) continue;
    const lift = n.id === A.focusId || n.id === A.hoverId ? 1.12 : 1;
    const cw = (n.cardW ?? 13.5) * lift * s;
    const ch = (n.cardH ?? 17) * lift * s;
    leafBoxes.push({ l: lx - cw / 2, r: lx + cw / 2, t: ly - ch / 2, b: ly + ch / 2 });
  }

  // Avoid overlapping the metro card if visible
  const metroEl = document.getElementById("metro");
  const metroBox = metroEl && !metroEl.hidden ? metroEl.getBoundingClientRect() : null;
  const metroRect = metroBox ? { l: metroBox.left, r: metroBox.right, t: metroBox.top, b: metroBox.bottom } : null;

  ctx.save();
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.font = "italic 14px 'Instrument Serif', Georgia, serif";
  ctx.textBaseline = "middle";

  const placed = [];
  const angleOffsets = [0, 0.24, -0.24, 0.5, -0.5, 0.85, -0.85, 1.25, -1.25, Math.PI * 0.65, -Math.PI * 0.65, Math.PI];

  for (const { n, color } of ordered) {
    const nx = sx(n);
    const ny = sy(n);
    if (nx < -20 || nx > rg.x + rg.w + 20 || ny < rg.y || ny > rg.y + rg.h) continue;

    const label = n.name.length > 30 ? n.name.slice(0, 29) + "…" : n.name;
    const pw = Math.round(ctx.measureText(label).width + 18);
    const ph = 24;
    const lift = n.id === A.focusId || n.id === A.hoverId ? 1.12 : 1;
    const hw = ((n.cardW ?? 13.5) * lift * s) / 2;
    const hh = ((n.cardH ?? 17) * lift * s) / 2;
    const a0 = Number.isFinite(n.va) ? n.va : (Number.isFinite(n.a) ? n.a : Math.atan2(ny - cy, nx - cx));
    const baseDist = Math.hypot(hw, hh) + 28;

    let chosen = null;
    for (let step = 0; step < 5 && !chosen; step++) {
      const dist = baseDist + step * 24;
      for (const da of angleOffsets) {
        const a = a0 + da;
        const tx = nx + Math.cos(a) * dist;
        const ty = ny + Math.sin(a) * dist;
        const bx = Math.round(clamp(tx - pw / 2, rg.x + 8, rg.x + rg.w - pw - 8));
        const by = Math.round(clamp(ty - ph / 2, rg.y + 8, rg.y + rg.h - ph - 8));
        const box = { l: bx, r: bx + pw, t: by, b: by + ph };
        if (leafBoxes.some((lb) => overlaps(box, lb, 10))) continue;
        if (placed.some((p) => overlaps(box, p, 8))) continue;
        if (metroRect && overlaps(box, metroRect, 8)) continue;
        chosen = { bx, by, pw, ph, box, a };
        break;
      }
    }
    if (!chosen) continue;

    placed.push(chosen.box);
    const pillColor = color ?? (light ? "#8c6420" : "#d7b986");
    const alpha = Math.max(0.45, n.al ?? 1) * lblK;

    // Thin radial leader hairline from thumbnail border to pill edge
    const pcx = chosen.bx + chosen.pw / 2;
    const pcy = chosen.by + chosen.ph / 2;
    const vx = pcx - nx;
    const vy = pcy - ny;
    const vlen = Math.hypot(vx, vy) || 1;
    const ux = vx / vlen;
    const uy = vy / vlen;
    const tx0 = nx + ux * Math.min(vlen * 0.45, Math.max(hw, hh) + 2);
    const ty0 = ny + uy * Math.min(vlen * 0.45, Math.max(hw, hh) + 2);
    const pxEnd = clamp(nx + ux * (vlen - chosen.pw * 0.45), chosen.bx, chosen.bx + chosen.pw);
    const pyEnd = clamp(ny + uy * (vlen - chosen.ph * 0.45), chosen.by, chosen.by + chosen.ph);

    ctx.globalAlpha = alpha * 0.58;
    ctx.strokeStyle = pillColor;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(tx0, ty0);
    ctx.lineTo(pxEnd, pyEnd);
    ctx.stroke();

    ctx.globalAlpha = alpha;
    ctx.fillStyle = P.panel;
    ctx.strokeStyle = pillColor;
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.roundRect(chosen.bx, chosen.by, chosen.pw, chosen.ph, chosen.ph / 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = P.ink;
    ctx.textAlign = "left";
    ctx.fillText(label, chosen.bx + 9, chosen.by + chosen.ph / 2 + 0.5);
  }

  ctx.restore();
}

export function installTasteCanvasHook() {
  const proto = CanvasRenderingContext2D.prototype;
  const fillDesc = Object.getOwnPropertyDescriptor(proto, "fillStyle");
  const strokeDesc = Object.getOwnPropertyDescriptor(proto, "strokeStyle");
  const fontDesc = Object.getOwnPropertyDescriptor(proto, "font");
  const origGetContext = HTMLCanvasElement.prototype.getContext;

  const state = { api: null, capturedPills: [], overlayQueued: false, inOverlay: false };
  let expectLayer = false;
  let screenHooked = false;
  let layerHooked = false;

  const scheduleOverlay = (ctx) => {
    if (state.overlayQueued || state.inOverlay || !state.api?.A) return;
    state.overlayQueued = true;
    queueMicrotask(() => {
      state.overlayQueued = false;
      const A = state.api?.A;
      if (!A || A.loupe) return;
      const pills = state.capturedPills;
      state.capturedPills = [];
      state.inOverlay = true;
      try {
        if (A.layoutMode === "tree") drawTreeOverlayLabels(ctx, A);
        else if (A.layoutMode === "radial" && pills.length) drawRadialOffsetPills(ctx, A, pills);
      } finally {
        state.inOverlay = false;
      }
    });
  };

  function wrapCtx(ctx, isScreen) {
    if (!ctx || ctx.__tasteWrapped) return ctx;
    ctx.__tasteWrapped = true;

    let suppressNextFillText = false;
    let capturingPills = false;
    let lastStroke = "";

    Object.defineProperty(ctx, "fillStyle", {
      get() { return fillDesc.get.call(ctx); },
      set(v) { fillDesc.set.call(ctx, mapPaperColor(v)); },
    });
    Object.defineProperty(ctx, "strokeStyle", {
      get() { return strokeDesc.get.call(ctx); },
      set(v) {
        const mapped = mapPaperColor(v);
        lastStroke = typeof mapped === "string" ? mapped : "";
        strokeDesc.set.call(ctx, mapped);
      },
    });
    Object.defineProperty(ctx, "font", {
      get() { return fontDesc.get.call(ctx); },
      set(v) {
        fontDesc.set.call(ctx, v);
        if (state.inOverlay) return;
        if (isScreen && typeof v === "string" && /italic\s+14px\s+.*Instrument Serif/i.test(v)) {
          capturingPills = true;
          state.capturedPills = [];
          scheduleOverlay(ctx);
        } else if (capturingPills) {
          capturingPills = false;
        }
      },
    });

    const origSave = ctx.save.bind(ctx);
    const origFillRect = ctx.fillRect.bind(ctx);
    const origStrokeText = ctx.strokeText.bind(ctx);
    const origFillText = ctx.fillText.bind(ctx);
    const origBeginPath = ctx.beginPath.bind(ctx);
    const origRoundRect = ctx.roundRect?.bind(ctx);
    const origFill = ctx.fill.bind(ctx);
    const origStroke = ctx.stroke.bind(ctx);

    ctx.save = function () {
      capturingPills = false;
      return origSave();
    };
    // Pill capture covers only the run of draws right after the pill font is set. The engine draws the pills last,
    // so without this the capture flag leaked into the next frame and swallowed its bands and edges until the first save().
    const origSetTransform = ctx.setTransform.bind(ctx);
    ctx.setTransform = function (...args) {
      capturingPills = false;
      return origSetTransform(...args);
    };
    ctx.fillRect = function (x, y, w, h) {
      if (!state.inOverlay && x === 0 && y === 0 && state.api?.A?.layoutMode === "tree") {
        rebalanceTreeOps(state.api.A.graph);
        if (isScreen) scheduleOverlay(ctx);
      }
      return origFillRect(x, y, w, h);
    };
    ctx.strokeText = function (text, x, y, maxW) {
      if (!state.inOverlay && state.api?.A?.layoutMode === "tree" && ctx.lineWidth === 6) {
        suppressNextFillText = true;
        return;
      }
      return maxW === undefined ? origStrokeText(text, x, y) : origStrokeText(text, x, y, maxW);
    };
    ctx.fillText = function (text, x, y, maxW) {
      if (state.inOverlay) {
        return maxW === undefined ? origFillText(text, x, y) : origFillText(text, x, y, maxW);
      }
      if (suppressNextFillText) {
        suppressNextFillText = false;
        return;
      }
      if (isScreen && capturingPills) {
        state.capturedPills.push({ label: String(text), color: lastStroke });
        return;
      }
      // Keep tree left-margin tier labels factually aligned with the active lens & clear of level-1 headings
      if (state.api?.A?.layoutMode === "tree" && typeof text === "string") {
        const m = text.match(/^0([1-4])\s+(OPERATION|DOMAIN|TECHNIQUE|EXECUTION)$/);
        if (m) {
          const lvl = Number(m[1]);
          const lens = state.api?.state?.lens ?? "path";
          const lensTiers = {
            theory: ["THEORY", "OPERATION", "DOMAIN", "EXECUTION"],
            domain: ["DOMAIN", "OPERATION", "TECHNIQUE", "EXECUTION"],
            variable: ["VARIABLE", "OPERATION", "DOMAIN", "EXECUTION"],
            airole: ["AI ROLE", "OPERATION", "DOMAIN", "EXECUTION"],
            contrast: ["CONTRAST", "OPERATION", "DOMAIN", "EXECUTION"],
            density: ["DENSITY", "OPERATION", "DOMAIN", "EXECUTION"],
            warmth: ["WARMTH", "OPERATION", "DOMAIN", "EXECUTION"],
            kinetic: ["KINETIC", "OPERATION", "DOMAIN", "EXECUTION"],
          };
          const tiers = lensTiers[lens] ?? ["OPERATION", "DOMAIN", "TECHNIQUE", "EXECUTION"];
          const remapped = `0${lvl} ${tiers[lvl - 1]}`;
          const ny = lvl === 1 ? y - 16 : y;
          return maxW === undefined ? origFillText(remapped, x + 2, ny) : origFillText(remapped, x + 2, ny, maxW);
        }
      }
      return maxW === undefined ? origFillText(text, x, y) : origFillText(text, x, y, maxW);
    };
    if (origRoundRect) {
      ctx.roundRect = function (x, y, w, h, r) {
        if (!state.inOverlay && isScreen && capturingPills) return;
        return origRoundRect(x, y, w, h, r);
      };
    }
    ctx.beginPath = function () {
      if (!state.inOverlay && isScreen && capturingPills) return;
      return origBeginPath();
    };
    ctx.fill = function (...args) {
      if (!state.inOverlay && isScreen && capturingPills) return;
      return origFill(...args);
    };
    ctx.stroke = function (...args) {
      if (!state.inOverlay && isScreen && capturingPills) return;
      return origStroke(...args);
    };
    return ctx;
  }

  HTMLCanvasElement.prototype.getContext = function (type, attrs) {
    const res = origGetContext.call(this, type, attrs);
    if (type !== "2d" || !res) return res;
    if (this.id === "atlas" && !screenHooked) {
      screenHooked = true;
      expectLayer = true;
      return wrapCtx(res, true);
    }
    if (expectLayer && !layerHooked) {
      expectLayer = false;
      layerHooked = true;
      HTMLCanvasElement.prototype.getContext = origGetContext;
      return wrapCtx(res, false);
    }
    return res;
  };

  return {
    attach(api) {
      state.api = api;
      HTMLCanvasElement.prototype.getContext = origGetContext;
      syncDrawerHeader(api);
      installHeaderObservers(api);
      installAccountPill(api);
      // Force clean redraw now that api is bound
      api?.A?.redraw?.();
    },
  };
}

function syncDrawerHeader(api) {
  const pt = document.getElementById("pt");
  const pm = document.getElementById("pm");
  if (!pt || !pm || !api) return;

  const view = api.state?.view ?? "library";
  const hits = api.result?.hits?.length ?? api.all?.length ?? 0;
  const total = api.all?.length ?? 0;
  const dxCount = api.state?.dissect?.size ?? 0;
  const libMode = api.state?.libMode === "grid" ? "mosaic" : "index";

  let nextPt = null;
  let nextPm = null;

  if (view === "dissect") {
    const sub = dxCount
      ? `${dxCount} ${dxCount === 1 ? "visual" : "visuals"} · dissection`
      : "Pick 2+ specimens or try a preset";
    nextPt = `<b>Dissect Studio</b><small>${esc(sub)}</small>`;
    nextPm = "";
  } else if (view === "library") {
    const sub = hits < total
      ? `${hits} of ${total} mechanisms · ${libMode}`
      : `${total} mechanisms · ${libMode}`;
    nextPt = `<b>Specimen Library</b><small>${esc(sub)}</small>`;
    nextPm = "";
  } else if (view === "portfolio") {
    nextPt = `<b>Mechanism Catalog</b><small>${esc(`${hits} specimens · sortable matrix`)}</small>`;
    nextPm = "";
  } else if (view === "similar" && api.state?.sel) {
    const t = api.all?.find((x) => x.id === api.state.sel);
    if (t) {
      nextPt = `<b>${esc(t.name)}</b><small>Related visual mechanisms</small>`;
      nextPm = "";
    }
  }

  if (nextPt !== null && pt.innerHTML !== nextPt) pt.innerHTML = nextPt;
  if (nextPm !== null && pm.innerHTML !== nextPm) pm.innerHTML = nextPm;
}

function installHeaderObservers(api) {
  const views = document.getElementById("views");
  const pt = document.getElementById("pt");
  const body = document.getElementById("body");
  let syncing = false;
  const runSync = () => {
    if (syncing) return;
    syncing = true;
    try { syncDrawerHeader(api); } finally { syncing = false; }
  };
  const mo = new MutationObserver(runSync);
  if (views) mo.observe(views, { attributes: true, subtree: true, childList: true });
  if (pt) mo.observe(pt, { childList: true, characterData: true, subtree: true });
  if (body) mo.observe(body, { attributes: true, attributeFilter: ["data-v"] });
}

export const installTasteCanvasPolish = installTasteCanvasHook;
