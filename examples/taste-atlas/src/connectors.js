// Connector registry: every place a bookmark can come from. `live` connectors work today; `roadmap` ones are listed so
// the importer UI is honest about what is coming and so adding one is a single entry here plus an adapter.
//
//   kind "oauth"   - needs a signed-in account (served by /api/import/<id>)
//   kind "file"    - parsed entirely in the browser from a dropped/pasted file
//   kind "paste"   - parsed in the browser from pasted URLs / text
//
// OAuth capability contract (mirrors api/_lib/auth.js): `supportsImport` = an importer exists for the provider;
// `importScope` = the scope a connection must have been granted (null = the sign-in token suffices). Whether the
// deployment has credentials is `configured` on /api/auth/providers; whether a connection holds the scope is
// `authorized` on /api/auth/session. Plain Google sign-in is never enough for YouTube.
export const CONNECTORS = [
  { id: "x", label: "X bookmarks", status: "live", kind: "oauth", provider: "x", supportsImport: true, importScope: "bookmark.read", endpoint: "/api/import/x", accepts: [".json", ".js"], blurb: "OAuth 2.0 import of your saved posts (first 200, resumable), with media and authors.", sample: true },
  { id: "github", label: "GitHub stars", status: "live", kind: "oauth", provider: "github", supportsImport: true, importScope: null, endpoint: "/api/import/github", accepts: [], blurb: "Starred repositories as OpenGraph preview cards, classified by topic and language." },
  { id: "youtube", label: "YouTube subscriptions", status: "live", kind: "oauth", provider: "google", supportsImport: true, importScope: "https://www.googleapis.com/auth/youtube.readonly", endpoint: "/api/import/youtube", connect: "/api/auth/google/start?scope=youtube", accepts: [".csv"], modes: ["oauth", "takeout", "paste"], blurb: "Channels you follow: read-only Google sign-in, a Takeout subscriptions.csv, or pasted @handles." },
  { id: "browser", label: "Browser bookmarks", status: "live", kind: "file", accepts: [".html", ".htm", ".json", ".txt"], blurb: "Drop a Chrome / Safari / Firefox / Edge bookmarks export. Parsed on your device." },
  { id: "urls", label: "Paste URLs & handles", status: "live", kind: "paste", accepts: [".txt"], blurb: "Paste links or profiles, one per line: x.com/handle, github.com/owner, youtube.com/@handle. Status links become X bookmarks." },
  { id: "arena", label: "Are.na", status: "roadmap", kind: "oauth", blurb: "Channels and blocks." },
  { id: "cosmos", label: "Cosmos", status: "roadmap", kind: "file", blurb: "Clusters and saved elements." },
  { id: "raindrop", label: "Raindrop.io", status: "roadmap", kind: "oauth", blurb: "Collections via the Raindrop API." },
  { id: "pinterest", label: "Pinterest", status: "roadmap", kind: "oauth", blurb: "Boards and pins." },
  { id: "instagram", label: "Instagram", status: "roadmap", kind: "file", blurb: "Saved posts from the data export." },
  { id: "spotify", label: "Spotify", status: "roadmap", kind: "oauth", blurb: "Followed artists and saved albums." },
  { id: "tidal", label: "Tidal", status: "roadmap", kind: "oauth", blurb: "Favourite artists and albums." },
  { id: "music", label: "Apple Music", status: "roadmap", kind: "oauth", blurb: "Library artists." },
  { id: "dribbble", label: "Dribbble", status: "roadmap", kind: "oauth", blurb: "Liked shots." },
  { id: "safari-icloud", label: "Safari / iCloud", status: "roadmap", kind: "file", blurb: "Reading list and synced bookmarks." },
];

export const liveConnectors = () => CONNECTORS.filter((c) => c.status === "live");
export const roadmapConnectors = () => CONNECTORS.filter((c) => c.status === "roadmap");
export const getConnector = (id) => CONNECTORS.find((c) => c.id === id) ?? null;

/** Register another connector at runtime (used by tests and future plugins). Replaces an existing id. */
export function registerConnector(def) {
  if (!def?.id) throw new Error("connector needs an id");
  const i = CONNECTORS.findIndex((c) => c.id === def.id);
  const next = { status: "roadmap", kind: "file", accepts: [], ...def };
  if (i >= 0) CONNECTORS[i] = next; else CONNECTORS.push(next);
  return next;
}
