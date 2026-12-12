// POST /api/import/youtube  { maxPages = 4, maxItems = 200, pageToken = null } -> your YouTube subscriptions as
// entity.v1 channels plus `follows` edges (me -> channel). Needs Google connected with youtube.readonly:
// /api/auth/google/start?scope=youtube. Read-only; nothing is stored server-side. Bodies and tokens are never logged.
import { readSession, readBodyObject, sendJson } from "../_lib/auth.js";
import { subscriptionsToGraph } from "../../src/entities.js";

export const MAX_PAGES_CAP = 10;
export const MAX_ITEMS_CAP = 500;
export const CONNECT_URL = "/api/auth/google/start?scope=youtube";

export function subscriptionsUrl(pageToken) {
  const u = new URL("https://www.googleapis.com/youtube/v3/subscriptions");
  u.searchParams.set("part", "snippet");
  u.searchParams.set("mine", "true");
  u.searchParams.set("maxResults", "50");
  if (pageToken) u.searchParams.set("pageToken", pageToken);
  return u.toString();
}

const err = (res, status, code, message) => sendJson(res, status, { ok: false, error: code, message, connect: CONNECT_URL });

export default async function handler(req, res, deps = {}) {
  const fetchImpl = deps.fetch ?? fetch;
  if (req.method !== "POST") return sendJson(res, 405, { ok: false, error: "method_not_allowed" }, { Allow: "POST" });
  const conn = readSession(req).connections?.google;
  if (!conn?.accessToken) return err(res, 401, "YOUTUBE_NOT_CONNECTED", "Connect YouTube (Google, read-only) first.");

  const body = await readBodyObject(req);
  const maxPages = Math.min(MAX_PAGES_CAP, Math.max(1, Number.parseInt(body.maxPages ?? 4, 10) || 4));
  const maxItems = Math.min(MAX_ITEMS_CAP, Math.max(1, Number.parseInt(body.maxItems ?? 200, 10) || 200));
  let token = body.pageToken || null;
  const raw = [];
  let pagesFetched = 0;
  let truncated = false;
  let totalResults = null;

  while (pagesFetched < maxPages && raw.length < maxItems) {
    let r;
    try {
      r = await fetchImpl(subscriptionsUrl(token), { headers: { Authorization: `Bearer ${conn.accessToken}`, Accept: "application/json" } });
    } catch {
      if (raw.length) break;
      return err(res, 502, "YOUTUBE_API_ERROR", "Could not reach YouTube. Try again.");
    }
    if (!r.ok) {
      if (raw.length) break; // hand back what we have
      if (r.status === 401 || r.status === 403) return err(res, 403, "YOUTUBE_SCOPE_REQUIRED", "Allow read-only YouTube access to import subscriptions.");
      if (r.status === 429) return err(res, 429, "YOUTUBE_RATE_LIMITED", "YouTube rate-limited this request. Try again later.");
      return err(res, 502, "YOUTUBE_API_ERROR", `YouTube API ${r.status}`);
    }
    const json = await r.json().catch(() => ({}));
    const page = Array.isArray(json?.items) ? json.items : [];
    totalResults = json?.pageInfo?.totalResults ?? totalResults;
    const room = maxItems - raw.length;
    if (page.length > room) truncated = true;
    raw.push(...page.slice(0, room));
    pagesFetched += 1;
    token = json?.nextPageToken ?? null;
    if (!token || !page.length) { token = token && page.length ? token : null; break; }
  }

  const graph = subscriptionsToGraph(raw);
  const hasMore = Boolean(token) || truncated;
  // A page sliced by maxItems cannot be resumed exactly (YouTube pages are fixed at 50); re-import dedupes by id.
  const capReason = !hasMore ? null : (truncated || raw.length >= maxItems ? "maxItems" : "maxPages");
  sendJson(res, 200, {
    ok: true, source: "youtube", schema: "entity.v1",
    entities: graph.entities, edges: graph.edges,
    totalFetched: raw.length, totalResults, pagesFetched,
    nextPageToken: token, hasMore, capReason, pausedAfter: hasMore ? raw.length : null,
  });
}
