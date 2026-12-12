// GET /api/auth/<provider>/start -> redirect to the provider with PKCE + state (+ nonce); tx kept in an encrypted cookie.
// GET /api/auth/google/start?scope=youtube (or ?youtube=1) also asks for read-only YouTube access, for the import.
import {
  getProvider, isConfigured, providerFromReq, requestOrigin, callbackUrl, createPkce, randomToken,
  buildAuthorizeUrl, txCookie, appendCookies, redirect, sendJson, googleScopesFor,
} from "../../_lib/auth.js";

const queryOf = (req) => {
  if (req.query && typeof req.query === "object") return req.query;
  try { return Object.fromEntries(new URL(req.url ?? "/", "http://x").searchParams); } catch { return {}; }
};

export default function handler(req, res) {
  const provider = getProvider(providerFromReq(req));
  if (!provider) return sendJson(res, 404, { error: "unknown_provider" });
  const extraScopes = provider.id === "google" ? googleScopesFor(queryOf(req)) : [];
  const youtube = extraScopes.length > 0;
  if (!isConfigured(provider)) return redirect(res, `/?setup=${youtube ? "youtube" : provider.id}#${youtube ? "import" : "signin"}`);

  const origin = requestOrigin(req);
  const redirectUri = callbackUrl(origin, provider.id);
  const pkce = createPkce();
  const state = randomToken(24);
  const nonce = randomToken(16);
  try {
    const cookie = txCookie({ provider: provider.id, state, nonce, verifier: pkce.verifier, redirectUri, ...(youtube ? { youtube: true } : {}) }, req);
    appendCookies(res, [cookie]);
  } catch (e) {
    return redirect(res, `/?auth_error=${e.code === "session_secret_missing" ? "session_secret_missing" : "tx_failed"}#signin`);
  }
  const url = buildAuthorizeUrl(provider, { clientId: provider.clientId(process.env), redirectUri, state, nonce, challenge: pkce.challenge, extraScopes });
  redirect(res, url);
}
