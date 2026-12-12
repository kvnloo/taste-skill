// "+ Import / Account" pill and file/URL drop overlay for the Radial Atlas page. Browser-only; every call is guarded.
// Drops are owned by the overlay element itself (and by the Import Sheet's own drop zone): no capture-phase or
// window-level drop interception, so the engine's own listeners are never silenced globally. Every dropped file or URL
// goes through the same guarded import path as the Import Sheet (LinkedIn / relationship data refused, generic errors).
import { cachedSummary, getSummary } from "./bookmark-store.js";
import { ingestFiles, ingestText, summarizeResults } from "./import-sheet.js";

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const getJson = (u) => fetch(u, { cache: "no-store", credentials: "same-origin" }).then((r) => (r.ok ? r.json() : null)).catch(() => null);

/** "<N> saved · <M> following": saves and followed makers are separate counts, never one blended total. */
export function countsLine(s) {
  const saved = s?.saved ?? 0, follows = s?.follows ?? 0;
  return `${saved} saved · ${follows} following`;
}

const CSS = `
#ta-pill{position:fixed;z-index:60;top:calc(8px + env(safe-area-inset-top,0px));left:190px;display:flex;gap:6px;align-items:center;font:500 12px/1 "Instrument Sans",system-ui,sans-serif}
#ta-pill a,#ta-pill button{all:unset;cursor:pointer;display:inline-flex;align-items:center;gap:7px;height:30px;padding:0 12px;border-radius:99px;box-sizing:border-box;color:#eee9df;background:rgba(22,25,30,.88);border:1px solid rgba(235,230,220,.16);backdrop-filter:blur(8px);letter-spacing:.01em}
#ta-pill a:hover,#ta-pill button:hover{border-color:#e4633c}
#ta-pill a:focus-visible,#ta-pill button:focus-visible{outline:2px solid #e4633c;outline-offset:2px}
#ta-pill .ta-n{font:500 11px "IBM Plex Mono",monospace;background:#e4633c;color:#0e1013;border-radius:99px;padding:2px 7px;white-space:nowrap}
#ta-pill .ta-u{color:#9b958b}
html[data-theme="light"] #ta-pill a,html[data-theme="light"] #ta-pill button{color:#1a1d21;background:rgba(246,243,236,.92);border-color:rgba(20,20,20,.16)}
.ta-drop{position:fixed;inset:0;z-index:80;display:none;align-items:center;justify-content:center;background:rgba(14,16,19,.86);color:#eee9df;font:400 28px "Instrument Serif",Georgia,serif;text-align:center;padding:24px}
.ta-drop.on{display:flex}.ta-drop div{border:1px dashed #e4633c;border-radius:14px;padding:44px 56px;max-width:100%;box-sizing:border-box}.ta-drop small{display:block;margin-top:10px;font:400 12px "IBM Plex Mono",monospace;color:#9b958b}
@media(max-width:640px){#ta-pill{left:auto;right:8px}#ta-pill .ta-lbl,#ta-pill .ta-w{display:none}}
`;
const DROP_HTML = `<div>Drop bookmarks to import<small>.html bookmarks export · .json (X, GitHub stars) · Takeout subscriptions.csv · .txt / URLs</small></div>`;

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
  overlay.setAttribute("data-drop-owner", "account");
  overlay.innerHTML = DROP_HTML;
  document.body.appendChild(overlay);

  let user = null;
  const render = (e) => {
    const s = e?.detail ?? cachedSummary();
    const saved = s?.saved ?? 0, follows = s?.follows ?? 0;
    const badge = saved || follows
      ? `<span class="ta-n" data-counts title="${esc(countsLine(s))}">${saved}<span class="ta-w"> saved</span> · ${follows}<span class="ta-w"> following</span></span>`
      : "";
    pill.innerHTML = `<a href="/#import" title="Import bookmarks / sign in">+ <span class="ta-lbl">Import / Account</span>${user ? `<span class="ta-u">${esc(user.handle ? "@" + user.handle : user.name ?? "")}</span>` : ""}${badge}</a>`;
  };
  render();
  addEventListener("taste:bookmarks-changed", render);
  addEventListener("taste:graph-changed", () => render());
  getSummary().then((s) => render({ detail: s })).catch(() => {});
  getJson("/api/auth/session").then((s) => { if (s?.user) { user = s.user; render(); } });

  // Showing the overlay is the only window-level reaction to a drag. The Import Sheet owns drops while it is open.
  let depth = 0, busy = false;
  const sheetOpen = () => Boolean(document.querySelector("#ta-import.on"));
  const hasPayload = (e) => [...(e.dataTransfer?.types ?? [])].some((t) => t === "Files" || t === "text/uri-list" || t === "text/plain");
  const hide = () => { depth = 0; if (!busy) overlay.classList.remove("on"); };
  addEventListener("dragenter", (e) => { if (hasPayload(e) && !sheetOpen()) { depth++; overlay.classList.add("on"); } });
  addEventListener("dragleave", () => { depth = Math.max(0, depth - 1); if (!depth) hide(); });
  addEventListener("dragend", hide);
  const say = (msg, ms = 2600) => {
    busy = true;
    overlay.firstElementChild.textContent = msg; overlay.classList.add("on");
    setTimeout(() => { busy = false; overlay.classList.remove("on"); overlay.innerHTML = DROP_HTML; }, ms);
  };

  // Owned drop target: the overlay. preventDefault/stopPropagation happen on this element only.
  overlay.addEventListener("dragover", (e) => { e.preventDefault(); e.stopPropagation(); });
  overlay.addEventListener("drop", async (e) => {
    e.preventDefault(); e.stopPropagation();
    depth = 0;
    const files = [...(e.dataTransfer?.files ?? [])];
    const url = files.length ? "" : (e.dataTransfer?.getData("text/uri-list") || e.dataTransfer?.getData("text/plain") || "");
    overlay.classList.remove("on");
    if (!files.length && !url.trim()) return;
    const res = files.length ? summarizeResults(await ingestFiles(files)) : await ingestText(url);
    if (!res.ok) { say(res.message); return; }
    say(res.message, 900);
    // Reload so the adapter merges the persisted bookmarks and follows into the catalog.
    setTimeout(() => location.reload(), 900);
  });
}
