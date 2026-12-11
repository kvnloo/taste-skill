// GET /api/auth/<provider>/start -> redirect to the provider with PKCE + state (+ nonce); tx kept in an encrypted cookie.
import {
  getProvider, isConfigured, providerFromReq, requestOrigin, callbackUrl, createPkce, randomToken,
  buildAuthorizeUrl, txCookie, appendCookies, redirect, sendJson,
} from "../../_lib/auth.js";

export default function handler(req, res) {
  const provider = getProvider(providerFromReq(req));
  if (!provider) return sendJson(res, 404, { error: "unknown_provider" });
  if (!isConfigured(provider)) return redirect(res, `/?setup=${provider.id}#signin`);

  const origin = requestOrigin(req);
  const redirectUri = callbackUrl(origin, provider.id);
  const pkce = createPkce();
  const state = randomToken(24);
  const nonce = randomToken(16);
  try {
    const cookie = txCookie({ provider: provider.id, state, nonce, verifier: pkce.verifier, redirectUri }, req);
    appendCookies(res, [cookie]);
  } catch (e) {
    return redirect(res, `/?auth_error=${e.code === "session_secret_missing" ? "session_secret_missing" : "tx_failed"}#signin`);
  }
  const url = buildAuthorizeUrl(provider, { clientId: provider.clientId(process.env), redirectUri, state, nonce, challenge: pkce.challenge });
  redirect(res, url);
}
