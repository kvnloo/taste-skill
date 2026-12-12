// Shared OAuth + encrypted-session helpers for the Vercel serverless functions. Pure ESM, Node `crypto` only.
//
// Sessions live entirely in one AES-256-GCM encrypted HttpOnly cookie (`taste_session`), so there is no database:
//   { v:1, connections: { x: {user, accessToken, refreshToken, expiresAt, scope, connectedAt}, github: {...} } }
// Raw tokens never leave the server: `publicSession()` is the only shape handed to the browser.
import crypto from "node:crypto";

export const SESSION_COOKIE = "taste_session";
export const TX_COOKIE = "taste_oauth_tx";
export const SESSION_TTL_S = 7 * 24 * 60 * 60;
export const TX_TTL_S = 10 * 60;
export const PROVIDER_IDS = ["x", "github", "google", "apple"];

// ---- provider registry ----------------------------------------------------------------------------------------------
export const PROVIDERS = {
  x: {
    id: "x",
    label: "X",
    env: ["X_CLIENT_ID"],
    optionalEnv: ["X_CLIENT_SECRET"],
    scopes: ["tweet.read", "users.read", "bookmark.read", "offline.access"],
    authUrl: "https://x.com/i/oauth2/authorize",
    tokenUrl: "https://api.x.com/2/oauth2/token",
    profileUrl: "https://api.x.com/2/users/me?user.fields=profile_image_url,username,name",
    pkce: true,
    supportsImport: true,
    importScope: "bookmark.read",
    clientId: (e) => e.X_CLIENT_ID,
    clientSecret: (e) => e.X_CLIENT_SECRET || null,
    normalizeProfile: (p) => ({ id: p?.data?.id, handle: p?.data?.username ? `@${p.data.username}` : null, name: p?.data?.name ?? null, avatar: (p?.data?.profile_image_url ?? "").replace("_normal", "_400x400") || null }),
  },
  github: {
    id: "github",
    label: "GitHub",
    env: ["GITHUB_CLIENT_ID", "GITHUB_CLIENT_SECRET"],
    scopes: ["read:user", "user:email"],
    authUrl: "https://github.com/login/oauth/authorize",
    tokenUrl: "https://github.com/login/oauth/access_token",
    profileUrl: "https://api.github.com/user",
    pkce: true,
    supportsImport: true,
    importScope: null, // stars are readable with the sign-in token itself
    clientId: (e) => e.GITHUB_CLIENT_ID,
    clientSecret: (e) => e.GITHUB_CLIENT_SECRET,
    normalizeProfile: (p) => ({ id: p?.id != null ? String(p.id) : null, handle: p?.login ? `@${p.login}` : null, name: p?.name ?? p?.login ?? null, avatar: p?.avatar_url ?? null }),
  },
  google: {
    id: "google",
    label: "Google",
    env: ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET"],
    scopes: ["openid", "email", "profile"],
    authUrl: "https://accounts.google.com/o/oauth2/v2/auth",
    tokenUrl: "https://oauth2.googleapis.com/token",
    profileUrl: "https://openidconnect.googleapis.com/v1/userinfo",
    pkce: true,
    nonce: true,
    supportsImport: true,
    // Import needs incremental consent: plain Google sign-in grants no YouTube access.
    importScope: "https://www.googleapis.com/auth/youtube.readonly",
    extraAuthParams: { access_type: "online", prompt: "select_account" },
    clientId: (e) => e.GOOGLE_CLIENT_ID,
    clientSecret: (e) => e.GOOGLE_CLIENT_SECRET,
    normalizeProfile: (p) => ({ id: p?.sub ?? null, handle: p?.email ?? null, name: p?.name ?? null, avatar: p?.picture ?? null }),
  },
  apple: {
    id: "apple",
    label: "Apple",
    env: ["APPLE_CLIENT_ID", "APPLE_TEAM_ID", "APPLE_KEY_ID", "APPLE_PRIVATE_KEY"],
    scopes: ["name", "email"],
    authUrl: "https://appleid.apple.com/auth/authorize",
    tokenUrl: "https://appleid.apple.com/auth/token",
    profileUrl: null,
    pkce: false,
    nonce: true,
    formPost: true,
    supportsImport: false,
    extraAuthParams: { response_mode: "form_post" },
    clientId: (e) => e.APPLE_CLIENT_ID,
    clientSecret: (e, now) => appleClientSecret(e, now),
    normalizeProfile: (_p, claims, firstLoginUser) => {
      const n = firstLoginUser?.name;
      const full = n ? [n.firstName, n.lastName].filter(Boolean).join(" ") : null;
      return { id: claims?.sub ?? null, handle: claims?.email ?? firstLoginUser?.email ?? null, name: full || claims?.email || "Apple user", avatar: null };
    },
  },
};

export const getProvider = (id) => PROVIDERS[String(id ?? "").toLowerCase()] ?? null;

export function isConfigured(provider, env = process.env) {
  return provider.env.every((k) => String(env[k] ?? "").trim() !== "");
}

// ---- base64url + random ---------------------------------------------------------------------------------------------
export const b64u = (buf) => Buffer.from(buf).toString("base64url");
export const fromB64u = (s) => Buffer.from(String(s), "base64url");
export const randomToken = (bytes = 32) => b64u(crypto.randomBytes(bytes));

// ---- PKCE -----------------------------------------------------------------------------------------------------------
export function createPkce() {
  const verifier = randomToken(48); // 64 chars, inside RFC 7636's 43..128
  const challenge = b64u(crypto.createHash("sha256").update(verifier).digest());
  return { verifier, challenge, method: "S256" };
}

// ---- AES-256-GCM sealed cookies ------------------------------------------------------------------------------------
export function isLocalhost(origin) {
  try { const h = new URL(origin).hostname; return h === "localhost" || h === "127.0.0.1" || h === "[::1]" || h === "::1"; } catch { return false; }
}

function secretKey(env, origin, purpose) {
  const secret = String(env.SESSION_SECRET ?? "");
  if (!secret) {
    if (!isLocalhost(origin ?? "")) return null; // refuse to run unsealed in production
    return crypto.createHash("sha256").update(`taste-atlas-localhost-only|${purpose}`).digest();
  }
  return crypto.createHash("sha256").update(`${purpose}|${secret}`).digest();
}

export function sealJson(obj, { env = process.env, origin = "http://localhost", purpose = "session", now = Date.now(), ttlS = SESSION_TTL_S } = {}) {
  const key = secretKey(env, origin, purpose);
  if (!key) throw Object.assign(new Error("SESSION_SECRET is not set"), { code: "session_secret_missing" });
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const payload = JSON.stringify({ ...obj, _exp: Math.floor(now / 1000) + ttlS });
  const enc = Buffer.concat([cipher.update(payload, "utf8"), cipher.final()]);
  return `v1.${b64u(iv)}.${b64u(enc)}.${b64u(cipher.getAuthTag())}`;
}

export function openJson(token, { env = process.env, origin = "http://localhost", purpose = "session", now = Date.now() } = {}) {
  try {
    const key = secretKey(env, origin, purpose);
    if (!key || !token) return null;
    const [v, iv, enc, tag] = String(token).split(".");
    if (v !== "v1" || !iv || !enc || !tag) return null;
    const d = crypto.createDecipheriv("aes-256-gcm", key, fromB64u(iv));
    d.setAuthTag(fromB64u(tag));
    const out = JSON.parse(Buffer.concat([d.update(fromB64u(enc)), d.final()]).toString("utf8"));
    if (!out || typeof out !== "object" || (out._exp ?? 0) * 1000 < now) return null;
    delete out._exp;
    return out;
  } catch { return null; }
}

// ---- cookies --------------------------------------------------------------------------------------------------------
export function parseCookies(header) {
  const out = {};
  for (const part of String(header ?? "").split(/;\s*/)) {
    const i = part.indexOf("=");
    if (i > 0) out[part.slice(0, i).trim()] = part.slice(i + 1).trim();
  }
  return out;
}

export function serializeCookie(name, value, { maxAge, secure, sameSite = "Lax", path = "/" } = {}) {
  const bits = [`${name}=${value}`, `Path=${path}`, "HttpOnly", `SameSite=${sameSite}`];
  if (maxAge != null) bits.push(`Max-Age=${maxAge}`);
  if (maxAge === 0) bits.push("Expires=Thu, 01 Jan 1970 00:00:00 GMT");
  if (secure) bits.push("Secure");
  return bits.join("; ");
}

export function requestOrigin(req, env = process.env) {
  if (env.APP_URL) return String(env.APP_URL).replace(/\/+$/, "");
  const h = req.headers ?? {};
  const proto = String(h["x-forwarded-proto"] ?? "").split(",")[0].trim() || (h.host && /^(localhost|127\.|\[::1\])/.test(h.host) ? "http" : "https");
  const host = String(h["x-forwarded-host"] ?? h.host ?? "localhost").split(",")[0].trim();
  return `${proto}://${host}`;
}

export const callbackUrl = (origin, providerId) => `${origin}/api/auth/${providerId}/callback`;
export const isSecure = (origin) => origin.startsWith("https://");

export function readSession(req, env = process.env, now = Date.now()) {
  const origin = requestOrigin(req, env);
  const raw = parseCookies(req.headers?.cookie)[SESSION_COOKIE];
  const s = raw ? openJson(raw, { env, origin, purpose: "session", now }) : null;
  return s && s.v === 1 && s.connections && typeof s.connections === "object" ? s : { v: 1, connections: {} };
}

export function sessionCookie(session, req, env = process.env, now = Date.now()) {
  const origin = requestOrigin(req, env);
  return serializeCookie(SESSION_COOKIE, sealJson(session, { env, origin, purpose: "session", now }), { maxAge: SESSION_TTL_S, secure: isSecure(origin) });
}
/** A copy of `session` without one provider's connection (the other providers stay signed in). */
export function withoutConnection(session, providerId) {
  const connections = { ...(session?.connections ?? {}) };
  delete connections[String(providerId ?? "").toLowerCase()];
  return { ...(session ?? { v: 1 }), v: 1, connections };
}
export const clearSessionCookie = (req, env = process.env) => serializeCookie(SESSION_COOKIE, "", { maxAge: 0, secure: isSecure(requestOrigin(req, env)) });
export const clearTxCookie = (req, env = process.env) => serializeCookie(TX_COOKIE, "", { maxAge: 0, secure: isSecure(requestOrigin(req, env)) });

export function txCookie(tx, req, env = process.env, now = Date.now()) {
  const origin = requestOrigin(req, env);
  return serializeCookie(TX_COOKIE, sealJson(tx, { env, origin, purpose: "tx", now, ttlS: TX_TTL_S }), { maxAge: TX_TTL_S, secure: isSecure(origin) });
}
export function readTx(req, env = process.env, now = Date.now()) {
  const origin = requestOrigin(req, env);
  const raw = parseCookies(req.headers?.cookie)[TX_COOKIE];
  return raw ? openJson(raw, { env, origin, purpose: "tx", now }) : null;
}

/** Add Set-Cookie headers without clobbering earlier ones. */
export function appendCookies(res, cookies) {
  const prev = res.getHeader?.("Set-Cookie");
  const list = [...(Array.isArray(prev) ? prev : prev ? [prev] : []), ...cookies];
  res.setHeader("Set-Cookie", list);
}

// ---- session merge + public view ------------------------------------------------------------------------------------
/** Merge one provider connection into the session. Signing in with provider B never drops provider A. */
export function mergeConnection(session, providerId, conn) {
  const base = session && session.connections ? session : { v: 1, connections: {} };
  return { v: 1, connections: { ...base.connections, [providerId]: conn } };
}

/**
 * Capability contract. `configured` (credentials exist) lives on /api/auth/providers. Per connection:
 * `supportsImport` says the provider has an importer; `authorized` says this connection was granted the import scope.
 */
export function importAuthorized(providerId, conn) {
  const p = PROVIDERS[providerId];
  if (!p?.supportsImport || !conn) return false;
  if (!p.importScope) return true;
  const granted = String(conn.scope ?? "").split(/[\s,]+/).filter(Boolean);
  return granted.includes(p.importScope);
}

/** Safe-for-browser projection: never includes accessToken / refreshToken. */
export function publicSession(session) {
  const connections = {};
  for (const [id, c] of Object.entries(session?.connections ?? {})) {
    if (!PROVIDERS[id] || !c) continue;
    connections[id] = {
      provider: id,
      // The provider's stable subject id (not a secret): the library-ownership layer keys on (provider, accountId), never on a handle or email.
      accountId: c.user?.id != null ? String(c.user.id) : null,
      handle: c.user?.handle ?? null,
      name: c.user?.name ?? null,
      avatar: c.user?.avatar ?? null,
      connectedAt: c.connectedAt ?? null,
      hasRefreshToken: Boolean(c.refreshToken),
      supportsImport: Boolean(PROVIDERS[id].supportsImport),
      authorized: importAuthorized(id, c),
    };
  }
  const first = ["x", "github", "google", "apple"].map((id) => connections[id]).find(Boolean) ?? null;
  return {
    authenticated: Object.keys(connections).length > 0,
    user: first ? { handle: first.handle, name: first.name, avatar: first.avatar, provider: first.provider } : null,
    connections,
  };
}

// ---- Apple client_secret (ES256 JWT) --------------------------------------------------------------------------------
export function normalizePem(pem) {
  return String(pem ?? "").replace(/\\n/g, "\n").trim();
}

export function appleClientSecret(env = process.env, now = Date.now()) {
  const iat = Math.floor(now / 1000);
  const header = { alg: "ES256", kid: env.APPLE_KEY_ID, typ: "JWT" };
  const claims = { iss: env.APPLE_TEAM_ID, iat, exp: iat + 5 * 60, aud: "https://appleid.apple.com", sub: env.APPLE_CLIENT_ID };
  const input = `${b64u(JSON.stringify(header))}.${b64u(JSON.stringify(claims))}`;
  const signer = crypto.createSign("SHA256");
  signer.update(input);
  const sig = signer.sign({ key: normalizePem(env.APPLE_PRIVATE_KEY), dsaEncoding: "ieee-p1363" });
  return `${input}.${b64u(sig)}`;
}

export function decodeJwtClaims(jwt) {
  try { return JSON.parse(fromB64u(String(jwt).split(".")[1]).toString("utf8")); } catch { return null; }
}

// ---- authorization request + token exchange ------------------------------------------------------------------------
/** Read-only YouTube access (subscriptions list). Requested only when the user asks to import YouTube. */
export const YOUTUBE_SCOPE = PROVIDERS.google.importScope;

/** Extra Google scopes asked for by `?scope=youtube` or `?youtube=1` on /api/auth/google/start. Plain login: none. */
export function googleScopesFor(query = {}) {
  const one = (v) => (Array.isArray(v) ? v[0] : v);
  const scope = String(one(query?.scope) ?? "").toLowerCase();
  const yt = String(one(query?.youtube) ?? "");
  return scope === "youtube" || yt === "1" || yt === "true" ? [YOUTUBE_SCOPE] : [];
}

export function buildAuthorizeUrl(provider, { clientId, redirectUri, state, nonce, challenge, extraScopes = [] }) {
  const u = new URL(provider.authUrl);
  const q = u.searchParams;
  q.set("response_type", "code");
  q.set("client_id", clientId);
  q.set("redirect_uri", redirectUri);
  const extra = (extraScopes ?? []).filter((x) => x && !provider.scopes.includes(x));
  q.set("scope", [...provider.scopes, ...extra].join(" "));
  q.set("state", state);
  if (provider.pkce && challenge) { q.set("code_challenge", challenge); q.set("code_challenge_method", "S256"); }
  if (provider.nonce && nonce) q.set("nonce", nonce);
  for (const [k, v] of Object.entries(provider.extraAuthParams ?? {})) q.set(k, v);
  // Incremental authorization: keep what was granted before (login) and add the new scope on top.
  if (extra.length) q.set("include_granted_scopes", "true");
  return u.toString();
}

export async function exchangeCode(provider, { code, verifier, redirectUri }, env = process.env, fetchImpl = fetch, now = Date.now()) {
  const clientId = provider.clientId(env);
  const secret = provider.clientSecret(env, now);
  const body = new URLSearchParams({ grant_type: "authorization_code", code, redirect_uri: redirectUri, client_id: clientId });
  if (provider.pkce && verifier) body.set("code_verifier", verifier);
  const headers = { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" };
  if (secret) {
    if (provider.id === "x") headers.Authorization = `Basic ${Buffer.from(`${clientId}:${secret}`).toString("base64")}`; // confidential X client
    else body.set("client_secret", secret);
  }
  const r = await fetchImpl(provider.tokenUrl, { method: "POST", headers, body });
  const json = await r.json().catch(() => ({}));
  if (!r.ok || json.error || !json.access_token && !json.id_token) {
    throw Object.assign(new Error(json.error_description || json.error || `token exchange failed (${r.status})`), { code: "token_exchange_failed", status: r.status });
  }
  return json;
}

export async function fetchProfile(provider, tokens, env = process.env, fetchImpl = fetch, firstLoginUser = null) {
  if (provider.id === "apple") {
    const claims = decodeJwtClaims(tokens.id_token);
    return provider.normalizeProfile(null, claims, firstLoginUser);
  }
  const r = await fetchImpl(provider.profileUrl, { headers: { Authorization: `Bearer ${tokens.access_token}`, Accept: "application/json", "User-Agent": "taste-atlas" } });
  const json = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(`profile fetch failed (${r.status})`), { code: "profile_failed", status: r.status });
  return provider.normalizeProfile(json);
}

/** Refresh an X (or any refresh-capable) connection. Returns the updated connection; rotates refresh tokens. */
export async function refreshConnection(provider, conn, env = process.env, fetchImpl = fetch, now = Date.now()) {
  if (!conn?.refreshToken) throw Object.assign(new Error("no refresh token"), { code: "token_expired" });
  const clientId = provider.clientId(env);
  const secret = provider.clientSecret(env, now);
  const body = new URLSearchParams({ grant_type: "refresh_token", refresh_token: conn.refreshToken, client_id: clientId });
  const headers = { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" };
  if (secret) headers.Authorization = `Basic ${Buffer.from(`${clientId}:${secret}`).toString("base64")}`;
  const r = await fetchImpl(provider.tokenUrl, { method: "POST", headers, body });
  const json = await r.json().catch(() => ({}));
  if (!r.ok || !json.access_token) throw Object.assign(new Error(json.error_description || json.error || "refresh failed"), { code: "token_expired", status: r.status });
  return {
    ...conn,
    accessToken: json.access_token,
    refreshToken: json.refresh_token ?? conn.refreshToken,
    expiresAt: json.expires_in ? now + Number(json.expires_in) * 1000 : null,
    scope: json.scope ?? conn.scope,
  };
}

export function connectionFromTokens(provider, tokens, user, now = Date.now()) {
  return {
    user,
    accessToken: tokens.access_token ?? null,
    refreshToken: tokens.refresh_token ?? null,
    expiresAt: tokens.expires_in ? now + Number(tokens.expires_in) * 1000 : null,
    scope: tokens.scope ?? provider.scopes.join(" "),
    connectedAt: new Date(now).toISOString(),
  };
}

// ---- tiny HTTP helpers ----------------------------------------------------------------------------------------------
export function sendJson(res, status, body, headers = {}) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  for (const [k, v] of Object.entries(headers)) res.setHeader(k, v);
  res.end(JSON.stringify(body));
}

export function redirect(res, location, status = 302) {
  res.statusCode = status;
  res.setHeader("Location", location);
  res.setHeader("Cache-Control", "no-store");
  res.end();
}

export async function readBody(req) {
  if (req.body !== undefined && req.body !== null) {
    if (typeof req.body === "string") return req.body;
    if (Buffer.isBuffer(req.body)) return req.body.toString("utf8");
    return req.body; // already parsed by the platform (Vercel parses JSON + urlencoded)
  }
  const chunks = [];
  for await (const c of req) { chunks.push(c); if (chunks.reduce((n, b) => n + b.length, 0) > 1_000_000) break; }
  return Buffer.concat(chunks).toString("utf8");
}

export async function readBodyObject(req) {
  const b = await readBody(req);
  if (b && typeof b === "object") return b;
  const text = String(b ?? "");
  if (!text) return {};
  try { return JSON.parse(text); } catch { return Object.fromEntries(new URLSearchParams(text)); }
}

/** Provider id from Vercel's dynamic route (`req.query.provider`) or, when run under another host, from the URL path. */
export function providerFromReq(req) {
  const q = req.query?.provider;
  if (q) return Array.isArray(q) ? q[0] : q;
  return String(req.url ?? "").match(/\/api\/auth\/([^/?#]+)\//)?.[1] ?? null;
}
