// The one Focus Drawer: a single panel that shows a saved item, a maker or a project, from the Atlas and from the Library.
// It is the only overlay besides the Import Sheet (nav.js OVERLAYS), so opening something else replaces its content instead
// of stacking another layer.
//
// Privacy contract: everything shown here is a public fact (a saved URL, a public profile, a repo you can open, your own
// follow, your own project). `buildFocus` copies an explicit whitelist of fields, so even if a private field ever rode along
// on an entity or bookmark it cannot reach the screen. There is no warm-intro, mutual-relationship, outreach or inference
// surface in this file.
//
// `buildFocus` is pure (node-testable). `mountFocusDrawer` is the DOM half and is a no-op (returns null) under ?film=1.

import { libraryRows, makerIndex, relatedWorks, collectionsOf, tidyCollections } from "./library-model.js";
import { ME } from "./entities.js";
import { handoffText } from "./handoff.js";
import { isFilm } from "./shell-state.js";

const text = (v) => (v == null ? "" : String(v));
const https = (u) => { try { const x = new URL(String(u)); return x.protocol === "https:" ? x.href : ""; } catch { return ""; } };
const one = (v, n = 140) => text(v).replace(/\s+/g, " ").trim().slice(0, n);
const PLATFORM = { x: "X", github: "GitHub", youtube: "YouTube", web: "Web", google: "Google", apple: "Apple" };
export const platformLabel = (p) => PLATFORM[p] ?? (p ? text(p) : "Web");

const brief = (r) => (r ? { id: r.id, title: r.title, technique: r.technique ?? null, maker: r.maker ?? null, source: r.source ?? "" } : null);

// ---------------------------------------------------------------- public open-source context

// Top-level github.com paths that are site pages, not owners.
const GH_RESERVED = new Set(["about", "apps", "codespaces", "collections", "contact", "customer-stories", "enterprise", "events", "explore", "features", "gist", "issues", "join", "login", "marketplace", "new", "notifications", "organizations", "orgs", "pricing", "pulls", "search", "security", "sessions", "settings", "site", "sponsors", "stars", "topics", "trending", "users", "watching"]);
// Repo sub-pages that still unambiguously name one repo; anything else under owner/repo/… is not treated as a repo link.
const GH_SUBPAGES = new Set(["issues", "pull", "pulls", "tree", "blob", "releases", "commits", "commit", "wiki", "discussions", "actions", "stargazers", "forks", "tags", "branches"]);
const GH_OWNER = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/;
const GH_REPO = /^[A-Za-z0-9._-]{1,100}$/;

/**
 * Canonical GitHub repo links from a URL, or null. Only `https://github.com/<owner>/<repo>` (optionally `www.`, a trailing
 * slash, `.git`, or a known repo sub-page) counts. Profiles, org pages, site pages, lookalike hosts (github.com.evil.example,
 * notgithub.com), userinfo/port tricks and non-https are all rejected. Links are built from owner/repo only, never from
 * the rest of the input, and are deterministic: nothing is fetched to confirm the pages exist.
 */
export function githubRepoLinks(input) {
  let u;
  try { u = new URL(String(input)); } catch { return null; }
  if (u.protocol !== "https:" || u.username || u.password || (u.port && u.port !== "443")) return null;
  const host = u.hostname.toLowerCase();
  if (host !== "github.com" && host !== "www.github.com") return null;
  const parts = u.pathname.split("/").filter(Boolean);
  if (parts.length < 2 || (parts.length > 2 && !GH_SUBPAGES.has(parts[2].toLowerCase()))) return null;
  const owner = parts[0];
  const name = parts[1].replace(/\.git$/i, "");
  if (!GH_OWNER.test(owner) || GH_RESERVED.has(owner.toLowerCase()) || !GH_REPO.test(name) || name === "." || name === "..") return null;
  const base = `https://github.com/${owner}/${name}`;
  return {
    owner, name, key: `${owner}/${name}`.toLowerCase(), label: `${owner}/${name}`,
    links: [
      { label: "Repo", url: base },
      { label: "Issues", url: `${base}/issues` },
      { label: "Pull requests", url: `${base}/pulls` },
      { label: "Contributing", url: `${base}/blob/HEAD/CONTRIBUTING.md` },
    ],
  };
}

/** What kind of thing is this id? "project" | "maker" | "artifact" | null. */
export function kindOfFocus(id, { bookmarks = [], entities = [], projects = [] } = {}) {
  const k = text(id);
  if (!k) return null;
  if (projects.some((p) => p.id === k) || k.startsWith("project:")) return projects.some((p) => p.id === k) ? "project" : null;
  if (entities.some((e) => e.id === k)) return "maker";
  if (bookmarks.some((b) => text(b.id) === k)) return "artifact";
  return null;
}

/** Build the display model for one focus id from the loaded data. Returns null for an unknown id. */
export function buildFocus(id, data = {}) {
  const { bookmarks = [], entities = [], edges = [], projects = [], identities = [] } = data;
  const kind = kindOfFocus(id, { bookmarks, entities, projects });
  if (!kind) return null;
  const rows = libraryRows({ bookmarks, projects: [], entities, edges });
  const byId = new Map(entities.map((e) => [e.id, e]));
  const makers = makerIndex(entities, edges);
  const savedIds = new Set(bookmarks.map((b) => text(b.id)));

  const projectsFor = (refIds) => projects
    .filter((p) => {
      const refs = new Set([...(p.inspiredBy ?? []), ...edges.filter((e) => e.kind === "inspired_by" && e.src === p.id).map((e) => e.dst), ...(p.draftRefs ?? []).map((d) => d.ref_id)]);
      return refIds.some((r) => refs.has(r));
    })
    .map((p) => ({ id: p.id, title: one(p.title), updatedAt: text(p.updatedAt) }));

  // Public GitHub repos this maker is tied to in the user's OWN library: repos they maintain (graph edges) and saved/starred
  // items attributed to them whose URL is a canonical repo. Deduped by owner/repo. No lookups: pure URL parsing.
  const ossReposFor = (makerId) => {
    if (!makerId) return [];
    const seen = new Map();
    const add = (url, savedId) => {
      const r = githubRepoLinks(url);
      if (!r) return;
      const cur = seen.get(r.key);
      if (cur) { if (savedId && !cur.savedId) cur.savedId = savedId; return; }
      seen.set(r.key, { key: r.key, label: r.label, links: r.links, savedId: savedId ?? null });
    };
    for (const x of edges) if (x.kind === "maintains" && x.src === makerId) add(byId.get(x.dst)?.url);
    for (const r of rows) if (r.makerId === makerId) add(bookmarks.find((b) => text(b.id) === r.id)?.url, r.id);
    return [...seen.values()];
  };

  if (kind === "artifact") {
    const b = bookmarks.find((x) => text(x.id) === text(id));
    const row = rows.find((r) => r.id === text(id));
    const rel = relatedWorks(rows, row);
    const maker = makers.get(text(id)) ?? null;
    const ownRepo = githubRepoLinks(b.url);
    const ossRepos = ossReposFor(maker?.id ?? "");
    if (ownRepo && !ossRepos.some((r) => r.key === ownRepo.key)) ossRepos.unshift({ key: ownRepo.key, label: ownRepo.label, links: ownRepo.links, savedId: text(id) });
    const projs = projectsFor([text(id)]);
    return {
      kind: "artifact", id: text(id), title: one(b.title || b.text || b.url || id, 160),
      text: one(b.text, 280), thumb: b.thumb ? text(b.thumb) : null, technique: b.technique ?? null,
      url: https(b.url), source: b.sourceApp ?? b.source ?? "", savedAt: text(b.importedAt ?? b.createdAt ?? ""),
      maker: maker ? { id: maker.id, label: one(maker.label ?? maker.handle ?? maker.id), platform: maker.platform ?? "" } : null,
      related: { sameMaker: rel.sameMaker.map(brief), sameTechnique: rel.sameTechnique.map(brief) },
      collections: collectionsOf(b), projects: projs,
      oss: { repos: ossRepos, projects: projs, otherWorks: rel.sameMaker.map(brief) },
    };
  }

  if (kind === "maker") {
    const e = byId.get(text(id));
    const mine = identities.filter((i) => i.entity_id === e.id);
    const seen = new Set();
    const profiles = [];
    const addProfile = (url, platform, label) => { const u = https(url); if (u && !seen.has(u)) { seen.add(u); profiles.push({ url: u, platform: platform ?? "", label: label || platformLabel(platform) }); } };
    addProfile(e.url, e.platform, platformLabel(e.platform));
    for (const i of mine) addProfile(i.proof_url, i.platform, platformLabel(i.platform));
    const saved = rows.filter((r) => r.makerId === e.id).map(brief);
    const repos = edges
      .filter((x) => x.kind === "maintains" && x.src === e.id)
      .map((x) => byId.get(x.dst))
      .filter((r) => r && https(r.url))
      .map((r) => ({ id: r.id, label: one(r.label ?? r.handle ?? r.id), url: https(r.url), kind: r.kind, platform: r.platform ?? "" }));
    const savedRefIds = rows.filter((r) => r.makerId === e.id).map((r) => r.id);
    const makerProjects = projectsFor([e.id, ...savedRefIds]);
    return {
      kind: "maker", id: e.id, entityKind: e.kind, label: one(e.label ?? e.handle ?? e.id), platform: e.platform ?? "", handle: one(e.handle, 80),
      url: https(e.url), profiles, repos,
      following: edges.some((x) => x.kind === "follows" && x.src === ME && x.dst === e.id),
      saved, projects: makerProjects,
      oss: { repos: ossReposFor(e.id), projects: makerProjects, otherWorks: saved },
    };
  }

  const p = projects.find((x) => x.id === text(id));
  const inspirations = [];
  const seenIns = new Set();
  const pushIns = (refId, evidence, provenance) => {
    if (seenIns.has(refId)) return;
    seenIns.add(refId);
    const art = bookmarks.find((b) => text(b.id) === refId);
    const ent = byId.get(refId);
    const mk = art ? makers.get(refId) ?? null : null;
    inspirations.push({
      id: refId, kind: art ? "artifact" : ent ? "entity" : "missing",
      label: one(art ? art.title || art.text || art.url || refId : ent ? ent.label ?? ent.handle ?? refId : refId),
      evidence_url: https(evidence), provenance: provenance ?? "user_asserted",
      makerId: art ? mk?.id ?? null : ent ? ent.id : null, makerLabel: art ? (mk ? one(mk.label ?? mk.handle ?? mk.id) : null) : null,
    });
  };
  for (const e of edges) if (e.kind === "inspired_by" && e.src === p.id) pushIns(e.dst, e.evidence_url, e.provenance);
  for (const r of p.inspiredBy ?? []) pushIns(r, savedIds.has(r) ? bookmarks.find((b) => text(b.id) === r)?.url : byId.get(r)?.url, "user_asserted");
  return {
    kind: "project", id: p.id, title: one(p.title), notes: text(p.notes).slice(0, 4000), repoUrl: https(p.repoUrl), liveUrl: https(p.liveUrl),
    collections: tidyCollections(p.collections), inspirations,
    draftRefs: (p.draftRefs ?? []).map((d) => ({ ref_id: text(d.ref_id), ref_kind: d.ref_kind ?? "", title: one(d.title), note: one(d.note, 280) })),
    updatedAt: text(p.updatedAt),
  };
}

// ---------------------------------------------------------------- DOM

const CSS = `
#ta-focus{position:fixed;top:0;right:0;bottom:0;width:min(400px,100vw);z-index:65;display:none;flex-direction:column;box-sizing:border-box;
 background:var(--panel,#14161a);color:var(--ink,#e8e6e1);border-left:1px solid var(--line2,#2a2d33);box-shadow:-12px 0 32px rgba(0,0,0,.35);
 font:13px/1.45 "Instrument Sans",system-ui,sans-serif;overflow:hidden}
#ta-focus.on{display:flex}
#ta-focus *{box-sizing:border-box;min-width:0}
#ta-focus .fd-head{display:flex;align-items:center;gap:8px;padding:12px 14px;border-bottom:1px solid var(--line,#23262b);flex:none}
#ta-focus .fd-kind{font:10.5px "IBM Plex Mono",ui-monospace,monospace;letter-spacing:.08em;text-transform:uppercase;color:var(--mute,#8a8d93);flex:1}
#ta-focus .fd-x{min-width:36px;min-height:36px;border:1px solid var(--line2,#2a2d33);background:transparent;color:inherit;border-radius:8px;cursor:pointer;font-size:16px}
#ta-focus .fd-body{flex:1;overflow-y:auto;overflow-x:hidden;padding:14px;display:flex;flex-direction:column;gap:14px;overflow-wrap:anywhere}
#ta-focus h2{margin:0;font:400 24px/1.15 "Instrument Serif",Georgia,serif}
#ta-focus h3{margin:0 0 6px;font:10.5px "IBM Plex Mono",ui-monospace,monospace;letter-spacing:.08em;text-transform:uppercase;color:var(--mute,#8a8d93)}
#ta-focus img.fd-thumb{width:100%;max-height:200px;object-fit:cover;border-radius:8px;border:1px solid var(--line,#23262b)}
#ta-focus p{margin:0;color:var(--ink,#e8e6e1)}
#ta-focus .fd-mute{color:var(--mute,#8a8d93)}
#ta-focus .fd-row{display:flex;flex-wrap:wrap;gap:6px;align-items:center}
#ta-focus a,#ta-focus .fd-link{color:var(--acc,#c8a15a);text-decoration:none;background:none;border:0;padding:0;font:inherit;cursor:pointer;text-align:left}
#ta-focus a:hover,#ta-focus .fd-link:hover{text-decoration:underline}
#ta-focus .fd-chip,#ta-focus .fd-btn{display:inline-flex;align-items:center;gap:6px;min-height:32px;padding:4px 10px;border-radius:999px;border:1px solid var(--line2,#2a2d33);background:transparent;color:var(--ink,#e8e6e1);font:inherit;cursor:pointer;max-width:100%}
#ta-focus .fd-btn{border-radius:8px}
#ta-focus .fd-btn.pri{background:var(--acc,#c8a15a);border-color:var(--acc,#c8a15a);color:var(--bg,#0e0f11)}
#ta-focus .fd-btn.danger{border-color:#b4534a;color:#e0847b}
#ta-focus .fd-chip[aria-pressed="true"]{border-color:var(--acc,#c8a15a);color:var(--acc,#c8a15a)}
#ta-focus input,#ta-focus textarea,#ta-focus select{width:100%;min-height:36px;padding:6px 10px;border-radius:8px;border:1px solid var(--line2,#2a2d33);background:var(--bg,#0e0f11);color:inherit;font:inherit}
#ta-focus textarea{min-height:72px;resize:vertical}
#ta-focus .fd-form{display:flex;flex-direction:column;gap:8px}
#ta-focus .fd-list{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:6px}
#ta-focus .fd-item{display:flex;gap:8px;align-items:baseline;justify-content:space-between;border-bottom:1px solid var(--line,#23262b);padding-bottom:6px}
#ta-focus .fd-msg{min-height:1em;color:var(--mute,#8a8d93);font-size:12px}
#ta-focus .fd-sec{display:flex;flex-direction:column}
@media (max-width:640px){#ta-focus{width:100vw;border-left:0}#ta-focus .fd-x,#ta-focus .fd-chip,#ta-focus .fd-btn{min-height:44px}#ta-focus input,#ta-focus select{min-height:44px}}
`;

function el(doc, tag, attrs = {}, ...kids) {
  const n = doc.createElement(tag);
  for (const [k, v] of Object.entries(attrs ?? {})) {
    if (v == null || v === false) continue;
    if (k === "text") n.textContent = v;
    else if (k.startsWith("on") && typeof v === "function") n.addEventListener(k.slice(2), v);
    else n.setAttribute(k, v === true ? "" : v);
  }
  for (const kid of kids.flat()) if (kid != null && kid !== false) n.append(kid.nodeType ? kid : doc.createTextNode(String(kid)));
  return n;
}

/**
 * Mount the drawer. `shell` is the shared state from shell-state.js; `store` is bookmark-store.js (or a test double).
 * Returns { open(id), close(), refresh(), get current } or null under ?film=1.
 */
export function mountFocusDrawer({ shell, store, doc = globalThis.document } = {}) {
  if (!doc || !shell || isFilm(doc.defaultView?.location?.search ?? globalThis.location?.search ?? "")) return null;
  if (doc.getElementById("ta-focus")) return doc.getElementById("ta-focus").__api ?? null;

  if (!doc.getElementById("ta-focus-css")) doc.head.append(el(doc, "style", { id: "ta-focus-css", text: CSS }));
  const kindLabel = el(doc, "span", { class: "fd-kind", text: "Focus" });
  const closeBtn = el(doc, "button", { type: "button", class: "fd-x", "aria-label": "Close focus panel", text: "×", onclick: () => close() });
  const body = el(doc, "div", { class: "fd-body" });
  const panel = el(doc, "aside", { id: "ta-focus", role: "dialog", "aria-label": "Focus", "aria-modal": "false" }, el(doc, "div", { class: "fd-head" }, kindLabel, closeBtn), body);
  doc.body.append(panel);

  let data = { bookmarks: [], entities: [], edges: [], projects: [], identities: [] };
  let model = null;
  let opener = null;
  let msg = "";
  let seq = 0;

  const go = (id) => shell.set({ focus: id }, { push: true });
  const say = (m) => { msg = m; const n = body.querySelector(".fd-msg"); if (n) n.textContent = m; };

  async function load() {
    const my = ++seq;
    const [g, projects, identities] = await Promise.all([store.loadGraph(), store.listProjects(), store.listIdentities()]);
    if (my !== seq) return;
    data = { bookmarks: g.bookmarks ?? [], entities: g.entities ?? [], edges: g.edges ?? [], projects: projects ?? [], identities: identities ?? [] };
  }

  const mutate = async (fn, ok) => {
    try { const r = await fn(); await load(); render(); if (ok) say(ok(r)); return r; } catch (e) { say(e?.message || "Could not save that."); return null; }
  };

  const heading = (t) => el(doc, "h3", { text: t });
  const link = (url, label) => el(doc, "a", { href: url, target: "_blank", rel: "noopener noreferrer", text: label });
  const linkBtn = (label, id) => el(doc, "button", { type: "button", class: "fd-link", onclick: () => go(id), text: label });

  function collectionsEditor(m) {
    const input = el(doc, "input", { type: "text", placeholder: "Add to a collection", "aria-label": "Collection name", maxlength: "40" });
    const add = () => {
      const name = input.value.trim();
      if (!name) return;
      mutate(() => store.setCollections(m.id, [...m.collections, name]), () => `Added to ${name}.`);
    };
    input.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); add(); } });
    return el(doc, "div", { class: "fd-sec" }, heading("Collections"),
      el(doc, "div", { class: "fd-row" },
        m.collections.map((c) => el(doc, "span", { class: "fd-chip" }, c,
          el(doc, "button", { type: "button", class: "fd-link", "aria-label": `Remove ${c}`, text: "×", onclick: () => mutate(() => store.setCollections(m.id, m.collections.filter((x) => x !== c)), () => `Removed ${c}.`) })))),
      el(doc, "div", { class: "fd-row", style: "margin-top:6px" }, input, el(doc, "button", { type: "button", class: "fd-btn", text: "Add", onclick: add })));
  }

  function createProjectForm(m) {
    const input = el(doc, "input", { type: "text", placeholder: "Project title", "aria-label": "New project title", maxlength: "140" });
    const create = () => {
      const title = input.value.trim();
      if (!title) { say("Give the project a title."); input.focus(); return; }
      mutate(async () => {
        const p = await store.saveProject({ title });
        const r = await store.addInspiration(p.id, m.id);
        return { p, r };
      }, ({ p }) => { go(p.id); return ""; });
    };
    input.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); create(); } });
    const existing = data.projects.filter((p) => !m.projects.some((x) => x.id === p.id));
    const select = el(doc, "select", { "aria-label": "Existing project" }, el(doc, "option", { value: "", text: "Add to a project…" }), existing.map((p) => el(doc, "option", { value: p.id, text: one(p.title, 60) })));
    return el(doc, "div", { class: "fd-sec" }, heading("Projects"),
      m.projects.length ? el(doc, "ul", { class: "fd-list" }, m.projects.map((p) => el(doc, "li", { class: "fd-item" }, linkBtn(p.title, p.id)))) : el(doc, "p", { class: "fd-mute", text: m.kind === "maker" ? "No projects inspired by this maker yet." : "Nothing built from this yet." }),
      el(doc, "div", { class: "fd-form", style: "margin-top:8px" },
        el(doc, "div", { class: "fd-row" }, input, el(doc, "button", { type: "button", class: "fd-btn pri", "data-act": "create-project", text: "Create Project from this", onclick: create })),
        existing.length ? el(doc, "div", { class: "fd-row" }, select, el(doc, "button", { type: "button", class: "fd-btn", "data-act": "add-to-project", text: "Add to Project", onclick: () => {
          if (!select.value) { say("Pick a project first."); return; }
          mutate(() => store.addInspiration(select.value, m.id), (r) => (r.status === "draft" ? "Saved as a draft reference (no public URL to cite)." : "Added to the project."));
        } })) : null));
  }

  // "Open Source & Public Context": only public facts from the user's own library. Repo links are canonical github.com URLs
  // built by githubRepoLinks (never fabricated); projects open in this same drawer. Other saves by the maker are listed by the
  // neighbouring "More from this maker" / "Other things you saved" sections (the same data is on `m.oss.otherWorks`).
  function ossSection(m) {
    const o = m.oss;
    if (!o.repos.length && !o.projects.length) {
      return el(doc, "div", { class: "fd-sec", "data-sec": "oss" }, heading("Open Source & Public Context"), el(doc, "p", { class: "fd-mute", text: "No public repos saved for this yet." }));
    }
    return el(doc, "div", { class: "fd-sec", "data-sec": "oss" }, heading("Open Source & Public Context"),
      o.repos.length ? el(doc, "ul", { class: "fd-list", "data-oss": "repos" }, o.repos.map((r) => el(doc, "li", { class: "fd-item", "data-repo": r.key, style: "flex-direction:column;align-items:flex-start;gap:4px" },
        el(doc, "span", {}, r.savedId && r.savedId !== m.id ? linkBtn(r.label, r.savedId) : r.label),
        el(doc, "span", { class: "fd-row" }, r.links.map((l) => link(l.url, l.label)))))) : null,
      o.projects.length ? el(doc, "div", { class: "fd-sec", style: "margin-top:8px" }, el(doc, "span", { class: "fd-mute", text: m.kind === "maker" ? "Your projects inspired by this maker" : "Your projects inspired by this" }),
        el(doc, "ul", { class: "fd-list", "data-oss": "projects" }, o.projects.map((p) => el(doc, "li", { class: "fd-item" }, linkBtn(p.title, p.id))))) : null,
      el(doc, "p", { class: "fd-mute", style: "margin-top:6px;font-size:12px", text: "Public facts from your own library. Nothing here is looked up." }));
  }

  async function copyText(t) {
    try { if (globalThis.navigator?.clipboard?.writeText) { await globalThis.navigator.clipboard.writeText(t); return true; } } catch { /* fall through to the legacy path */ }
    try {
      const ta = el(doc, "textarea", { "aria-hidden": "true", tabindex: "-1", style: "position:fixed;left:-9999px;top:0;opacity:0" });
      ta.value = t;
      doc.body.append(ta);
      ta.select();
      const ok = doc.execCommand?.("copy") ?? false;
      ta.remove();
      return !!ok;
    } catch { return false; }
  }

  // User-triggered only. Copies the single-entity taste-atlas.handoff.v1 JSON for this maker; sends it nowhere.
  function copyMakerId(m) {
    const b = el(doc, "button", { type: "button", class: "fd-btn", "data-act": "copy-maker-id", text: "Copy Maker ID", title: "Copy this maker's public ID as handoff JSON" });
    b.addEventListener("click", async () => {
      let t = "";
      try { t = handoffText([{ id: m.id, kind: m.entityKind, platform: m.platform, handle: m.handle, label: m.label, url: m.url }]); } catch { t = ""; }
      if (!t || !JSON.parse(t).entities.length) { say("This maker has no public ID to copy."); return; }
      const ok = await copyText(t);
      b.dataset.state = ok ? "copied" : "failed";
      b.textContent = ok ? "Copied ✓" : "Copy failed";
      say(ok ? "Copied the maker ID (taste-atlas.handoff.v1)." : "Could not copy. Your browser blocked clipboard access.");
      setTimeout(() => { if (b.isConnected) { b.textContent = "Copy Maker ID"; delete b.dataset.state; } }, 1800);
    });
    return b;
  }

  const workList = (list) => el(doc, "ul", { class: "fd-list" }, list.map((r) => el(doc, "li", { class: "fd-item" }, linkBtn(r.title, r.id), el(doc, "span", { class: "fd-mute", text: r.technique ?? "" }))));

  function artifactView(m) {
    return [
      el(doc, "h2", { text: m.title }),
      m.thumb ? el(doc, "img", { class: "fd-thumb", src: m.thumb, alt: "", loading: "lazy" }) : null,
      m.text && m.text !== m.title ? el(doc, "p", { text: m.text }) : null,
      el(doc, "div", { class: "fd-row" },
        m.technique ? el(doc, "span", { class: "fd-chip", "aria-pressed": "true", text: m.technique }) : null,
        m.url ? link(m.url, "Open source") : el(doc, "span", { class: "fd-mute", text: "No public link saved" })),
      el(doc, "div", { class: "fd-sec" }, heading("Maker"),
        m.maker ? el(doc, "button", { type: "button", class: "fd-chip", "data-act": "maker", onclick: () => go(m.maker.id) }, m.maker.label, el(doc, "span", { class: "fd-mute", text: platformLabel(m.maker.platform) }))
          : el(doc, "p", { class: "fd-mute", text: "Unplaced: no public maker proof was found for this save." })),
      m.related.sameMaker.length ? el(doc, "div", { class: "fd-sec" }, heading("More from this maker"), workList(m.related.sameMaker)) : null,
      m.related.sameTechnique.length ? el(doc, "div", { class: "fd-sec" }, heading(`More ${m.technique ?? "like this"}`), workList(m.related.sameTechnique)) : null,
      ossSection(m),
      collectionsEditor(m),
      createProjectForm(m),
    ];
  }

  function makerView(m) {
    const follow = el(doc, "button", { type: "button", class: "fd-btn" + (m.following ? "" : " pri"), "data-act": "follow", "aria-pressed": String(m.following), text: m.following ? "Following" : "Follow",
      onclick: () => mutate(() => store.setFollow(m.id, !m.following), (r) => (r.status === "no-proof" ? "Can't follow without a public profile link." : r.status === "following" ? "Following." : r.status === "unfollowed" ? "Unfollowed." : "")) });
    return [
      el(doc, "h2", { text: m.label }),
      el(doc, "div", { class: "fd-row" }, el(doc, "span", { class: "fd-chip", text: platformLabel(m.platform) }), m.handle ? el(doc, "span", { class: "fd-mute", text: m.handle }) : null, follow, m.entityKind !== "repo" ? copyMakerId(m) : null),
      m.profiles.length ? el(doc, "div", { class: "fd-sec" }, heading("Public profiles"), el(doc, "ul", { class: "fd-list" }, m.profiles.map((p) => el(doc, "li", { class: "fd-item" }, link(p.url, p.label), el(doc, "span", { class: "fd-mute", text: new URL(p.url).hostname }))))) : el(doc, "p", { class: "fd-mute", text: "No verified public profile link yet." }),
      el(doc, "div", { class: "fd-sec" }, heading("Other things you saved from this maker"), m.saved.length ? workList(m.saved) : el(doc, "p", { class: "fd-mute", text: "Nothing else saved." })),
      ossSection(m),
      m.repos.length ? el(doc, "div", { class: "fd-sec" }, heading("Public repos and channels"), el(doc, "ul", { class: "fd-list" }, m.repos.map((r) => el(doc, "li", { class: "fd-item" }, link(r.url, r.label), el(doc, "span", { class: "fd-mute", text: platformLabel(r.platform) }))))) : null,
      createProjectForm(m),
    ];
  }

  function projectView(m) {
    const title = el(doc, "input", { type: "text", value: m.title, "aria-label": "Project title", maxlength: "140" });
    const notes = el(doc, "textarea", { "aria-label": "Notes", text: m.notes });
    const repo = el(doc, "input", { type: "url", value: m.repoUrl, placeholder: "https://github.com/…", "aria-label": "Repo URL" });
    const live = el(doc, "input", { type: "url", value: m.liveUrl, placeholder: "https://…", "aria-label": "Live URL" });
    const cols = el(doc, "input", { type: "text", value: m.collections.join(", "), placeholder: "comma separated", "aria-label": "Collections" });
    title.value = m.title; notes.value = m.notes; repo.value = m.repoUrl; live.value = m.liveUrl;
    const save = () => {
      if (!title.value.trim()) { say("A project needs a title."); return; }
      mutate(() => store.saveProject({ id: m.id, title: title.value, notes: notes.value, repoUrl: repo.value, liveUrl: live.value, collections: cols.value.split(",") }), () => "Saved.");
    };
    let armed = false;
    const del = el(doc, "button", { type: "button", class: "fd-btn danger", "data-act": "delete-project", text: "Delete project", onclick: () => {
      if (!armed) { armed = true; del.textContent = "Confirm delete"; return; }
      mutate(() => store.deleteProject(m.id), () => { close(); return ""; });
    } });
    return [
      el(doc, "h2", { text: m.title }),
      el(doc, "div", { class: "fd-row" }, m.repoUrl ? link(m.repoUrl, "Repo") : null, m.liveUrl ? link(m.liveUrl, "Live") : null),
      el(doc, "div", { class: "fd-sec" }, heading("Inspired by"),
        m.inspirations.length || m.draftRefs.length ? el(doc, "ul", { class: "fd-list" },
          m.inspirations.map((i) => el(doc, "li", { class: "fd-item", "data-inspiration": i.id },
            el(doc, "span", {}, i.kind === "missing" ? el(doc, "span", { class: "fd-mute", text: `${i.label} (no longer saved)` }) : linkBtn(i.label, i.id),
              i.kind === "artifact" && i.makerId ? [" ", el(doc, "span", { class: "fd-mute", text: "by " }), linkBtn(i.makerLabel ?? "maker", i.makerId)] : null,
              i.evidence_url ? [" ", link(i.evidence_url, "source")] : null),
            el(doc, "button", { type: "button", class: "fd-link", "aria-label": `Remove inspiration ${i.label}`, text: "×", onclick: () => mutate(() => store.removeInspiration(m.id, i.id), () => "Removed.") }))),
          m.draftRefs.map((d) => el(doc, "li", { class: "fd-item", "data-draft": d.ref_id },
            el(doc, "span", { class: "fd-mute", text: `${d.title || d.ref_id} (draft: no public URL)` }),
            el(doc, "button", { type: "button", class: "fd-link", "aria-label": `Remove draft ${d.title}`, text: "×", onclick: () => mutate(() => store.removeInspiration(m.id, d.ref_id), () => "Removed.") })))) : el(doc, "p", { class: "fd-mute", text: "Nothing linked yet. Open a saved item and choose Add to Project." })),
      el(doc, "div", { class: "fd-sec" }, heading("Edit project"),
        el(doc, "div", { class: "fd-form" }, title, notes, repo, live, cols,
          el(doc, "div", { class: "fd-row" }, el(doc, "button", { type: "button", class: "fd-btn pri", "data-act": "save-project", text: "Save", onclick: save }), del))),
    ];
  }

  function render() {
    const id = shell.state.focus;
    model = id ? buildFocus(id, data) : null;
    const showing = !!model;
    panel.classList.toggle("on", showing);
    panel.setAttribute("aria-label", model ? `${model.kind === "maker" ? "Maker" : model.kind === "project" ? "Project" : "Saved item"}: ${model.title ?? model.label}` : "Focus");
    body.replaceChildren();
    if (!model) return;
    kindLabel.textContent = model.kind === "maker" ? "Maker" : model.kind === "project" ? "Project" : "Saved item";
    const parts = model.kind === "maker" ? makerView(model) : model.kind === "project" ? projectView(model) : artifactView(model);
    body.append(...parts.flat().filter(Boolean), el(doc, "div", { class: "fd-msg", "aria-live": "polite", text: msg }));
    body.scrollTop = 0;
  }

  async function sync() {
    const id = shell.state.focus;
    if (id && !panel.classList.contains("on")) opener = doc.activeElement && doc.activeElement !== doc.body ? doc.activeElement : null;
    if (id) await load();
    msg = "";
    render();
    if (id) closeBtn.focus({ preventScroll: true });
    else if (opener && opener.isConnected) { try { opener.focus({ preventScroll: true }); } catch { /* element gone */ } opener = null; }
  }

  function close() { if (shell.state.focus) shell.set({ focus: null }); }

  const unsub = shell.subscribe((s, prev) => { if (s.focus !== prev.focus) sync(); });
  const refresh = async () => {
    if (!shell.state.focus) return;
    if (panel.contains(doc.activeElement) && /^(INPUT|TEXTAREA|SELECT)$/.test(doc.activeElement.tagName)) return;
    await load(); render();
  };
  let queued = false;
  const onChange = () => { if (queued) return; queued = true; (globalThis.requestAnimationFrame ?? setTimeout)(() => { queued = false; refresh(); }); };
  globalThis.addEventListener?.("taste:graph-changed", onChange);
  globalThis.addEventListener?.("taste:bookmarks-changed", onChange);
  doc.addEventListener("keydown", (e) => {
    if (e.key !== "Escape" || !shell.state.focus) return;
    if (doc.getElementById("ta-import")?.classList.contains("on")) return;
    if (e.target?.id === "q") return;
    e.preventDefault();
    close();
  });

  const api = { open: (id) => go(id), close, refresh, destroy() { unsub(); panel.remove(); }, get current() { return model; } };
  panel.__api = api;
  if (shell.state.focus) sync();
  return api;
}
