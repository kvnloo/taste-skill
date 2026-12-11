// Taste Atlas visual specimen resolver + inline SVG markup wrapper.
// Generic async Image/SVG LRU decoding lives in radial-atlas (`src/ui/thumb-cache.js`);
// this module owns only Taste-specific procedural artwork resolution (specimens.js + animated families).
import { specimen, CARD } from "./specimens.js";
import { ANIMATED_FAMILIES } from "./taste-data.js";

const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
let uidSeq = 0;

function fallbackNamespaceSVG(raw, { width = CARD.w, height = CARD.h, prefix = `sp${++uidSeq}_`, fit = "meet" } = {}) {
  const scoped = String(raw ?? "")
    .replace(/\bid="([^"]+)"/g, (_, id) => `id="${prefix}${id}"`)
    .replace(/url\(#([^)]+)\)/g, (_, id) => `url(#${prefix}${id})`);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" preserveAspectRatio="xMidYMid ${fit}">${scoped}</svg>`;
}

export function specimenSVG(family, seed = 1, t = 0, prefix = `sp${++uidSeq}_`, fit = "meet", nsFn = fallbackNamespaceSVG) {
  return nsFn(specimen(family, seed, t), { width: CARD.w, height: CARD.h, prefix, fit });
}

// Typographic card for imported bookmarks with no remote media: the saved text set as an editorial specimen.
function wrapLines(text, max = 26, lines = 6) {
  const out = [];
  let cur = "";
  for (const w of String(text ?? "").replace(/\s+/g, " ").trim().split(" ")) {
    if ((cur + " " + w).trim().length > max) { if (cur) out.push(cur); cur = w; } else cur = (cur + " " + w).trim();
    if (out.length >= lines) break;
  }
  if (cur && out.length < lines) out.push(cur);
  if (out.length === lines) out[lines - 1] = out[lines - 1].replace(/[\s,.;:]*$/, "") + "\u2026";
  return out;
}
export function typographicSVG(item, { width = CARD.w, height = CARD.h } = {}) {
  const lines = wrapLines(item.quote ?? item.name, 24, 6);
  const accent = item.sourceApp === "github" ? "#4fd69a" : "#e4633c";
  const tspans = lines.map((l, i) => `<tspan x="${width * 0.09}" dy="${i ? 1.18 : 0}em">${esc(l)}</tspan>`).join("");
  const fs = Math.round(width * 0.075);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" preserveAspectRatio="xMidYMid slice"><rect width="${width}" height="${height}" fill="#16191e"/><rect x="${width * 0.09}" y="${height * 0.12}" width="${width * 0.1}" height="3" fill="${accent}"/><text x="${width * 0.09}" y="${height * 0.3}" font-family="Instrument Serif, Georgia, serif" font-size="${fs}" fill="#eee9df">${tspans}</text><text x="${width * 0.09}" y="${height * 0.92}" font-family="IBM Plex Mono, monospace" font-size="${Math.round(width * 0.04)}" fill="#9b958b">${esc((item.techName ?? "").toUpperCase())}${item.author ? " \u00b7 @" + esc(item.author) : ""}</text></svg>`;
}

export function specimenMarkup(item, { hires = false, fit = "meet" } = {}) {
  if (!item) return "";
  const imgSrc = hires ? (item.hires || item.thumb) : item.thumb;
  if (imgSrc) {
    return `<img src="${esc(imgSrc)}" alt="${esc(item.name)}" loading="lazy" decoding="async" referrerpolicy="no-referrer" />`;
  }
  if (item.quote) return typographicSVG(item);
  return specimenSVG(item.family, item.seed ?? 1, item.animated ? 0.65 : 0, `sp${++uidSeq}_`, fit);
}

// Pure domain resolver passed into radial-atlas's generic createThumbCache().
export function resolveSpecimenThumb(item, pxSize = 60, nowMs = 0, nsFn = fallbackNamespaceSVG) {
  if (!item) return null;
  const extUrl = pxSize > 110 && item.hires ? item.hires : item.thumb;
  if (extUrl) return { url: extUrl, fallbackUrl: item.thumb || null };
  if (item.quote) return { key: `t:${item.id}`, svg: typographicSVG(item), width: CARD.w, height: CARD.h };
  const fam = item.family, seed = item.seed ?? 1;
  if (nowMs > 0 && ANIMATED_FAMILIES.has(fam)) {
    const FRAMES = 10, frame = Math.floor((nowMs / 1000) * 6) % FRAMES, t = (frame / FRAMES) * 2.4;
    return { key: `a:${fam}:${seed}:${frame}`, svg: specimenSVG(fam, seed, t, "c_", "meet", nsFn), width: CARD.w, height: CARD.h };
  }
  return { key: `s:${fam}:${seed}`, svg: specimenSVG(fam, seed, ANIMATED_FAMILIES.has(fam) ? 0.65 : 0, "c_", "meet", nsFn), width: CARD.w, height: CARD.h };
}

export function createSpecimenCache({ onReady, thumbCacheFactory = null, namespaceSVGFn = fallbackNamespaceSVG } = {}) {
  if (typeof thumbCacheFactory === "function") {
    const cache = thumbCacheFactory({
      onReady,
      maxEntries: 420,
      resolve: (item, pxSize, nowMs) => resolveSpecimenThumb(item, pxSize, nowMs, namespaceSVGFn),
    });
    return {
      leafImage: cache.leafImage,
      prewarm: (items) => cache.prewarm(items, { filter: (it) => !it.thumb }),
    };
  }
  // Headless Node test fallback (no DOM Image decoding required)
  return { leafImage: () => null, prewarm: () => {} };
}
