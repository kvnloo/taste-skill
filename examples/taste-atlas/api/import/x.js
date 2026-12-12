// POST /api/import/x  { maxPages = 3, maxItems = 200, paginationToken = null }  -> normalized X bookmarks.
// Needs a connected X account (bookmark.read). Refreshes an expired token and re-saves the encrypted session cookie.
// A run stops at whichever cap hits first and says so: `capReason` ("maxItems" | "maxPages" | null), `pausedAfter`
// (items returned before pausing, or null), `hasMore`, and `nextToken` to resume. Page size shrinks to the remaining
// item budget so a resume never skips posts.
import {
  PROVIDERS, readSession, sessionCookie, mergeConnection, refreshConnection, appendCookies, readBodyObject, sendJson,
} from "../_lib/auth.js";
import { normalizeXBookmarksResponse } from "../../src/taste-classifier.js";

const MAX_PAGES_CAP = 5;
export const MAX_ITEMS_DEFAULT = 200;
export const MAX_ITEMS_CAP = 500;
export const clampMaxItems = (v) => Math.min(MAX_ITEMS_CAP, Math.max(1, Number.parseInt(v ?? MAX_ITEMS_DEFAULT, 10) || MAX_ITEMS_DEFAULT));
export const X_PARAMS = {
  max_results: "100",
  expansions: "attachments.media_keys,author_id",
  "media.fields": "url,preview_image_url,type,width,height,alt_text",
  "tweet.fields": "created_at,entities,public_metrics,note_tweet",
  "user.fields": "username,name,profile_image_url",
};

export function bookmarksUrl(userId, paginationToken, maxResults = 100) {
  const u = new URL(`https://api.x.com/2/users/${encodeURIComponent(userId)}/bookmarks`);
  for (const [k, v] of Object.entries(X_PARAMS)) u.searchParams.set(k, v);
  // X accepts 1..100 for this endpoint; ask only for what the item budget still allows.
  u.searchParams.set("max_results", String(Math.min(100, Math.max(1, maxResults))));
  if (paginationToken) u.searchParams.set("pagination_token", paginationToken);
  return u.toString();
}

const err = (res, status, code, message, extra = {}) => sendJson(res, status, { ok: false, error: code, message, ...extra });

export default async function handler(req, res, deps = {}) {
  const fetchImpl = deps.fetch ?? fetch;
  const now = deps.now ?? Date.now();
  if (req.method !== "POST") return sendJson(res, 405, { ok: false, error: "method_not_allowed" }, { Allow: "POST" });

  let session = readSession(req, process.env, now);
  let conn = session.connections?.x;
  if (!conn?.accessToken) return err(res, 401, "X_NOT_CONNECTED", "Connect your X account first.");

  const body = await readBodyObject(req);
  const maxPages = Math.min(MAX_PAGES_CAP, Math.max(1, Number.parseInt(body.maxPages ?? 3, 10) || 3));
  const maxItems = clampMaxItems(body.maxItems);
  let token = body.paginationToken || null;
  const userId = conn.user?.id;
  if (!userId) return err(res, 401, "X_TOKEN_EXPIRED", "Reconnect your X account.");

  let refreshed = false;
  const ensureFresh = async () => {
    conn = await refreshConnection(PROVIDERS.x, conn, process.env, fetchImpl, now);
    session = mergeConnection(session, "x", conn);
    refreshed = true;
  };

  try {
    if (conn.expiresAt && conn.expiresAt - 30_000 < now && conn.refreshToken) await ensureFresh();
  } catch { return err(res, 401, "X_TOKEN_EXPIRED", "Your X session expired. Reconnect X."); }

  const items = [];
  let pagesFetched = 0;
  let totalFetched = 0;
  let retried = false;
  let truncated = false;
  let stoppedOn = null;

  while (pagesFetched < maxPages && items.length < maxItems) {
    const r = await fetchImpl(bookmarksUrl(userId, token, maxItems - items.length), { headers: { Authorization: `Bearer ${conn.accessToken}`, Accept: "application/json" } });
    if (r.status === 401 && !retried && conn.refreshToken) {
      retried = true;
      try { await ensureFresh(); continue; } catch { return finish(res, req, session, refreshed, 401, { ok: false, error: "X_TOKEN_EXPIRED", message: "Your X session expired. Reconnect X." }); }
    }
    const json = await r.json().catch(() => ({}));
    if (!r.ok) {
      const detail = json?.detail || json?.title || `X API ${r.status}`;
      const status = r.status === 402 || json?.title === "CreditsDepleted" ? 402 : r.status;
      const map = { 402: ["X_CREDITS_REQUIRED", "The X API needs credits/paid access for bookmarks."], 403: ["X_SCOPE_MISSING", "Reconnect X and allow bookmark access (bookmark.read)."], 429: ["X_RATE_LIMITED", "X rate-limited this request. Try again in a few minutes."], 401: ["X_TOKEN_EXPIRED", "Your X session expired. Reconnect X."] };
      const [code, message] = map[status] ?? ["X_API_ERROR", `X API error (${r.status}).`];
      // return what we already have on a mid-run failure
      if (items.length) { stoppedOn = code; break; }
      return finish(res, req, session, refreshed, status in map ? status : 502, { ok: false, error: code, message, detail });
    }
    const page = normalizeXBookmarksResponse(json);
    const room = maxItems - items.length;
    if (page.length > room) truncated = true; // only if X ignored max_results; slice and say so
    items.push(...page.slice(0, room));
    totalFetched += json?.data?.length ?? 0;
    pagesFetched += 1;
    token = json?.meta?.next_token ?? null;
    if (!token) break;
  }

  const hasMore = Boolean(token) || truncated;
  const capReason = !hasMore || stoppedOn ? null : (truncated || items.length >= maxItems ? "maxItems" : "maxPages");
  return finish(res, req, session, refreshed, 200, {
    ok: true, source: "x", items, totalFetched, pagesFetched, nextToken: token,
    maxItems, hasMore, capReason, pausedAfter: hasMore ? items.length : null,
    ...(stoppedOn ? { stoppedOn } : {}),
  });
}

function finish(res, req, session, refreshed, status, payload) {
  if (refreshed) appendCookies(res, [sessionCookie(session, req)]);
  sendJson(res, status, payload);
}
