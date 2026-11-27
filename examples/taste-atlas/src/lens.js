// Project lens: #project:<id> opens a project in the Atlas's own format. The taxonomy stays, only the project's
// posts light up (plus two greyed neighbours per technique), and the shelf carries every resource the project has:
// status, journey screens, inspiration, repos & PRs, components, open notes, your asks, boards and links.
import { urlKey } from "./boardfilter.js";
import { MODE } from "./taxonomy.js";

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const src = (p) => (/^(https?:|\/)/.test(p) ? p : `./data/${p}`);
const ago = (t) => { const d = (Date.now() / 1000 - t) / 86400; return d < 1 ? `${Math.max(1, Math.round(d * 24))}h` : `${Math.round(d)}d`; };
const NEAR = 2;
const HASH0 = location.hash; // read at import: the Atlas rewrites the hash for its own focus before the lens mounts

export async function mountLens(A, { bm, fly }) {
  const get = (f) => fetch(f, { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  const [W, ids] = await Promise.all([get("./data/work.atlas.json"), get("./data/projects.json")]);
  if (!bm || !W?.products?.length) return null;
  const byUrl = new Map(bm.items.map((b) => [urlKey(b.url), b]));
  const products = new Map(W.products.map((p) => [p.id, p]));

  // Projects sit in the layer bar as one picker, beside the board picker.
  const bar = document.querySelector(".layers"), sel = document.createElement("select");
  sel.className = "boardpick projpick"; sel.title = "Open a project in the atlas";
  sel.innerHTML = `<option value="">Project: none</option>` + W.products.map((p) => `<option value="${esc(p.id)}">${esc(p.name)}</option>`).join("");
  const place = () => { if (!bar.contains(sel)) bar.prepend(sel); };
  new MutationObserver(place).observe(bar, { childList: true }); place();

  let cur = null;
  async function show(id) {
    const p = products.get(id);
    // A project with its own atlas (work.config.json "atlas": "skills") reopens the page on that taxonomy; leaving it returns.
    if ((p?.atlas ?? null) !== MODE) { location.href = `${location.pathname}${p?.atlas ? `?atlas=${encodeURIComponent(p.atlas)}` : ""}${p ? `#project:${encodeURIComponent(id)}` : ""}`; return; }
    cur = p ? id : null; sel.value = cur ?? "";
    document.body.classList.toggle("lens", !!cur);
    if (!cur) document.body.classList.remove('reference-project');
    if (!cur) { if (location.hash.startsWith("#project:")) history.replaceState(null, "", location.pathname + location.search); return bm.setCustom(null); }
    history.replaceState(null, "", `${location.pathname}${location.search}#project:${cur}`);
    const J = ids?.includes(cur) ? await get(`./data/project.${cur}.json`) : null;
    if (cur !== id) return;
    document.body.classList.toggle('reference-project', !!J?.references);
    if (J?.references) {
      const { adaptReferenceProject } = await import('./reference-project.js');
      if (cur !== id) return;
      const data = adaptReferenceProject(J.references, p.name);
      const box = bm.setCustom(data);
      if (box) setTimeout(() => { if (cur === id) fly(box, 850, 14, true); }, 280);
      return;
    }
    const comps = W.components.filter((c) => c.product === cur);
    // Posts: pinned refs that are your bookmarks, plus posts your asks and components link.
    const posts = new Map(), cards = [];
    for (const r of J?.pins ?? []) { const b = byUrl.get(urlKey(r.url)); b ? posts.set(b.id, b) : cards.push(r); }
    for (const c of comps) for (const pg of c.pages ?? []) { const b = pg.url && byUrl.get(urlKey(pg.url)); if (b) posts.set(b.id, b); }
    document.querySelectorAll(".node.on").forEach((n) => n.classList.remove("on"));
    for (const b of posts.values()) if (b.technique) document.querySelector(`.node[data-id="${CSS.escape(b.technique)}"]`)?.classList.add("on");
    const near = new Set();
    for (const t of new Set([...posts.values()].map((b) => b.technique).filter(Boolean)))
      (bm.byTech.get(t) ?? []).filter((b) => !posts.has(b.id) && near.size < NEAR).slice(0, NEAR).forEach((b) => near.add(b.id)); // keep 1 or 2 connected items greyed in total, not 2 per technique

    const prs = comps.flatMap((c) => c.prs ?? []).filter((x, i, a) => a.findIndex((y) => y.url === x.url) === i).sort((a, b) => (a.state === "OPEN") - (b.state === "OPEN") || b.t - a.t).reverse();
    const asks = [...(p.asks ?? []), ...comps.flatMap((c) => c.asks ?? [])].filter((x, i, a) => a.findIndex((y) => y.text === x.text) === i).sort((a, b) => b.t - a.t);
    const byId = new Map(W.components.map((c) => [c.id, c])), up = new Map();
    for (const id of p.portals ?? []) { const c = byId.get(id); if (c && c.product !== cur) (up.get(c.product) ?? up.set(c.product, []).get(c.product)).push(c.name); }
    for (const c of comps) for (const q of c.also ?? []) if (q !== cur && !up.has(q)) up.set(q, []);
    const users = (q) => comps.filter((c) => c.also?.includes(q)).length;
    const builtOn = [...up].map(([q, parts]) => [q, parts.length ? parts : [`in ${users(q)} of its parts`]]).sort((a, b) => users(b[0]) - users(a[0]));
    const st = p.live ?? p.status;
    const sec = (title, n, body) => (n ? `<section class="pj-ctx ln"><h4>${title} <small>${n}</small></h4>${body}</section>` : "");
    const phases = J ? J.phases.map((ph) => [ph, J.screens.filter((s) => s.phase === ph.id)]).filter(([, l]) => l.length) : [];
    const html = [
      `<section class="pj-ctx ln head"><p class="ln-role">${esc(p.role ?? "")}</p>
        ${st ? `<p><em class="st-${esc(st.value)}">${esc(st.value)}</em> ${esc(st.why ?? "")} <small>· ${esc(st.source)} ${st.checked ? ago(st.checked) + " ago" : ""}</small></p>` : ""}
        ${p.deadlineLabel ? `<p><small>Due</small> ${esc(p.deadlineLabel)}</p>` : ""}
        ${p.metrics?.length ? `<div class="ln-metrics">${p.metrics.map(([k, v]) => `<span><b>${esc(v)}</b>${esc(k)}</span>`).join("")}</div>` : ""}</section>`,
      ...(J?.lists ?? []).map((l) => sec(esc(l.title), l.rows.length, `<ul class="ln-list">${l.rows.map((r) => `<li><a href="${esc(r.url)}" target="_blank" rel="noopener"><b>${esc(r.name)}</b></a><small>${esc(r.meta ?? "")}${r.via ? ` · via <a href="${esc(r.via.url)}" target="_blank" rel="noopener">${esc(r.via.label)}</a>` : ""}</small></li>`).join("")}</ul>`)),
      sec("User journey", J?.screens.length, `<a class="ln-open" href="#work:${esc(cur)}">Open the storyboard →</a><div class="ln-phases">${(J?.lists ? [] : phases).map(([ph, l]) => `<div><small>${esc(ph.name)}</small><div class="ln-shots">${l.map((s) => `<a href="#work:${esc(cur)}@${esc(s.id)}" title="${esc(s.name)}">${s.shot ? `<img loading="lazy" src="${esc(src(s.shot))}" alt="" />` : ""}<span>${esc(s.name)}</span></a>`).join("")}</div></div>`).join("")}</div>`),
      sec("Repos", p.repos?.length, `<ul class="ln-list">${(p.repos ?? []).map((r) => { const ci = W.ci?.[r.gh]; return `<li><a href="https://github.com/${esc(r.gh)}" target="_blank" rel="noopener"><b>${esc(r.gh)}</b></a> ${ci ? `<a href="${esc(ci.url)}" target="_blank" rel="noopener"><em class="st-${ci.conclusion === "success" ? "ok" : "at-risk"}">CI ${esc(ci.conclusion ?? "?")}</em></a>` : ""}<small>${r.ok === false && r.why ? esc(r.why) : `${esc(r.head ?? "")} · ${esc(r.headMsg ?? "")} · ${r.headAt ? ago(r.headAt) : ""}`}</small></li>`; }).join("")}</ul>`),
      sec("Pull requests", prs.length, `<ul class="ln-list">${prs.slice(0, 8).map((x) => `<li><a href="${esc(x.url)}" target="_blank" rel="noopener">#${x.number} ${esc(x.title)}</a><small>${esc(x.state.toLowerCase())}${x.draft ? " · draft" : ""} · ${x.checks ? `${x.checks.pass}✓ ${x.checks.fail ? x.checks.fail + "✗" : ""}` : ""} · ${ago(x.t)}</small></li>`).join("")}</ul>`),
      // Built on: the outside parts this project uses (its portals) and the repos its own parts are also in, so the
      // lens shows where its work comes from (e.g. a plugin or film it reuses) and one tap opens that repo's map.
      sec("Built on", builtOn.length, `<div class="ln-chips">${builtOn.map(([q, parts]) => `<a href="#work:${esc(q)}" title="${esc(parts.join(", "))}">${esc(products.get(q)?.name ?? q)}<small>${esc(parts.slice(0, 3).join(" · "))}${parts.length > 3 ? ` +${parts.length - 3}` : ""}</small></a>`).join("")}</div>`),
      sec("Components", comps.length, `<div class="ln-chips">${comps.map((c) => `<a href="#work:${esc(c.id)}" class="${esc(c.status?.value ?? "")}" title="${esc(c.status?.why ?? "")}">${esc(c.name)}<small>${c.prs?.length ?? 0} PR · ${c.lastTouched ? ago(c.lastTouched) : "—"}</small></a>`).join("")}</div>`),
      p.notes ? ["open", "risks"].map((k) => sec(k === "open" ? "Open" : "Risks", p.notes[k]?.length, `<ul class="ln-list">${p.notes[k].map((x) => `<li>${esc(x)}</li>`).join("")}</ul>`)).join("") : "",
      sec("Inspiration", posts.size + cards.length, `<small>${posts.size} of your saved posts are lit on the atlas; the rest are web references.</small><div class="ln-cards">${cards.slice(0, 24).map((r) => `<a href="${esc(r.url ?? "#")}" target="_blank" rel="noopener" title="${esc(r.title)}">${r.image ? `<img loading="lazy" src="${esc(r.image.startsWith("http") || r.image.startsWith("/") ? r.image : `/s/${r.board}/${r.image}`)}" alt="" />` : `<div class="txt">${esc(r.title)}</div>`}<span>${esc(r.text || r.title)}</span></a>`).join("")}</div>`),
      sec("Your asks", asks.length, `<ul class="ln-list asks">${asks.slice(0, 6).map((a) => `<li>“${esc(a.text.slice(0, 220))}${a.text.length > 220 ? "…" : ""}”<small>${ago(a.t)} ago</small></li>`).join("")}</ul>`),
      sec("Boards & links", (J?.boards?.length ?? 0) + (p.links?.length ?? 0), `<ul class="ln-list">${(J?.boards ?? []).map((b) => `<li><a href="/s/${esc(b.id)}/">${esc(b.title)}</a><small>board · ${b.refs} refs</small></li>`).join("")}${(p.links ?? []).map(([k, u]) => `<li><a href="${esc(u)}" target="_blank" rel="noopener">${esc(k)}</a></li>`).join("")}</ul>`),
    ].join("");
    // On its own atlas everything on the canvas is the project's context: nothing greys out, the shelf lists the skills.
    if (p.atlas) { const own = bm.items.filter((b) => b.layer === "skill").sort((a, b) => (b.score ?? 0) - (a.score ?? 0)); return bm.setCustom({ title: p.name, kind: "PROJECT", ids: null, items: own, n: own.length, html }); }
    // Header count: what the panel holds. A bare "0" read as "nothing here" on projects with screens but no linked posts.
    const refs = posts.size + cards.length, nScreens = J?.screens.length ?? 0, n = [nScreens && `${nScreens} screens`, refs && `${refs} refs`].filter(Boolean).join(" · ") || (comps.length ? `${comps.length} parts` : "0");
    const box = bm.setCustom({ title: p.name, kind: "PROJECT", ids: new Set(posts.keys()), near, items: [...posts.values()], n, html, pack: true });
    const ts = [...posts.keys(), ...near].map((i) => bm.tileOf(i)).filter(Boolean);
    // After the shelf's .25s width transition, so the fit sees the final free area. (The else branch used to sit inside
    // this comment, so a lens without a packed block never flew to its posts.)
    if (box) setTimeout(() => fly(box, 900, 6, true), 280);
    else if (ts.length) fly(ts.reduce((m, t) => [Math.min(m[0], t.x - 30), Math.min(m[1], t.y - 30), Math.max(m[2], t.x + 30), Math.max(m[3], t.y + 30)], [Infinity, Infinity, -Infinity, -Infinity]), 900, 6);
  }
  sel.addEventListener("change", () => show(sel.value));
  const fromHash = (h = location.hash) => { const m = /^#project:(.+)$/.exec(h); if (m && m[1] !== cur) show(decodeURIComponent(m[1])); };
  addEventListener("hashchange", () => fromHash()); fromHash(HASH0);
  return { show, current: () => cur };
}
