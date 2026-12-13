// Pure helpers for the Evolution Board canvas renderer: layout, level-of-detail, culling, camera framing, image queue.
// No DOM here so node:test can pin the behaviour that keeps phones smooth and sharp.

export const CARD_W = 248, CARD_H = 155, GAP_X = 34, ROW = 300, META_H = 44;
export const MIN_K = 0.05, MAX_K = 3.2;

/** Pure layout: multi-apex pyramidal clades (Florian's Evolution Board). Every bred founder is the apex of its own
 *  triangle: row 0 = the founder, row 1 = its children fanned underneath, row 2 = grandchildren fanned wider, row 3 = crowned tips.
 *  Clades sit side by side (wrapped into bands so Fit stays legible). Unbred founders collect on a dead-end shelf.
 *  `showDead:false` folds leaf specimens that are neither picked nor crowned. */
export function layoutNodes(nodes, { showDead = true } = {}) {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const primary = (n) => n.parents?.body ?? n.parents?.traits ?? null;
  const kids = new Map();
  for (const n of nodes) { const p = primary(n); if (p && byId.has(p)) { if (!kids.has(p)) kids.set(p, []); kids.get(p).push(n); } }
  const isDead = (n) => n.status === "alive" && !(kids.get(n.id)?.length);
  const vis = (n) => showDead || !isDead(n) || !primary(n);
  const roots = nodes.filter((n) => !(primary(n) && byId.has(primary(n))));
  const step = CARD_W + GAP_X, SUB = CARD_H + 64, GEN_GAP = 56, BAND_GAP = 110, MAXC = 9;
  const clades = [], shelf = [];
  for (const r of roots) {
    if (!kids.get(r.id)?.length) { shelf.push(r); continue; }
    const levels = [[r]];
    for (let d = 0; levels[d]?.length; d++) {
      const nxt = [];
      for (const n of levels[d]) for (const c of kids.get(n.id) ?? []) if (vis(c)) nxt.push(c);
      if (nxt.length) levels.push(nxt); else break;
    }
    clades.push({ root: r, levels });
  }
  const pos = new Map();
  // lay each clade out in local coordinates (x centred on 0), children ordered by mean parent x so triangles do not tangle
  for (const c of clades) {
    let y = 0, half = 0;
    c.levels.forEach((lv, d) => {
      let items = lv;
      if (d > 0) items = lv.map((n, i) => {
        const ps = [n.parents?.body, n.parents?.traits].filter(Boolean).map((id) => pos.get(id)?.cx).filter((x) => x != null);
        return { n, x: ps.length ? ps.reduce((a, b) => a + b, 0) / ps.length : i };
      }).sort((a, b) => a.x - b.x).map((w) => w.n);
      const per = Math.min(items.length, MAXC);
      const nrows = Math.ceil(items.length / per);
      for (let r = 0; r < nrows; r++) {
        const row = items.slice(r * per, (r + 1) * per);
        const w = row.length * step - GAP_X;
        row.forEach((n, i) => { const x = i * step - w / 2; pos.set(n.id, { x, y: y + r * SUB, cx: x + CARD_W / 2 }); half = Math.max(half, w / 2); });
      }
      y += nrows * SUB + GEN_GAP;
    });
    c.half = half; c.h = y - GEN_GAP;
  }
  // wrap clades into bands
  const total = clades.reduce((s, c) => s + 2 * c.half * c.h, 0) + shelf.length * step * SUB;
  const target = Math.max(2 * Math.max(0, ...clades.map((c) => c.half)) + step, Math.sqrt(total * 3.4));
  let bx = 0, by = 0, bh = 0, maxW = 0;
  const place = (c) => {
    const w = 2 * c.half + GAP_X * 2;
    if (bx > 0 && bx + w > target) { by += bh + BAND_GAP; bx = 0; bh = 0; }
    for (const lv of c.levels) for (const n of lv) { const p = pos.get(n.id); p.x += bx + c.half; p.y += by; p.cx = p.x + CARD_W / 2; }
    bx += w + GAP_X * 2; bh = Math.max(bh, c.h + CARD_H); maxW = Math.max(maxW, bx);
  };
  clades.forEach(place);
  // dead-end shelf: unbred founders, tidy grid under the clades
  const shelfNodes = showDead ? shelf : [];
  let shelfY = by + bh + BAND_GAP;
  if (shelfNodes.length) {
    const per = Math.max(4, Math.min(shelfNodes.length, Math.floor(Math.max(maxW, 6 * step) / step)));
    shelfNodes.forEach((n, i) => { const x = (i % per) * step, y = shelfY + Math.floor(i / per) * SUB; pos.set(n.id, { x, y, cx: x + CARD_W / 2 }); });
    bh = (shelfY - by) + Math.ceil(shelfNodes.length / per) * SUB;
    maxW = Math.max(maxW, per * step);
  }
  const xs = [...pos.values()].map((p) => p.x);
  const minX = Math.min(...xs);
  for (const p of pos.values()) { p.x -= minX; p.cx = p.x + CARD_W / 2; }
  const width = Math.max(...[...pos.values()].map((p) => p.x)) + CARD_W;
  const height = Math.max(...[...pos.values()].map((p) => p.y)) + CARD_H + 44;
  const visible = new Set(pos.keys());
  const cladeList = clades.map((c, i) => {
    const ids = c.levels.flat().map((n) => n.id);
    return { index: i, root: c.root.id, ids, levels: c.levels.map((lv) => lv.map((n) => n.id)), crowned: c.levels.flat().filter((n) => n.status === "crowned").map((n) => n.id) };
  });
  return { pos, width, height, byId, visible, shelf: shelfNodes.map((n) => n.id), clades: cladeList };
}

export function lineageOf(id, byId, children) {
  const set = new Set([id]);
  const up = (i) => { const n = byId.get(i); for (const p of [n?.parents?.body, n?.parents?.traits]) if (p && !set.has(p)) { set.add(p); up(p); } };
  const down = (i) => { for (const c of children.get(i) ?? []) if (!set.has(c)) { set.add(c); down(c); } };
  up(id); down(id);
  return set;
}


/** Bounding box (world px) of the given specimens' cards plus their name row. */
export function boundsOf(ids, pos) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const id of ids) { const p = pos.get(id); if (!p) continue; x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x + CARD_W); y1 = Math.max(y1, p.y + CARD_H + META_H); }
  return x0 === Infinity ? null : { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

/** Camera that frames `b` inside a w×h viewport, leaving `top`/`bottom` px for chrome. `minK` keeps cards legible. */
export function frameView(b, w, h, { top = 0, bottom = 0, pad = 24, minK = MIN_K, maxK = 1.4, alignTop = false } = {}) {
  const aw = Math.max(40, w - pad * 2), ah = Math.max(40, h - top - bottom - pad * 2);
  const k = Math.min(maxK, Math.max(minK, Math.min(aw / b.w, ah / b.h)));
  const x = w / 2 - (b.x + b.w / 2) * k;
  const y = alignTop || b.h * k > ah ? top + pad - b.y * k : top + pad + (ah - b.h * k) / 2 - b.y * k;
  return { x, y, k };
}

/** Which image rung a card needs: crisp full-res once its device-pixel width passes 220 (or when focused). */
export function pickLod({ k, dpr = 1, focused = false }) {
  const phys = CARD_W * k * dpr;
  if (focused || phys > 220) return "full";
  return phys > 90 ? "thumb" : "tiny";
}
/** Parent mini badge (38 css px wide) needs `thumb` once it is wider than the 76 px tiny. */
export function pickParentLod({ k, dpr = 1, scale = 1 }) { return 38 * scale * k * dpr > 76 ? "thumb" : "tiny"; }

export const intersects = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
/** World-space rectangle currently on screen (with `margin` screen px of slack). */
export function viewRect(view, w, h, margin = 0) { const m = margin / view.k; return { x: -view.x / view.k - m, y: -view.y / view.k - m, w: w / view.k + 2 * m, h: h / view.k + 2 * m }; }
/** Ids of specimens whose card+meta box touches the viewport. */
export function visibleIds(pos, view, w, h, margin = 40) {
  const vr = viewRect(view, w, h, margin), out = [];
  for (const [id, p] of pos) if (intersects({ x: p.x, y: p.y, w: CARD_W, h: CARD_H + META_H }, vr)) out.push(id);
  return out;
}
export const easeOutCubic = (t) => 1 - Math.pow(1 - Math.min(1, Math.max(0, t)), 3);
/** Inertia: exponential decay of a px/ms velocity; returns the new velocity and the px travelled in dt ms. */
export function inertiaStep(v, dt, tau = 325) { const f = Math.exp(-dt / tau); return { v: v * f, d: v * tau * (1 - f) }; }

/** Bounded-concurrency image queue with priorities and LRU eviction (so phones never hold 148 decoded 1024 px bitmaps). */
export class ImageQueue {
  constructor({ load, max = 6, onReady = () => {}, maxFull = 36 }) { this.load = load; this.max = max; this.onReady = onReady; this.maxFull = maxFull; this.map = new Map(); this.active = 0; this.frame = 0; this.stats = { started: 0, ready: 0, evicted: 0, failed: 0 }; }
  beginFrame() { this.frame++; }
  /** Ready image for `key`, else undefined. Stamps it as used this frame. */
  get(key) { const e = this.map.get(key); if (e?.state === "ready") { e.used = this.frame; return e.img; } return undefined; }
  want(key, url, prio = 0) {
    let e = this.map.get(key);
    if (!e) { e = { key, url, state: "idle", img: null, used: 0, seen: 0, prio: 0 }; this.map.set(key, e); }
    e.seen = this.frame; e.prio = prio;
    if (e.state === "ready") e.used = this.frame;
  }
  pump() {
    if (this.active >= this.max) return;
    const idle = [...this.map.values()].filter((e) => e.state === "idle" && e.seen === this.frame).sort((a, b) => a.prio - b.prio);
    for (const e of idle) {
      if (this.active >= this.max) break;
      e.state = "loading"; this.active++; this.stats.started++;
      Promise.resolve().then(() => this.load(e.url)).then((img) => { e.img = img; e.state = "ready"; e.used = this.frame; this.stats.ready++; this.onReady(e.key); },
        () => { e.state = "error"; this.stats.failed++; })
        .finally(() => { this.active--; this.pump(); });
    }
  }
  count(prefix) { let n = 0; for (const e of this.map.values()) if (e.state === "ready" && e.key.startsWith(prefix)) n++; return n; }
  /** Drop the least-recently-used ready `full/` bitmaps beyond maxFull that were not drawn this frame. */
  evict() {
    const full = [...this.map.values()].filter((e) => e.state === "ready" && e.key.startsWith("full/"));
    if (full.length <= this.maxFull) return;
    full.sort((a, b) => a.used - b.used);
    for (const e of full.slice(0, full.length - this.maxFull)) { if (e.used >= this.frame) continue; this.map.delete(e.key); this.stats.evicted++; }
  }
}
