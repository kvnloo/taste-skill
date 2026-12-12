// GET|POST /api/auth/<provider>/callback -> verify state, exchange code, fetch profile, merge into the encrypted session.
// Apple posts the result (response_mode=form_post), so POST is accepted too.
import crypto from "node:crypto";
import {
  getProvider, isConfigured, providerFromReq, readTx, readSession, sessionCookie, clearTxCookie, appendCookies,
  exchangeCode, fetchProfile, connectionFromTokens, mergeConnection, decodeJwtClaims, readBodyObject, redirect,
} from "../../_lib/auth.js";

const fail = (res, req, code) => { appendCookies(res, [clearTxCookie(req)]); redirect(res, `/?auth_error=${encodeURIComponent(code)}#signin`); };
const safeEq = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && crypto.timingSafeEqual(x, y); };

export default async function handler(req, res, deps = {}) {
  const fetchImpl = deps.fetch ?? fetch;
  const provider = getProvider(providerFromReq(req));
  if (!provider || !isConfigured(provider)) return fail(res, req, "provider_not_configured");

  // Apple's cross-site form_post does not carry SameSite=Lax cookies, so bounce it into a same-site top-level GET
  // (which does) and finish there.
  if (req.method === "POST") {
    const body = await readBodyObject(req);
    const q = new URLSearchParams();
    for (const k of ["code", "state", "error", "user"]) if (body[k] != null) q.set(k, typeof body[k] === "string" ? body[k] : JSON.stringify(body[k]));
    return redirect(res, `/api/auth/${provider.id}/callback?${q}`, 303);
  }
  const params = Object.fromEntries(new URL(req.url, "http://x").searchParams);

  if (params.error) return fail(res, req, String(params.error).slice(0, 60));
  const tx = readTx(req);
  if (!tx || tx.provider !== provider.id) return fail(res, req, "tx_missing_or_expired");
  if (!params.state || !safeEq(params.state, tx.state)) return fail(res, req, "state_mismatch");
  if (!params.code) return fail(res, req, "code_missing");

  try {
    const tokens = await exchangeCode(provider, { code: params.code, verifier: tx.verifier, redirectUri: tx.redirectUri }, process.env, fetchImpl);
    if (provider.nonce && tokens.id_token) {
      const claims = decodeJwtClaims(tokens.id_token);
      if (claims?.nonce && !safeEq(claims.nonce, tx.nonce)) return fail(res, req, "nonce_mismatch");
    }
    let firstLoginUser = null;
    if (params.user) { try { firstLoginUser = typeof params.user === "string" ? JSON.parse(params.user) : params.user; } catch { /* ignore */ } }
    const user = await fetchProfile(provider, tokens, process.env, fetchImpl, firstLoginUser);
    const session = mergeConnection(readSession(req), provider.id, connectionFromTokens(provider, tokens, user));
    appendCookies(res, [sessionCookie(session, req), clearTxCookie(req)]);
    redirect(res, `/?connected=${tx.youtube ? "youtube" : provider.id}#import`);
  } catch (e) {
    fail(res, req, e.code === "session_secret_missing" ? "session_secret_missing" : (e.code ?? "oauth_failed"));
  }
}
