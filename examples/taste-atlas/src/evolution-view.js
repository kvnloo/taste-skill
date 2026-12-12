// Evolution Board: a third primary view (Atlas | Library | Evolution) in the Taste Atlas shell.
// Florian-style pyramidal clades of real generated macro photographs. No canvas shapes, no placeholders:
// every node is an <img>. Zoomed out the cards collapse to photo tiles; zoomed in they become 16:10 cards.
import { isFilm } from "./shell-state.js";

const CARD_W = 248, CARD_H = 155, GAP_X = 34, ROW = 300, SRC = "creature-machine";

const CSS = `
#ta-evolution{position:fixed;z-index:9;display:none;box-sizing:border-box;overflow:hidden;border:1px solid var(--line2,#2a2d33);border-radius:16px;background:radial-gradient(ellipse at 50% 0,rgba(215,185,134,.07),transparent 60%),var(--bg,#0e1013);color:var(--ink,#eee9df);touch-action:none;cursor:grab}
#ta-evolution.on{display:block}
#ta-evolution.drag{cursor:grabbing}
#ta-evolution .ev-world{position:absolute;left:0;top:0;transform-origin:0 0;will-change:transform}
#ta-evolution svg.ev-edges{position:absolute;left:0;top:0;overflow:visible;pointer-events:none}
#ta-evolution .ev-edge{fill:none;stroke:rgba(236,231,220,.22);stroke-width:1.4;stroke-dasharray:5 6}
#ta-evolution .ev-edge.hot{stroke:#d7b986;stroke-width:2.6;stroke-dasharray:none;filter:drop-shadow(0 0 5px rgba(215,185,134,.9))}
#ta-evolution .ev-edge.dim{opacity:.12}
#ta-evolution .ev-card{position:absolute;width:${CARD_W}px;box-sizing:border-box;cursor:pointer;transition:opacity .2s}
#ta-evolution .ev-ph{position:relative;width:${CARD_W}px;height:${CARD_H}px;border-radius:10px;overflow:hidden;border:1px solid rgba(236,231,220,.14);background:#08090b}
#ta-evolution .ev-ph img.ev-main{width:100%;height:100%;object-fit:cover;display:block}
#ta-evolution .ev-ph video{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;background:#000}
#ta-evolution .ev-par{position:absolute;left:7px;bottom:7px;display:flex;gap:4px}
#ta-evolution .ev-par img{width:38px;height:24px;object-fit:cover;border-radius:4px;border:1px solid rgba(236,231,220,.5);box-shadow:0 2px 8px rgba(0,0,0,.6)}
#ta-evolution .ev-meta{display:flex;justify-content:space-between;align-items:center;gap:8px;margin-top:7px;font:500 11px "IBM Plex Mono",ui-monospace,monospace}
#ta-evolution .ev-name{color:var(--ink,#eee9df);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#ta-evolution .ev-pill{flex:none;padding:2px 8px;border:1px solid rgba(236,231,220,.28);border-radius:999px;color:var(--mute,#9b958b);font-size:10px}
#ta-evolution .ev-card.picked .ev-ph{border-color:rgba(215,185,134,.65)}
#ta-evolution .ev-card.crowned .ev-ph{border-color:#d7b986;box-shadow:0 0 0 1px #d7b986,0 0 26px rgba(215,185,134,.55)}
#ta-evolution .ev-card.crowned .ev-pill{border-color:#d7b986;color:#d7b986}
#ta-evolution .ev-card.hot .ev-ph{border-color:#d7b986;box-shadow:0 0 0 2px #d7b986,0 0 34px rgba(215,185,134,.75)}
#ta-evolution .ev-card.dim{opacity:.18}
#ta-evolution .ev-plus{position:absolute;right:7px;top:7px;border:1px solid rgba(236,231,220,.4);background:rgba(14,16,19,.75);color:#eee9df;border-radius:999px;font:600 11px "Instrument Sans",system-ui,sans-serif;padding:4px 9px;cursor:pointer;backdrop-filter:blur(6px)}
#ta-evolution .ev-plus:hover{border-color:#d7b986;color:#d7b986}
#ta-evolution.far .ev-meta,#ta-evolution.far .ev-par,#ta-evolution.far .ev-plus{display:none}
#ta-evolution.far .ev-ph{border-radius:6px}
#ta-evolution .ev-hud{position:absolute;left:12px;top:10px;z-index:3;pointer-events:none}
#ta-evolution .ev-hud h2{margin:0;font:italic 500 22px "Instrument Serif",Georgia,serif}
#ta-evolution .ev-hud div{margin-top:2px;font:400 11px "IBM Plex Mono",ui-monospace,monospace;color:var(--mute,#9b958b)}
#ta-evolution .ev-ctl{position:absolute;right:12px;bottom:12px;z-index:3;display:flex;gap:4px}
#ta-evolution .ev-ctl button,#ta-evolution .ev-act button{font:600 12px "Instrument Sans",system-ui,sans-serif;color:var(--ink,#eee9df);background:var(--panel,rgba(18,20,24,.92));border:1px solid var(--line2,#2a2d33);border-radius:999px;padding:6px 12px;cursor:pointer}
#ta-evolution .ev-ctl button:hover,#ta-evolution .ev-act button:hover{border-color:#d7b986}
#ta-evolution .ev-sel{position:absolute;left:12px;bottom:12px;z-index:3;max-width:min(440px,calc(100% - 24px));padding:12px 14px;border:1px solid var(--line2,#2a2d33);border-radius:14px;background:var(--panel,rgba(18,20,24,.94));backdrop-filter:blur(10px);display:none}
#ta-evolution .ev-sel.on{display:block}
#ta-evolution .ev-sel b{font:600 13px "IBM Plex Mono",ui-monospace,monospace;color:#d7b986}
#ta-evolution .ev-sel p{margin:6px 0 8px;font:400 12px/1.45 "Instrument Sans",system-ui,sans-serif;color:var(--mute,#9b958b);display:-webkit-box;-webkit-line-clamp:4;-webkit-box-orient:vertical;overflow:hidden}
#ta-evolution .ev-act{display:flex;gap:6px;flex-wrap:wrap}
#ta-evolution .ev-toast{position:absolute;left:50%;top:14px;transform:translateX(-50%);z-index:4;padding:7px 14px;border-radius:999px;background:#d7b986;color:#0e1013;font:600 12px "Instrument Sans",system-ui,sans-serif;display:none}
#ta-evolution .ev-toast.on{display:block}
#ta-evolution .ev-bloom{position:absolute;left:7px;top:7px;z-index:2;padding:2px 8px;border-radius:999px;background:rgba(14,16,19,.72);border:1px solid #d7b986;color:#d7b986;font:600 9.5px "IBM Plex Mono",ui-monospace,monospace;letter-spacing:.06em;backdrop-filter:blur(6px)}
#ta-evolution.far .ev-bloom{display:none}
#ta-evolution .ev-modal{position:absolute;inset:0;z-index:6;display:none;align-items:center;justify-content:center;background:rgba(6,7,9,.86);backdrop-filter:blur(8px)}
#ta-evolution .ev-modal.on{display:flex}
#ta-evolution .ev-modal video{max-width:min(92%,1100px);max-height:80%;border-radius:12px;border:1px solid #d7b986;background:#000}
#ta-evolution .ev-modal button{position:absolute;right:16px;top:14px}
@media (max-width:640px){#ta-evolution .ev-sel{right:12px;bottom:58px;max-width:none}#ta-evolution .ev-hud h2{font-size:18px}}
`;

function el(tag, attrs = {}, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === "text") n.textContent = v;
    else if (k.startsWith("on")) n.addEventListener(k.slice(2), v);
    else n.setAttribute(k, v === true ? "" : String(v));
  }
  for (const k of kids) if (k) n.append(k);
  return n;
}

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
  const target = Math.max(2 * Math.max(0, ...clades.map((c) => c.half)) + step, Math.sqrt(total * 1.9));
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
  return { pos, width, height, byId, visible, shelf: shelfNodes.map((n) => n.id) };
}

export function lineageOf(id, byId, children) {
  const set = new Set([id]);
  const up = (i) => { const n = byId.get(i); for (const p of [n?.parents?.body, n?.parents?.traits]) if (p && !set.has(p)) { set.add(p); up(p); } };
  const down = (i) => { for (const c of children.get(i) ?? []) if (!set.has(c)) { set.add(c); down(c); } };
  up(id); down(id);
  return set;
}

export async function mountEvolutionView({ shell, store, registerPanel = null, base = "./" } = {}) {
  if (typeof document === "undefined" || isFilm() || !shell || document.getElementById("ta-evolution")) return null;
  document.head.append(el("style", { id: "ta-evolution-css", text: CSS }));
  const data = await (await fetch(`${base}evolution/evolution.json`)).json();
  const nodes = data.nodes;
  let showDead = true;
  let { pos, width, height, byId } = layoutNodes(nodes, { showDead });
  const children = new Map();
  for (const n of nodes) for (const p of new Set([n.parents?.body, n.parents?.traits].filter(Boolean))) { if (!children.has(p)) children.set(p, []); children.get(p).push(n.id); }

  const world = el("div", { class: "ev-world" });
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("class", "ev-edges"); svg.setAttribute("width", width); svg.setAttribute("height", height);
  world.append(svg);
  const img = (n, kind) => `${base}evolution/${kind}/${n.file}.webp`;
  let edgeEls = [], cardEls = new Map();

  function render() {
  svg.replaceChildren(); for (const c of world.querySelectorAll(".ev-card")) c.remove();
  edgeEls = []; cardEls = new Map();
  svg.setAttribute("width", width); svg.setAttribute("height", height);
  for (const n of nodes) {
    const p = pos.get(n.id); if (!p) continue;
    for (const pid of new Set([n.parents?.body, n.parents?.traits].filter(Boolean))) {
      const a = pos.get(pid); if (!a) continue;
      const x1 = a.x + CARD_W / 2, y1 = a.y + CARD_H + 26, x2 = p.x + CARD_W / 2, y2 = p.y;
      const my = (y1 + y2) / 2;
      const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
      path.setAttribute("d", `M${x1},${y1} C${x1},${my} ${x2},${my} ${x2},${y2}`);
      path.setAttribute("class", "ev-edge"); path.dataset.a = pid; path.dataset.b = n.id;
      svg.append(path); edgeEls.push(path);
    }
  }
  for (const n of nodes) {
    const p = pos.get(n.id); if (!p) continue;
    const par = [...new Set([n.parents?.body, n.parents?.traits].filter(Boolean))].map((id) => byId.get(id)).filter(Boolean);
    const ph = el("div", { class: "ev-ph" },
      el("img", { class: "ev-main", src: img(n, "thumb"), alt: `${n.name} specimen`, loading: "lazy", decoding: "async", draggable: "false" }),
      n.video ? el("span", { class: "ev-bloom", text: "▶ BLOOM" }) : null,
      par.length ? el("div", { class: "ev-par" }, ...par.map((q) => el("img", { src: img(q, "tiny"), alt: `parent ${q.name}`, loading: "lazy", draggable: "false" }))) : null,
      el("button", { type: "button", class: "ev-plus", text: "+ new branch", onclick: (e) => { e.stopPropagation(); branch(n); } }));
    const card = el("div", { class: `ev-card ${n.status}`, "data-id": n.id, style: `left:${p.x}px;top:${p.y}px`, onclick: () => select(n.id) }, ph,
      el("div", { class: "ev-meta" }, el("span", { class: "ev-name", text: n.name }), el("span", { class: "ev-pill", text: `G${n.generation} · R${String(n.round).padStart(2, "0")}` })));
    world.append(card); cardEls.set(n.id, card);
  }
  }
  render();

  const hud = el("div", { class: "ev-hud" }, el("h2", { text: "Evolution Board" }), el("div", { class: "ev-count", text: `${nodes.length} specimens · ${data.generations} generations · ${data.crowned} crowned` }));
  const toast = el("div", { class: "ev-toast", role: "status" });
  const selTitle = el("b"), selBody = el("p"), selAct = el("div", { class: "ev-act" });
  const sel = el("div", { class: "ev-sel", "aria-live": "polite" }, selTitle, selBody, selAct);
  let view = { x: 0, y: 0, k: 1 };
  const panel = el("section", { id: "ta-evolution", "aria-label": "Evolution Board", "aria-hidden": "true" }, world, hud, sel, toast);
  const ctl = el("div", { class: "ev-ctl" },
    el("button", { type: "button", text: "−", "aria-label": "Zoom out", onclick: () => zoomAt(0.8) }),
    el("button", { type: "button", text: "+", "aria-label": "Zoom in", onclick: () => zoomAt(1.25) }),
    el("button", { type: "button", text: "Fit", onclick: () => fit() }));
  panel.append(ctl);
  document.body.append(panel);
  registerPanel?.(panel);
  const place = () => { const r = panel.getBoundingClientRect(); if (r.width < 40) { const top = innerWidth <= 640 ? 96 : 64; panel.style.cssText += `;left:12px;right:12px;top:${top}px;bottom:12px`; } };

  const apply = () => { world.style.transform = `translate(${view.x}px,${view.y}px) scale(${view.k})`; panel.classList.toggle("far", view.k < 0.42); };
  function fit() {
    const r = panel.getBoundingClientRect();
    const k = Math.min(r.width / (width + 80), r.height / (height + 170));
    view = { k, x: (r.width - width * k) / 2, y: 70 }; apply();
  }
  function zoomAt(f, cx, cy) {
    const r = panel.getBoundingClientRect(); cx ??= r.width / 2; cy ??= r.height / 2;
    const k = Math.min(2.2, Math.max(0.06, view.k * f));
    view.x = cx - (cx - view.x) * (k / view.k); view.y = cy - (cy - view.y) * (k / view.k); view.k = k; apply();
  }
  panel.addEventListener("wheel", (e) => { e.preventDefault(); const r = panel.getBoundingClientRect(); zoomAt(e.deltaY < 0 ? 1.12 : 0.89, e.clientX - r.left, e.clientY - r.top); }, { passive: false });
  const pts = new Map(); let pinch = 0, moved = 0;
  panel.addEventListener("pointerdown", (e) => { pts.set(e.pointerId, [e.clientX, e.clientY]); moved = 0; panel.classList.add("drag"); });
  panel.addEventListener("pointermove", (e) => {
    const prev = pts.get(e.pointerId); if (!prev) return;
    if (pts.size === 2) {
      pts.set(e.pointerId, [e.clientX, e.clientY]);
      const [a, b] = [...pts.values()]; const d = Math.hypot(a[0] - b[0], a[1] - b[1]);
      if (pinch) { const r = panel.getBoundingClientRect(); zoomAt(d / pinch, (a[0] + b[0]) / 2 - r.left, (a[1] + b[1]) / 2 - r.top); }
      pinch = d; return;
    }
    view.x += e.clientX - prev[0]; view.y += e.clientY - prev[1]; moved += Math.abs(e.clientX - prev[0]) + Math.abs(e.clientY - prev[1]);
    pts.set(e.pointerId, [e.clientX, e.clientY]); apply();
  });
  const up = (e) => { pts.delete(e.pointerId); pinch = 0; if (!pts.size) panel.classList.remove("drag"); };
  panel.addEventListener("pointerup", up); panel.addEventListener("pointercancel", up);
  panel.addEventListener("click", (e) => { if (moved > 6) { e.stopPropagation(); e.preventDefault(); } }, true);

  let selected = null;
  function say(m) { toast.textContent = m; toast.classList.add("on"); clearTimeout(say.t); say.t = setTimeout(() => toast.classList.remove("on"), 2600); }
  function select(id) {
    selected = id;
    const set = lineageOf(id, byId, children);
    for (const [cid, c] of cardEls) { c.classList.toggle("hot", set.has(cid)); c.classList.toggle("dim", !set.has(cid)); }
    for (const e of edgeEls) { const on = set.has(e.dataset.a) && set.has(e.dataset.b); e.classList.toggle("hot", on); e.classList.toggle("dim", !on); }
    const n = byId.get(id);
    selTitle.textContent = `${n.name} · G${n.generation} · R${String(n.round).padStart(2, "0")}${n.status === "crowned" ? " · crowned" : ""}`;
    selBody.textContent = n.blurb;
    selAct.replaceChildren(
      el("button", { type: "button", text: "Save to Library", onclick: () => saveToLibrary([n]) }),
      n.video ? el("button", { type: "button", class: "ev-playpause", text: "Pause bloom", onclick: (e) => toggleBloom(n, e.currentTarget) }) : null,
      el("button", { type: "button", text: "Open photo", onclick: () => window.open(img(n, "full"), "_blank", "noopener") }),
      el("button", { type: "button", text: "Clear", onclick: () => clearSel() }));
    sel.classList.add("on");
    if (n.video) playBloom(n);
  }
  function toggleBloom(n, btn) {
    const v = cardEls.get(n.id)?.querySelector("video"); if (!v) { playBloom(n); btn.textContent = "Pause bloom"; return; }
    if (v.paused) { v.play?.().catch(() => {}); btn.textContent = "Pause bloom"; } else { v.pause(); btn.textContent = "Play bloom"; }
  }
  function clearSel() {
    selected = null; sel.classList.remove("on");
    for (const c of cardEls.values()) c.classList.remove("hot", "dim");
    for (const e of edgeEls) e.classList.remove("hot", "dim");
  }
  function playBloom(n) {
    const ph = cardEls.get(n.id).querySelector(".ev-ph");
    if (ph.querySelector("video")) return;
    const v = el("video", { src: `${base}evolution/video/${n.file}.mp4`, muted: true, loop: true, playsinline: true, autoplay: true, preload: "metadata", poster: img(n, "thumb") });
    v.muted = true; ph.prepend(v); v.play?.().catch(() => {});
  }
  function branch(n) {
    const kids = nodes.filter((k) => k.parents?.body === n.id || k.parents?.traits === n.id);
    if (kids.length) { select(n.id); say(`${kids.length} bred children light up`); }
    else say("Child slots queue for the next GPU render batch");
  }
  async function saveToLibrary(list) {
    try {
      await store.upsertBookmarks(list.map((n) => ({
        id: `creature:${n.id}`, sourceApp: SRC, title: `${n.name} (G${n.generation} · R${n.round})`, text: n.blurb,
        url: `evolution/full/${n.file}.webp`, importedAt: new Date().toISOString(), collections: ["Creatures"],
        media: [{ type: "photo", url: `evolution/thumb/${n.file}.webp` }],
      })));
      say(`${list.length} saved to Library`);
    } catch (e) { say("Save failed"); console.warn(e); }
  }
  const saveAll = el("button", { type: "button", text: "Save all to Library", onclick: () => saveAll_() });
  const saveAll_ = () => saveToLibrary(nodes.filter((n) => n.status !== "alive"));
  ctl.prepend(saveAll);
  const deadBtn = el("button", { type: "button", class: "ev-dead", text: "Dead ends shown", onclick: () => {
    showDead = !showDead; ({ pos, width, height, byId } = layoutNodes(nodes, { showDead }));
    deadBtn.textContent = showDead ? "Dead ends shown" : "Dead ends folded"; render(); fit(); selected = null; sel.classList.remove("on");
  } });
  ctl.prepend(deadBtn);
  const modalVideo = el("video", { controls: true, playsinline: true, muted: true, preload: "none", src: `${base}evolution/video/creature_machine_showcase.mp4` });
  modalVideo.muted = true;
  const modal = el("div", { class: "ev-modal", role: "dialog", "aria-label": "Showcase film" }, modalVideo,
    el("button", { type: "button", text: "Close", onclick: () => { modal.classList.remove("on"); modalVideo.pause(); } }));
  panel.append(modal);
  ctl.prepend(el("button", { type: "button", class: "ev-showcase", text: "▶ Watch Showcase", onclick: () => { modal.classList.add("on"); modalVideo.play?.().catch(() => {}); } }));

  // ?ev=<specimen id | "crowned"> selects a specimen, lights its lineage and zooms the board onto its card.
  function deepLink() {
    const want = new URLSearchParams(location.search).get("ev");
    if (!want) return;
    const n = want === "crowned" ? nodes.find((x) => x.status === "crowned") : nodes.find((x) => x.id === want || x.file === want);
    if (!n) return;
    const r = panel.getBoundingClientRect(), p = pos.get(n.id), k = Math.min(1, r.width / (CARD_W + 60));
    view = { k, x: r.width / 2 - (p.x + CARD_W / 2) * k, y: r.height / 2 - (p.y + CARD_H / 2) * k - 40 }; apply();
    select(n.id);
  }
  let fitted = false;
  const paint = () => {
    const on = shell.state.view === "evolution";
    panel.classList.toggle("on", on); panel.setAttribute("aria-hidden", String(!on));
    if (on) { place(); if (!fitted) { fitted = true; requestAnimationFrame(() => { fit(); deepLink(); }); } }
  };
  shell.subscribe(paint); paint();
  addEventListener("resize", () => { if (panel.classList.contains("on")) { place(); } });
  window.__creatureBoard = { nodes, select, fit, zoomAt, get view() { return view; } };
  return { paint, select, fit };
}
