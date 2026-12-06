// Visual specimen image cache + inline SVG renderer for Taste Atlas.
// - Procedural specimens render crisp 160x200 SVGs (from src/specimens.js) into cached HTMLImageElements for Canvas2D.
// - Animated specimen families (ease, stagger, morph, parallax, ticker, alive) lazily bake a smooth 10-frame loop
//   when focused/hovered so motion specimens literally come alive on the canvas without GC churn.
// - Private bookmark items progressively load thumb -> hires images with automatic fallback to procedural artwork.
import { specimen, CARD } from "./specimens.js";
import { ANIMATED_FAMILIES } from "./taste-data.js";

const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

// Namespace internal SVG gradient/clipPath ids so multiple inline <svg> cards never collide in the DOM.
let uidSeq = 0;
export function specimenSVG(family, seed = 1, t = 0, prefix = `sp${++uidSeq}_`, fit = "meet") {
  const raw = specimen(family, seed, t);
  const scoped = raw
    .replace(/\bid="([^"]+)"/g, (_, id) => `id="${prefix}${id}"`)
    .replace(/url\(#([^)]+)\)/g, (_, id) => `url(#${prefix}${id})`);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${CARD.w} ${CARD.h}" width="${CARD.w}" height="${CARD.h}" preserveAspectRatio="xMidYMid ${fit}">${scoped}</svg>`;
}

export function specimenMarkup(item, { hires = false, fit = "meet" } = {}) {
  if (!item) return "";
  const imgSrc = hires ? (item.hires || item.thumb) : item.thumb;
  if (imgSrc) {
    return `<img src="${esc(imgSrc)}" alt="${esc(item.name)}" loading="lazy" decoding="async" referrerpolicy="no-referrer" />`;
  }
  return specimenSVG(item.family, item.seed ?? 1, item.animated ? 0.65 : 0, `sp${++uidSeq}_`, fit);
}

export function createSpecimenCache({ onReady } = {}) {
  const imgs = new Map();
  const MAX = 420;
  let notifyScheduled = false;
  const ping = () => {
    if (!onReady || notifyScheduled) return;
    notifyScheduled = true;
    requestAnimationFrame(() => { notifyScheduled = false; onReady(); });
  };

  function remember(key, img) {
    if (imgs.size > MAX) {
      const oldest = imgs.keys().next().value;
      if (oldest !== undefined) imgs.delete(oldest);
    }
    imgs.set(key, img);
  }

  function loadSvgKey(key, family, seed, t) {
    const existing = imgs.get(key);
    if (existing) return existing.complete && existing.naturalWidth > 0 ? existing : null;
    const svg = specimenSVG(family, seed, t, "c_");
    const img = new Image(CARD.w, CARD.h);
    img.decoding = "async";
    img.onload = ping;
    img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
    remember(key, img);
    return img.complete && img.naturalWidth > 0 ? img : null;
  }

  function loadUrl(url) {
    const key = "u:" + url;
    const existing = imgs.get(key);
    if (existing) {
      if (existing === "err") return null;
      return existing.complete && existing.naturalWidth > 0 ? existing : null;
    }
    const img = new Image();
    img.decoding = "async";
    img.referrerPolicy = "no-referrer";
    img.onload = ping;
    img.onerror = () => imgs.set(key, "err");
    img.src = url;
    remember(key, img);
    return null;
  }

  // Called by radial-atlas render loop: returns a ready CanvasImageSource (or null while decoding).
  function leafImage(item, pxSize = 60, nowMs = 0) {
    if (!item) return null;
    // External bookmark image (progressive thumb -> hires when zoomed past 110px on screen)
    const extUrl = pxSize > 110 && item.hires ? item.hires : item.thumb;
    if (extUrl) {
      const ready = loadUrl(extUrl);
      if (ready) return ready;
      if (extUrl !== item.thumb && item.thumb) {
        const fallbackThumb = loadUrl(item.thumb);
        if (fallbackThumb) return fallbackThumb;
      }
    }
    const fam = item.family;
    const seed = item.seed ?? 1;
    // Live frame animation only when nowMs > 0 (active focused/hovered animated item with Motion on)
    if (nowMs > 0 && ANIMATED_FAMILIES.has(fam)) {
      const FRAMES = 10;
      const frame = Math.floor((nowMs / 1000) * 6) % FRAMES;
      const t = (frame / FRAMES) * 2.4;
      const animImg = loadSvgKey(`a:${fam}:${seed}:${frame}`, fam, seed, t);
      if (animImg) return animImg;
    }
    return loadSvgKey(`s:${fam}:${seed}`, fam, seed, ANIMATED_FAMILIES.has(fam) ? 0.65 : 0);
  }

  // Pre-warm all static specimen bitmaps gently after boot so Radial -> Tree -> Wall morphs have zero pop-in.
  function prewarm(items) {
    if (typeof Image === "undefined") return;
    let i = 0;
    const step = () => {
      const end = Math.min(items.length, i + 12);
      for (; i < end; i++) {
        const it = items[i];
        if (!it.thumb) leafImage(it, 64, 0);
      }
      if (i < items.length) setTimeout(step, 16);
    };
    setTimeout(step, 40);
  }

  return { leafImage, prewarm };
}
