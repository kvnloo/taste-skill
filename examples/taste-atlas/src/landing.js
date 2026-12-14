// Taste Atlas landing: sign-in stack, importer hub, recent imports. Plain ES module, no dependencies.
import { upsertBookmarks, upsertGraph, listBookmarks, clearAll, exportJson, getSummary, cachedSummary } from "./bookmark-store.js";
import { normalizeXExport } from "./taste-classifier.js";
import { ingestFiles, ingestText, loadSample, summarizeResults, SERVER_IMPORTS, batchLine, LEAK_MESSAGE, isFollowsOnly, MAKERS_HREF, MAKERS_CTA, mountPastePreview } from "./import-sheet.js";
import { seedTrendingDemoIfEmpty, setDemoDismissed } from "./demo-feed.js";
import { countsLine, renderOwnership } from "./taste-account.js";
import { detectPrivateImport } from "./entities.js";
import { roadmapConnectors } from "./connectors.js";
import { OPERATIONS, TECHNIQUES } from "./taxonomy.js";

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const THEME_KEY = "atlas-theme"; // the Radial Atlas engine persists `${NS}-theme` with NS "atlas"
const TECH_NAME = new Map(TECHNIQUES.map((t) => [t.id, t.name]));
const TECH_OP = new Map(TECHNIQUES.map((t) => [t.id, t.op]));
const OP_NAME = new Map(OPERATIONS.map((o) => [o.id, o.name]));

const AUTH_ERRORS = {
  provider_not_configured: "That provider is not configured on this deployment yet.",
  tx_missing_or_expired: "The sign-in took too long or cookies are blocked. Try again.",
  state_mismatch: "Sign-in could not be verified. Try again.",
  code_missing: "The provider did not return a sign-in code.",
  nonce_mismatch: "Sign-in could not be verified. Try again.",
  session_secret_missing: "The server has no SESSION_SECRET yet, so sessions cannot be created.",
  access_denied: "Sign-in was cancelled.",
  user_cancelled_authorize: "Sign-in was cancelled.",
  tx_failed: "Could not start sign-in. Try again.",
  oauth_failed: "The provider rejected the sign-in. Try again.",
};
const IMPORT_ERRORS = {
  X_NOT_CONNECTED: "Connect X first.",
  X_TOKEN_EXPIRED: "Your X session expired. Reconnect X.",
  X_SCOPE_MISSING: "Reconnect X and allow bookmark access.",
  X_RATE_LIMITED: "X rate-limited this request. Try again in a few minutes.",
  X_CREDITS_REQUIRED: "The X API needs paid access or credits for bookmarks. Drop an export file or try the samples instead.",
};

const state = { providers: null, session: null, setup: null, op: "all", items: [], x: { pages: 0, total: 0, next: null, techs: {} }, gh: { total: 0, next: null }, yt: { total: 0, next: null } };

// ---------- theme ----------
function applyTheme(t) {
  document.documentElement.dataset.theme = t;
  const b = $("#theme"); if (b) b.setAttribute("aria-pressed", String(t === "light"));
}
function initTheme() {
  let t = document.documentElement.dataset.theme === "light" ? "light" : "dark";
  try { const s = JSON.parse(localStorage.getItem(THEME_KEY)); if (s === "light" || s === "dark") t = s; } catch { /* ignore */ }
  applyTheme(t);
  $("#theme").addEventListener("click", () => {
    const next = document.documentElement.dataset.theme === "light" ? "dark" : "light";
    applyTheme(next);
    try { localStorage.setItem(THEME_KEY, JSON.stringify(next)); } catch { /* ignore */ }
  });
}

// ---------- status ----------
function say(msg, kind = "", res = null) {
  const s = $("#status"); s.textContent = msg; s.className = `status ${kind}`;
  if (isFollowsOnly(res)) s.append(" ", Object.assign(document.createElement("a"), { id: "makers-cta", href: MAKERS_HREF, textContent: MAKERS_CTA }));
}
function note(msg, bad = false) { const n = $("#auth-note"); n.textContent = msg; n.className = `auth-note ${bad ? "bad" : ""}`; }

async function api(path, opts) {
  const r = await fetch(path, { credentials: "same-origin", ...opts });
  let json = null;
  try { json = await r.json(); } catch { /* not json */ }
  return { ok: r.ok, status: r.status, json };
}

// ---------- providers / sign-in ----------
function renderProviders() {
  const p = state.providers?.providers;
  let anyConfigured = false;
  for (const btn of $$(".prov")) {
    const id = btn.dataset.provider;
    const conn = state.session?.connections?.[id];
    const cfg = p?.[id];
    if (cfg?.configured) anyConfigured = true;
    btn.classList.toggle("ready", Boolean(cfg?.configured));
    btn.classList.toggle("on", Boolean(conn));
    $("[data-state]", btn).textContent = conn ? "Connected" : cfg ? (cfg.configured ? "Ready" : "Set up") : "";
  }
  const disc = $("#auth-disclosure");
  if (disc && (anyConfigured || state.session?.authenticated || state.pendingSetup)) disc.open = true;
}

function openSetup(id) {
  const cfg = state.providers?.providers?.[id];
  if (!cfg) { note("Provider details are unavailable right now.", true); return; }
  const disc = $("#auth-disclosure");
  if (disc) disc.open = true;
  state.setup = id;
  $("#setup-name").textContent = cfg.label; $("#setup-name2").textContent = cfg.label;
  $("#setup-cb").textContent = cfg.callbackUrl;
  $("#setup-env").replaceChildren(...cfg.envVars.map((v) => Object.assign(document.createElement("li"), { textContent: v })));
  $("#setup-scopes").textContent = (cfg.scopes ?? []).join(" ") || "openid profile";
  $("#setup-session").hidden = Boolean(state.providers.sessionReady);
  $("#setup").hidden = false;
  $("#setup").scrollIntoView({ block: "nearest", behavior: "smooth" });
}

function startSignIn(id) {
  const cfg = state.providers?.providers?.[id];
  if (!cfg) { // providers endpoint unavailable (static preview): show setup guidance instead of a dead page
    note("Sign-in is not available in this preview. Use sample bookmarks or drop a file.", true);
    return;
  }
  if (!cfg.configured) { openSetup(id); return; }
  location.assign(`/api/auth/${encodeURIComponent(id)}/start`);
}

async function loadAuth() {
  const [prov, sess] = await Promise.all([api("/api/auth/providers").catch(() => null), api("/api/auth/session").catch(() => null)]);
  state.providers = prov?.ok ? prov.json : null;
  state.session = sess?.ok ? sess.json : null;
  renderProviders();
  renderIdentity();
}

function renderIdentity() {
  const box = $("#ident");
  // Library ownership: signed-in accounts attach to the active local library explicitly; conflicts are choices, never merges.
  renderOwnership(box, state.session, {
    say: (m) => say(m),
    onChange: async () => {
      const sess = await api("/api/auth/session").catch(() => null);
      state.session = sess?.ok ? sess.json : null;
      renderProviders(); renderIdentity(); renderConnectors();
    },
  });
  renderConnectors();
}

function renderConnectors() {
  const x = state.session?.connections?.x, gh = state.session?.connections?.github;
  $("#x-connected").hidden = !x; $("#x-guest").hidden = Boolean(x);
  if (x) $("#x-line").textContent = `Connected as ${x.handle ? `@${String(x.handle).replace(/^@/, "")}` : x.name ?? "X"}.`;
  $("#gh-connected").hidden = !gh; $("#gh-guest").hidden = Boolean(gh);
  if (gh) $("#gh-line").textContent = `Connected as ${gh.handle ?? gh.name ?? "GitHub"}.`;
  // Google sign-in alone does not grant YouTube: import only once the read-only scope is authorized.
  const g = state.session?.connections?.google;
  const ytReady = Boolean(g) && g.authorized !== false;
  $("#yt-connected").hidden = !ytReady; $("#yt-guest").hidden = ytReady;
  if (ytReady) $("#yt-line").textContent = `Connected as ${g.name ?? g.handle ?? "Google"}. Read-only YouTube access.`;
  const ytBtn = $("#yt-connect");
  if (ytBtn) ytBtn.textContent = g && !ytReady ? "Allow read-only YouTube access" : "Connect YouTube";
}

function connectYouTube() {
  const cfg = state.providers?.providers?.google;
  if (!cfg) { say("YouTube sign-in is not available in this preview. Drop a Takeout subscriptions.csv instead.", "bad"); return; }
  if (!cfg.configured) { openSetup("google"); return; }
  location.assign(SERVER_IMPORTS.youtube.connect);
}

// ---------- importing ----------
async function save(items, label) {
  if (!items.length) { say(`No bookmarks found in ${label}.`, "bad"); return null; }
  const r = await upsertBookmarks(items);
  say(`${label}: ${r.added} new, ${r.updated} already here. ${r.total} total.`, "good");
  await refresh();
  return r;
}

function renderXProgress() {
  const { pages, total, next, techs } = state.x;
  $("#x-pages").textContent = `Page ${pages} · ${total} imported`;
  $("#x-bar").style.width = `${next ? Math.min(92, pages * 30) : pages ? 100 : 0}%`;
  $("#x-more").hidden = !next;
  $("#x-load").textContent = pages ? "Import again" : "Import bookmarks";
  const chips = $("#x-chips");
  chips.replaceChildren(...Object.entries(techs).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([id, n]) => Object.assign(document.createElement("span"), { className: "chip", textContent: `${TECH_NAME.get(id) ?? id} ${n}` })));
}

async function importX(more) {
  const err = $("#x-err"); err.hidden = true;
  const btns = [$("#x-load"), $("#x-more")]; btns.forEach((b) => (b.disabled = true));
  say("Fetching X bookmarks…");
  try {
    const r = await api("/api/import/x", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ maxPages: 3, paginationToken: more ? state.x.next : null }) });
    if (!r.ok || !r.json?.ok) {
      const code = r.json?.error ?? "X_API_ERROR";
      err.textContent = IMPORT_ERRORS[code] ?? r.json?.message ?? "X import failed.";
      err.hidden = false; say("", ""); return;
    }
    const j = r.json;
    if (!more) state.x = { pages: 0, total: 0, next: null, techs: {} };
    state.x.pages += j.pagesFetched; state.x.total += j.items.length; state.x.next = j.nextToken;
    for (const it of j.items) state.x.techs[it.technique] = (state.x.techs[it.technique] ?? 0) + 1;
    renderXProgress();
    await save(j.items, "X bookmarks");
  } catch { err.textContent = "Could not reach the import service."; err.hidden = false; }
  finally { btns.forEach((b) => (b.disabled = false)); $("#x-more").hidden = !state.x.next; }
}

async function importGitHub(more) {
  const err = $("#gh-err"); err.hidden = true;
  const btns = [$("#gh-load"), $("#gh-more")]; btns.forEach((b) => (b.disabled = true));
  say("Fetching GitHub stars…");
  try {
    const r = await api("/api/import/github", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ maxPages: 3, page: more ? state.gh.next : 1 }) });
    if (!r.ok || !r.json?.ok) { err.textContent = r.json?.message ?? "GitHub import failed."; err.hidden = false; say(""); return; }
    if (!more) state.gh = { total: 0, next: null };
    state.gh.total += r.json.items.length; state.gh.next = r.json.nextPage;
    $("#gh-pages").textContent = `${state.gh.total} imported`;
    await save(r.json.items, "GitHub stars");
  } catch { err.textContent = "Could not reach the import service."; err.hidden = false; }
  finally { btns.forEach((b) => (b.disabled = false)); $("#gh-more").hidden = !state.gh.next; }
}

async function importYouTube(more) {
  const err = $("#yt-err"); err.hidden = true;
  const btns = [$("#yt-load"), $("#yt-more")]; btns.forEach((b) => (b.disabled = true));
  say("Fetching YouTube subscriptions…");
  try {
    const { upsertGraph } = await import("./bookmark-store.js");
    const res = await SERVER_IMPORTS.youtube.run(more ? state.yt.next : null, { upsertGraph, upsertBookmarks });
    if (!res.ok) {
      err.textContent = res.message; err.hidden = false; say("");
      if (res.status === 401 || res.status === 403) { const a = Object.assign(document.createElement("a"), { href: res.connect ?? SERVER_IMPORTS.youtube.connect, textContent: " Reconnect with read-only access" }); err.append(a); }
      return;
    }
    if (!more) state.yt = { total: 0, next: null };
    state.yt.total += res.n; state.yt.next = res.next;
    $("#yt-pages").textContent = `${state.yt.total} channels followed`;
    say(batchLine("youtube", res, state.yt.total), "good", res);
    await refresh();
  } catch { err.textContent = "Could not reach the import service."; err.hidden = false; }
  finally { btns.forEach((b) => (b.disabled = false)); $("#yt-more").hidden = !state.yt.next; }
}

// Every drop and paste goes through the Import Sheet engine, which refuses private relationship data first.
async function readFiles(files, kind) {
  if (kind === "x") {
    const refused = files.some((f) => detectPrivateImport("", { name: f.name }));
    if (refused) { say(LEAK_MESSAGE, "bad"); return; }
    const all = [];
    for (const f of files) {
      if (f.size > 25e6) { say(`${f.name} is over 25 MB.`, "bad"); continue; }
      const text = await f.text();
      if (detectPrivateImport(text, { name: f.name })) { say(LEAK_MESSAGE, "bad"); return; }
      all.push(...normalizeXExport(text));
    }
    await save(all, files.length === 1 ? files[0].name : `${files.length} files`);
    return;
  }
  const s = summarizeResults(await ingestFiles(files, { sourceApp: "browser" }));
  say(s.message, s.ok ? "good" : "bad", s);
  await refresh();
}

function wireDrop(zone, input, kind) {
  const handle = (files) => readFiles([...files], kind).catch(() => say("Could not read that file.", "bad"));
  input.addEventListener("change", () => { if (input.files?.length) handle(input.files); input.value = ""; });
  zone.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); input.click(); } });
  zone.addEventListener("click", (e) => { if (e.target !== input) { e.preventDefault(); input.click(); } });
  for (const ev of ["dragenter", "dragover"]) zone.addEventListener(ev, (e) => { e.preventDefault(); zone.classList.add("over"); });
  for (const ev of ["dragleave", "drop"]) zone.addEventListener(ev, () => zone.classList.remove("over"));
  zone.addEventListener("drop", (e) => { e.preventDefault(); if (e.dataTransfer?.files?.length) handle(e.dataTransfer.files); });
}

async function importSamples() {
  const r = await loadSample();
  say(r.message, "good");
  await refresh();
  $("#import").scrollIntoView({ behavior: "smooth", block: "start" });
}

async function reloadTrendingDemo() {
  const res = await seedTrendingDemoIfEmpty({ getSummary, upsertBookmarks, upsertGraph }, { force: true });
  say(`Loaded ${res.bookmarks} trending UI/UX references and ${res.follows} followed makers. Click any card to inspect it in the Atlas.`, "good");
  await refresh();
  $("#trending")?.scrollIntoView({ behavior: "smooth", block: "start" });
}

// ---------- trending showcase / library cards ----------
function opOf(b) {
  return b.op ?? TECH_OP.get(b.technique) ?? null;
}

function tile(b) {
  const li = document.createElement("li"); li.className = "tile"; li.dataset.src = b.sourceApp; li.dataset.id = b.id;
  if (opOf(b)) li.dataset.op = opOf(b);
  const atlasHref = `/atlas?focus=${encodeURIComponent(b.id)}`;
  const cardLink = document.createElement("a"); cardLink.className = "tile-open"; cardLink.href = atlasHref;
  const art = document.createElement("div"); art.className = "art";
  const q = document.createElement("q"); q.textContent = (b.text || b.title || "").slice(0, 140); art.append(q);
  if (b.thumb && /^https:/.test(b.thumb)) {
    const img = document.createElement("img"); img.loading = "lazy"; img.decoding = "async"; img.alt = b.title ?? ""; img.referrerPolicy = "no-referrer"; img.src = b.thumb;
    img.addEventListener("error", () => img.remove());
    art.append(img);
  }
  const meta = document.createElement("div"); meta.className = "meta";
  const top = document.createElement("div"); top.className = "tile-top";
  const tech = document.createElement("span"); tech.className = "tech"; tech.textContent = TECH_NAME.get(b.technique) ?? b.technique;
  const opTag = document.createElement("span"); opTag.className = "op-tag"; opTag.textContent = OP_NAME.get(opOf(b)) ?? "";
  top.append(tech, opTag);
  const ttl = document.createElement("h3"); ttl.className = "tile-title"; ttl.textContent = b.title || (b.text || "").slice(0, 80);
  const noteText = document.createElement("p"); noteText.className = "tile-note"; noteText.textContent = (b.text || "").slice(0, 130);
  meta.append(top, ttl);
  if (b.text && b.text !== b.title) meta.append(noteText);
  cardLink.append(art, meta);
  const foot = document.createElement("div"); foot.className = "tile-foot";
  const who = document.createElement("span"); who.className = "who"; who.textContent = b.author ? `@${b.author}` : "";
  const badges = document.createElement("div"); badges.className = "badges";
  for (const t of [b.sourceApp, b.demo ? "trending" : b.sample ? "sample" : null].filter(Boolean)) {
    badges.append(Object.assign(document.createElement("span"), { textContent: t }));
  }
  foot.append(who, badges);
  if (b.url && /^https?:\/\//i.test(b.url)) {
    const ext = document.createElement("a");
    ext.className = "tile-ext"; ext.href = b.url; ext.target = "_blank"; ext.rel = "noopener noreferrer";
    ext.title = "Open original source"; ext.setAttribute("aria-label", `Open ${b.title || "source"} in a new tab`);
    ext.textContent = "Source ↗";
    foot.append(ext);
  }
  li.append(cardLink, foot);
  return li;
}

function renderOpFilter(list) {
  const bar = $("#op-filter");
  if (!bar) return;
  if (!list.length) { bar.replaceChildren(); return; }
  const counts = new Map();
  for (const b of list) {
    const o = opOf(b);
    if (o) counts.set(o, (counts.get(o) ?? 0) + 1);
  }
  const defs = [{ id: "all", name: "All", n: list.length }, ...OPERATIONS.filter((o) => counts.has(o.id)).map((o) => ({ id: o.id, name: o.name, n: counts.get(o.id) }))];
  if (state.op !== "all" && !counts.has(state.op)) state.op = "all";
  bar.replaceChildren(...defs.map((d) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `op-pill${state.op === d.id ? " on" : ""}`;
    btn.dataset.op = d.id;
    btn.setAttribute("role", "tab");
    btn.setAttribute("aria-selected", String(state.op === d.id));
    btn.textContent = `${d.name} (${d.n})`;
    btn.addEventListener("click", () => { state.op = d.id; renderOpFilter(state.items); renderStrip(); });
    return btn;
  }));
}

function renderStrip() {
  const strip = $("#strip");
  const filtered = state.op === "all" ? state.items : state.items.filter((b) => opOf(b) === state.op);
  strip.replaceChildren(...filtered.slice(0, 24).map(tile));
}

// Saves and follows are counted apart: a follows-only import must not read as "0 imported".
function renderCounts(sum) {
  const saved = sum?.saved ?? 0, follows = sum?.follows ?? 0;
  $("#count-n").textContent = String(saved);
  $("#count-f").textContent = String(follows);
  $("#count-pill").title = countsLine(sum) + " on this device";
  $("#count-pill").href = !saved && follows ? MAKERS_HREF : "/atlas";
  return { saved, follows };
}

async function refresh() {
  const list = await listBookmarks();
  state.items = list;
  const { saved, follows } = renderCounts(await getSummary());
  renderOpFilter(list);
  renderStrip();
  const isEmpty = list.length === 0 && follows === 0;
  $("#strip-empty").hidden = !isEmpty;
  const reloadBtn = $("#reload-demo");
  if (reloadBtn) reloadBtn.hidden = !isEmpty;
  $("#clear").disabled = $("#export").disabled = saved + follows === 0;
  const cta = $("#open-atlas");
  cta.setAttribute("aria-disabled", String(saved + follows === 0));
  cta.href = !saved && follows ? MAKERS_HREF : "/atlas";
  cta.textContent = !saved && follows ? "Open your makers in Radial Taste Atlas →" : "Open in Radial Taste Atlas →";
}

async function download() {
  const blob = new Blob([await exportJson()], { type: "application/json" });
  const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(blob), download: "taste-atlas-bookmarks.json" });
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

// ---------- video ----------
function initVideo() {
  const v = $("#demo"), play = $("#v-play"), mute = $("#v-mute");
  v.muted = true;
  const p = v.play?.(); if (p?.catch) p.catch(() => { play.textContent = "Play"; play.setAttribute("aria-label", "Play video"); });
  play.addEventListener("click", () => { if (v.paused) v.play().catch(() => {}); else v.pause(); });
  v.addEventListener("play", () => { play.textContent = "Pause"; play.setAttribute("aria-label", "Pause video"); });
  v.addEventListener("pause", () => { play.textContent = "Play"; play.setAttribute("aria-label", "Play video"); });
  mute.addEventListener("click", () => {
    v.muted = !v.muted; mute.textContent = v.muted ? "Unmute" : "Mute"; mute.setAttribute("aria-label", v.muted ? "Unmute video" : "Mute video"); mute.setAttribute("aria-pressed", String(!v.muted));
    if (!v.muted && v.paused) v.play().catch(() => {});
  });
  // video file may be absent in a local preview: keep the poster, hide controls
  v.addEventListener("error", () => { $("#vctl").hidden = true; }, true);
  const src = v.querySelector("source"); src?.addEventListener("error", () => { $("#vctl").hidden = true; });
}

// ---------- query params from the OAuth callback ----------
function handleQuery() {
  const q = new URLSearchParams(location.search);
  const connected = q.get("connected"), authError = q.get("auth_error"), setup = q.get("setup");
  if (connected) say(`Connected ${connected === "google" ? "Google" : connected}. Import below.`, "good");
  if (connected === "youtube" || connected === "google") state.pendingYouTube = connected === "youtube";
  if (authError) note(AUTH_ERRORS[authError] ?? `Sign-in failed (${authError}).`, true);
  if (setup) state.pendingSetup = setup;
  if (connected || authError || setup) history.replaceState(null, "", `${location.pathname}${location.hash}`);
}

function init() {
  initTheme();
  initVideo();
  renderCounts(cachedSummary());

  for (const b of $$(".prov")) b.addEventListener("click", () => startSignIn(b.dataset.provider));
  for (const b of $$("[data-provider].btn")) b.addEventListener("click", () => startSignIn(b.dataset.provider));
  $("#setup-close").addEventListener("click", () => { $("#setup").hidden = true; });
  $("#setup-copy").addEventListener("click", async (e) => {
    const t = $("#setup-cb").textContent;
    try { await navigator.clipboard.writeText(t); e.target.textContent = "Copied"; } catch { const r = document.createRange(); r.selectNodeContents($("#setup-cb")); getSelection().removeAllRanges(); getSelection().addRange(r); e.target.textContent = "Select + copy"; }
    setTimeout(() => (e.target.textContent = "Copy"), 1600);
  });
  $("#setup-sample").addEventListener("click", importSamples);
  $("#x-sample").addEventListener("click", importSamples);
  $("#x-load").addEventListener("click", () => importX(false));
  $("#x-more").addEventListener("click", () => importX(true));
  $("#gh-load").addEventListener("click", () => importGitHub(false));
  $("#gh-more").addEventListener("click", () => importGitHub(true));
  $("#yt-connect").addEventListener("click", connectYouTube);
  $("#yt-load").addEventListener("click", () => importYouTube(false));
  $("#yt-more").addEventListener("click", () => importYouTube(true));
  wireDrop($("#yt-drop"), $("#yt-file"), "browser");
  $("#b-leak").textContent = LEAK_MESSAGE;
  wireDrop($("#x-drop"), $("#x-file"), "x");
  wireDrop($("#b-drop"), $("#b-file"), "browser");
  const pastePreview = mountPastePreview($("#b-text"));
  $("#b-paste").addEventListener("click", async () => {
    const r = await ingestText($("#b-text").value, { sourceApp: "browser", platform: pastePreview.platform() });
    say(r.message, r.ok ? "good" : "bad", r);
    if (r.ok) { $("#b-text").value = ""; pastePreview.reset(); await refresh(); }
  });
  $("#export").addEventListener("click", download);
  $("#reload-demo")?.addEventListener("click", reloadTrendingDemo);
  $("#empty-reload")?.addEventListener("click", reloadTrendingDemo);
  $("#clear").addEventListener("click", async () => { if (!confirm("Remove every save and follow from this browser?")) return; setDemoDismissed(true); await clearAll(); state.op = "all"; state.x = { pages: 0, total: 0, next: null, techs: {} }; state.yt = { total: 0, next: null }; renderXProgress(); $("#yt-pages").textContent = "0 channels followed"; say("Library cleared. Reload the trending UI/UX demo or drop your own bookmarks anytime."); await refresh(); });
  $("#roadmap").replaceChildren(...roadmapConnectors().map((c) => Object.assign(document.createElement("li"), { textContent: c.label, title: c.blurb })));

  handleQuery();
  seedTrendingDemoIfEmpty({ getSummary, upsertBookmarks, upsertGraph })
    .catch(() => null)
    .finally(() => refresh().then(() => getSummary().catch(() => {})));
  addEventListener("taste:bookmarks-changed", (e) => { renderCounts(e.detail); });
  addEventListener("taste:graph-changed", () => { refresh().catch(() => {}); });
  loadAuth().then(() => {
    if (state.pendingSetup && state.providers?.providers?.[state.pendingSetup]) openSetup(state.pendingSetup);
    const g = state.session?.connections?.google;
    if (state.pendingYouTube && g && g.authorized !== false) importYouTube(false);
  });
  // keep the theme in step when the atlas tab changes it
  addEventListener("storage", (e) => { if (e.key === THEME_KEY) try { const t = JSON.parse(e.newValue); if (t === "light" || t === "dark") applyTheme(t); } catch { /* ignore */ } });
}
init();
