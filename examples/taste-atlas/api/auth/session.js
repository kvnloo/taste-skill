// GET /api/auth/session -> safe session metadata. DELETE -> sign out (clears the cookie).
import { readSession, publicSession, clearSessionCookie, appendCookies, sendJson } from "../_lib/auth.js";

export default function handler(req, res) {
  if (req.method === "DELETE") {
    appendCookies(res, [clearSessionCookie(req)]);
    return sendJson(res, 200, { authenticated: false, user: null, connections: {} });
  }
  if (req.method && req.method !== "GET" && req.method !== "HEAD") return sendJson(res, 405, { error: "method_not_allowed" }, { Allow: "GET, DELETE" });
  sendJson(res, 200, publicSession(readSession(req)));
}
