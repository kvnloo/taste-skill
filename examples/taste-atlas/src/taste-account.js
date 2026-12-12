// "+ Import / Account" pill and file/URL drop overlay for the Radial Atlas page. Browser-only; every call is guarded.
import { cachedSummary, getSummary, upsertBookmarks } from "./bookmark-store.js";
import { parseUrlOrJsonInput } from "./taste-classifier.js";
import { detectPrivateImport, LEAK_MESSAGE } from "./entities.js";

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const getJson = (u) => fetch(u, { cache: "no-store", credentials: "same-origin" }).then((r) => (r.ok ? r.json() : null)).catch(() => null);

const CSS = `
#ta-pill{position:fixed;z-index:60;top:calc(8px + env(safe-area-inset-top,0px));left:190px;display:flex;gap:6px;align-items:center;font:500 12px/1 "Instrument Sans",system-ui,sans-serif}
#ta-pill a,#ta-pill button{all:unset;cursor:pointer;display:inline-flex;align-items:center;gap:7px;height:30px;padding:0 12px;border-radius:99px;box-sizing:border-box;color:#eee9df;background:rgba(22,25,30,.88);border:1px solid rgba(235,230,220,.16);backdrop-filter:blur(8px);letter-spacing:.01em}
#ta-pill a:hover,#ta-pill button:hover{border-color:#e4633c}
#ta-pill a:focus-visible,#ta-pill button:focus-visible{outline:2px solid #e4633c;outline-offset:2px}
#ta-pill .ta-n{font:500 11px "IBM Plex Mono",monospace;background:#e4633c;color:#0e1013;border-radius:99px;padding:2px 7px}
#ta-pill .ta-u{color:#9b958b}
html[data-theme="light"] #ta-pill a,html[data-theme="light"] #ta-pill button{color:#1a1d21;background:rgba(246,243,236,.92);border-color:rgba(20,20,20,.16)}
.ta-drop{position:fixed;inset:0;z-index:80;display:none;align-items:center;justify-content:center;background:rgba(14,16,19,.86);color:#eee9df;font:400 28px "Instrument Serif",Georgia,serif;text-align:center;padding:24px}
.ta-drop.on{display:flex}.ta-drop div{border:1px dashed #e4633c;border-radius:14px;padding:44px 56px}.ta-drop small{display:block;margin-top:10px;font:400 12px "IBM Plex Mono",monospace;color:#9b958b}
@media(max-width:640px){#ta-pill{left:auto;right:8px}#ta-pill .ta-lbl{display:none}}
`;

export function installAccountPill(api) {
  if (typeof document === "undefined" || document.getElementById("ta-pill")) return;
  const style = document.createElement("style");
  style.textContent = CSS;
  document.head.appendChild(style);

  const pill = document.createElement("div");
  pill.id = "ta-pill";
  pill.className = "ta-pill";
  document.body.appendChild(pill);

  const overlay = document.createElement("div");
  overlay.className = "ta-drop";
  overlay.innerHTML = `<div>Drop bookmarks to import<small>.html bookmarks export · .json (X, GitHub stars) · .txt / URLs</small></div>`;
  document.body.appendChild(overlay);

  let user = null;
  let local = false; // running under `board.mjs serve`, which has /onboard
  const render = () => {
    const n = cachedSummary()?.total ?? 0;
    pill.innerHTML = [
      local ? `<a href="/onboard" title="Import files into the local library">Onboard</a>` : "",
      `<a href="/#import" title="Import bookmarks / sign in">+ <span class="ta-lbl">Import / Account</span>${user ? `<span class="ta-u">${esc(user.handle ? "@" + user.handle : user.name ?? "")}</span>` : ""}${n ? `<span class="ta-n">${n}</span>` : ""}</a>`,
    ].join("");
  };
  render();
  addEventListener("taste:bookmarks-changed", render);
  getSummary().then(render).catch(() => {});
  getJson("/api/auth/session").then((s) => { if (s?.user) { user = s.user; render(); } });
  // Only the local `board.mjs serve` has /api/onboard; do not probe it on a hosted origin (would log a 404).
  if (/^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname)) getJson("/api/onboard").then((s) => { if (s) { local = true; render(); } });

  // Drag & drop: the engine handles .csv/.txt; this adds .html/.htm/.json and dropped URLs.
  let depth = 0;
  const hasPayload = (e) => [...(e.dataTransfer?.types ?? [])].some((t) => t === "Files" || t === "text/uri-list" || t === "text/plain");
  addEventListener("dragenter", (e) => { if (hasPayload(e)) { depth++; overlay.classList.add("on"); } });
  addEventListener("dragleave", () => { depth = Math.max(0, depth - 1); if (!depth) overlay.classList.remove("on"); });
  addEventListener("dragover", (e) => { if (hasPayload(e)) e.preventDefault(); });
  // Capture phase: LinkedIn / relationship files are refused before the engine or the handler below sees them.
  const refuse = () => {
    overlay.firstElementChild.textContent = LEAK_MESSAGE; overlay.classList.add("on");
    setTimeout(() => { overlay.classList.remove("on"); overlay.innerHTML = `<div>Drop bookmarks to import<small>.html bookmarks export · .json (X, GitHub stars) · .txt / URLs</small></div>`; }, 2600);
  };
  addEventListener("drop", (e) => {
    const files = [...(e.dataTransfer?.files ?? [])];
    if (!files.some((f) => detectPrivateImport("", { name: f.name }))) return;
    e.preventDefault(); e.stopImmediatePropagation(); depth = 0; refuse();
  }, true);
  addEventListener("drop", async (e) => {
    depth = 0;
    overlay.classList.remove("on");
    const files = [...(e.dataTransfer?.files ?? [])];
    const engineHandled = (f) => /\.(csv|txt)$/i.test(f.name) || f.type.startsWith("text/") && !/html/.test(f.type);
    const mine = files.filter((f) => !engineHandled(f) && /\.(html?|json)$/i.test(f.name));
    let text = "";
    if (mine.length) for (const f of mine) text += (await f.text()) + "\n";
    else if (!files.length) text = e.dataTransfer?.getData("text/uri-list") || e.dataTransfer?.getData("text/plain") || "";
    if (!text.trim()) return;
    e.preventDefault();
    if (detectPrivateImport(text)) { refuse(); return; }
    try {
      const recs = parseUrlOrJsonInput(text, { importedAt: new Date().toISOString() });
      if (!recs.length) return;
      await upsertBookmarks(recs);
      // Reload so the adapter merges the persisted bookmarks into the catalog.
      location.reload();
    } catch (err) { console.warn("taste import failed", err); }
  });
}
