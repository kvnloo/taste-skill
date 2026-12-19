// POST /api/import/github  { maxPages = 3, page = 1 } -> starred repos as classified specimens with OpenGraph cards.
import { readSession, readBodyObject, sendJson } from "../_lib/auth.js";
import { normalizeGitHubStars } from "../../src/taste-classifier.js";

const MAX_PAGES_CAP = 5;
export const starsUrl = (page) => `https://api.github.com/user/starred?per_page=100&page=${page}`;

export default async function handler(req, res, deps = {}) {
  const fetchImpl = deps.fetch ?? fetch;
  if (req.method !== "POST") return sendJson(res, 405, { ok: false, error: "method_not_allowed" }, { Allow: "POST" });
  const conn = readSession(req, process.env, deps.now ?? Date.now()).connections?.github;
  if (!conn?.accessToken) return sendJson(res, 401, { ok: false, error: "GITHUB_NOT_CONNECTED", message: "Connect your GitHub account first." });

  const body = await readBodyObject(req);
  const maxPages = Math.min(MAX_PAGES_CAP, Math.max(1, Number.parseInt(body.maxPages ?? 3, 10) || 3));
  let page = Math.max(1, Number.parseInt(body.page ?? 1, 10) || 1);
  const items = [];
  let pagesFetched = 0;
  let totalFetched = 0;
  let nextPage = null;

  while (pagesFetched < maxPages) {
    const r = await fetchImpl(starsUrl(page), {
      headers: { Authorization: `Bearer ${conn.accessToken}`, Accept: "application/vnd.github.star+json", "X-GitHub-Api-Version": "2022-11-28", "User-Agent": "taste-atlas" },
    });
    if (!r.ok) {
      if (items.length) break;
      const code = r.status === 401 ? "GITHUB_TOKEN_EXPIRED" : r.status === 403 || r.status === 429 ? "GITHUB_RATE_LIMITED" : "GITHUB_API_ERROR";
      return sendJson(res, r.status === 401 ? 401 : r.status === 403 || r.status === 429 ? 429 : 502, { ok: false, error: code, message: code === "GITHUB_TOKEN_EXPIRED" ? "Reconnect GitHub." : `GitHub API ${r.status}` });
    }
    const repos = await r.json().catch(() => []);
    items.push(...normalizeGitHubStars(repos));
    totalFetched += Array.isArray(repos) ? repos.length : 0;
    pagesFetched += 1;
    const more = /rel="next"/.test(r.headers?.get?.("link") ?? "") || (Array.isArray(repos) && repos.length === 100);
    page += 1;
    if (!more || !Array.isArray(repos) || repos.length === 0) { nextPage = null; break; }
    nextPage = page;
  }
  sendJson(res, 200, { ok: true, source: "github", items, totalFetched, pagesFetched, nextPage });
}
