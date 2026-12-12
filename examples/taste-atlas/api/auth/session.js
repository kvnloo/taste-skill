// GET /api/auth/session -> safe session metadata.
// DELETE -> sign out (clears the cookie). DELETE ?provider=x -> disconnect that one provider only (the others stay signed in).
import { readSession, publicSession, clearSessionCookie, sessionCookie, withoutConnection, getProvider, appendCookies, sendJson } from "../_lib/auth.js";

export default function handler(req, res) {
  if (req.method === "DELETE") {
    const raw = new URL(req.url ?? "/", "http://localhost").searchParams.get("provider");
    if (raw) {
      const provider = getProvider(raw);
      if (!provider) return sendJson(res, 400, { error: "unknown_provider" });
      const next = withoutConnection(readSession(req), provider.id);
      if (!Object.keys(next.connections).length) {
        appendCookies(res, [clearSessionCookie(req)]);
        return sendJson(res, 200, publicSession(next));
      }
      appendCookies(res, [sessionCookie(next, req)]);
      return sendJson(res, 200, publicSession(next));
    }
    appendCookies(res, [clearSessionCookie(req)]);
    return sendJson(res, 200, { authenticated: false, user: null, connections: {} });
  }
  if (req.method && req.method !== "GET" && req.method !== "HEAD") return sendJson(res, 405, { error: "method_not_allowed" }, { Allow: "GET, DELETE" });
  sendJson(res, 200, publicSession(readSession(req)));
}
