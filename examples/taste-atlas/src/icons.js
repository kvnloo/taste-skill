// Bespoke geometric schematic icons for all 6 operations, 7 domains, and 30 techniques.
// Pure module (zero DOM dependencies): renders identically on Canvas2D structural nodes and as inline SVG
// in the Iris-style 4-level metro breadcrumb card, inspect cards, and Dissect studio.

const S = (d, opts = {}) => ({ k: "p", d, ...opts });
const C = (cx, cy, r, opts = {}) => ({ k: "c", cx, cy, r, ...opts });
const R = (x, y, w, h, opts = {}) => ({ k: "r", x, y, w, h, ...opts });
const L = (x1, y1, x2, y2, opts = {}) => ({ k: "l", x1, y1, x2, y2, ...opts });

// Normalized -10..10 coordinate space (20x20 viewBox centered at 0,0) for sharp scaling at any node radius.
export const ICONS = {
  // 01 OPERATIONS (6)
  differentiate: [C(-4, 0, 2.5, { op: 0.4 }), C(0, 0, 2.5, { op: 0.4 }), C(5, 0, 3.2, { fill: "acc" })],
  infer: [C(0, 0, 6.2, { dash: [3, 2.5] }), C(0, 0, 2.2, { fill: "acc" })],
  group: [R(-7, -6, 14, 12, { rx: 3, op: 0.45 }), C(-3, -1.5, 1.8, { fill: "acc" }), C(3, -1.5, 1.8, { fill: "acc" }), C(0, 2.8, 1.8, { fill: "acc" })],
  direct: [L(-7, 5, 5, -5, { col: "acc" }), S("M1 -5 H5 V-1", { col: "acc" }), C(-6, 5, 1.8, { fill: "ink" })],
  animate: [C(-5, 3, 2.2, { op: 0.3 }), C(-1, 0.5, 2.5, { op: 0.6 }), C(4, -2.5, 3, { fill: "acc" })],
  evoke: [C(0, 0, 6.5, { op: 0.3 }), C(0, 0, 4.2, { op: 0.6 }), C(0, 0, 1.8, { fill: "acc" })],

  // 02 DOMAINS (7)
  feature: [R(-6, -6, 5, 5, { op: 0.45 }), R(1, -6, 5, 5, { fill: "acc" }), R(-6, 1, 5, 5, { op: 0.45 }), R(1, 1, 5, 5, { op: 0.45 })],
  semantic: [C(-3.2, 0, 4.5, { op: 0.6 }), C(3.2, 0, 4.5, { col: "acc" })],
  space: [R(-7, -7, 14, 14, { rx: 1.5, op: 0.35 }), C(0, 0, 2, { fill: "acc" }), L(-7, 0, -4, 0, { op: 0.4 }), L(4, 0, 7, 0, { op: 0.4 })],
  grouping: [C(-4.2, -3.5, 2, { fill: "acc" }), C(-1.2, -3.5, 2, { fill: "acc" }), C(-2.7, -0.5, 2, { fill: "acc" }), C(4.2, 3.2, 2, { op: 0.45 }), C(1.2, 3.2, 2, { op: 0.45 })],
  cultural: [L(-6, -5, 6, -5), L(0, -5, 0, 6), L(-4, 6, 4, 6, { col: "acc" }), L(-6, -5, -6, -3), L(6, -5, 6, -3)],
  time: [C(0, 0, 6.5), L(0, 0, 0, -4, { col: "acc" }), L(0, 0, 3.5, 1.8, { col: "acc" })],
  material: [R(-6, -6, 12, 12, { rx: 2 }), L(-6, 0, 0, -6, { op: 0.5 }), L(-6, 6, 6, -6, { col: "acc" }), L(0, 6, 6, 0, { op: 0.5 })],

  // 03 TECHNIQUES — Differentiate (6)
  "color-isolation": [C(-4, -3.5, 1.7, { op: 0.35 }), C(0, -3.5, 1.7, { op: 0.35 }), C(4, -3.5, 1.7, { op: 0.35 }), C(-4, 2.5, 1.7, { op: 0.35 }), C(0, 2.5, 1.7, { fill: "acc" }), C(4, 2.5, 1.7, { op: 0.35 })],
  "scale-jump": [C(-3.2, 0.5, 4.6, { fill: "acc" }), C(4.8, 3.2, 1.6, { op: 0.55 })],
  "texture-break": [R(-6.5, -5, 5.5, 10, { op: 0.35 }), R(1, -5, 5.5, 10, { col: "acc" }), L(1, -2, 6.5, -5, { col: "acc" }), L(1, 1.5, 6.5, -1.5, { col: "acc" }), L(1, 5, 6.5, 2, { col: "acc" })],
  "semantic-contrast": [R(-7, -6, 7, 12, { fill: "ink", op: 0.85 }), R(0, -6, 7, 12, { col: "acc" }), C(-3.5, 0, 1.8, { fill: "acc" }), R(2, -1.8, 3.2, 3.6, { fill: "ink" })],
  isolation: [R(-7, -7, 14, 14, { rx: 1.5, op: 0.3 }), C(2.8, 2.8, 1.8, { fill: "acc" })],
  "complementary-pairing": [R(-6.5, -5.5, 6.5, 11, { fill: "acc" }), R(0, -5.5, 6.5, 11, { fill: "ink", op: 0.55 })],

  // 03 TECHNIQUES — Infer (6)
  "visual-metaphor": [C(0, 0, 5.8), C(5.8 * 0.7, -5.8 * 0.7, 2, { fill: "acc" }), L(0, 0, 0, -3.2), L(0, 0, 2.5, 1.2)],
  "form-substitution": [C(0, 0, 5.8, { col: "acc" }), L(-4, -2, 4, -2, { op: 0.6 }), L(-4.5, 0.5, 4.5, 0.5, { op: 0.6 }), L(-3.5, 3, 3.5, 3, { op: 0.6 })],
  synecdoche: [R(-6.5, -6.5, 13, 13, { op: 0.35 }), S("M-1 6.5 A7.5 7.5 0 0 1 6.5 -1", { col: "acc" }), L(6.5, 6.5, 2, 2, { col: "acc" })],
  closure: [S("M-5 -5 H-2 M2 -5 H5 V-2 M5 2 V5 H2 M-2 5 H-5 V2", { col: "acc" }), C(0, 0, 1.5, { fill: "ink", op: 0.5 })],
  "genre-quotation": [C(-2.5, -2, 3.2, { fill: "acc" }), R(1.5, -5.2, 4.5, 4.5, { op: 0.6 }), S("M-5.5 6 L0 0.5 L5.5 6 Z", { op: 0.75 })],
  "instrument-language": [S("M-6.5 -3 V-6.5 H-3 M3 -6.5 H6.5 V-3 M-6.5 3 V6.5 H-3 M3 6.5 H6.5 V3"), C(0, 0, 2.2, { col: "acc" }), L(-3.5, 0, 3.5, 0, { op: 0.45 })],

  // 03 TECHNIQUES — Group (5)
  proximity: [C(-4.8, -3.5, 1.5, { fill: "acc" }), C(-2, -3.5, 1.5, { fill: "acc" }), C(-3.4, -0.8, 1.5, { fill: "acc" }), C(3.2, 2.2, 1.5, { fill: "ink", op: 0.7 }), C(5.5, 2.2, 1.5, { fill: "ink", op: 0.7 }), C(4.3, 4.6, 1.5, { fill: "ink", op: 0.7 })],
  similarity: [C(-4.5, -3, 1.8, { fill: "acc" }), R(-1.5, -4.8, 3.4, 3.4, { op: 0.45 }), C(4.5, -3, 1.8, { fill: "acc" }), R(-6.2, 1.4, 3.4, 3.4, { op: 0.45 }), C(0.2, 3, 1.8, { fill: "acc" }), R(2.8, 1.4, 3.4, 3.4, { op: 0.45 })],
  "common-region": [R(-7, -5.5, 6, 11, { rx: 2, col: "acc" }), R(1, -5.5, 6, 11, { rx: 2, op: 0.45 }), C(-4, -1.8, 1.3, { fill: "acc" }), C(-4, 1.8, 1.3, { fill: "acc" }), C(4, 0, 1.3, { fill: "ink", op: 0.5 })],
  continuity: [S("M-7 3 C-3 -5 3 5 7 -3", { col: "acc" }), C(-4.2, -0.8, 1.4, { fill: "ink" }), C(0, 0, 1.4, { fill: "acc" }), C(4.2, 0.8, 1.4, { fill: "ink" })],
  "shared-grid": [L(-6, -2, 6, -2, { op: 0.4 }), L(-6, 2, 6, 2, { op: 0.4 }), L(-2, -6, -2, 6, { op: 0.4 }), L(2, -6, 2, 6, { op: 0.4 }), R(-6, -6, 8, 4, { fill: "acc", op: 0.85 })],

  // 03 TECHNIQUES — Direct (4)
  "leading-lines": [L(-7, 6, 0, -4.5, { op: 0.5 }), L(-2.5, 6, 0, -4.5, { op: 0.5 }), L(2.5, 6, 0, -4.5, { op: 0.5 }), L(7, 6, 0, -4.5, { op: 0.5 }), C(0, -4.5, 2.2, { fill: "acc" })],
  "reading-path": [S("M-5.5 -5 H5.5 L-5.5 5 H5.5", { col: "acc" }), C(-5.5, -5, 1.6, { fill: "acc" }), C(5.5, 5, 1.6, { fill: "ink" })],
  "figure-ground": [R(-6.5, -6.5, 13, 13, { fill: "ink", op: 0.82 }), S("M-3 6.5 V0 A3 3 0 0 1 3 0 V6.5 Z", { fill: "acc" })],
  "value-hierarchy": [R(-6.5, -5.8, 13, 3.2, { fill: "acc" }), R(-6.5, -1, 9.2, 2.3, { fill: "ink", op: 0.7 }), R(-6.5, 3, 5.5, 1.8, { fill: "ink", op: 0.35 })],

  // 03 TECHNIQUES — Animate (5)
  "ease-settle": [S("M-6.5 5 C-5 -4 1 -5 6.5 -5", { col: "acc" }), C(6.5, -5, 1.7, { fill: "acc" }), C(-6.5, 5, 1.3, { fill: "ink", op: 0.5 })],
  stagger: [R(-6, -5.2, 6.5, 2.2, { fill: "acc" }), R(-3.5, -1.1, 6.5, 2.2, { fill: "ink", op: 0.72 }), R(-1, 3, 6.5, 2.2, { fill: "ink", op: 0.42 })],
  morph: [C(-4, 0, 3, { op: 0.45 }), R(1, -3, 6, 6, { rx: 1.4, col: "acc" }), L(-0.8, 0, 0.8, 0, { col: "acc" })],
  "parallax-depth": [S("M-7 5 L-2 -1 L3 3 L7 -2 V6 H-7 Z", { op: 0.35 }), S("M-7 6 L-1 1 L4 4 L7 2 V6 H-7 Z", { fill: "acc", op: 0.75 }), C(3.8, -4.5, 1.6, { fill: "ink" })],
  ticker: [R(-6.8, -4.5, 4, 9, { rx: 1, op: 0.55 }), R(-2, -4.5, 4, 9, { rx: 1, col: "acc" }), R(2.8, -4.5, 4, 9, { rx: 1, op: 0.55 }), L(-6.8, 0, 6.8, 0, { op: 0.35 })],

  // 03 TECHNIQUES — Evoke (4)
  "tactile-surface": [C(0, 0.5, 5.8, { col: "acc" }), C(-1.8, -1.6, 2, { fill: "acc", op: 0.45 })],
  "warm-neutrals": [R(-6.5, -5.5, 13, 3.2, { fill: "acc" }), R(-6.5, -1.6, 13, 3.2, { fill: "ink", op: 0.55 }), R(-6.5, 2.3, 13, 3.2, { fill: "ink", op: 0.25 })],
  "editorial-serif": [S("M-3.5 5.5 L1 -5.5 L4.5 5.5 M-2 1.8 H3.2", { col: "acc" }), L(-5, 5.5, -1.8, 5.5), L(2.8, 5.5, 6, 5.5)],
  "alive-canvas": [C(0, 0, 2.2, { fill: "acc" }), C(0, 0, 5.2, { col: "acc", op: 0.55 }), C(-5.5, -4, 1, { fill: "ink", op: 0.6 }), C(5.2, 4.2, 1, { fill: "ink", op: 0.6 })],
};

// Map an atlas node to its icon key (operation id, domain id, or technique id).
export function iconKeyForNode(node) {
  if (!node) return null;
  if (ICONS[node.id]) return node.id;
  if (node.group && ICONS[node.group]) return node.group;
  if (node.mid && ICONS[node.mid]) return node.mid;
  if (node.top && ICONS[node.top]) return node.top;
  const tail = String(node.id).split(":").at(-1);
  if (ICONS[tail]) return tail;
  return null;
}

function strokePath(ctx, d) {
  // Minimal SVG path subset (M, L, H, V, C, A, Z) so icons work cleanly in pure Canvas2D without Path2D surprises.
  const toks = d.match(/[MLHVCAZmlhvcz]|-?\d*\.?\d+/g) ?? [];
  let i = 0, x = 0, y = 0, cmd = "";
  const num = () => parseFloat(toks[i++]);
  ctx.beginPath();
  while (i < toks.length) {
    if (/^[A-Za-z]$/.test(toks[i])) cmd = toks[i++];
    if (cmd === "M") { x = num(); y = num(); ctx.moveTo(x, y); cmd = "L"; }
    else if (cmd === "L") { x = num(); y = num(); ctx.lineTo(x, y); }
    else if (cmd === "H") { x = num(); ctx.lineTo(x, y); }
    else if (cmd === "V") { y = num(); ctx.lineTo(x, y); }
    else if (cmd === "C") { const x1 = num(), y1 = num(), x2 = num(), y2 = num(); x = num(); y = num(); ctx.bezierCurveTo(x1, y1, x2, y2, x, y); }
    else if (cmd === "A") {
      const rx = num(), ry = num(); num(); num(); const sweep = num(); const x2 = num(), y2 = num();
      // Approximate quarter/semi circular arc with a quadratic curve through the offset midpoint.
      const mx = (x + x2) / 2, my = (y + y2) / 2, dx = x2 - x, dy = y2 - y, len = Math.hypot(dx, dy) || 1;
      const bulge = Math.min(rx, ry) * (sweep ? -0.6 : 0.6);
      ctx.quadraticCurveTo(mx - (dy / len) * bulge, my + (dx / len) * bulge, x2, y2);
      x = x2; y = y2;
    } else if (cmd === "Z" || cmd === "z") { ctx.closePath(); }
    else i++;
  }
}

export function drawNodeIcon(ctx, nodeOrKey, r, color, ink = "#ece8df") {
  const key = typeof nodeOrKey === "string" ? nodeOrKey : iconKeyForNode(nodeOrKey);
  const shapes = ICONS[key];
  if (!shapes) return false;
  const sc = (r * 0.72) / 8;
  ctx.save();
  ctx.scale(sc, sc);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  const baseAlpha = ctx.globalAlpha;
  for (const sh of shapes) {
    ctx.globalAlpha = baseAlpha * (sh.op ?? 1);
    const strokeCol = sh.col === "acc" ? color : ink;
    const fillCol = sh.fill === "acc" ? color : sh.fill === "ink" ? ink : null;
    ctx.lineWidth = 1.45;
    if (sh.dash) ctx.setLineDash(sh.dash); else ctx.setLineDash([]);
    if (sh.k === "c") {
      ctx.beginPath(); ctx.arc(sh.cx, sh.cy, sh.r, 0, Math.PI * 2);
      if (fillCol) { ctx.fillStyle = fillCol; ctx.fill(); } else { ctx.strokeStyle = strokeCol; ctx.stroke(); }
    } else if (sh.k === "r") {
      ctx.beginPath();
      if (sh.rx && ctx.roundRect) ctx.roundRect(sh.x, sh.y, sh.w, sh.h, sh.rx);
      else ctx.rect(sh.x, sh.y, sh.w, sh.h);
      if (fillCol) { ctx.fillStyle = fillCol; ctx.fill(); } else { ctx.strokeStyle = strokeCol; ctx.stroke(); }
    } else if (sh.k === "l") {
      ctx.beginPath(); ctx.moveTo(sh.x1, sh.y1); ctx.lineTo(sh.x2, sh.y2);
      ctx.strokeStyle = strokeCol; ctx.stroke();
    } else if (sh.k === "p") {
      strokePath(ctx, sh.d);
      if (fillCol) { ctx.fillStyle = fillCol; ctx.fill(); } else { ctx.strokeStyle = strokeCol; ctx.stroke(); }
    }
  }
  ctx.setLineDash([]);
  ctx.restore();
  return true;
}

export function iconSVG(key, size = 16) {
  const shapes = ICONS[key];
  if (!shapes) return "";
  const body = shapes.map((sh) => {
    const op = sh.op != null ? ` opacity="${sh.op}"` : "";
    const sc = sh.col === "acc" ? "var(--mc, var(--c, currentColor))" : "currentColor";
    const fc = sh.fill === "acc" ? "var(--mc, var(--c, currentColor))" : sh.fill === "ink" ? "currentColor" : "none";
    const st = fc === "none" ? ` stroke="${sc}" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"` : "";
    const da = sh.dash ? ` stroke-dasharray="${sh.dash.join(" ")}"` : "";
    if (sh.k === "c") return `<circle cx="${sh.cx}" cy="${sh.cy}" r="${sh.r}" fill="${fc}"${st}${da}${op}/>`;
    if (sh.k === "r") return `<rect x="${sh.x}" y="${sh.y}" width="${sh.w}" height="${sh.h}"${sh.rx ? ` rx="${sh.rx}"` : ""} fill="${fc}"${st}${da}${op}/>`;
    if (sh.k === "l") return `<line x1="${sh.x1}" y1="${sh.y1}" x2="${sh.x2}" y2="${sh.y2}" stroke="${sc}" stroke-width="1.5" stroke-linecap="round"${da}${op}/>`;
    if (sh.k === "p") return `<path d="${sh.d}" fill="${fc}"${st}${da}${op}/>`;
    return "";
  }).join("");
  return `<svg viewBox="-10 -10 20 20" width="${size}" height="${size}" aria-hidden="true">${body}</svg>`;
}
