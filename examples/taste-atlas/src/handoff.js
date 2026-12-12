// taste-atlas.handoff.v1: the user-controlled, ID-only handoff contract.
//
// What it is: a small JSON file the USER chooses to export (or copy) that names the public identities they follow. Each
// entity is just an id, a kind, a platform, a public handle, a label and the canonical public profile URL. Anything that
// resolves those ids against private data happens somewhere else, on the user's own side, after the user carries the file there.
//
// What it is not: this module never opens a connection. It does not probe, discover, fetch, open a socket or navigate. It
// has no knowledge of any private viewer, and it never receives, derives or emits a relationship, score, queue or contact
// field. `buildHandoff` copies an explicit allowlist of fields, runs the result through the same zero-leak membrane every
// importer uses, and refuses (throws) if anything private survives.
//
// The schema is frozen. Do not add fields; bump the schema string and the tests together if it ever has to change.
//
// Pure and node-testable (downloadHandoff is the only DOM touch and is only called from a user click).

import { ENTITY_KINDS, ME, CHANNEL_ID_RE, profileUrl, entityId, stripPrivateFields, assertSafePublicImport } from "./entities.js";

export const HANDOFF_SCHEMA = "taste-atlas.handoff.v1";
export const HANDOFF_FILE = "taste-atlas-makers.handoff.json";
export const HANDOFF_PLATFORMS = Object.freeze(["github", "youtube", "x", "web"]);
export const HANDOFF_ENTITY_KEYS = Object.freeze(["id", "kind", "platform", "handle", "label", "url", "followed"]);
export const HANDOFF_TOP_KEYS = Object.freeze(["schema", "exportedAt", "entities"]);

const WEB_HOST_RE = /^(?=.{1,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i;
const SOCIAL_HANDLE_RE = /^[A-Za-z0-9._-]{1,100}$/;
const GITHUB_HANDLE_RE = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})(?:\/[A-Za-z0-9._-]{1,100})?$/;
const YT_ALIAS_RE = /^[A-Za-z0-9._-]{3,100}$/;

const str = (v) => (typeof v === "string" ? v : "");
const oneLine = (v, n = 140) => str(v).replace(/\s+/g, " ").trim().slice(0, n);

/** Is `handle` a well-formed public handle on `platform`? Exact case is kept; nothing is lowercased here. */
export function validHandle(platform, handle) {
  const h = str(handle);
  if (!h || h !== h.trim() || /[\s\\?#:]/.test(h)) return false;
  if (platform === "github") return GITHUB_HANDLE_RE.test(h);
  if (platform === "x") return SOCIAL_HANDLE_RE.test(h);
  if (platform === "youtube") return CHANNEL_ID_RE.test(h) || YT_ALIAS_RE.test(h.replace(/^@/, ""));
  if (platform === "web") return WEB_HOST_RE.test(h);
  return false;
}

/**
 * One public entity → one allowlisted handoff record, or null when it is not a well-formed public identity.
 * The input is deep-stripped of private fields first, but the output never copies unknown keys anyway.
 */
export function handoffEntity(entity) {
  if (!entity || typeof entity !== "object") return null;
  const e = stripPrivateFields(entity);
  const platform = str(e.platform);
  const kind = str(e.kind);
  if (!HANDOFF_PLATFORMS.includes(platform) || !ENTITY_KINDS.includes(kind)) return null;
  const rawHandle = str(e.handle);
  const handle = platform === "youtube" && rawHandle.startsWith("@") ? rawHandle.slice(1) : rawHandle;
  if (!validHandle(platform, handle)) return null;
  const alias = platform === "youtube" && !CHANNEL_ID_RE.test(handle);
  const url = profileUrl(platform, handle, { alias });
  if (!url) return null;
  return { id: entityId(platform, handle, { alias }), kind, platform, handle, label: oneLine(e.label) || handle, url, followed: true };
}

/**
 * Build the handoff payload for a list of entities. Entities that are not well-formed public identities are skipped;
 * duplicates (same id) are emitted once. Throws (PRIVATE_DATA_REFUSED) if the finished payload trips the zero-leak membrane.
 */
export function buildHandoff(entities = [], { now = new Date() } = {}) {
  const seen = new Set();
  const out = [];
  for (const raw of Array.isArray(entities) ? entities : []) {
    const rec = handoffEntity(raw);
    if (!rec || seen.has(rec.id)) continue;
    seen.add(rec.id);
    out.push(rec);
  }
  const t = now instanceof Date ? now : new Date(now);
  const payload = { schema: HANDOFF_SCHEMA, exportedAt: (Number.isNaN(t.getTime()) ? new Date() : t).toISOString(), entities: out };
  assertSafePublicImport(payload);
  return payload;
}

/** The pretty JSON text of a handoff, ready to copy or download. */
export const handoffText = (entities, opts) => JSON.stringify(buildHandoff(entities, opts), null, 2) + "\n";

/**
 * Strict structural check of a handoff object (e.g. in tests, or on the private side). Returns { ok, errors }.
 * Unknown keys anywhere are errors: the contract is an allowlist.
 */
export function validateHandoff(obj) {
  const errors = [];
  if (!obj || typeof obj !== "object" || Array.isArray(obj)) return { ok: false, errors: ["not an object"] };
  for (const k of Object.keys(obj)) if (!HANDOFF_TOP_KEYS.includes(k)) errors.push(`unknown key: ${k}`);
  if (obj.schema !== HANDOFF_SCHEMA) errors.push("wrong schema");
  if (typeof obj.exportedAt !== "string" || Number.isNaN(Date.parse(obj.exportedAt))) errors.push("exportedAt must be an ISO time");
  if (!Array.isArray(obj.entities)) errors.push("entities must be an array");
  else obj.entities.forEach((e, i) => {
    if (!e || typeof e !== "object" || Array.isArray(e)) { errors.push(`entities[${i}] not an object`); return; }
    for (const k of Object.keys(e)) if (!HANDOFF_ENTITY_KEYS.includes(k)) errors.push(`entities[${i}] unknown key: ${k}`);
    for (const k of HANDOFF_ENTITY_KEYS) if (!(k in e)) errors.push(`entities[${i}] missing: ${k}`);
    if (!ENTITY_KINDS.includes(e.kind)) errors.push(`entities[${i}] bad kind`);
    if (!HANDOFF_PLATFORMS.includes(e.platform)) errors.push(`entities[${i}] bad platform`);
    if (e.followed !== true) errors.push(`entities[${i}] followed must be true`);
    const h = str(e.handle);
    if (!validHandle(e.platform, h)) errors.push(`entities[${i}] bad handle`);
    else if (e.id !== entityId(e.platform, h, { alias: e.platform === "youtube" && !CHANNEL_ID_RE.test(h) })) errors.push(`entities[${i}] id does not match handle`);
    if (typeof e.url !== "string" || !e.url.startsWith("https://")) errors.push(`entities[${i}] url must be https`);
  });
  if (!errors.length) { try { assertSafePublicImport(obj); } catch { errors.push("private data refused"); } }
  return { ok: errors.length === 0, errors };
}

/**
 * The makers the user follows, from a loaded graph: every entity with a `follows` edge from ME, except repos.
 * Pure selection only; ordering is stable (by label, then id).
 */
export function followedMakers({ entities = [], edges = [] } = {}) {
  const followed = new Set(edges.filter((x) => x.kind === "follows" && x.src === ME).map((x) => x.dst));
  return entities
    .filter((e) => followed.has(e.id) && e.kind !== "repo")
    .sort((a, b) => String(a.label ?? a.handle).localeCompare(String(b.label ?? b.handle)) || String(a.id).localeCompare(String(b.id)));
}

/** Download the handoff as a file. User-triggered only; touches no network. Returns the payload. */
export function downloadHandoff(entities, { doc = globalThis.document, now } = {}) {
  const payload = buildHandoff(entities, { now });
  const blob = new Blob([JSON.stringify(payload, null, 2) + "\n"], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = Object.assign(doc.createElement("a"), { href: url, download: HANDOFF_FILE });
  doc.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return payload;
}
