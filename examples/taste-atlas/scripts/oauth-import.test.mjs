// Pure-Node tests for the Taste Atlas OAuth + bookmark-import pipeline. No node_modules, no network, no browser:
// sealed cookies, PKCE, the Apple ES256 client secret, the X / GitHub import handlers (with an injected fetch),
// and every importer parser plus the classifier. Run: node --test scripts/oauth-import.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";

process.env.SESSION_SECRET = "test-secret-please-ignore-0123456789";
process.env.APP_URL = "https://taste.example.test";
for (const k of ["X_CLIENT_ID", "X_CLIENT_SECRET", "GITHUB_CLIENT_ID", "GITHUB_CLIENT_SECRET", "GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "APPLE_CLIENT_ID", "APPLE_TEAM_ID", "APPLE_KEY_ID", "APPLE_PRIVATE_KEY"]) delete process.env[k];

const auth = await import("../api/_lib/auth.js");
const xHandler = (await import("../api/import/x.js")).default;
const ghHandler = (await import("../api/import/github.js")).default;
const providersHandler = (await import("../api/auth/providers.js")).default;
const cls = await import("../src/taste-classifier.js");
const { sampleBookmarks } = await import("../src/sample-bookmarks.js");
const { buildTasteCatalog } = await import("../src/taste-data.js");
const { TECHNIQUES } = await import("../src/taxonomy.js");

const NOW = Date.parse("2026-12-11T12:00:00Z");
const ENV = { SESSION_SECRET: "s3cret" };

// ---- tiny req/res mocks -----------------------------------------------------------------------------------------------
function mockRes() {
  const headers = {};
  return {
    statusCode: 200, headers, body: "",
    setHeader(k, v) { headers[k.toLowerCase()] = v; },
    getHeader(k) { return headers[k.toLowerCase()]; },
    end(b) { this.body = b ?? ""; },
    json() { return JSON.parse(this.body); },
  };
}
const mockReq = (opts = {}) => ({ method: opts.method ?? "POST", headers: { host: "taste.example.test", ...(opts.headers ?? {}) }, body: opts.body, url: opts.url, query: opts.query });
const cookieValue = (setCookie, name) => (Array.isArray(setCookie) ? setCookie : [setCookie]).filter(Boolean).map((c) => c.split(";")[0]).find((c) => c.startsWith(`${name}=`));

function sessionReq(connections, body = {}, now = NOW) {
  const cookie = auth.sessionCookie({ v: 1, connections }, mockReq(), process.env, now).split(";")[0];
  return mockReq({ headers: { cookie }, body });
}
const xConn = (over = {}) => ({ user: { id: "42", handle: "@kev", name: "Kev" }, accessToken: "AT-secret", refreshToken: "RT-secret", expiresAt: NOW + 3_600_000, ...over });
const jsonResp = (status, body, headers = {}) => ({ ok: status >= 200 && status < 300, status, headers: { get: (k) => headers[k.toLowerCase()] ?? null }, json: async () => body });

// ---- sealed cookies ---------------------------------------------------------------------------------------------------
test("sealJson/openJson round-trips and rejects tamper, wrong purpose, wrong secret and expiry", () => {
  const token = auth.sealJson({ a: 1, nested: { b: "two" } }, { env: ENV, origin: "https://x.test", now: NOW });
  assert.match(token, /^v1\.[\w-]+\.[\w-]+\.[\w-]+$/);
  assert.deepEqual(auth.openJson(token, { env: ENV, origin: "https://x.test", now: NOW + 1000 }), { a: 1, nested: { b: "two" } });
  const parts = token.split(".");
  parts[2] = parts[2].slice(0, -2) + (parts[2].endsWith("AA") ? "BB" : "AA");
  assert.equal(auth.openJson(parts.join("."), { env: ENV, origin: "https://x.test", now: NOW }), null, "tampered ciphertext");
  assert.equal(auth.openJson(token, { env: ENV, origin: "https://x.test", purpose: "tx", now: NOW }), null, "wrong purpose");
  assert.equal(auth.openJson(token, { env: { SESSION_SECRET: "other" }, origin: "https://x.test", now: NOW }), null, "wrong secret");
  assert.equal(auth.openJson(token, { env: ENV, origin: "https://x.test", now: NOW + (auth.SESSION_TTL_S + 5) * 1000 }), null, "expired");
  assert.equal(auth.openJson("garbage", { env: ENV, now: NOW }), null);
  assert.equal(auth.openJson("", { env: ENV, now: NOW }), null);
});

test("without SESSION_SECRET sealing works only on a localhost origin", () => {
  assert.throws(() => auth.sealJson({ a: 1 }, { env: {}, origin: "https://prod.example" }), (e) => e.code === "session_secret_missing");
  const t = auth.sealJson({ a: 1 }, { env: {}, origin: "http://localhost:3000", now: NOW });
  assert.deepEqual(auth.openJson(t, { env: {}, origin: "http://localhost:3000", now: NOW }), { a: 1 });
  assert.equal(auth.openJson(t, { env: {}, origin: "https://prod.example", now: NOW }), null);
  assert.ok(auth.isLocalhost("http://127.0.0.1:8080"));
  assert.ok(!auth.isLocalhost("https://evil.localhost.example.com"));
});

test("cookie serialize/parse and Set-Cookie flags", () => {
  const c = auth.serializeCookie("k", "v", { maxAge: 60, secure: true });
  assert.match(c, /^k=v; Path=\/; HttpOnly; SameSite=Lax; Max-Age=60; Secure$/);
  assert.match(auth.serializeCookie("k", "", { maxAge: 0 }), /Max-Age=0; Expires=Thu, 01 Jan 1970/);
  assert.deepEqual(auth.parseCookies("a=1; b=two=2;  c=3"), { a: "1", b: "two=2", c: "3" });
  assert.deepEqual(auth.parseCookies(undefined), {});
  const res = mockRes();
  auth.appendCookies(res, ["a=1"]);
  auth.appendCookies(res, ["b=2"]);
  assert.deepEqual(res.getHeader("Set-Cookie"), ["a=1", "b=2"]);
});

test("session cookie round-trips through readSession and survives a second provider", () => {
  const req = sessionReq({ x: xConn() });
  const s = auth.readSession(req, process.env, NOW);
  assert.equal(s.connections.x.accessToken, "AT-secret");
  const merged = auth.mergeConnection(s, "github", { user: { handle: "@kev-gh" }, accessToken: "gh-secret" });
  assert.ok(merged.connections.x && merged.connections.github, "signing in with B never drops A");
  assert.deepEqual(auth.readSession(mockReq(), process.env, NOW), { v: 1, connections: {} });
});

test("publicSession never leaks tokens", () => {
  const pub = auth.publicSession({ v: 1, connections: { x: xConn(), github: { user: { handle: "@g" }, accessToken: "gh-secret", refreshToken: null }, bogus: { accessToken: "nope" } } });
  const text = JSON.stringify(pub);
  for (const secret of ["AT-secret", "RT-secret", "gh-secret", "nope", "accessToken", "refreshToken"]) assert.ok(!text.includes(secret), `leaked ${secret}`);
  assert.equal(pub.authenticated, true);
  assert.equal(pub.user.provider, "x");
  assert.equal(pub.connections.x.hasRefreshToken, true);
  assert.equal(pub.connections.github.supportsImport, true);
  assert.equal(auth.publicSession(null).authenticated, false);
});

// ---- PKCE + authorize URLs --------------------------------------------------------------------------------------------
test("createPkce produces an S256 challenge of a 43..128 char verifier", () => {
  const p = auth.createPkce();
  assert.ok(p.verifier.length >= 43 && p.verifier.length <= 128);
  assert.match(p.verifier, /^[A-Za-z0-9_-]+$/);
  assert.equal(p.challenge, crypto.createHash("sha256").update(p.verifier).digest("base64url"));
  assert.equal(p.method, "S256");
  assert.notEqual(auth.createPkce().verifier, p.verifier);
});

test("buildAuthorizeUrl: X uses PKCE + bookmark scope, Google adds nonce, Apple uses form_post without PKCE", () => {
  const base = { clientId: "cid", redirectUri: "https://t.test/api/auth/x/callback", state: "st", nonce: "no", challenge: "ch" };
  const x = new URL(auth.buildAuthorizeUrl(auth.PROVIDERS.x, base));
  assert.equal(x.origin + x.pathname, "https://x.com/i/oauth2/authorize");
  assert.equal(x.searchParams.get("response_type"), "code");
  assert.equal(x.searchParams.get("client_id"), "cid");
  assert.equal(x.searchParams.get("code_challenge"), "ch");
  assert.equal(x.searchParams.get("code_challenge_method"), "S256");
  assert.equal(x.searchParams.get("state"), "st");
  assert.ok(x.searchParams.get("scope").split(" ").includes("bookmark.read"));
  assert.ok(x.searchParams.get("scope").split(" ").includes("offline.access"));
  assert.equal(x.searchParams.get("nonce"), null);

  const g = new URL(auth.buildAuthorizeUrl(auth.PROVIDERS.google, base));
  assert.equal(g.searchParams.get("nonce"), "no");
  assert.equal(g.searchParams.get("prompt"), "select_account");
  assert.ok(g.searchParams.get("scope").includes("openid"));

  const a = new URL(auth.buildAuthorizeUrl(auth.PROVIDERS.apple, base));
  assert.equal(a.searchParams.get("response_mode"), "form_post");
  assert.equal(a.searchParams.get("code_challenge"), null);
  assert.equal(a.searchParams.get("nonce"), "no");

  const gh = new URL(auth.buildAuthorizeUrl(auth.PROVIDERS.github, base));
  assert.equal(gh.searchParams.get("code_challenge_method"), "S256");
});

// ---- Apple ES256 client secret ----------------------------------------------------------------------------------------
test("appleClientSecret is a valid ES256 JWT (ieee-p1363) and tolerates a PEM with literal \\n", () => {
  const { privateKey, publicKey } = crypto.generateKeyPairSync("ec", { namedCurve: "P-256" });
  const pem = privateKey.export({ type: "pkcs8", format: "pem" }).trim();
  const env = { APPLE_CLIENT_ID: "com.example.web", APPLE_TEAM_ID: "TEAM123456", APPLE_KEY_ID: "KEY1234567", APPLE_PRIVATE_KEY: pem.replace(/\n/g, "\\n") };
  const jwt = auth.appleClientSecret(env, NOW);
  const [h, c, s] = jwt.split(".");
  assert.deepEqual(JSON.parse(Buffer.from(h, "base64url")), { alg: "ES256", kid: "KEY1234567", typ: "JWT" });
  const claims = JSON.parse(Buffer.from(c, "base64url"));
  assert.equal(claims.iss, "TEAM123456");
  assert.equal(claims.sub, "com.example.web");
  assert.equal(claims.aud, "https://appleid.apple.com");
  assert.equal(claims.iat, Math.floor(NOW / 1000));
  assert.ok(claims.exp > claims.iat && claims.exp - claims.iat <= 6 * 60 * 60 * 24 * 30);
  const sig = Buffer.from(s, "base64url");
  assert.equal(sig.length, 64, "raw r||s signature");
  const ok = crypto.verify("sha256", Buffer.from(`${h}.${c}`), { key: publicKey, dsaEncoding: "ieee-p1363" }, sig);
  assert.ok(ok, "signature verifies against the public key");
  assert.equal(auth.decodeJwtClaims(jwt).sub, "com.example.web");
  assert.equal(auth.normalizePem("a\\nb"), "a\nb");
});

// ---- token exchange ---------------------------------------------------------------------------------------------------
test("exchangeCode: public X client sends client_id + verifier, confidential X uses Basic, GitHub puts the secret in the body", async () => {
  const calls = [];
  const fetchImpl = async (url, init) => { calls.push({ url, init }); return jsonResp(200, { access_token: "AT", refresh_token: "RT", expires_in: 7200 }); };
  await auth.exchangeCode(auth.PROVIDERS.x, { code: "c1", verifier: "v1", redirectUri: "https://t.test/cb" }, { X_CLIENT_ID: "xid" }, fetchImpl, NOW);
  assert.equal(calls[0].url, "https://api.x.com/2/oauth2/token");
  assert.equal(calls[0].init.headers.Authorization, undefined);
  assert.equal(calls[0].init.body.get("code_verifier"), "v1");
  assert.equal(calls[0].init.body.get("client_id"), "xid");
  assert.equal(calls[0].init.body.get("grant_type"), "authorization_code");

  await auth.exchangeCode(auth.PROVIDERS.x, { code: "c1", verifier: "v1", redirectUri: "https://t.test/cb" }, { X_CLIENT_ID: "xid", X_CLIENT_SECRET: "xsec" }, fetchImpl, NOW);
  assert.equal(calls[1].init.headers.Authorization, `Basic ${Buffer.from("xid:xsec").toString("base64")}`);
  assert.equal(calls[1].init.body.get("client_secret"), null);

  await auth.exchangeCode(auth.PROVIDERS.github, { code: "c2", verifier: "v2", redirectUri: "https://t.test/cb" }, { GITHUB_CLIENT_ID: "gid", GITHUB_CLIENT_SECRET: "gsec" }, fetchImpl, NOW);
  assert.equal(calls[2].init.body.get("client_secret"), "gsec");
  assert.equal(calls[2].init.headers.Authorization, undefined);
});

test("exchangeCode throws a coded error when the token endpoint rejects", async () => {
  const bad = async () => jsonResp(400, { error: "invalid_grant", error_description: "code expired" });
  await assert.rejects(auth.exchangeCode(auth.PROVIDERS.github, { code: "c", redirectUri: "r" }, { GITHUB_CLIENT_ID: "a", GITHUB_CLIENT_SECRET: "b" }, bad, NOW), (e) => e.code === "token_exchange_failed" && /code expired/.test(e.message));
  const noToken = async () => jsonResp(200, { error: "bad_verification_code" });
  await assert.rejects(auth.exchangeCode(auth.PROVIDERS.github, { code: "c", redirectUri: "r" }, { GITHUB_CLIENT_ID: "a", GITHUB_CLIENT_SECRET: "b" }, noToken, NOW));
});

test("fetchProfile normalizes X, GitHub and Apple (id_token claims + first-login name)", async () => {
  const f = (json) => async () => jsonResp(200, json);
  const x = await auth.fetchProfile(auth.PROVIDERS.x, { access_token: "t" }, {}, f({ data: { id: "42", username: "kev", name: "Kev", profile_image_url: "https://p/a.jpg" } }));
  assert.equal(x.handle, "@kev");
  assert.equal(x.id, "42");
  const gh = await auth.fetchProfile(auth.PROVIDERS.github, { access_token: "t" }, {}, f({ id: 7, login: "octo", name: null, avatar_url: "https://a/b.png" }));
  assert.equal(gh.handle, "@octo");
  assert.equal(gh.name, "octo");
  const idToken = `h.${Buffer.from(JSON.stringify({ sub: "apple-sub", email: "u@privaterelay.appleid.com" })).toString("base64url")}.s`;
  const ap = await auth.fetchProfile(auth.PROVIDERS.apple, { id_token: idToken }, {}, null, { name: { firstName: "Ada", lastName: "L" } });
  assert.equal(ap.id, "apple-sub");
  assert.equal(ap.name, "Ada L");
  await assert.rejects(auth.fetchProfile(auth.PROVIDERS.x, { access_token: "t" }, {}, async () => jsonResp(500, {})), (e) => e.code === "profile_failed");
});

test("connectionFromTokens computes expiry and refreshConnection rotates tokens", async () => {
  const conn = auth.connectionFromTokens(auth.PROVIDERS.x, { access_token: "A", refresh_token: "R", expires_in: 7200 }, { id: "1" }, NOW);
  assert.equal(conn.expiresAt, NOW + 7_200_000);
  assert.equal(conn.accessToken, "A");
  const refreshed = await auth.refreshConnection(auth.PROVIDERS.x, conn, { X_CLIENT_ID: "xid" }, async (url, init) => {
    assert.equal(init.body.get("grant_type"), "refresh_token");
    assert.equal(init.body.get("refresh_token"), "R");
    return jsonResp(200, { access_token: "A2", refresh_token: "R2", expires_in: 3600 });
  }, NOW);
  assert.equal(refreshed.accessToken, "A2");
  assert.equal(refreshed.refreshToken, "R2");
  assert.equal(refreshed.expiresAt, NOW + 3_600_000);
  await assert.rejects(auth.refreshConnection(auth.PROVIDERS.x, { accessToken: "x" }, {}, null, NOW), (e) => e.code === "token_expired");
});

test("capability contract: Google/X/GitHub support import; authorized = import scope granted", async () => {
  for (const id of ["google", "x", "github"]) assert.equal(auth.PROVIDERS[id].supportsImport, true, id);
  assert.equal(auth.PROVIDERS.apple.supportsImport, false);
  assert.equal(auth.YOUTUBE_SCOPE, "https://www.googleapis.com/auth/youtube.readonly");
  const g = (scope) => ({ user: { handle: "kev@example.test" }, accessToken: "g-secret", scope });
  const pub = auth.publicSession({ v: 1, connections: {
    google: g("openid email profile"),
    x: xConn({ scope: "tweet.read users.read offline.access" }),
    github: { user: { handle: "@g" }, accessToken: "gh-secret", scope: "read:user" },
  } });
  assert.equal(pub.connections.google.supportsImport, true);
  assert.equal(pub.connections.google.authorized, false, "plain Google sign-in never authorizes YouTube import");
  assert.equal(pub.connections.x.authorized, false, "X without bookmark.read is not authorized");
  assert.equal(pub.connections.github.authorized, true, "GitHub stars need only the sign-in token");
  const ok = auth.publicSession({ v: 1, connections: { google: g(`openid email ${auth.YOUTUBE_SCOPE}`), x: xConn({ scope: "tweet.read bookmark.read" }) } });
  assert.equal(ok.connections.google.authorized, true);
  assert.equal(ok.connections.x.authorized, true);
  assert.equal(auth.importAuthorized("google", { scope: `${auth.YOUTUBE_SCOPE}.extra` }), false, "scope match is exact, not a prefix");
  assert.equal(auth.importAuthorized("apple", { scope: "name email" }), false);
  assert.equal(auth.importAuthorized("google", null), false);
  // The browser registry mirrors the server contract.
  const { getConnector } = await import("../src/connectors.js");
  for (const [cid, pid] of [["youtube", "google"], ["x", "x"], ["github", "github"]]) {
    const c = getConnector(cid);
    assert.equal(c.provider, pid);
    assert.equal(c.supportsImport, true);
    assert.equal(c.importScope, auth.PROVIDERS[pid].importScope, cid);
  }
  // Sheet state machine: unconfigured -> connect -> needs-scope -> authorized.
  const { connectorCapability } = await import("../src/import-sheet.js");
  const providers = { google: { configured: false } };
  assert.equal(connectorCapability("google", providers, null), "unconfigured");
  assert.equal(connectorCapability("google", { google: { configured: true } }, null), "connect");
  assert.equal(connectorCapability("google", null, null), "connect", "providers endpoint unavailable falls back to connect");
  assert.equal(connectorCapability("google", providers, pub), "needs-scope");
  assert.equal(connectorCapability("google", providers, ok), "authorized");
  assert.equal(connectorCapability("github", providers, pub), "authorized");
});

// ---- /api/auth/providers ----------------------------------------------------------------------------------------------
test("providers handler reports configured flags + callback URLs and never returns secrets", () => {
  const saved = { ...process.env };
  process.env.GITHUB_CLIENT_ID = "gid-visible-only-as-flag";
  process.env.GITHUB_CLIENT_SECRET = "SUPER-SECRET-VALUE";
  try {
    const res = mockRes();
    providersHandler(mockReq({ method: "GET" }), res);
    assert.equal(res.statusCode, 200);
    const out = res.json();
    assert.equal(out.sessionReady, true);
    assert.equal(out.providers.github.configured, true);
    assert.equal(out.providers.x.configured, false);
    assert.equal(out.providers.apple.configured, false);
    assert.equal(out.providers.google.configured, false, "configured means credentials exist");
    for (const id of ["google", "x", "github"]) assert.equal(out.providers[id].supportsImport, true, id);
    assert.equal(out.providers.google.importScope, auth.YOUTUBE_SCOPE);
    assert.equal(out.providers.x.callbackUrl, "https://taste.example.test/api/auth/x/callback");
    assert.deepEqual(Object.keys(out.providers).sort(), ["apple", "github", "google", "x"]);
    assert.ok(out.providers.x.envVars.includes("X_CLIENT_ID"));
    assert.ok(out.providers.apple.envVars.includes("APPLE_PRIVATE_KEY"));
    assert.ok(!res.body.includes("SUPER-SECRET-VALUE"));
    assert.ok(!res.body.includes("gid-visible-only-as-flag"));
    const post = mockRes();
    providersHandler(mockReq({ method: "POST" }), post);
    assert.equal(post.statusCode, 405);
  } finally {
    for (const k of Object.keys(process.env)) if (!(k in saved)) delete process.env[k];
    Object.assign(process.env, saved);
    delete process.env.GITHUB_CLIENT_ID;
    delete process.env.GITHUB_CLIENT_SECRET;
  }
});

// ---- X import handler -------------------------------------------------------------------------------------------------
const xPage = (ids, next) => ({
  data: ids.map((id) => ({ id, text: `Tweet ${id} about a vermilion accent colour`, author_id: "u1", created_at: "2026-01-02T03:04:05Z", attachments: { media_keys: [`m${id}`] } })),
  includes: {
    users: [{ id: "u1", username: "craftnotes", name: "Craft Notes" }],
    media: ids.map((id) => ({ media_key: `m${id}`, type: "photo", url: `https://pbs.twimg.com/media/${id}.jpg`, alt_text: "alt" })),
  },
  meta: { result_count: ids.length, ...(next ? { next_token: next } : {}) },
});

test("X import paginates with next_token, normalizes, and does not leak tokens", async () => {
  const urls = [];
  const fetchImpl = async (url, init) => {
    urls.push(url);
    assert.equal(init.headers.Authorization, "Bearer AT-secret");
    const t = new URL(url).searchParams.get("pagination_token");
    return jsonResp(200, t ? xPage(["3", "4"], null) : xPage(["1", "2"], "NEXT1"));
  };
  const res = mockRes();
  await xHandler(sessionReq({ x: xConn() }, { maxPages: 3 }), res, { fetch: fetchImpl, now: NOW });
  assert.equal(res.statusCode, 200);
  const out = res.json();
  assert.equal(out.ok, true);
  assert.equal(out.source, "x");
  assert.equal(out.pagesFetched, 2);
  assert.equal(out.totalFetched, 4);
  assert.equal(out.nextToken, null);
  assert.deepEqual(out.items.map((i) => i.id), ["x-1", "x-2", "x-3", "x-4"]);
  assert.ok(out.items.every((i) => i.imported && i.sourceApp === "x" && i.author === "craftnotes"));
  assert.match(urls[0], /^https:\/\/api\.x\.com\/2\/users\/42\/bookmarks\?/);
  assert.match(urls[0], /max_results=100/);
  assert.match(urls[1], /pagination_token=NEXT1/);
  assert.ok(!res.body.includes("AT-secret") && !res.body.includes("RT-secret"));
  assert.equal(res.getHeader("Set-Cookie"), undefined, "no refresh -> no cookie rewrite");
});

test("X import stops at maxPages and hands back nextToken", async () => {
  let n = 0;
  const fetchImpl = async () => { n += 1; return jsonResp(200, xPage([`a${n}`], `T${n}`)); };
  const res = mockRes();
  await xHandler(sessionReq({ x: xConn() }, { maxPages: 2 }), res, { fetch: fetchImpl, now: NOW });
  const out = res.json();
  assert.equal(out.pagesFetched, 2);
  assert.equal(out.nextToken, "T2");
  assert.equal(n, 2);
});

test("X import maps API failures to structured codes", async () => {
  const cases = [
    [402, { title: "CreditsDepleted", detail: "no credits" }, 402, "X_CREDITS_REQUIRED"],
    [403, { title: "Forbidden" }, 403, "X_SCOPE_MISSING"],
    [429, { title: "Too Many Requests" }, 429, "X_RATE_LIMITED"],
    [500, { title: "Server error", detail: "boom" }, 502, "X_API_ERROR"],
  ];
  for (const [status, body, expectStatus, code] of cases) {
    const res = mockRes();
    await xHandler(sessionReq({ x: xConn({ refreshToken: null }) }, {}), res, { fetch: async () => jsonResp(status, body), now: NOW });
    assert.equal(res.statusCode, expectStatus, `status for ${code}`);
    const out = res.json();
    assert.equal(out.ok, false);
    assert.equal(out.error, code);
    assert.ok(out.message);
  }
});

test("X import needs a connected X account and POST", async () => {
  const res = mockRes();
  await xHandler(mockReq({ body: {} }), res, { fetch: async () => assert.fail("no fetch"), now: NOW });
  assert.equal(res.statusCode, 401);
  assert.equal(res.json().error, "X_NOT_CONNECTED");
  const only = mockRes();
  await xHandler(sessionReq({ github: { accessToken: "gh", user: { handle: "@g" } } }, {}), only, { fetch: async () => assert.fail("no fetch"), now: NOW });
  assert.equal(only.json().error, "X_NOT_CONNECTED");
  const get = mockRes();
  await xHandler(mockReq({ method: "GET" }), get, { now: NOW });
  assert.equal(get.statusCode, 405);
});

test("X import refreshes an expired token, re-seals the cookie and keeps going", async () => {
  process.env.X_CLIENT_ID = "xid";
  try {
    const calls = [];
    const fetchImpl = async (url, init) => {
      calls.push(url);
      if (url === auth.PROVIDERS.x.tokenUrl) return jsonResp(200, { access_token: "AT-new", refresh_token: "RT-new", expires_in: 7200 });
      assert.equal(init.headers.Authorization, "Bearer AT-new", "refreshed token used for the API call");
      return jsonResp(200, xPage(["9"], null));
    };
    const res = mockRes();
    await xHandler(sessionReq({ x: xConn({ expiresAt: NOW - 1000 }) }, {}), res, { fetch: fetchImpl, now: NOW });
    assert.equal(res.statusCode, 200);
    assert.equal(res.json().items.length, 1);
    assert.equal(calls[0], auth.PROVIDERS.x.tokenUrl);
    const set = cookieValue(res.getHeader("Set-Cookie"), auth.SESSION_COOKIE);
    assert.ok(set, "session cookie re-set");
    const reopened = auth.openJson(set.split("=")[1], { env: process.env, origin: "https://taste.example.test", purpose: "session", now: NOW });
    assert.equal(reopened.connections.x.accessToken, "AT-new");
    assert.equal(reopened.connections.x.refreshToken, "RT-new");
    assert.ok(!res.body.includes("AT-new"));
  } finally { delete process.env.X_CLIENT_ID; }
});

test("X import retries once after a 401 by refreshing, and reports X_TOKEN_EXPIRED when refresh fails", async () => {
  process.env.X_CLIENT_ID = "xid";
  try {
    let apiCalls = 0;
    const ok = async (url) => {
      if (url === auth.PROVIDERS.x.tokenUrl) return jsonResp(200, { access_token: "AT2", expires_in: 7200 });
      apiCalls += 1;
      return apiCalls === 1 ? jsonResp(401, { title: "Unauthorized" }) : jsonResp(200, xPage(["5"], null));
    };
    const res = mockRes();
    await xHandler(sessionReq({ x: xConn() }, {}), res, { fetch: ok, now: NOW });
    assert.equal(res.statusCode, 200);
    assert.equal(res.json().items[0].id, "x-5");

    const dead = async (url) => (url === auth.PROVIDERS.x.tokenUrl ? jsonResp(400, { error: "invalid_grant" }) : jsonResp(401, {}));
    const res2 = mockRes();
    await xHandler(sessionReq({ x: xConn() }, {}), res2, { fetch: dead, now: NOW });
    assert.equal(res2.statusCode, 401);
    assert.equal(res2.json().error, "X_TOKEN_EXPIRED");
  } finally { delete process.env.X_CLIENT_ID; }
});

// ---- GitHub import handler --------------------------------------------------------------------------------------------
const repo = (n, extra = {}) => ({ full_name: `octo/repo-${n}`, name: `repo-${n}`, owner: { login: "octo" }, description: `Repo ${n} for a grid system`, html_url: `https://github.com/octo/repo-${n}`, topics: ["design"], language: "CSS", stargazers_count: n, ...extra });

test("GitHub import paginates via the Link header, returns nextPage and OpenGraph cards", async () => {
  const seen = [];
  const fetchImpl = async (url, init) => {
    seen.push(url);
    assert.equal(init.headers.Authorization, "Bearer gh-secret");
    const page = Number(new URL(url).searchParams.get("page"));
    return jsonResp(200, page === 1 ? [repo(1), repo(2)] : [repo(3)], page === 1 ? { link: '<https://api.github.com/user/starred?page=2>; rel="next"' } : {});
  };
  const res = mockRes();
  await ghHandler(sessionReq({ github: { user: { handle: "@octo" }, accessToken: "gh-secret" } }, { maxPages: 1 }), res, { fetch: fetchImpl, now: NOW });
  let out = res.json();
  assert.equal(out.ok, true);
  assert.equal(out.source, "github");
  assert.equal(out.items.length, 2);
  assert.equal(out.nextPage, 2);
  assert.equal(out.items[0].thumb, "https://opengraph.githubassets.com/1/octo/repo-1");
  assert.equal(out.items[0].sourceApp, "github");
  assert.ok(!res.body.includes("gh-secret"));

  const res2 = mockRes();
  await ghHandler(sessionReq({ github: { user: { handle: "@octo" }, accessToken: "gh-secret" } }, { maxPages: 3, page: 2 }), res2, { fetch: fetchImpl, now: NOW });
  out = res2.json();
  assert.equal(out.items.length, 1);
  assert.equal(out.nextPage, null);
  assert.match(seen.at(-1), /page=2/);
});

test("GitHub import error codes", async () => {
  const conn = { github: { user: { handle: "@octo" }, accessToken: "gh-secret" } };
  const run = async (status) => { const r = mockRes(); await ghHandler(sessionReq(conn, {}), r, { fetch: async () => jsonResp(status, {}), now: NOW }); return [r.statusCode, r.json().error]; };
  assert.deepEqual(await run(401), [401, "GITHUB_TOKEN_EXPIRED"]);
  assert.deepEqual(await run(403), [429, "GITHUB_RATE_LIMITED"]);
  assert.deepEqual(await run(500), [502, "GITHUB_API_ERROR"]);
  const none = mockRes();
  await ghHandler(mockReq({ body: {} }), none, { fetch: async () => assert.fail("no fetch") });
  assert.equal(none.statusCode, 401);
  assert.equal(none.json().error, "GITHUB_NOT_CONNECTED");
});

// ---- classifier + parsers ---------------------------------------------------------------------------------------------
test("classifyBookmark keeps a given technique, otherwise infers a valid one, and always marks the record imported", () => {
  const given = cls.classifyBookmark({ id: "g1", technique: "stagger", text: "anything", sourceApp: "x", author: "@someone" });
  assert.equal(given.technique, "stagger");
  assert.equal(given.imported, true);
  assert.equal(given.sourceApp, "x");
  assert.equal(given.author, "someone");
  assert.ok(given.op && given.domain && given.m && given.id === "g1");
  const ids = new Set(TECHNIQUES.map((t) => t.id));
  const guess = cls.classifyBookmark({ text: "Stagger list items so the cascade tells the eye the order", url: "https://example.com/a" });
  assert.ok(ids.has(guess.technique));
  assert.equal(guess.sourceApp, "web");
  assert.ok(guess.id.startsWith("web-"));
  const bad = cls.classifyBookmark({ technique: "not-a-technique", text: "hi" });
  assert.ok(ids.has(bad.technique), "invalid technique falls back to a valid one");
  assert.equal(cls.classifyBookmark({ text: "x" }, { sourceApp: "browser" }).sourceApp, "browser");
  assert.ok(cls.TECHNIQUE_IDS.length === 30);
});

test("normalizeXBookmarksResponse joins media/users, prefers note_tweet, sizes pbs images", () => {
  const out = cls.normalizeXBookmarksResponse({
    data: [{ id: "100", text: "short…", note_tweet: { text: "The long form &amp; full text" }, author_id: "u1", attachments: { media_keys: ["k1"] }, entities: { hashtags: [{ tag: "type" }] }, created_at: "2026-02-01T00:00:00Z" }, { id: "101", text: "no media", author_id: "ghost" }, { text: "no id" }],
    includes: { users: [{ id: "u1", username: "typeroom", name: "Type Room" }], media: [{ media_key: "k1", type: "photo", url: "https://pbs.twimg.com/media/abc.jpg", alt_text: "specimen" }] },
  });
  assert.equal(out.length, 2);
  assert.equal(out[0].id, "x-100");
  assert.equal(out[0].text, "The long form & full text");
  assert.equal(out[0].author, "typeroom");
  assert.equal(out[0].url, "https://x.com/typeroom/status/100");
  assert.equal(out[0].thumb, "https://pbs.twimg.com/media/abc.jpg?name=medium");
  assert.equal(out[0].hires, "https://pbs.twimg.com/media/abc.jpg?name=orig");
  assert.deepEqual(out[0].tags, ["type"]);
  assert.equal(out[1].thumb, null);
  assert.equal(out[1].url, "https://x.com/i/web/status/101");
});

test("normalizeXExport reads a window.YTD archive, a twitter-cli array and an API page", () => {
  const archive = `window.YTD.bookmarks.part0 = ${JSON.stringify([
    { bookmark: { tweetId: "555", fullText: "Grain and a soft inner shadow", expandedUrl: "https://twitter.com/paperfeel/status/555", createdAt: "Mon Jan 05 10:00:00 +0000 2026" } },
    { bookmark: { tweetId: "556", fullText: "Second", expandedUrl: "https://x.com/serifspecimen/status/556" } },
  ])};`;
  const out = cls.normalizeXExport(archive);
  assert.equal(out.length, 2);
  assert.equal(out[0].id, "x-555");
  assert.equal(out[0].author, "paperfeel");
  assert.equal(out[0].sourceApp, "x");
  assert.equal(out[1].author, "serifspecimen");

  const cli = cls.normalizeXExport([{ id: "7", text: "hello", author: { screenName: "kev" }, media: [{ url: "https://pbs.twimg.com/media/z.png" }] }]);
  assert.equal(cli[0].url, "https://x.com/kev/status/7");
  assert.match(cli[0].thumb, /name=medium$/);

  assert.equal(cls.normalizeXExport("not json").length, 0);
  assert.equal(cls.normalizeXExport("").length, 0);
  assert.equal(cls.normalizeXExport(xPage(["1", "2"], null)).length, 2);
});

const NETSCAPE = `<!DOCTYPE NETSCAPE-Bookmark-file-1>
<DL><p>
  <DT><H3>Bookmarks bar</H3>
  <DL><p>
    <DT><A HREF="https://example.com/swiss" ADD_DATE="1700000000">Swiss &amp; Grid</A>
    <DT><H3>Typography</H3>
    <DL><p>
      <DT><A HREF="https://example.com/serif">Editorial serif</A>
      <DT><A HREF="https://example.com/serif">Duplicate of the above</A>
    </DL><p>
    <DT><A HREF="javascript:alert(1)">bookmarklet</A>
    <DT><A HREF="chrome://settings">settings</A>
  </DL><p>
</DL><p>`;

test("parseNetscapeBookmarksHtml: folders become tags, junk protocols are skipped, duplicates removed", () => {
  const out = cls.parseNetscapeBookmarksHtml(NETSCAPE);
  assert.equal(out.length, 2);
  assert.equal(out[0].title, "Swiss & Grid");
  assert.equal(out[0].sourceApp, "browser");
  assert.deepEqual(out[0].tags, [], "generic 'Bookmarks bar' folder is not a tag");
  assert.equal(out[0].createdAt, "2023-11-14T22:13:20.000Z");
  assert.deepEqual(out[1].tags, ["Typography"]);
  assert.equal(out[1].url, "https://example.com/serif");
  assert.ok(out.every((b) => b.imported && !/^javascript:/.test(b.url)));
  assert.equal(cls.parseNetscapeBookmarksHtml("").length, 0);
});

test("normalizeGitHubStars accepts plain and star+json shapes", () => {
  const out = cls.normalizeGitHubStars([repo(1), { starred_at: "2026-03-04T00:00:00Z", repo: repo(2) }, { nope: true }]);
  assert.equal(out.length, 2);
  assert.equal(out[0].id, "gh-octo/repo-1");
  assert.equal(out[0].title, "octo/repo-1");
  assert.deepEqual(out[0].tags, ["design", "CSS"]);
  assert.equal(out[1].createdAt, "2026-03-04T00:00:00Z");
  assert.equal(out[1].url, "https://github.com/octo/repo-2");
  assert.deepEqual(cls.normalizeGitHubStars(null), []);
});

test("parseUrlOrJsonInput sniffs HTML, X archive, GitHub stars, generic JSON and plain URL lines", () => {
  assert.equal(cls.parseUrlOrJsonInput(NETSCAPE, { sourceApp: "browser" }).length, 2);
  const ytd = `window.YTD.bookmarks.part0 = [{"bookmark":{"tweetId":"9","fullText":"hi","expandedUrl":"https://x.com/a/status/9"}}]`;
  assert.equal(cls.parseUrlOrJsonInput(ytd)[0].sourceApp, "x");
  const stars = cls.parseUrlOrJsonInput(JSON.stringify([repo(1), repo(2)]));
  assert.equal(stars.length, 2);
  assert.equal(stars[0].sourceApp, "github");
  const generic = cls.parseUrlOrJsonInput(JSON.stringify({ items: [{ url: "https://a.test/1", title: "One", folder: "Refs" }, { url: "ftp://nope" }, { title: "no url" }] }), { sourceApp: "browser" });
  assert.equal(generic.length, 1);
  assert.equal(generic[0].sourceApp, "browser");
  assert.deepEqual(generic[0].tags, ["Refs"]);
  const lines = cls.parseUrlOrJsonInput("https://x.com/kev/status/1234567890\nhttps://twitter.com/kev/status/1234567890\nhttps://example.com/page.\nhttps://example.com/page", { sourceApp: "browser" });
  assert.equal(lines.filter((b) => b.sourceApp === "x").length, 1, "status URL deduped across x.com / twitter.com");
  assert.equal(lines.filter((b) => b.sourceApp === "browser").length, 1, "trailing punctuation + duplicates collapsed");
  assert.deepEqual(cls.parseUrlOrJsonInput("   "), []);
  assert.deepEqual(cls.parseUrlOrJsonInput("just some words"), []);
});

// ---- samples + catalog ------------------------------------------------------------------------------------------------
test("sampleBookmarks returns 12 synthetic classified X specimens spanning all six operations", () => {
  const s = sampleBookmarks({ importedAt: "2026-12-11T00:00:00.000Z" });
  assert.equal(s.length, 12);
  assert.equal(new Set(s.map((b) => b.id)).size, 12);
  assert.ok(s.every((b) => b.sample === true && b.sourceApp === "x" && b.imported && b.text && b.url === null));
  assert.equal(new Set(s.map((b) => b.op)).size, 6);
  assert.ok(s.every((b) => b.thumb == null), "no remote media in samples");
});

test("buildTasteCatalog places every imported bookmark (never drops, classifies when untagged)", () => {
  const imported = [
    ...sampleBookmarks(),
    ...cls.normalizeGitHubStars([repo(1)]),
    ...cls.parseNetscapeBookmarksHtml(NETSCAPE),
    { id: "bare-1", sourceApp: "x", imported: true, text: "A headline at 160px against 11px captions" },
    { id: "bare-2", sourceApp: "browser", url: "https://example.com/z", title: "Zed" },
  ];
  const base = buildTasteCatalog({});
  const withBm = buildTasteCatalog({ bookmarks: { items: imported } });
  const placed = withBm.items.filter((i) => i.kind === "bookmark");
  assert.equal(placed.length, imported.length, "every imported bookmark becomes a catalog item");
  assert.equal(withBm.items.length, base.items.length + imported.length);
  const ids = new Set(TECHNIQUES.map((t) => t.id));
  assert.ok(placed.every((i) => ids.has(i.techId) && i.imported));
  const sample = placed.find((i) => i.id === "x-sample-01");
  assert.equal(sample.techId, "color-isolation");
  assert.ok(sample.quote, "typographic fallback text for thumb-less items");
  assert.equal(sample.sourceApp, "x");
  assert.ok(placed.some((i) => i.id === "bare-1") && placed.some((i) => i.id === "bare-2"));
  assert.equal(new Set(withBm.items.map((i) => i.id)).size, withBm.items.length, "ids stay unique");
});
