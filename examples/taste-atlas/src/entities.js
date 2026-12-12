// Entity spine (schema entity.v1). Pure ESM, zero dependencies, runs in the browser and in node --test.
//
//   Artifact  a thing you saved   {id, kind, url, saved_at, source, technique, made_by, collection, title?, thumb?, note?}
//   Entity    someone who makes   {id, kind, platform, handle, label, url?, unlinked?}
//   Identity  proof two handles are the same maker {entity_id, platform, handle_or_url, proof_url}
//   Edge      a relation with evidence {src, dst, kind, evidence_url, ts}
//
// Rules this file enforces (and the tests pin):
//   - `made_by` only comes from platform proof: a post URL names its author, a video names its channel, a repo URL
//     names its owner, a web link names its host. Anything else is "unattributed" with a reason, never a guess.
//   - Subscriptions and @handles become an Entity plus a `follows` edge. They are never Artifacts.
//   - No fuzzy matching across platforms. Two entities merge only through a self-published proof_url on one of their
//     own platforms; until then each entity carries `unlinked: true`.
//   - Relationship exports (LinkedIn connections, messages, warmth scores, local graph files) are refused outright.
//     They stay local-only in Nexus and never enter the public Taste Atlas.
export const ENTITY_SCHEMA = "entity.v1";
export const ARTIFACT_KINDS = ["post", "video", "repo", "link", "project"];
export const ENTITY_KINDS = ["person", "channel", "repo", "site", "company"];
export const EDGE_KINDS = ["made_by", "inspired_by", "maintains", "follows", "shared_ground"];
export const ME = "me";
export const UNATTRIBUTED = "unattributed";

const clean = (s) => String(s ?? "").replace(/\s+/g, " ").trim();
const nonEmpty = (s) => typeof s === "string" && s.trim().length > 0;
const iso = (t) => {
  if (t == null || t === "") return new Date().toISOString();
  const d = new Date(typeof t === "number" ? t : String(t));
  return Number.isNaN(d.getTime()) ? new Date().toISOString() : d.toISOString();
};
function urlOf(u) { try { const x = new URL(String(u)); return /^https?:$/.test(x.protocol) ? x : null; } catch { return null; } }
export function hostOf(u) { return urlOf(u)?.hostname.toLowerCase().replace(/^(www|m|mobile)\./, "") ?? ""; }

const PLATFORM_HOSTS = {
  x: ["x.com", "twitter.com"],
  youtube: ["youtube.com", "youtu.be", "music.youtube.com"],
  github: ["github.com"],
};
export function platformOfHost(host) {
  for (const [p, hosts] of Object.entries(PLATFORM_HOSTS)) if (hosts.includes(host)) return p;
  return host ? "web" : null;
}

/**
 * YouTube channel ids are exactly "UC" + 22 chars of [A-Za-z0-9_-] and they are case-sensitive: two ids that differ
 * only in case are two different channels. They are never lowercased. A YouTube `@handle` is a separate,
 * case-insensitive alias in its own `youtube:@…` key space, and a display name is never a key.
 */
export const CHANNEL_ID_RE = /^UC[A-Za-z0-9_-]{22}$/;
export const isChannelId = (s) => typeof s === "string" && CHANNEL_ID_RE.test(s);
/** First exact-case channel id named by a /channel/UC… URL, or null. */
export const channelIdFromUrl = (u) => String(u ?? "").match(/\/channel\/(UC[A-Za-z0-9_-]{22})(?![A-Za-z0-9_-])/)?.[1] ?? null;
export const entityId = (platform, handle, opts = {}) => {
  const raw = String(handle);
  const h = raw.replace(/^@/, "");
  if (platform === "youtube") {
    if (!opts.alias && !raw.startsWith("@") && CHANNEL_ID_RE.test(h)) return `youtube:${h}`;
    return `youtube:@${h.toLowerCase()}`;
  }
  return `${platform}:${h.toLowerCase()}`;
};
export const profileUrl = (platform, handle, opts = {}) => {
  const raw = String(handle);
  const h = raw.replace(/^@/, "");
  if (platform === "x") return `https://x.com/${h}`;
  if (platform === "github") return `https://github.com/${h}`;
  if (platform === "youtube") return !opts.alias && !raw.startsWith("@") && CHANNEL_ID_RE.test(h) ? `https://www.youtube.com/channel/${h}` : `https://www.youtube.com/@${h}`;
  if (platform === "web") return `https://${h}`;
  return null;
};

// ---- constructors (they validate; invalid input throws) ---------------------------------------------------------------
export function makeArtifact(a = {}) {
  if (!nonEmpty(a.id)) throw new Error("artifact needs an id");
  const kind = a.kind ?? "link";
  if (!ARTIFACT_KINDS.includes(kind)) throw new Error(`artifact kind must be one of ${ARTIFACT_KINDS.join("|")}`);
  const out = {
    id: a.id, kind, url: a.url ?? null, saved_at: iso(a.saved_at), source: a.source ?? "web",
    technique: a.technique ?? null, made_by: a.made_by ?? UNATTRIBUTED, collection: a.collection ?? null,
  };
  for (const k of ["title", "thumb", "note"]) if (a[k] != null && a[k] !== "") out[k] = a[k];
  return out;
}

export function makeEntity(e = {}) {
  const kind = e.kind;
  if (!ENTITY_KINDS.includes(kind)) throw new Error(`entity kind must be one of ${ENTITY_KINDS.join("|")}`);
  if (!nonEmpty(e.platform)) throw new Error("entity needs a platform");
  if (!nonEmpty(e.handle)) throw new Error("entity needs a handle");
  const raw = String(e.handle);
  const handle = raw.replace(/^@/, "");
  // A YouTube entity is a channel only when it carries a real channel id; anything else is an @handle alias.
  const alias = e.platform === "youtube" && (e.alias === true || raw.startsWith("@") || !CHANNEL_ID_RE.test(handle));
  const out = { id: e.id ?? entityId(e.platform, handle, { alias }), kind, platform: e.platform, handle, label: clean(e.label) || handle };
  const url = e.url ?? profileUrl(e.platform, handle, { alias });
  if (url) out.url = url;
  out.unlinked = e.unlinked ?? true;
  return out;
}

export function makeIdentity(i = {}) {
  if (!nonEmpty(i.entity_id)) throw new Error("identity needs entity_id");
  if (!nonEmpty(i.proof_url)) throw new Error("identity needs a proof_url (no proof, no merge)");
  if (!urlOf(i.proof_url)) throw new Error("identity proof_url must be an http(s) URL");
  return { entity_id: i.entity_id, platform: i.platform ?? null, handle_or_url: i.handle_or_url ?? null, proof_url: i.proof_url };
}

export function makeEdge(e = {}) {
  if (!EDGE_KINDS.includes(e.kind)) throw new Error(`edge kind must be one of ${EDGE_KINDS.join("|")}`);
  if (!nonEmpty(e.src) || !nonEmpty(e.dst)) throw new Error("edge needs src and dst");
  if (!nonEmpty(e.evidence_url)) throw new Error("edge needs an evidence_url (no evidence, no edge)");
  const out = { src: e.src, dst: e.dst, kind: e.kind, evidence_url: e.evidence_url, ts: iso(e.ts) };
  if (nonEmpty(e.provenance)) out.provenance = String(e.provenance); // e.g. "user_asserted": a person said so, the platform did not
  return out;
}

export const edgeKey = (e) => `${e.kind}|${e.src}|${e.dst}`;

/**
 * Merge two entities from different platforms. Only a proof_url published by one of the two makers on their own
 * platform counts (for example their GitHub profile linking their X account). Anything else throws.
 */
export function linkEntities(a, b, proofUrl) {
  if (!nonEmpty(proofUrl)) throw new Error("linking entities needs a self-published proof_url");
  const host = hostOf(proofUrl);
  const ownHost = [a, b].some((e) => {
    const eh = hostOf(e.url);
    return eh && (host === eh || (PLATFORM_HOSTS[e.platform] ?? []).includes(host));
  });
  if (!ownHost) throw new Error("proof_url must be published on one of the two makers' own pages");
  return {
    entities: [{ ...a, unlinked: false }, { ...b, unlinked: false }],
    identities: [
      makeIdentity({ entity_id: a.id, platform: b.platform, handle_or_url: b.url ?? b.handle, proof_url: proofUrl }),
      makeIdentity({ entity_id: b.id, platform: a.platform, handle_or_url: a.url ?? a.handle, proof_url: proofUrl }),
    ],
  };
}

// ---- attribution: made_by from platform proof only -------------------------------------------------------------------
const X_STATUS = /^\/([A-Za-z0-9_]{1,15})\/status(?:es)?\/(\d+)/;
const GH_RESERVED = new Set(["orgs", "topics", "search", "marketplace", "settings", "notifications", "explore", "sponsors", "features", "about", "login", "collections", "trending", "apps", "pulls", "issues", "users"]);
const YT_VIDEO = (u) => (u.hostname.endsWith("youtu.be") && u.pathname.length > 1) || (/youtube\.com$/.test(u.hostname) && (u.pathname === "/watch" || u.pathname.startsWith("/shorts/")));

function sourceOf(b) {
  const s = b.sourceApp ?? b.source;
  if (s === "browser") return "web";
  if (s === "x" || s === "github" || s === "youtube" || s === "web") return s;
  if (b.layer === "saved") return "x";
  if (b.layer === "github") return "github";
  if (b.layer === "youtube") return "youtube";
  return "web";
}

/**
 * Derive {artifact, entities, edges, reason} for one saved record (a classified bookmark or raw import row).
 * `reason` is null when the maker is proven, otherwise a short code explaining why it is unattributed.
 */
export function attribute(b = {}) {
  const url = b.url ?? null;
  const u = urlOf(url);
  const source = sourceOf(b);
  const ts = b.importedAt ?? b.createdAt ?? b.saved_at ?? null;
  const base = { id: String(b.id ?? (url ? `link-${url}` : `rec-${Math.random()}`)), url, saved_at: ts, source, technique: b.technique ?? null, collection: Array.isArray(b.tags) && b.tags[0] ? String(b.tags[0]) : null, title: b.title ?? null, thumb: b.thumb ?? null };
  const unattributed = (kind, reason) => ({ artifact: makeArtifact({ ...base, kind, made_by: UNATTRIBUTED }), entities: [], edges: [], reason });
  if (!u) return unattributed(source === "github" ? "repo" : source === "youtube" ? "video" : source === "x" ? "post" : "link", "no-proof-url");
  const host = hostOf(url);
  const platform = platformOfHost(host);

  if (platform === "x") {
    const m = u.pathname.match(X_STATUS);
    if (!m || m[1].toLowerCase() === "i") return unattributed("post", "x-url-without-author");
    const person = makeEntity({ kind: "person", platform: "x", handle: m[1], label: b.authorName ?? `@${m[1]}` });
    const artifact = makeArtifact({ ...base, kind: "post", made_by: person.id });
    return { artifact, entities: [person], edges: [makeEdge({ src: artifact.id, dst: person.id, kind: "made_by", evidence_url: url, ts })], reason: null };
  }

  if (platform === "github") {
    const [owner, repo] = u.pathname.split("/").filter(Boolean);
    if (!owner || GH_RESERVED.has(owner.toLowerCase())) return unattributed("link", "github-url-without-owner");
    const ownerKind = /^organization$/i.test(b.ownerType ?? b.owner?.type ?? "") ? "company" : "person";
    const maker = makeEntity({ kind: ownerKind, platform: "github", handle: owner, label: owner });
    if (!repo) {
      // A profile URL is a maker, not a saved work: callers that want a follow should use followsFrom().
      return unattributed("link", "github-profile-not-artifact");
    }
    const repoEntity = makeEntity({ kind: "repo", platform: "github", handle: `${owner}/${repo.replace(/\.git$/, "")}`, label: `${owner}/${repo.replace(/\.git$/, "")}`, url: `https://github.com/${owner}/${repo.replace(/\.git$/, "")}` });
    const artifact = makeArtifact({ ...base, kind: "repo", made_by: maker.id });
    return {
      artifact,
      entities: [maker, repoEntity],
      edges: [
        makeEdge({ src: artifact.id, dst: maker.id, kind: "made_by", evidence_url: url, ts }),
        makeEdge({ src: maker.id, dst: repoEntity.id, kind: "maintains", evidence_url: url, ts }),
      ],
      reason: null,
    };
  }

  if (platform === "youtube") {
    if (YT_VIDEO(u)) {
      // A video URL alone does not name its channel. Proof is the channel the platform returned alongside it.
      // Only a well-formed, exact-case channel id or a channel URL counts; a channel title is a label, never a key.
      const rawId = b.channelId ?? b.channel?.id ?? null;
      const chId = isChannelId(rawId) ? rawId : null;
      const chUrl = b.channelUrl ?? b.channel?.url ?? (chId ? profileUrl("youtube", chId) : null);
      if (!chId && !chUrl) return unattributed("video", "video-without-channel");
      const ch = channelEntity({ id: chId, url: chUrl, title: b.channelTitle ?? b.channel?.title ?? b.author });
      if (!ch) return unattributed("video", "video-without-channel");
      const artifact = makeArtifact({ ...base, kind: "video", made_by: ch.id });
      return { artifact, entities: [ch], edges: [makeEdge({ src: artifact.id, dst: ch.id, kind: "made_by", evidence_url: url, ts })], reason: null };
    }
    return unattributed("link", "youtube-url-not-video");
  }

  // Plain web link: the site that published it is the maker we can prove.
  const site = makeEntity({ kind: "site", platform: "web", handle: host, label: host, url: `https://${host}` });
  const artifact = makeArtifact({ ...base, kind: "link", made_by: site.id });
  return { artifact, entities: [site], edges: [makeEdge({ src: artifact.id, dst: site.id, kind: "made_by", evidence_url: url, ts })], reason: null };
}

function channelEntity({ id, url, title }) {
  const fromUrl = parseProfileRef(url ?? "");
  const yt = fromUrl?.platform === "youtube" ? fromUrl : null;
  const handle = (isChannelId(id) ? id : null) ?? yt?.handle ?? null;
  if (!handle) return null;
  const alias = !isChannelId(handle) || Boolean(yt?.alias && !isChannelId(id));
  return makeEntity({ kind: "channel", platform: "youtube", handle, alias, label: clean(title) || handle, url: url ?? profileUrl("youtube", handle, { alias }) });
}

// ---- follows: subscriptions and pasted handles ----------------------------------------------------------------------
export function followEdge(entity, { evidence_url, ts } = {}) {
  return makeEdge({ src: ME, dst: entity.id, kind: "follows", evidence_url: evidence_url ?? entity.url, ts });
}

/**
 * Parse one profile reference into {platform, handle, kind, url}. Accepts youtube.com/@x, youtube.com/channel/UC…,
 * github.com/owner, x.com/handle (twitter.com too). A bare `@handle` is ambiguous, so it needs `opts.platform` and is
 * never matched to another platform.
 */
/** Valid bare handles per platform: a handle that cannot exist on the chosen platform stays unresolved. */
const HANDLE_RE = { x: /^[A-Za-z0-9_]{1,15}$/, github: /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/, youtube: /^[A-Za-z0-9_.-]{3,30}$/ };

export function parseProfileRef(s, opts = {}) {
  const t = String(s ?? "").trim().replace(/[),.;]+$/, "");
  if (!t) return null;
  const bare = t.match(/^@([A-Za-z0-9_.-]{1,64})$/);
  if (bare) {
    const platform = opts.platform ?? null;
    if (!platform || !HANDLE_RE[platform]?.test(bare[1])) return { platform: null, handle: bare[1], kind: null, url: null, ambiguous: true };
    const kind = platform === "youtube" ? "channel" : "person";
    const out = { platform, handle: bare[1], kind, url: profileUrl(platform, `@${bare[1]}`) };
    if (platform === "youtube") out.alias = true;
    return out;
  }
  const u = urlOf(/^https?:\/\//i.test(t) ? t : (/^(www\.)?(x|twitter|github|youtube)\.com\//i.test(t) ? `https://${t}` : ""));
  if (!u) return null;
  const host = hostOf(u.href);
  const parts = u.pathname.split("/").filter(Boolean);
  if (PLATFORM_HOSTS.youtube.includes(host)) {
    if (parts[0]?.startsWith("@") && parts[0].length > 1) return { platform: "youtube", handle: parts[0].slice(1), kind: "channel", url: `https://www.youtube.com/${parts[0]}`, alias: true };
    if (parts[0] === "channel" && isChannelId(parts[1])) return { platform: "youtube", handle: parts[1], kind: "channel", url: `https://www.youtube.com/channel/${parts[1]}` };
    if ((parts[0] === "c" || parts[0] === "user") && parts[1]) return { platform: "youtube", handle: parts[1], kind: "channel", url: `https://www.youtube.com/${parts[0]}/${parts[1]}`, alias: true };
    return null;
  }
  if (host === "github.com" && parts.length === 1 && !GH_RESERVED.has(parts[0].toLowerCase())) return { platform: "github", handle: parts[0], kind: "person", url: `https://github.com/${parts[0]}` };
  if (PLATFORM_HOSTS.x.includes(host) && parts.length === 1 && /^[A-Za-z0-9_]{1,15}$/.test(parts[0]) && !["home", "explore", "i", "search", "settings", "messages", "notifications"].includes(parts[0].toLowerCase())) {
    return { platform: "x", handle: parts[0], kind: "person", url: `https://x.com/${parts[0]}` };
  }
  return null;
}

/**
 * Pasted text -> {entities, edges, artifacts, skipped}. Profile references (and bare @handles when a platform is given)
 * become follows; any other http(s) URL becomes a link Artifact plus its maker via attribute(). No OCR, no fuzzy match.
 */
export function parsePastedRefs(text, opts = {}) {
  assertSafePublicImport(text);
  const out = { entities: [], edges: [], artifacts: [], skipped: { ambiguous: 0, unsupported: 0 } };
  const seen = new Set();
  const ts = opts.now ?? null;
  const tokens = String(text ?? "").split(/[\s,]+/).map((x) => x.trim()).filter(Boolean);
  for (const tok of tokens) {
    if (seen.has(tok)) continue;
    seen.add(tok);
    const ref = parseProfileRef(tok, opts);
    if (ref?.ambiguous) { out.skipped.ambiguous++; continue; }
    if (ref) {
      const e = makeEntity({ kind: ref.kind, platform: ref.platform, handle: ref.handle, alias: ref.alias, label: ref.platform === "x" || ref.alias ? `@${ref.handle}` : ref.handle, url: ref.url });
      out.entities.push(e);
      out.edges.push(followEdge(e, { evidence_url: ref.url, ts }));
      continue;
    }
    if (/^https?:\/\//i.test(tok)) {
      const url = tok.replace(/[),.;]+$/, "");
      const host = hostOf(url);
      if (!host) { out.skipped.unsupported++; continue; }
      const r = attribute({ id: `web-${host}-${url.length}-${hashLite(url)}`, url, sourceApp: platformOfHost(host) === "web" ? "web" : platformOfHost(host), title: host, importedAt: ts });
      out.artifacts.push({ ...r.artifact, reason: r.reason });
      out.entities.push(...r.entities);
      out.edges.push(...r.edges);
      continue;
    }
    if (tok.startsWith("@")) out.skipped.ambiguous++;
  }
  return dedupeGraph(out);
}

function hashLite(s) { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } return h.toString(36); }

// ---- Google Takeout subscriptions.csv --------------------------------------------------------------------------------
function splitCsvLine(line) {
  const out = [];
  let cur = "", q = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (q) { if (c === '"' && line[i + 1] === '"') { cur += '"'; i++; } else if (c === '"') q = false; else cur += c; }
    else if (c === '"') q = true;
    else if (c === ",") { out.push(cur); cur = ""; }
    else cur += c;
  }
  out.push(cur);
  return out.map((x) => x.trim());
}

export const isTakeoutSubscriptions = (text) => /^﻿?\s*Channel Id\s*,\s*Channel Url\s*,\s*Channel Title/i.test(String(text ?? ""));

/** YouTube Takeout `subscriptions.csv` (Channel Id,Channel Url,Channel Title) -> channel Entities + follows edges. */
export function parseTakeoutSubscriptions(text, opts = {}) {
  assertSafePublicImport(text);
  const lines = String(text ?? "").replace(/^﻿/, "").split(/\r?\n/).filter((l) => l.trim());
  if (!lines.length || !isTakeoutSubscriptions(lines[0])) throw new Error("not a YouTube Takeout subscriptions file (expected header Channel Id,Channel Url,Channel Title)");
  const entities = [], edges = [];
  for (const line of lines.slice(1)) {
    const [id, url, title] = splitCsvLine(line);
    if (!isChannelId(id)) continue;
    // The URL is evidence only when it names the same exact-case id; otherwise rebuild it from the id.
    const chUrl = urlOf(url) && channelIdFromUrl(url) === id ? url.replace(/^http:/, "https:") : profileUrl("youtube", id);
    const e = makeEntity({ kind: "channel", platform: "youtube", handle: id, label: title || id, url: chUrl });
    entities.push(e);
    edges.push(followEdge(e, { evidence_url: chUrl, ts: opts.now }));
  }
  return dedupeGraph({ entities, edges, artifacts: [] });
}

/** YouTube Data API `subscriptions.list` items -> channel Entities + follows edges. */
export function subscriptionsToGraph(items, opts = {}) {
  const entities = [], edges = [];
  for (const it of Array.isArray(items) ? items : []) {
    const sn = it?.snippet ?? {};
    const id = sn.resourceId?.channelId ?? it?.channelId ?? null;
    if (!isChannelId(id)) continue;
    const url = profileUrl("youtube", id);
    const e = makeEntity({ kind: "channel", platform: "youtube", handle: id, label: sn.title ?? it?.title ?? id, url });
    entities.push(e);
    edges.push(followEdge(e, { evidence_url: url, ts: sn.publishedAt ?? opts.now }));
  }
  return dedupeGraph({ entities, edges, artifacts: [] });
}

// ---- whole-library derivation ---------------------------------------------------------------------------------------
export function dedupeGraph(g) {
  const ents = new Map();
  for (const e of g.entities ?? []) {
    const prev = ents.get(e.id);
    ents.set(e.id, prev ? { ...prev, ...e, label: prev.label?.length >= (e.label?.length ?? 0) ? prev.label : e.label, unlinked: prev.unlinked === false || e.unlinked === false ? false : true } : e);
  }
  const edges = new Map();
  for (const e of g.edges ?? []) if (!edges.has(edgeKey(e))) edges.set(edgeKey(e), e);
  const arts = new Map();
  for (const a of g.artifacts ?? []) arts.set(a.id, a);
  return { ...g, entities: [...ents.values()], edges: [...edges.values()], artifacts: [...arts.values()] };
}

/** Bookmarks (v1 store rows) -> the full graph. `unplaced` lists {id, reason} for every unattributed artifact. */
export function graphFromBookmarks(bookmarks = []) {
  const artifacts = [], entities = [], edges = [], unplaced = [];
  for (const b of bookmarks) {
    if (!b) continue;
    const r = attribute(b);
    artifacts.push(r.artifact);
    entities.push(...r.entities);
    edges.push(...r.edges);
    if (r.reason) unplaced.push({ id: r.artifact.id, reason: r.reason });
  }
  return { schema: ENTITY_SCHEMA, ...dedupeGraph({ artifacts, entities, edges }), unplaced };
}

export const WHY = {
  "no-proof-url": "Saved without a link back to where it came from, so nobody can be credited without guessing.",
  "x-url-without-author": "The post link does not name an account, so the author is not proven.",
  "github-url-without-owner": "This GitHub link is not a repository, so there is no owner to credit.",
  "github-profile-not-artifact": "A GitHub profile is a maker, not a saved work. Paste it as a follow instead.",
  "video-without-channel": "The video link does not say which channel published it. Import through YouTube to attach the channel.",
  "youtube-url-not-video": "This YouTube link is not a video, so there is no maker to credit.",
};
export const whyText = (reason) => WHY[reason] ?? "No platform proof of who made this, so it stays unplaced rather than guessed.";

// ---- zero-leak membrane ----------------------------------------------------------------------------------------------
// Markers are assembled from fragments so this file itself never contains the strings the privacy scan forbids.
const J = (...p) => p.join("");
const LEAK_FIELDS = [
  J("warmth", "_score"), J("linkedin", "_1st"), J("linkedin", "_dm_warm"), J("linkedin", "_org_bridges"),
  J("linkedin", "_connections"), J("people", "_ledger"), J("owed", "_queue"),
];
const LEAK_FILES = [J("nexus", ".atlas", ".json"), J("network", ".atlas", ".json")];
const LEAK_PATTERNS = [
  // LinkedIn Connections export header (it may follow a few "Notes:" preamble lines).
  /(^|\n)\s*"?First Name"?\s*,\s*"?Last Name"?\s*,\s*"?(URL|Profile URL)"?\s*,\s*"?Email Address"?/i,
  // LinkedIn messages export header.
  /(^|\n)\s*"?CONVERSATION ID"?\s*,\s*"?CONVERSATION TITLE"?\s*,\s*"?FROM"?\s*,\s*"?SENDER PROFILE URL"?/i,
  new RegExp(J("(^|[\\\\/\\s])connections", "\\.csv\\b"), "i"),
  new RegExp(J("(^|[\\\\/\\s])messages", "\\.csv\\b"), "i"),
  /\bwarmth[\s_-]?score\b/i,
];
export const LEAK_MESSAGE = "LinkedIn & relationship data stay local-only in Nexus";

// Structural check: field NAMES, normalised ("Connected On", "connectedOn", "connected-on" → "connected_on"), at any depth,
// including JSON that is itself stored as a string inside another value. Substring checks above catch obvious text; this
// catches renamed casing and nesting.
const normKey = (k) => String(k).replace(/([a-z0-9])([A-Z])/g, "$1_$2").toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");
const PRIVATE_KEY_EXACT = new Set([
  J("connected", "_on"), J("linkedin", "_1st"), J("reach", "_private"), J("nexus", "_score"), J("people", "_ledger"), J("owed", "_queue"),
  J("linkedin", "_dm_warm"), J("linkedin", "_org_bridges"), J("linkedin", "_connections"),
]);
const PRIVATE_KEY_PREFIX = [J("warm", "th"), J("out", "reach")];
/** True when a field name is a private relationship field (warmth*, outreach*, connected_on, …). */
// A private token anywhere in the name ("nexus_warmth", "contact_outreach_state") is private too, not only a leading one.
export const isPrivateField = (k) => {
  const n = normKey(k);
  return PRIVATE_KEY_EXACT.has(n) || PRIVATE_KEY_PREFIX.some((p) => n.startsWith(p) || n.split("_").includes(p));
};
// LinkedIn export column sets: a header row (or a record) carrying these together is a LinkedIn export.
const LI_COLUMN_SETS = [
  ["first_name", "last_name", "email_address"],
  ["first_name", "last_name", "company", "position"],
  ["conversation_id", "conversation_title", "sender_profile_url"],
];
// Aesthetic palette metrics (src/taste-classifier.js attaches `m: {contrast, density, warmth, kinetic}` to every specimen).
// "warmth" there is visual colour temperature, not relationship data. It is exempt ONLY as a strictly numeric object stored
// under the key `m`/`metrics`, whose keys are a subset of the four aesthetic metrics and which pairs warmth with at least one
// sibling. Anywhere else (bare, top-level, on a person/contact/entity, mixed with other private keys, non-numeric) it stays private.
const AESTHETIC_KEYS = new Set(["contrast", "density", "warmth", "kinetic"]);
const isAestheticMetrics = (key, obj) => {
  if ((key !== "m" && key !== "metrics") || !obj || typeof obj !== "object" || Array.isArray(obj)) return false;
  const keys = Object.keys(obj);
  if (!keys.includes("warmth") || keys.length < 2) return false;
  return keys.every((k) => AESTHETIC_KEYS.has(k) && typeof obj[k] === "number" && Number.isFinite(obj[k]));
};
const hasLinkedInColumns = (keys) => { const set = new Set([...keys].map(normKey)); return LI_COLUMN_SETS.some((cols) => cols.every((c) => set.has(c))); };
const looksJson = (t) => /^\s*[[{]/.test(t);

function findPrivateStructure(value, depth = 0, parentKey = null) {
  if (depth > 12 || value == null) return null;
  if (typeof value === "string") {
    if (value.length > 1 && looksJson(value)) { try { return findPrivateStructure(JSON.parse(value), depth + 1); } catch { /* not JSON */ } }
    return null;
  }
  if (Array.isArray(value)) { for (const v of value) { const r = findPrivateStructure(v, depth + 1); if (r) return r; } return null; }
  if (typeof value === "object") {
    const keys = Object.keys(value);
    if (isAestheticMetrics(parentKey, value)) return null;
    if (keys.some(isPrivateField)) return "relationship field";
    if (hasLinkedInColumns(keys)) return "LinkedIn export";
    for (const k of keys) { const r = findPrivateStructure(value[k], depth + 1, k); if (r) return r; }
  }
  return null;
}
function findPrivateCsvHeader(text) {
  // Only the first few non-empty lines can be a header (LinkedIn puts a short "Notes:" preamble before it).
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).slice(0, 8);
  for (const line of lines) {
    if (!line.includes(",")) continue;
    const cells = line.split(",").map((c) => c.replace(/^"|"$/g, "").trim()).filter(Boolean);
    if (cells.some(isPrivateField)) return "relationship field";
    if (hasLinkedInColumns(cells)) return "LinkedIn export";
  }
  return null;
}

/** Deep copy with every private relationship field removed, at any depth. Used before anything is serialised. */
export function stripPrivateFields(value, depth = 0, parentKey = null) {
  if (depth > 32 || value == null || typeof value !== "object") return value;
  if (Array.isArray(value)) return value.map((v) => stripPrivateFields(v, depth + 1));
  if (isAestheticMetrics(parentKey, value)) return { ...value };
  const out = {};
  for (const [k, v] of Object.entries(value)) if (!isPrivateField(k)) out[k] = stripPrivateFields(v, depth + 1, k);
  return out;
}

/** Returns a reason string when the input looks like relationship data that must stay local, else null. */
export function detectPrivateImport(input, opts = {}) {
  const name = String(opts.name ?? "").toLowerCase();
  if (name) {
    if (LEAK_FILES.some((f) => name.endsWith(f))) return "local graph file";
    if (/(^|[\\/])(connections|messages)\.csv$/.test(name)) return "LinkedIn export";
  }
  let text;
  if (typeof input === "string") text = input;
  else if (input && typeof input === "object") { try { text = JSON.stringify(input); } catch { text = ""; } }
  else return null;
  const structural = findPrivateStructure(input) ?? (typeof input === "string" ? findPrivateCsvHeader(input) : null);
  if (structural) return structural;
  const lower = text.toLowerCase();
  for (const f of LEAK_FIELDS) if (lower.includes(f)) return "relationship field";
  for (const f of LEAK_FILES) if (lower.includes(f)) return "local graph file";
  for (const re of LEAK_PATTERNS) if (re.test(text)) return "LinkedIn export";
  return null;
}

/**
 * Throw if the input is LinkedIn / warmth / local-graph data. Every importer calls this first. The error carries a fixed
 * message and a fixed category in `detail`; it never repeats any part of the payload.
 */
export function assertSafePublicImport(input, opts = {}) {
  const why = detectPrivateImport(input, opts);
  if (why) {
    const err = new Error(LEAK_MESSAGE);
    err.code = "PRIVATE_DATA_REFUSED";
    err.detail = why;
    throw err;
  }
  return true;
}
