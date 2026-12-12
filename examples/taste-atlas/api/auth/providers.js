// GET /api/auth/providers -> which sign-in providers are configured (credentials exist) and which support import.
// Whether a given connection was granted the import scope is `authorized` on /api/auth/session. Never returns secrets.
import { PROVIDERS, PROVIDER_IDS, isConfigured, requestOrigin, callbackUrl, isLocalhost, sendJson } from "../_lib/auth.js";

export default function handler(req, res) {
  if (req.method && req.method !== "GET" && req.method !== "HEAD") return sendJson(res, 405, { error: "method_not_allowed" }, { Allow: "GET, HEAD" });
  const origin = requestOrigin(req);
  const providers = {};
  for (const id of PROVIDER_IDS) {
    const p = PROVIDERS[id];
    providers[id] = {
      label: p.label,
      configured: isConfigured(p),
      callbackUrl: callbackUrl(origin, id),
      envVars: [...p.env, ...(p.optionalEnv ?? []).map((k) => `${k} (optional)`)],
      scopes: p.scopes,
      supportsImport: Boolean(p.supportsImport),
      importScope: p.importScope ?? null,
    };
  }
  sendJson(res, 200, { origin, sessionReady: Boolean(process.env.SESSION_SECRET) || isLocalhost(origin), providers });
}
