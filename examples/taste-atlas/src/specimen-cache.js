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

export function specimenMarkup(item, { hires = false, fit = "meet" } = {}) {
  if (!item) return "";
  const imgSrc = hires ? (item.hires || item.thumb) : item.thumb;
  if (imgSrc) {
    return `<img src="${esc(imgSrc)}" alt="${esc(item.name)}" loading="lazy" decoding="async" referrerpolicy="no-referrer" />`;
  }
  return specimenSVG(item.family, item.seed ?? 1, item.animated ? 0.65 : 0, `sp${++uidSeq}_`, fit);
}

// Pure domain resolver passed into radial-atlas's generic createThumbCache().
export function resolveSpecimenThumb(item, pxSize = 60, nowMs = 0, nsFn = fallbackNamespaceSVG) {
  if (!item) return null;
  const extUrl = pxSize > 110 && item.hires ? item.hires : item.thumb;
  if (extUrl) return { url: extUrl, fallbackUrl: item.thumb || null };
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
