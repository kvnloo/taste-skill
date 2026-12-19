// Evolution Board: a third primary view (Atlas | Library | Evolution) in the Taste Atlas shell.
// Florian-style pyramidal clades of real generated macro photographs, drawn on ONE native-DPR <canvas> (the same
// architecture as radial-atlas): viewport-culled cards and edges, a single dirty-flag rAF loop (0% idle), momentum pan,
// pinch / wheel zoom, and a bounded progressive image queue (tiny -> thumb -> full) so every card is sharp at 3x DPR.
// The DOM stays tiny: toolbar, one bloom <video>, and a bottom sheet. Phones also get a Gallery (crisp feed) mode.
import { isFilm } from "./shell-state.js";
import {
  CARD_W, CARD_H, META_H, MIN_K, MAX_K, layoutNodes, lineageOf, boundsOf, frameView, pickLod, pickParentLod,
  visibleIds, easeOutCubic, inertiaStep, ImageQueue,
} from "./evolution-canvas.js";

export { layoutNodes, lineageOf };

export const EVOLUTION_REFS = Object.freeze([
  { label: "Florian Baumann", href: "https://x.com/_florianbaumann/status/2131483088173617181", title: "Original Creature Machine artwork & guide" },
  { label: "Theo · Shoal (WebGPU)", href: "https://sketch.async.systems/26121410-shoal/", title: "Theo Tillberg realtime Three.js WebGPU + TSL + xyflow demo (source private)" },
  { label: "ttillberg/codevember-2026", href: "https://github.com/ttillberg/codevember-2026", title: "Theo Tillberg public MIT Three.js creative-coding repo" },
]);

const SRC = "creature-machine";
const GOLD = "#d7b986";

const CSS = `
html.ta-evo-on #atlas,html.ta-evo-on #rail,html.ta-evo-on #sheet,html.ta-evo-on #ta-pill,html.ta-evo-on .top .count,html.ta-evo-on #count{visibility:hidden!important;pointer-events:none!important}
#ta-evolution{position:fixed!important;left:12px!important;right:12px!important;top:var(--ev-top,64px)!important;bottom:12px!important;width:auto!important;z-index:9;display:none;box-sizing:border-box;overflow:hidden;border:1px solid var(--line2,#2a2d33);border-radius:16px;background:var(--bg,#0e1013);color:var(--ink,#eee9df);touch-action:none;cursor:grab;-webkit-tap-highlight-color:transparent;user-select:none;-webkit-user-select:none}
#ta-evolution.on{display:block}
#ta-evolution.drag{cursor:grabbing}
#ta-evolution canvas.ev-canvas{position:absolute;left:0;top:0;width:100%;height:100%;display:block;touch-action:none}
#ta-evolution .ev-vhost{position:absolute;left:0;top:0;pointer-events:none;overflow:hidden;border-radius:10px;display:none;z-index:2}
#ta-evolution .ev-vhost video{width:100%;height:100%;object-fit:cover;display:block;background:#000}
#ta-evolution .ev-hud{position:absolute;left:12px;top:10px;z-index:3;pointer-events:none}
#ta-evolution .ev-hud h2{margin:0;font:italic 500 22px "Instrument Serif",Georgia,serif}
#ta-evolution .ev-hud div{margin-top:2px;font:400 11px "IBM Plex Mono",ui-monospace,monospace;color:var(--mute,#9b958b)}
#ta-evolution .ev-refs{margin-top:4px;display:flex;flex-wrap:wrap;gap:6px 10px;align-items:center}
#ta-evolution .ev-refs a{pointer-events:auto;color:var(--mute,#9b958b);text-decoration:none;border-bottom:1px solid rgba(236,231,220,.18);transition:color .15s,border-color .15s}
#ta-evolution .ev-refs a:hover{color:${GOLD};border-color:${GOLD}}
#ta-evolution .gl-refs{display:flex;flex-wrap:wrap;gap:6px 12px;margin:0 2px 12px;font:400 11px "IBM Plex Mono",ui-monospace,monospace;color:var(--mute,#9b958b)}
#ta-evolution .gl-refs a{color:var(--mute,#9b958b);text-decoration:none;border-bottom:1px solid rgba(236,231,220,.2)}
#ta-evolution .gl-refs a:hover{color:${GOLD};border-color:${GOLD}}
#ta-evolution button{font-family:"Instrument Sans",system-ui,sans-serif;touch-action:manipulation}
#ta-evolution .ev-ctl{position:absolute;right:12px;bottom:12px;z-index:4;display:flex;flex-wrap:nowrap;gap:6px;max-width:calc(100% - 24px);overflow-x:auto;scrollbar-width:none}
#ta-evolution .ev-ctl::-webkit-scrollbar{display:none}
#ta-evolution .ev-ctl button,#ta-evolution .ev-act button,#ta-evolution .ev-seg button,#ta-evolution .ev-clades button{flex:none;white-space:nowrap;font:600 12px "Instrument Sans",system-ui,sans-serif;color:var(--ink,#eee9df);background:var(--panel,#14161a);border:1px solid var(--line2,#2a2d33);border-radius:999px;padding:7px 13px;cursor:pointer;min-height:34px}
#ta-evolution .ev-ctl .ev-s{display:none}
#ta-evolution .ev-ctl button:hover,#ta-evolution .ev-act button:hover,#ta-evolution .ev-clades button:hover{border-color:${GOLD}}
#ta-evolution .ev-seg{position:absolute;right:10px;top:9px;z-index:4;display:none;padding:3px;gap:2px;border:1px solid var(--line2,#2a2d33);border-radius:999px;background:var(--panel,#14161a)}
#ta-evolution .ev-seg button{border:0;background:transparent;color:var(--mute,#9b958b);min-height:30px;padding:5px 12px}
#ta-evolution .ev-seg button[aria-pressed="true"]{background:var(--ink,#eee9df);color:var(--bg,#0e1013)}
#ta-evolution .ev-clades{position:absolute;left:0;right:0;top:50px;z-index:4;display:none;gap:6px;padding:0 10px;overflow-x:auto;scrollbar-width:none;overscroll-behavior-x:contain}
#ta-evolution .ev-clades::-webkit-scrollbar{display:none}
#ta-evolution .ev-clades button{min-height:32px;padding:5px 12px;font-size:12px}
#ta-evolution .ev-clades button[aria-pressed="true"]{border-color:${GOLD};color:${GOLD}}
#ta-evolution .ev-sel{position:absolute;left:12px;bottom:12px;z-index:5;width:min(440px,calc(100% - 24px));box-sizing:border-box;padding:12px 14px;border:1px solid var(--line2,#2a2d33);border-radius:14px;background:var(--panel,#14161a);display:none}
#ta-evolution .ev-sel.on{display:block}
#ta-evolution .ev-sel-media{display:none}
#ta-evolution .ev-band{display:none}
#ta-evolution .ev-sel-head{display:flex;align-items:center;justify-content:space-between;gap:8px}
#ta-evolution .ev-sel b{font:600 13px "IBM Plex Mono",ui-monospace,monospace;color:${GOLD}}
#ta-evolution .ev-x{flex:none;width:32px;height:32px;padding:0!important;display:grid;place-items:center;font-size:16px!important}
#ta-evolution .ev-sel p{margin:6px 0 8px;font:400 12px/1.45 "Instrument Sans",system-ui,sans-serif;color:var(--mute,#9b958b);display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden}
#ta-evolution .ev-lin{display:flex;gap:6px;overflow-x:auto;scrollbar-width:none;margin:0 0 8px}
#ta-evolution .ev-lin::-webkit-scrollbar{display:none}
#ta-evolution .ev-lin button{flex:none;font:500 11px "IBM Plex Mono",ui-monospace,monospace;color:var(--ink,#eee9df);background:transparent;border:1px solid rgba(236,231,220,.28);border-radius:999px;padding:5px 10px;cursor:pointer;min-height:30px;white-space:nowrap;max-width:200px;overflow:hidden;text-overflow:ellipsis}
#ta-evolution .ev-act{display:flex;gap:6px;flex-wrap:wrap}
#ta-evolution .ev-toast{position:absolute;left:50%;top:14px;transform:translateX(-50%);z-index:8;padding:7px 14px;border-radius:999px;background:${GOLD};color:#0e1013;font:600 12px "Instrument Sans",system-ui,sans-serif;display:none;white-space:nowrap}
#ta-evolution .ev-toast.on{display:block}
#ta-evolution .ev-modal{position:absolute;inset:0;z-index:7;display:none;align-items:center;justify-content:center;background:rgba(6,7,9,.94)}
#ta-evolution .ev-modal.on{display:flex}
#ta-evolution .ev-modal video{max-width:min(94%,1100px);max-height:78%;border-radius:12px;border:1px solid ${GOLD};background:#000}
#ta-evolution .ev-modal button{position:absolute;right:16px;top:14px;font:600 12px "Instrument Sans",system-ui,sans-serif;color:var(--ink,#eee9df);background:var(--panel,#14161a);border:1px solid var(--line2,#2a2d33);border-radius:999px;padding:8px 14px}
#ta-evolution .ev-gallery{position:absolute;inset:0;z-index:2;display:none;overflow-y:auto;overflow-x:hidden;padding:96px 12px 96px;touch-action:pan-y;overscroll-behavior:contain;background:var(--bg,#0e1013);-webkit-overflow-scrolling:touch}
#ta-evolution.gal .ev-gallery{display:block}
#ta-evolution.gal .ev-ctl{display:none}
#ta-evolution .gl-top{display:flex;gap:8px;margin:0 0 14px}
#ta-evolution .gl-top button{font:600 12px "Instrument Sans",system-ui,sans-serif;color:var(--ink,#eee9df);background:var(--panel,#14161a);border:1px solid var(--line2,#2a2d33);border-radius:999px;padding:7px 13px;min-height:36px}
#ta-evolution.gal canvas.ev-canvas,#ta-evolution.gal .ev-vhost{visibility:hidden}
#ta-evolution .gl-h{margin:22px 2px 10px;font:600 11px "IBM Plex Mono",ui-monospace,monospace;letter-spacing:.1em;text-transform:uppercase;color:var(--mute,#9b958b)}
#ta-evolution .gl-h:first-child{margin-top:0}
#ta-evolution .gl-h b{color:${GOLD};font-weight:600}
#ta-evolution .gl-hero{margin:0 0 14px;content-visibility:auto;contain-intrinsic-size:auto 330px}
#ta-evolution .gl-grid{display:grid;grid-template-columns:1fr 1fr;gap:10px}
#ta-evolution .gl-card{position:relative;content-visibility:auto;contain-intrinsic-size:auto 150px;cursor:pointer}
#ta-evolution .gl-ph{position:relative;aspect-ratio:16/10;border-radius:12px;overflow:hidden;border:1px solid rgba(236,231,220,.16);background:#08090b}
#ta-evolution .gl-ph img,#ta-evolution .gl-ph video{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;display:block}
#ta-evolution .gl-card.crowned .gl-ph,#ta-evolution .gl-hero .gl-ph{border-color:${GOLD};box-shadow:0 0 0 1px ${GOLD},0 0 18px rgba(215,185,134,.4)}
#ta-evolution .gl-play{position:absolute;left:8px;top:8px;z-index:2;padding:4px 10px;border-radius:999px;background:rgba(14,16,19,.82);border:1px solid ${GOLD};color:${GOLD};font:600 10px "IBM Plex Mono",ui-monospace,monospace;letter-spacing:.06em;cursor:pointer;min-height:28px}
#ta-evolution .gl-meta{display:flex;justify-content:space-between;align-items:center;gap:8px;margin-top:6px;font:500 11px "IBM Plex Mono",ui-monospace,monospace}
#ta-evolution .gl-meta span:first-child{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#ta-evolution .gl-pill{flex:none;padding:2px 8px;border:1px solid rgba(236,231,220,.28);border-radius:999px;color:var(--mute,#9b958b);font-size:10px}
#ta-evolution .gl-lin{display:flex;gap:5px;margin-top:8px;overflow-x:auto;scrollbar-width:none}
#ta-evolution .gl-lin img{flex:none;width:52px;height:32px;object-fit:cover;border-radius:5px;border:1px solid rgba(236,231,220,.35)}
#ta-evolution .gl-act{display:flex;gap:6px;margin-top:8px;flex-wrap:wrap}
#ta-evolution .gl-act button{font:600 12px "Instrument Sans",system-ui,sans-serif;color:var(--ink,#eee9df);background:var(--panel,#14161a);border:1px solid var(--line2,#2a2d33);border-radius:999px;padding:7px 12px;min-height:34px;cursor:pointer}
@media (max-width:640px){
  #ta-evolution{left:0!important;right:0!important;bottom:0!important;border-radius:0;border-width:1px 0 0}
  #ta-evolution .ev-hud h2{font-size:19px}
  #ta-evolution .ev-hud div{display:none}
  #ta-evolution .ev-band{display:block;position:absolute;left:0;right:0;top:0;height:94px;z-index:3;background:var(--bg,#0e1013);border-bottom:1px solid var(--line2,#2a2d33)}
  #ta-evolution .ev-hud{top:12px}
  #ta-evolution .ev-seg{display:flex}
  #ta-evolution:not(.gal) .ev-clades{display:flex}
  #ta-evolution .ev-ctl{left:8px;right:8px;bottom:calc(8px + env(safe-area-inset-bottom,0px));max-width:none;justify-content:flex-start}
  #ta-evolution .ev-ctl button{min-height:44px;min-width:44px;padding:8px 14px}
  /* Clade chips: 44px tap rows with the pill drawn inside, and a right-edge fade so the strip reads as scrollable. */
  #ta-evolution .ev-clades{top:44px;scroll-padding:0 10px;-webkit-mask-image:linear-gradient(90deg,#000 calc(100% - 36px),transparent);mask-image:linear-gradient(90deg,#000 calc(100% - 36px),transparent)}
  #ta-evolution .ev-clades.end{-webkit-mask-image:none;mask-image:none}
  #ta-evolution .ev-clades::after{content:"";flex:none;width:26px}
  #ta-evolution .ev-clades button{min-height:44px;position:relative;isolation:isolate;background:transparent;border-color:transparent}
  #ta-evolution .ev-clades button::before{content:"";position:absolute;left:0;right:0;top:6px;bottom:6px;z-index:-1;border:1px solid var(--line2,#2a2d33);border-radius:999px;background:var(--panel,#14161a)}
  #ta-evolution .ev-clades button:hover,#ta-evolution .ev-clades button[aria-pressed="true"]{border-color:transparent}
  #ta-evolution .ev-clades button:hover::before,#ta-evolution .ev-clades button[aria-pressed="true"]::before{border-color:${GOLD}}
  #ta-evolution.has-sel .ev-ctl{display:none}
  #ta-evolution .ev-sel{left:0;right:0;bottom:0;width:auto;max-height:68%;overflow-y:auto;border-radius:18px 18px 0 0;border-width:1px 0 0;padding:10px 14px calc(14px + env(safe-area-inset-bottom,0px))}
  #ta-evolution .ev-sel-media{display:block;position:relative;aspect-ratio:16/10;max-height:26vh;margin:0 auto 10px;border-radius:12px;overflow:hidden;background:#08090b;border:1px solid rgba(215,185,134,.5)}
  #ta-evolution .ev-sel-media img,#ta-evolution .ev-sel-media video{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;display:block}
  #ta-evolution .ev-sel-head b{font-size:12.5px}
  #ta-evolution .ev-act button,#ta-evolution .ev-lin button{min-height:38px}
  #ta-evolution .ev-vhost{display:none!important}
}
@media (max-width:480px){
  /* Six equal-priority controls on one row: short labels (full names stay in aria-label) so nothing clips at 360px. */
  #ta-evolution .ev-ctl{right:auto;max-width:calc(100% - 16px);gap:5px}
  #ta-evolution .ev-ctl button{padding:8px 10px}
  #ta-evolution .ev-ctl .ev-l{display:none}
  #ta-evolution .ev-ctl .ev-s{display:inline}
}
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
const parentsOf = (n) => [...new Set([n.parents?.body, n.parents?.traits].filter(Boolean))];
const rr = (n) => `G${n.generation} · R${String(n.round).padStart(2, "0")}`;

function rrect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.lineTo(x + w - r, y); ctx.arcTo(x + w, y, x + w, y + r, r);
  ctx.lineTo(x + w, y + h - r); ctx.arcTo(x + w, y + h, x + w - r, y + h, r);
  ctx.lineTo(x + r, y + h); ctx.arcTo(x, y + h, x, y + h - r, r);
  ctx.lineTo(x, y + r); ctx.arcTo(x, y, x + r, y, r); ctx.closePath();
}

export async function mountEvolutionView({ shell, store, registerPanel = null, api = null, base = "./" } = {}) {
  if (typeof document === "undefined" || isFilm() || !shell || document.getElementById("ta-evolution")) return null;
  document.head.append(el("style", { id: "ta-evolution-css", text: CSS }));
  const data = await (await fetch(`${base}evolution/evolution.json`)).json();
  const nodes = data.nodes;
  const imgUrl = (n, kind) => `${base}evolution/${kind}/${n.file}.webp`;
  const mq = matchMedia("(max-width:640px)");
  const isMobile = () => mq.matches;
  const dprNow = () => Math.min(window.devicePixelRatio || 1, 3);

  // ---- model -------------------------------------------------------------------------------------------------------
  let showDead = true;
  let L = layoutNodes(nodes, { showDead });
  let { pos, width, height, byId } = L;
  const children = new Map();
  for (const n of nodes) for (const p of parentsOf(n)) { if (!children.has(p)) children.set(p, []); children.get(p).push(n.id); }
  let edges = [];
  function buildEdges() {
    edges = [];
    for (const n of nodes) {
      const p = pos.get(n.id); if (!p) continue;
      for (const pid of parentsOf(n)) {
        const a = pos.get(pid); if (!a) continue;
        const x1 = a.x + CARD_W / 2, y1 = a.y + CARD_H + 26, x2 = p.x + CARD_W / 2, y2 = p.y;
        edges.push({ a: pid, b: n.id, x1, y1, x2, y2, bx: Math.min(x1, x2), by: Math.min(y1, y2), bw: Math.abs(x2 - x1), bh: Math.abs(y2 - y1) });
      }
    }
  }
  buildEdges();
  const hasCrown = (c) => c.crowned.length > 0;

  // ---- DOM ---------------------------------------------------------------------------------------------------------
  const canvas = el("canvas", { class: "ev-canvas", role: "img", "aria-label": `Evolution board: ${nodes.length} specimens in ${data.generations} generations` });
  const ctx = canvas.getContext("2d", { alpha: false });
  const vhost = el("div", { class: "ev-vhost" });
  const refLinks = (cls) => el("div", { class: cls, "aria-label": "References" },
    el("span", { text: "Refs:" }),
    ...EVOLUTION_REFS.map((r) => el("a", { href: r.href, target: "_blank", rel: "noopener noreferrer", title: r.title, text: `${r.label} ↗` })),
  );
  const hud = el("div", { class: "ev-hud" }, el("h2", { text: "Evolution Board" }), el("div", { class: "ev-count", text: `${nodes.length} specimens · ${data.generations} generations · ${data.crowned} crowned` }), refLinks("ev-refs"));
  const toast = el("div", { class: "ev-toast", role: "status" });
  const gallery = el("div", { class: "ev-gallery", "aria-label": "Specimen gallery" });
  const seg = el("div", { class: "ev-seg", role: "group", "aria-label": "Mobile view" });
  const bTree = el("button", { type: "button", "data-mode": "board", text: "Tree", "aria-pressed": "true", onclick: () => setMode("board") });
  const bGal = el("button", { type: "button", "data-mode": "gallery", text: "Gallery", "aria-pressed": "false", onclick: () => setMode("gallery") });
  seg.append(bTree, bGal);
  const strip = el("div", { class: "ev-clades", role: "group", "aria-label": "Clades" });
  const selMedia = el("div", { class: "ev-sel-media" });
  const selTitle = el("b"), selBody = el("p"), selLin = el("div", { class: "ev-lin" }), selAct = el("div", { class: "ev-act" });
  const selClose = el("button", { type: "button", class: "ev-x", "aria-label": "Close", text: "×", onclick: () => clearSel() });
  const sel = el("div", { class: "ev-sel", "aria-live": "polite" }, selMedia, el("div", { class: "ev-sel-head" }, selTitle, selClose), selBody, selLin, selAct);
  const ctl = el("div", { class: "ev-ctl" });
  const band = el("div", { class: "ev-band" });
  const panel = el("section", { id: "ta-evolution", "aria-label": "Evolution Board", "aria-hidden": "true" }, canvas, vhost, gallery, band, hud, seg, strip, sel, ctl, toast);
  document.body.append(panel);
  registerPanel?.(panel);

  // ---- renderer ----------------------------------------------------------------------------------------------------
  let W = 0, H = 0, dpr = 1;
  let view = { x: 0, y: 0, k: 0.2 };
  let mode = "board"; // mobile only: "board" | "gallery"
  let on = false, raf = 0, dirty = true, last = 0, anim = null;
  let selected = null, hot = null; // hot: lineage Set
  let bloomId = null;
  const fpsTimes = []; let lastDrawMs = 0, visibleCards = 0, drawCount = 0;
  const cs = getComputedStyle(document.documentElement);
  let bg = "#0e1013";
  const readBg = () => { bg = cs.getPropertyValue("--bg").trim() || "#0e1013"; };
  readBg();
  const q = new ImageQueue({
    max: 6, maxFull: isMobile() ? 28 : 48,
    load: async (url) => { const im = new Image(); im.decoding = "async"; im.src = url; await im.decode(); return im; },
    onReady: () => { markDirty(); },
  });
  const metaCache = new Map();

  function markDirty() { dirty = true; if (on && mode === "board" || (on && !isMobile())) schedule(); }
  function schedule() { if (!raf) raf = requestAnimationFrame(frame); }
  function resize() {
    if (!panel.clientWidth) return;
    W = panel.clientWidth; H = panel.clientHeight; dpr = dprNow();
    const bw = Math.round(W * dpr), bh = Math.round(H * dpr);
    if (canvas.width !== bw || canvas.height !== bh) { canvas.width = bw; canvas.height = bh; }
    markDirty();
  }

  function pickImg(n, kind, prio) {
    const ladder = kind === "full" ? ["full", "thumb", "tiny"] : kind === "thumb" ? ["thumb", "tiny"] : ["tiny"];
    if (kind === "full") q.want(`thumb/${n.file}`, imgUrl(n, "thumb"), prio);
    q.want(`${kind}/${n.file}`, imgUrl(n, kind), kind === "full" ? prio + 1e7 : prio);
    for (const r of ladder) { const im = q.get(`${r}/${n.file}`); if (im) return im; }
    if (kind !== "tiny") q.want(`tiny/${n.file}`, imgUrl(n, "tiny"), prio - 1e6);
    return null;
  }

  function metaFor(n, ts) {
    const key = `${n.id}|${ts.toFixed(1)}`;
    let m = metaCache.get(key); if (m) return m;
    ctx.font = `500 ${10 * ts}px "IBM Plex Mono",ui-monospace,monospace`;
    const pill = rr(n), pw = ctx.measureText(pill).width + 14 * ts;
    ctx.font = `500 ${11 * ts}px "IBM Plex Mono",ui-monospace,monospace`;
    let name = n.name; const avail = CARD_W - pw - 8 * ts;
    if (ctx.measureText(name).width > avail) { while (name.length > 1 && ctx.measureText(name + "…").width > avail) name = name.slice(0, -1); name += "…"; }
    m = { name, pill, pw }; if (metaCache.size > 2000) metaCache.clear(); metaCache.set(key, m); return m;
  }

  function draw(ts) {
    const t0 = performance.now();
    q.beginFrame();
    const sx = canvas.width / W, sy = canvas.height / H, k = view.k;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = bg; ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(sx * k, 0, 0, sy * k, sx * view.x, sy * view.y);
    ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = "high";
    const ids = visibleIds(pos, view, W, H, 60);
    visibleCards = ids.length;
    const vr = { x: -view.x / k - 60 / k, y: -view.y / k - 60 / k, w: W / k + 120 / k, h: H / k + 120 / k };
    const cw = CARD_W * k, far = cw < 110;
    const lw = Math.max(1.4, 1.2 / k), dashS = lw / 1.4;
    const vis = (e) => e.bx < vr.x + vr.w && e.bx + e.bw > vr.x && e.by < vr.y + vr.h && e.by + e.bh > vr.y;
    const path = (e) => { const my = (e.y1 + e.y2) / 2; ctx.moveTo(e.x1, e.y1); ctx.bezierCurveTo(e.x1, my, e.x2, my, e.x2, e.y2); };
    // edges: calm dashed web, dimmed under a selection, then the lit lineage with a gold glow
    const vis_e = edges.filter(vis);
    ctx.lineCap = "round"; ctx.lineWidth = lw; ctx.setLineDash([5 * dashS, 6 * dashS]);
    ctx.strokeStyle = "rgba(236,231,220,.22)"; ctx.globalAlpha = hot ? 0.12 : 1;
    ctx.beginPath(); for (const e of vis_e) if (!hot || !(hot.has(e.a) && hot.has(e.b))) path(e); ctx.stroke();
    ctx.globalAlpha = 1;
    if (hot) {
      ctx.setLineDash([]); ctx.strokeStyle = GOLD; ctx.lineWidth = lw * 1.9; ctx.shadowColor = "rgba(215,185,134,.9)"; ctx.shadowBlur = 8 * dpr;
      ctx.beginPath(); for (const e of vis_e) if (hot.has(e.a) && hot.has(e.b)) path(e); ctx.stroke();
      ctx.shadowBlur = 0; ctx.shadowColor = "transparent";
    }
    ctx.setLineDash([]);
    // cards
    const ts_ = far ? 1 : Math.min(2.4, Math.max(1, 10.5 / (11 * k)));
    const cx0 = vr.x + vr.w / 2, cy0 = vr.y + vr.h / 2;
    const idSet = new Set(ids);
    for (const n of nodes) {
      if (!idSet.has(n.id)) continue;
      const p = pos.get(n.id), isSel = n.id === selected, isHot = hot?.has(n.id), crowned = n.status === "crowned";
      const dim = hot && !isHot;
      const kind = pickLod({ k, dpr: sx, focused: isSel });
      const prio = ((p.x + CARD_W / 2 - cx0) ** 2 + (p.y + CARD_H / 2 - cy0) ** 2) * k * k;
      const im = pickImg(n, kind, isSel ? -1e9 : prio);
      const r = far ? 6 : 10;
      ctx.globalAlpha = dim ? 0.18 : 1;
      if ((crowned || isHot) && !dim) { ctx.shadowColor = "rgba(215,185,134,.8)"; ctx.shadowBlur = (isHot ? 26 : 18) * dpr * Math.min(1, k * 1.2 + 0.3); }
      rrect(ctx, p.x, p.y, CARD_W, CARD_H, r); ctx.fillStyle = "#08090b"; ctx.fill();
      ctx.shadowBlur = 0; ctx.shadowColor = "transparent";
      if (im) { ctx.save(); rrect(ctx, p.x, p.y, CARD_W, CARD_H, r); ctx.clip(); ctx.drawImage(im, p.x, p.y, CARD_W, CARD_H); ctx.restore(); }
      rrect(ctx, p.x, p.y, CARD_W, CARD_H, r);
      ctx.lineWidth = (isSel ? 3 : crowned || isHot ? 2 : 1) / Math.min(1, Math.max(k, 0.5)) * Math.min(1, Math.max(k, 0.5));
      ctx.lineWidth = Math.max(isSel ? 3 : crowned || isHot ? 2 : 1, (isSel || crowned || isHot ? 1.6 : 1) / k);
      ctx.strokeStyle = isSel || crowned || isHot ? GOLD : n.status === "picked" ? "rgba(215,185,134,.65)" : "rgba(236,231,220,.14)"; ctx.stroke();
      if (!far) {
        if (n.video) {
          ctx.font = `600 ${9.5 * ts_}px "IBM Plex Mono",ui-monospace,monospace`; const bw = ctx.measureText("▶ BLOOM").width + 14 * ts_, bh = 17 * ts_;
          rrect(ctx, p.x + 7, p.y + 7, bw, bh, bh / 2); ctx.fillStyle = "rgba(14,16,19,.82)"; ctx.fill(); ctx.lineWidth = 1 / k; ctx.strokeStyle = GOLD; ctx.stroke();
          ctx.fillStyle = GOLD; ctx.textBaseline = "middle"; ctx.textAlign = "left"; ctx.fillText("▶ BLOOM", p.x + 7 + 7 * ts_, p.y + 7 + bh / 2 + 0.5);
        }
        const par = parentsOf(n).map((id) => byId.get(id)).filter(Boolean);
        const pk = pickParentLod({ k, dpr: sx, scale: ts_ });
        par.forEach((pn, i) => {
          const w = 38 * ts_, h = 24 * ts_, x = p.x + 7 + i * (w + 4), y = p.y + CARD_H - 7 - h;
          const pim = (q.want(`${pk}/${pn.file}`, imgUrl(pn, pk), prio - 1e5), q.get(`${pk}/${pn.file}`) ?? q.get(`tiny/${pn.file}`));
          ctx.save(); rrect(ctx, x, y, w, h, 4 * ts_); ctx.clip();
          if (pim) ctx.drawImage(pim, x, y, w, h); else { ctx.fillStyle = "#11141a"; ctx.fillRect(x, y, w, h); }
          ctx.restore(); rrect(ctx, x, y, w, h, 4 * ts_); ctx.lineWidth = 1 / k; ctx.strokeStyle = "rgba(236,231,220,.55)"; ctx.stroke();
        });
        const m = metaFor(n, ts_), my = p.y + CARD_H + 8 * ts_ + 6 * ts_;
        ctx.textBaseline = "middle"; ctx.textAlign = "left";
        ctx.font = `500 ${11 * ts_}px "IBM Plex Mono",ui-monospace,monospace`; ctx.fillStyle = dim ? "rgba(236,231,220,.5)" : "#eee9df"; ctx.fillText(m.name, p.x, my);
        const px = p.x + CARD_W - m.pw, ph = 17 * ts_;
        rrect(ctx, px, my - ph / 2, m.pw, ph, ph / 2); ctx.lineWidth = 1 / k; ctx.strokeStyle = crowned ? GOLD : "rgba(236,231,220,.28)"; ctx.stroke();
        ctx.font = `500 ${10 * ts_}px "IBM Plex Mono",ui-monospace,monospace`; ctx.fillStyle = crowned ? GOLD : "#9b958b"; ctx.textAlign = "center"; ctx.fillText(m.pill, px + m.pw / 2, my + 0.5);
      }
      ctx.globalAlpha = 1;
    }
    q.pump(); q.evict();
    placeVideo();
    lastDrawMs = performance.now() - t0; drawCount++;
    fpsTimes.push(ts ?? performance.now()); while (fpsTimes.length > 1 && fpsTimes[fpsTimes.length - 1] - fpsTimes[0] > 1000) fpsTimes.shift();
  }

  // ---- camera ------------------------------------------------------------------------------------------------------
  let vel = { x: 0, y: 0 }, inertia = false, dragging = false;
  function frame(ts) {
    raf = 0;
    if (!on || (isMobile() && mode === "gallery")) { last = 0; return; }
    const dt = last ? Math.min(50, ts - last) : 16; last = ts;
    let moving = false;
    if (anim) {
      const t = (ts - anim.t0) / anim.dur, e = easeOutCubic(t), a = anim.from, b = anim.to;
      view = { k: Math.exp(Math.log(a.k) + (Math.log(b.k) - Math.log(a.k)) * e), x: a.x + (b.x - a.x) * e, y: a.y + (b.y - a.y) * e };
      if (t >= 1) { view = { ...b }; anim = null; } else moving = true;
      dirty = true;
    } else if (inertia && !dragging) {
      const ix = inertiaStep(vel.x, dt), iy = inertiaStep(vel.y, dt);
      view.x += ix.d; view.y += iy.d; vel = { x: ix.v, y: iy.v };
      if (Math.hypot(vel.x, vel.y) < 0.02) inertia = false; else moving = true;
      dirty = true;
    }
    if (dirty) { dirty = false; draw(ts); }
    if (moving) schedule(); else last = 0;
  }
  const clampK = (k) => Math.min(MAX_K, Math.max(MIN_K, k));
  function setView(v, { animate = false, dur = 420 } = {}) {
    v = { ...v, k: clampK(v.k) };
    inertia = false; vel = { x: 0, y: 0 };
    if (animate && on) { anim = { from: { ...view }, to: v, t0: performance.now(), dur }; schedule(); } else { anim = null; view = v; markDirty(); }
  }
  function zoomAt(f, cx, cy, opts) {
    cx ??= W / 2; cy ??= H / 2;
    const k = clampK(view.k * f);
    const v = { k, x: cx - (cx - view.x) * (k / view.k), y: cy - (cy - view.y) * (k / view.k) };
    if (opts?.animate) setView(v, { animate: true, dur: 220 }); else { anim = null; view = v; markDirty(); }
  }
  const chromeTop = () => (isMobile() ? 100 : 66);
  const chromeBottom = () => {
    if (isMobile()) return sel.classList.contains("on") ? sel.offsetHeight + 4 : (ctl.offsetHeight || 40) + 20;
    return 12;
  };
  function fit(opts) {
    clearActiveClade();
    setView(frameView({ x: 0, y: 0, w: width, h: height }, W || 1, H || 1, { top: chromeTop(), bottom: chromeBottom(), pad: 20, minK: MIN_K, maxK: 1 }), opts);
  }
  /** Best on-screen framing for clade `i`: its crowned specimen's lineage when it has one, else the apex + first fan. */
  function cladeIds(c) {
    if (hasCrown(c)) { // crowned specimen + its two parents: a legible hero, not the whole clade
      const out = new Set([c.crowned[0]]); let frontier = [c.crowned[0]];
      for (let d = 0; d < 1; d++) { const nx = []; for (const id of frontier) for (const pid of parentsOf(byId.get(id))) if (pos.has(pid) && !out.has(pid)) { out.add(pid); nx.push(pid); } frontier = nx; }
      return [...out];
    }
    return c.levels.slice(0, 2).flat();
  }
  function frameClade(i, opts) {
    const c = L.clades[i]; if (!c) return;
    const b = boundsOf(cladeIds(c), pos); if (!b) return;
    activeClade = i; syncStrip();
    setView(frameView(b, W || 1, H || 1, { top: chromeTop(), bottom: chromeBottom(), pad: 18, minK: isMobile() ? (hasCrown(c) ? 0.6 : 0.3) : 0.1, maxK: 1, alignTop: !hasCrown(c) }), opts);
  }
  function frameShelf(opts) {
    const b = boundsOf(L.shelf, pos); if (!b) return;
    activeClade = "shelf"; syncStrip();
    setView(frameView(b, W || 1, H || 1, { top: chromeTop(), bottom: chromeBottom(), pad: 18, minK: 0.3, maxK: 1, alignTop: true }), opts);
  }
  function homeFrame() {
    if (isMobile()) { const i = L.clades.findIndex(hasCrown); frameClade(Math.max(0, i)); } else fit();
  }
  let activeClade = null;
  function clearActiveClade() { if (activeClade != null) { activeClade = null; syncStrip(); } }
  function syncStrip() { for (const b of strip.children) b.setAttribute("aria-pressed", String(b.dataset.clade === String(activeClade))); }
  function buildStrip() {
    strip.replaceChildren();
    L.clades.forEach((c, i) => strip.append(el("button", { type: "button", "data-clade": i, "aria-pressed": "false", text: `Clade ${i + 1}${hasCrown(c) ? " ★" : ""}`, onclick: () => { select(null); frameClade(i, { animate: true }); } })));
    if (L.shelf.length) strip.append(el("button", { type: "button", "data-clade": "shelf", "aria-pressed": "false", text: "Shelf", onclick: () => { select(null); frameShelf({ animate: true }); } }));
    strip.append(el("button", { type: "button", "data-clade": "all", "aria-pressed": "false", text: "All", onclick: () => { select(null); fit({ animate: true }); activeClade = "all"; syncStrip(); } }));
    syncStrip(); stripEdge();
  }
  /** The right-edge fade means "more chips this way"; drop it once the last chip is in view. */
  function stripEdge() { strip.classList.toggle("end", strip.scrollLeft + strip.clientWidth >= strip.scrollWidth - 2); }
  strip.addEventListener("scroll", stripEdge, { passive: true });
  addEventListener("resize", stripEdge, { passive: true });

  /** Fly the camera onto one specimen so its card is legible and clear of the bottom sheet. */
  function focusNode(id, { animate = true } = {}) {
    const p = pos.get(id); if (!p) return;
    const mobile = isMobile();
    const k = mobile ? Math.min(1.25, Math.max(0.5, (W * 0.8) / CARD_W)) : Math.min(1, Math.max(view.k, 0.8, W / (CARD_W + 60) > 1 ? 1 : W / (CARD_W + 60)));
    const top = chromeTop(), bottom = mobile ? (sel.offsetHeight || 240) + 8 : 120;
    const cy = top + Math.max(60, (H - top - bottom) / 2);
    setView({ k, x: W / 2 - (p.x + CARD_W / 2) * k, y: cy - (p.y + (CARD_H + 20) / 2) * k }, { animate });
  }

  // ---- input -------------------------------------------------------------------------------------------------------
  const pts = new Map(); let pinch = 0, pcx = 0, pcy = 0, moved = 0, downT = 0, samples = [], lastTap = { t: 0, x: 0, y: 0 };
  const localXY = (e) => { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  canvas.addEventListener("wheel", (e) => {
    e.preventDefault(); const [x, y] = localXY(e);
    const d = e.deltaY * (e.deltaMode === 1 ? 16 : 1);
    zoomAt(Math.min(1.35, Math.max(0.74, Math.exp(-d * (e.ctrlKey ? 0.012 : 0.0016)))), x, y);
    clearActiveClade();
  }, { passive: false });
  canvas.addEventListener("pointerdown", (e) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    try { canvas.setPointerCapture(e.pointerId); } catch { /* synthetic pointer */ }
    const [x, y] = localXY(e); pts.set(e.pointerId, [x, y]);
    if (pts.size === 1) { moved = 0; downT = performance.now(); samples = [{ t: downT, x, y }]; }
    else moved = 99;
    anim = null; inertia = false; vel = { x: 0, y: 0 }; dragging = true; pinch = 0; panel.classList.add("drag");
  });
  canvas.addEventListener("pointermove", (e) => {
    const prev = pts.get(e.pointerId); if (!prev) return;
    const [x, y] = localXY(e);
    if (pts.size >= 2) {
      pts.set(e.pointerId, [x, y]);
      const [a, b] = [...pts.values()]; const d = Math.hypot(a[0] - b[0], a[1] - b[1]) || 1, cx = (a[0] + b[0]) / 2, cy = (a[1] + b[1]) / 2;
      if (pinch) { view.x += cx - pcx; view.y += cy - pcy; zoomAt(d / pinch, cx, cy); }
      pinch = d; pcx = cx; pcy = cy; clearActiveClade(); return;
    }
    const dx = x - prev[0], dy = y - prev[1]; moved += Math.abs(dx) + Math.abs(dy);
    view.x += dx; view.y += dy; pts.set(e.pointerId, [x, y]);
    const now = performance.now(); samples.push({ t: now, x, y }); while (samples.length > 2 && now - samples[0].t > 100) samples.shift();
    if (moved > 8) clearActiveClade();
    markDirty();
  });
  const up = (e) => {
    if (!pts.has(e.pointerId)) return;
    const [x, y] = localXY(e); pts.delete(e.pointerId); pinch = 0;
    if (pts.size) return;
    dragging = false; panel.classList.remove("drag");
    const now = performance.now();
    if (e.type === "pointerup" && moved < 8 && now - downT < 600) { tap(x, y, now); return; }
    const s0 = samples[0], s1 = samples[samples.length - 1];
    if (e.type === "pointerup" && s0 && s1 && now - s1.t < 90 && s1.t - s0.t > 12) {
      const vx = (s1.x - s0.x) / (s1.t - s0.t), vy = (s1.y - s0.y) / (s1.t - s0.t);
      if (Math.hypot(vx, vy) > 0.12) { vel = { x: vx, y: vy }; inertia = true; last = 0; schedule(); }
    }
  };
  canvas.addEventListener("pointerup", up); canvas.addEventListener("pointercancel", up);
  function hit(x, y) {
    const wx = (x - view.x) / view.k, wy = (y - view.y) / view.k;
    for (let i = nodes.length - 1; i >= 0; i--) { const p = pos.get(nodes[i].id); if (p && wx >= p.x && wx <= p.x + CARD_W && wy >= p.y && wy <= p.y + CARD_H + META_H - 8) return nodes[i]; }
    return null;
  }
  function tap(x, y, now) {
    const h = hit(x, y);
    const dbl = now - lastTap.t < 320 && Math.hypot(x - lastTap.x, y - lastTap.y) < 32;
    lastTap = dbl ? { t: 0, x: 0, y: 0 } : { t: now, x, y };
    if (dbl) { if (h) { select(h.id, { fly: true }); } else zoomAt(2, x, y, { animate: true }); return; }
    if (h) select(h.id, { fly: isMobile() }); else if (selected) clearSel();
  }

  // ---- selection / sheet / bloom -----------------------------------------------------------------------------------
  function say(m) { toast.textContent = m; toast.classList.add("on"); clearTimeout(say.t); say.t = setTimeout(() => toast.classList.remove("on"), 2600); }
  const bloomVid = el("video", { class: "ev-bloomvid", muted: true, loop: true, playsinline: true, preload: "metadata", "webkit-playsinline": true });
  bloomVid.muted = true; bloomVid.defaultMuted = true;
  function select(id, { fly = false } = {}) {
    if (!id) { clearSel(); return; }
    const n = byId.get(id); if (!n) return;
    selected = id; hot = lineageOf(id, byId, children);
    selTitle.textContent = `${n.name} · ${rr(n)}${n.status === "crowned" ? " · crowned" : ""}`;
    selBody.textContent = n.blurb;
    const lin = [];
    const pars = parentsOf(n).map((p) => byId.get(p)).filter(Boolean), kids = (children.get(id) ?? []).map((c) => byId.get(c)).filter(Boolean);
    for (const p of pars) lin.push(el("button", { type: "button", text: `↑ ${p.name}`, onclick: () => select(p.id, { fly: true }) }));
    for (const c of kids.slice(0, 6)) lin.push(el("button", { type: "button", text: `↓ ${c.name}`, onclick: () => select(c.id, { fly: true }) }));
    if (kids.length > 6) lin.push(el("button", { type: "button", text: `+${kids.length - 6} more`, disabled: true }));
    selLin.replaceChildren(...lin); selLin.style.display = lin.length ? "" : "none";
    selMedia.replaceChildren();
    if (!n.video) selMedia.append(el("img", { src: imgUrl(n, "full"), alt: `${n.name} specimen`, draggable: "false", decoding: "async" }));
    selAct.replaceChildren(
      ...[
        isMobile() && mode === "gallery" ? el("button", { type: "button", text: "View in tree", onclick: () => { setMode("board"); select(id, { fly: true }); } }) : null,
        el("button", { type: "button", text: "Save to Library", onclick: () => saveToLibrary([n]) }),
        n.video ? el("button", { type: "button", class: "ev-playpause", text: "Pause bloom", onclick: (e) => toggleBloom(e.currentTarget) }) : null,
        el("button", { type: "button", text: "Open photo", onclick: () => window.open(imgUrl(n, "full"), "_blank", "noopener") }),
        el("button", { type: "button", text: "+ New branch", onclick: () => branch(n) }),
      ].filter(Boolean));
    sel.classList.add("on"); panel.classList.add("has-sel");
    if (n.video) playBloom(n); else stopBloom();
    if (fly || (!isMobile() && false)) focusNode(id); else markDirty();
  }
  function clearSel() {
    selected = null; hot = null; sel.classList.remove("on"); panel.classList.remove("has-sel"); stopBloom(); markDirty();
  }
  function playBloom(n) {
    bloomId = n.id;
    if (bloomVid.dataset.id !== n.id) { bloomVid.dataset.id = n.id; bloomVid.poster = imgUrl(n, "full"); bloomVid.src = `${base}evolution/video/${n.file}.mp4`; }
    if (isMobile()) { selMedia.replaceChildren(bloomVid); vhost.style.display = "none"; } else { vhost.replaceChildren(bloomVid); }
    bloomVid.muted = true; bloomVid.play?.().catch(() => {});
    placeVideo();
  }
  function stopBloom() { bloomId = null; try { bloomVid.pause(); } catch { /* none */ } vhost.style.display = "none"; if (bloomVid.parentNode) bloomVid.remove(); delete bloomVid.dataset.id; bloomVid.removeAttribute("src"); try { bloomVid.load(); } catch { /* none */ } }
  function toggleBloom(btn) {
    if (!bloomId) { const n = byId.get(selected); if (n?.video) playBloom(n); btn.textContent = "Pause bloom"; return; }
    if (bloomVid.paused) { bloomVid.play?.().catch(() => {}); btn.textContent = "Pause bloom"; } else { bloomVid.pause(); btn.textContent = "Play bloom"; }
  }
  /** Desktop: the one bloom <video> rides on top of its canvas card (screen space, transform only). */
  function placeVideo() {
    if (!bloomId || isMobile() || mode === "gallery") { if (vhost.style.display !== "none") vhost.style.display = "none"; return; }
    const p = pos.get(bloomId); if (!p) return;
    const k = view.k, x = view.x + p.x * k, y = view.y + p.y * k, w = CARD_W * k, h = CARD_H * k;
    if (w < 70 || x > W || y > H || x + w < 0 || y + h < 0) { vhost.style.display = "none"; return; }
    vhost.style.cssText = `display:block;width:${w}px;height:${h}px;transform:translate(${x}px,${y}px);border-radius:${10 * k}px`;
  }
  function branch(n) {
    const kids = nodes.filter((c) => c.parents?.body === n.id || c.parents?.traits === n.id);
    if (kids.length) { say(`${kids.length} bred children light up`); } else say("Child slots queue for the next GPU render batch");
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

  // ---- toolbar -----------------------------------------------------------------------------------------------------
  const modalVideo = el("video", { controls: true, playsinline: true, muted: true, preload: "none", src: `${base}evolution/video/creature_machine_showcase.mp4` });
  modalVideo.muted = true;
  const modal = el("div", { class: "ev-modal", role: "dialog", "aria-label": "Showcase film" }, modalVideo,
    el("button", { type: "button", text: "Close", onclick: () => { modal.classList.remove("on"); modalVideo.pause(); } }));
  panel.append(modal);
  /** Long label for wide screens, short one for phones under 480px; the long one is also the accessible name. */
  const label = (btn, long, short) => { btn.replaceChildren(el("span", { class: "ev-l", text: long }), el("span", { class: "ev-s", "aria-hidden": "true", text: short })); btn.setAttribute("aria-label", long.replace(/^▶\s*/, "")); return btn; };
  const deadBtn = label(el("button", { type: "button", class: "ev-dead ev-bonly", onclick: () => {
    showDead = !showDead; L = layoutNodes(nodes, { showDead }); ({ pos, width, height, byId } = L); buildEdges(); buildStrip();
    label(deadBtn, showDead ? "Fold dead ends" : "Show dead ends", showDead ? "Fold" : "Unfold"); clearSel(); homeFrame(); buildGallery();
  } }), "Fold dead ends", "Fold");
  ctl.append(
    label(el("button", { type: "button", class: "ev-showcase", onclick: () => { modal.classList.add("on"); modalVideo.play?.().catch(() => {}); } }), "▶ Showcase", "▶ Film"),
    deadBtn,
    label(el("button", { type: "button", class: "ev-saveall", onclick: () => saveToLibrary(nodes.filter((n) => n.status !== "alive")) }), "Save all", "Save all"),
    el("button", { type: "button", class: "ev-bonly", text: "−", "aria-label": "Zoom out", onclick: () => zoomAt(0.8, undefined, undefined, { animate: true }) }),
    el("button", { type: "button", class: "ev-bonly", text: "+", "aria-label": "Zoom in", onclick: () => zoomAt(1.25, undefined, undefined, { animate: true }) }),
    el("button", { type: "button", class: "ev-bonly", text: "Fit", onclick: () => fit({ animate: true }) }));

  // ---- phone gallery -----------------------------------------------------------------------------------------------
  function lineageChain(n) {
    const out = []; const seen = new Set(); let cur = n;
    while (cur) { const pid = cur.parents?.body ?? cur.parents?.traits; const p = pid ? byId.get(pid) : null; if (!p || seen.has(p.id)) break; seen.add(p.id); out.unshift(p); cur = p; }
    return out;
  }
  function galCard(n) {
    const c = el("div", { class: `gl-card ${n.status}`, "data-id": n.id, onclick: () => select(n.id) },
      el("div", { class: "gl-ph" }, el("img", { src: imgUrl(n, "full"), alt: `${n.name} specimen`, loading: "lazy", decoding: "async", draggable: "false" }), n.video ? el("span", { class: "gl-play", text: "▶ BLOOM" }) : null),
      el("div", { class: "gl-meta" }, el("span", { text: n.name }), el("span", { class: "gl-pill", text: rr(n) })));
    return c;
  }
  function galHero(n) {
    const ph = el("div", { class: "gl-ph" }, el("img", { src: imgUrl(n, "full"), alt: `${n.name} crowned specimen`, loading: "lazy", decoding: "async", draggable: "false" }));
    const playBtn = el("button", { type: "button", class: "gl-play", text: "▶ Play bloom", onclick: (e) => {
      e.stopPropagation(); const b = e.currentTarget;
      let v = ph.querySelector("video");
      if (!v) { v = el("video", { src: `${base}evolution/video/${n.file}.mp4`, muted: true, loop: true, playsinline: true, preload: "metadata", poster: imgUrl(n, "full") }); v.muted = true; ph.prepend(v); }
      if (v.paused) { v.play?.().catch(() => {}); b.textContent = "❚❚ Pause"; } else { v.pause(); b.textContent = "▶ Play bloom"; }
    } });
    const chain = lineageChain(n);
    return el("div", { class: "gl-hero", "data-id": n.id },
      el("div", { style: "position:relative" }, ph, n.video ? playBtn : null),
      el("div", { class: "gl-meta" }, el("span", { text: n.name }), el("span", { class: "gl-pill", text: rr(n) })),
      chain.length ? el("div", { class: "gl-lin", "aria-label": "Lineage" }, ...chain.map((p) => el("img", { src: imgUrl(p, "thumb"), alt: `ancestor ${p.name}`, loading: "lazy", draggable: "false", onclick: () => select(p.id) }))) : null,
      el("div", { class: "gl-act" },
        el("button", { type: "button", text: "View in tree", onclick: () => { setMode("board"); select(n.id, { fly: true }); } }),
        el("button", { type: "button", text: "Save to Library", onclick: () => saveToLibrary([n]) })));
  }
  function buildGallery() {
    gallery.replaceChildren();
    const crowned = nodes.filter((n) => n.status === "crowned");
    gallery.append(el("div", { class: "gl-top" },
      el("button", { type: "button", class: "ev-showcase", text: "▶ Watch Showcase", onclick: () => { modal.classList.add("on"); modalVideo.play?.().catch(() => {}); } }),
      el("button", { type: "button", text: "Save all", onclick: () => saveToLibrary(nodes.filter((n) => n.status !== "alive")) })),
      refLinks("gl-refs"));
    gallery.append(el("div", { class: "gl-h" }, "Crowned ", el("b", { text: "heroes" })));
    for (const n of crowned) gallery.append(galHero(n));
    L.clades.forEach((c, i) => {
      gallery.append(el("div", { class: "gl-h" }, `Clade ${i + 1} · `, el("b", { text: byId.get(c.root)?.name ?? "" }), ` · ${c.ids.length} specimens`));
      const grid = el("div", { class: "gl-grid" });
      c.levels.forEach((lv) => { for (const id of lv) grid.append(galCard(byId.get(id))); });
      gallery.append(grid);
    });
    if (L.shelf.length) {
      gallery.append(el("div", { class: "gl-h" }, "Unbred ", el("b", { text: "founders" }), ` · ${L.shelf.length}`));
      const grid = el("div", { class: "gl-grid" }); for (const id of L.shelf) grid.append(galCard(byId.get(id))); gallery.append(grid);
    }
  }
  let galBuilt = false;
  function setMode(m) {
    mode = m === "gallery" && isMobile() ? "gallery" : "board";
    bTree.setAttribute("aria-pressed", String(mode === "board")); bGal.setAttribute("aria-pressed", String(mode === "gallery"));
    panel.classList.toggle("gal", mode === "gallery");
    if (mode === "gallery") { if (!galBuilt) { galBuilt = true; buildGallery(); } stopBloomIfGallery(); }
    else { last = 0; resize(); markDirty(); if (selected) { const id = selected; select(id, { fly: true }); } }
    for (const b of ctl.querySelectorAll(".ev-bonly")) b.style.display = mode === "gallery" ? "none" : "";
  }
  function stopBloomIfGallery() { if (bloomId) { try { bloomVid.pause(); } catch { /* none */ } } }
  mq.addEventListener?.("change", () => { if (!isMobile() && mode === "gallery") setMode("board"); if (on) { setTimeout(() => { resize(); }, 0); } });

  // ---- deep links, lifecycle ---------------------------------------------------------------------------------------
  function deepLink() {
    const want = new URLSearchParams(location.search).get("ev");
    if (!want) return false;
    const n = want === "crowned" ? nodes.find((x) => x.status === "crowned") : nodes.find((x) => x.id === want || x.file === want);
    if (!n) return false;
    select(n.id);
    const mobile = isMobile();
    const k = mobile ? Math.min(1.25, (W * 0.8) / CARD_W) : Math.min(1, W / (CARD_W + 60));
    const p = pos.get(n.id), top = chromeTop(), bottom = mobile ? (sel.offsetHeight || 240) + 8 : 120;
    const cy = top + Math.max(60, (H - top - bottom) / 2);
    setView({ k, x: W / 2 - (p.x + CARD_W / 2) * k, y: cy - (p.y + (CARD_H + 20) / 2) * k });
    return true;
  }
  const syncTop = () => {
    const vb = document.getElementById("ta-view")?.getBoundingClientRect();
    const t = vb && vb.height ? Math.max(48, Math.ceil(vb.bottom) + 8) : 64;
    document.documentElement.style.setProperty("--ev-top", `${t}px`);
  };
  let framed = false;
  const paint = () => {
    const v = shell.state.view === "evolution";
    document.documentElement.classList.toggle("ta-evo-on", v);
    panel.classList.toggle("on", v); panel.setAttribute("aria-hidden", String(!v));
    on = v;
    if (v) {
      syncTop(); resize(); readBg();
      if (!framed && W) { framed = true; if (!deepLink()) homeFrame(); }
      buildStripOnce();
      markDirty();
    } else { stopBloomIfGallery(); }
  };
  let stripBuilt = false;
  const buildStripOnce = () => { if (!stripBuilt) { stripBuilt = true; buildStrip(); } };
  new ResizeObserver(() => { if (on) { resize(); } }).observe(panel);
  addEventListener("resize", () => { if (on) { syncTop(); resize(); } });
  addEventListener("orientationchange", () => setTimeout(() => { if (on) { syncTop(); resize(); } }, 200));
  document.addEventListener("visibilitychange", () => { if (!document.hidden) markDirty(); });
  shell.subscribe(paint);
  // the lens lays the nav out after our subscriber on first paint; re-measure once the next frame settles
  paint(); requestAnimationFrame(() => { if (on) { syncTop(); resize(); } });
  setMode("board");

  const stats = () => ({
    renderer: "canvas", dpr, mobile: isMobile(), mode, visibleCards, totalCards: nodes.length,
    fullLoaded: q.count("full/"), thumbLoaded: q.count("thumb/"), tinyLoaded: q.count("tiny/"), fullRequested: [...q.map.keys()].filter((k) => k.startsWith("full/")).length,
    queue: { ...q.stats, active: q.active }, fps: fpsTimes.length > 1 ? Math.round(((fpsTimes.length - 1) * 1000) / (fpsTimes[fpsTimes.length - 1] - fpsTimes[0])) : 0,
    drawMs: +lastDrawMs.toFixed(2), draws: drawCount, domCards: panel.querySelectorAll(".ev-card").length, k: view.k, idle: !raf && !anim && !inertia,
    video: bloomId ? { id: bloomId, readyState: bloomVid.readyState, paused: bloomVid.paused } : null,
  });
  window.__creatureBoard = {
    nodes, select, fit: (o) => fit(o), zoomAt, setMode, frameClade, focusNode, stats, get view() { return view; }, get mode() { return mode; },
    get selected() { return selected; }, get clades() { return L.clades; }, flush: () => { dirty = true; frame(performance.now()); },
  };
  return { paint, select, fit };
}
