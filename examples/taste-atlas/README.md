# Taste Atlas

A taxonomy of why images work, as a zoomable radial graph. Every specimen is filed four levels deep:

| Level | Question | Example |
|---|---|---|
| 01 Operation | What should the viewer do? | Differentiate |
| 02 Domain | Which property of the image carries it? | Feature |
| 03 Technique | What is the named mechanism? | Color isolation |
| 04 Execution | What does one instance look like? | "Last lamp on" |

6 operations, 30 techniques and 97 specimens. Specimens are procedural SVG (`src/specimens.js`),
so the atlas ships no third-party images. The structure takes its idea from Jason Murray's Iris
(Modern Art Direction) and its content from public design theory (Gestalt grouping, visual rhetoric,
motion principles). It is a separate, fuller take on `examples/visual-reference-atlas`
(purpose → material → decision → reference).

## Evolution Board (Creature Machine) & References

On the Creature Machine branch (`director/creature-atlas-t_64d07c29`, live at `https://creature-machine.vercel.app`), Taste Atlas adds a native-DPR canvas **Evolution Board** view (`?view=evolution`) with bidirectional Library saving (`Creatures` collection) and bloom video inspection.

- **Original artwork & 5-stage guide:** Florian Baumann (`@_florianbaumann`) — [thread & guide](https://x.com/_florianbaumann/status/2131483088173617181)
- **Realtime WebGPU + TSL + node-graph benchmark:** Theo Tillberg (`@theo_t`) — [Shoal demo (`26121410-shoal`)](https://sketch.async.systems/26121410-shoal/) · [X post](https://x.com/theo_t/status/2132436570321859065) *(note: `sketch.async.systems` / `shoal` source repo is private)*
- **Theo Tillberg's public Three.js creative-coding repo:** [ttillberg/codevember-2026](https://github.com/ttillberg/codevember-2026) (MIT, [live](https://ttillberg.github.io/codevember-2026/)) — same author & Three.js + agentic Playwright capture harness

## Two ways to run it

The same app runs in two modes. They differ in where your data lives, so read this before importing anything.

### Local mode (everything stays on your machine)

```sh
cd examples/taste-atlas && npm install
node scripts/board.mjs serve   # then open http://127.0.0.1:8789/
```

One app, five views sharing a nav, theme and data: **Atlas** (`/`, the taxonomy graph), **Library**
(`/library`, every saved post as a filterable mosaic; same page, no reload), **History** (`/history`, what you
watch, listen to and build), **Boards** (`/boards`, live brainstorm boards at `/s/<id>/`) and **+ Import**
(`/onboard`). Board technique tags open the atlas at that technique, and any post in the library has "+ Board" to
drop it onto the newest board. A plain static server (`python3 -m http.server`) still renders the atlas alone.

Your imports are written to `$ATLAS_DATA` (default `data/`, gitignored). Nothing leaves the machine except
cover-art lookups (YouTube poster frames, Spotify oEmbed, Apple's public catalogue search) and the AI features
you turn on yourself (the Hermes board agent, `TASTE_AGENT=off` disables it).

### Hosted mode (Vercel)

`npm run build` writes `dist/` and Vercel serves it with the `api/` serverless functions. Hosted mode is a landing
page plus the taxonomy atlas, with bookmark import by sign-in:

- **Sign-in and import** go through OAuth in `api/auth/*` (`/api/auth/<provider>/start` and `/callback`) and
  `api/import/*` (X bookmarks, GitHub stars). Providers X and GitHub can import; Google and Apple are sign-in only.
- **Tokens pass through the serverless function in transit.** The function exchanges the code, calls the provider
  with your token, hands the normalised bookmarks to your browser and keeps nothing. No function logs request
  bodies, cookies or tokens, and none loads an analytics, telemetry or error-reporting SDK
  (`scripts/privacy-hygiene.test.mjs` fails the build if one does).
- **The session is a cookie, not a database.** It is sealed with AES-256-GCM, `HttpOnly`, `SameSite`, `Secure` on
  https and expires on its own. There is no server-side database and no server-side copy of your bookmarks.
- **Your bookmarks live in your browser** (IndexedDB `taste-atlas-bookmarks-v1`, with a localStorage fallback). Clear
  site data and they are gone; nobody else can read them.
- **No private data is deployed.** `/data/*` answers with an empty JSON `null`. `scripts/build-web.mjs` copies only an
  allowlist into `dist/`, then walks `dist/` and fails the build on any `*.atlas.json`, CSV, database, env file or
  file outside the allowlist; `.vercelignore` keeps the same files out of the upload. See "Zero-leak checks" below.

Deploy needs the OAuth app credentials as Vercel env vars (`api/_lib/auth.js` lists them) and `SESSION_SECRET` (`APP_URL` pins the origin).
Everything below in the local-mode sections (boards, Hermes, Work, Sources, History imports) is local only:
those need the Node server, the `gh` CLI or your own files, none of which exist on Vercel.

On a board, talk to it: the bar at the bottom (type, or hold **● Talk** / the space bar to dictate) goes
to a Hermes session over ACP (`scripts/agent.mjs`; `TASTE_AGENT=off` disables it). Say "only the dark
ones" and it narrows the wall to a shortlist; "compare the best two" puts a pair side by side and you
pick with a click or `1`/`2`. **Make design** exports the kept references, techniques, palette and type as
an editable `.fig` + PNG and links it into an OpenPencil editor (`TASTE_PENCIL_URL`; needs
`@open-pencil/cli` on PATH or `TASTE_OPENPENCIL`). CLI equivalents: `board.mjs focus|compare|design`.

**3 directions** (or just saying "give me options") has the Hermes session draw three different design
directions with its own image tool, from the references you kept, and line them up as a round (R1, R2, …)
above the wall; it then puts the strongest two side by side. "A's layout with B's colours" merges two.
Rounds and their pictures live in the board directory (`variants/`). Hermes needs `image_gen` enabled
for ACP: `platform_toolsets: { acp: [hermes-acp, image_gen] }` in its `config.yaml`.

Click a node to focus its branch, click again or press Esc to step out, `/` to search, `t` for the
theme. Deep links work: `/#color-isolation`, `/?theme=dark#instrument-language`.

With a private `data/` folder (bookmarks classified by `products/taste` scripts, never committed) the
atlas also draws every saved post around the ring, shows "N of your posts" on the card, a shelf with
subject filters (`b`), a full-screen mosaic (`m`) and a post detail view.

### Bring your own data: Import (`/onboard`)

A fresh local install shows only the taxonomy; a banner points to **+ Import** (`/onboard`). That page lists every
source with how to get its export, and has one drop zone: drop a Google Takeout or Spotify zip, a
browser bookmarks `.html` (Chrome, Firefox, Safari, Edge, Arc, Raindrop, Pocket), a folder, or a CSV/JSON/TXT,
and each file is detected and handed to its importer. GitHub (through your `gh` login) and X bookmarks
(read-only, through twitter-cli's browser login) are one button each. Each source turns on as a layer on the
Atlas. The CLI is the same code path:

```sh
node scripts/onboard.mjs status                  # every source: imported or not, count, date, how to get it
node scripts/onboard.mjs add ~/Downloads/takeout.zip bookmarks.html Spotify/   # detect and import
node scripts/onboard.mjs github <user>           # stars + contribution calendar
node scripts/onboard.mjs x                       # sync X bookmarks (merged; classified posts keep their technique)
```

Zips are opened in place and only the files an importer reads are extracted (from Takeout, just
`watch-history.html`). Everything lands in `$ATLAS_DATA` (default `data/`, gitignored); uploads from the page
go to `$ATLAS_DATA/inbox/`. Nothing leaves the machine except cover-art lookups.

### Sources: what you asked for, what you made, what you build

`scripts/sources.mjs` adds a second private layer, `data/sources.atlas.json`, with these shelf chips:

- **Asked about** — links you sent an agent asking it to recreate, remake or triage the thing, with
  your words beside the post ("You asked: …"). X posts get their media through fxtwitter.
- **Films** — videos you made (the launch-videos registry), poster as the tile.
- **Studied** — other people's ads, films and open prompt corpora you learn from (`--refs`, one
  `{id, url, title, author, text, date, format, stats?}` per line). YouTube gets its poster frame, X
  its media; `stats` (views, likes, likes_per_view, as_of) shows as a Reach line in the detail view.
- **Projects** — your public GitHub repos (`"github": "<user>"`, optional `"only": [...]`).
- **Ideas** — things with no repo yet: a title, a line or two, an optional link and image.

Anyone can show their own work: copy `sources.example.json`, set your GitHub user and ideas, and run

```sh
node scripts/sources.mjs --projects my-sources.json [--asks asks.jsonl] [--films films.jsonl] [--refs refs.jsonl] [--labels labels.jsonl]
```

Items are placed on techniques only from `--labels` (`{id, techniques, seen}` per line, e.g. the
teacher labeller in `products/taste` run on these items); unlabelled items stay off the ring and list
under "All". The owner's asks and films come from `products/taste/scripts/export_owner_sources.py`.

### Watch, listen and build history

Import what you keep coming back to on YouTube, Spotify and TIDAL, and your GitHub activity. **History**
(`/history`) draws one card per source: a day-by-day calendar for every year it covers, the top
channels/artists/languages, and covers of what you returned to. Each source also gets its own chip in the
library (`/library?layer=<source>`) and its items are searchable from boards (`board.mjs search … --from mine`).

```sh
node scripts/history.mjs <export>... [--github <user>] [--top 300]
```

| Service | Where to get the export | What counts |
| --- | --- | --- |
| YouTube | [Google Takeout](https://takeout.google.com) → *My Activity* → YouTube (`MyActivity.html` or `.json`) | likes and videos watched 2+ times; dislikes dropped |
| Spotify | [Account privacy](https://www.spotify.com/account/privacy/) → *Extended streaming history* (`Streaming_History_Audio_*.json`) or *Account data* (`StreamingHistory_music_*.json`) | tracks played 2+ times (30 s+), ranked by minutes |
| TIDAL | TIDAL's data request, or a CSV from TuneMyMusic/Soundiiz (any CSV with title and artist columns) | play counts, or every saved track |
| GitHub | nothing to export: `--github <user>` reads through your `gh` login | contribution calendar since the account opened; starred repos as items; languages of your own repos |

The format is detected from the file. Covers come from YouTube's poster frame, Spotify's oEmbed, or
Apple's public catalogue search for TIDAL and other CSVs (no logins). Output goes to
`data/history.atlas.json` (gitignored); re-importing one service replaces only that service.
`node --test scripts/history.test.mjs` covers every format.

### Layers: every source on one canvas

The Atlas canvas carries every imported layer at once. X bookmarks and sources that have a technique sit in
their technique's wedge. Everything else gets a sector on an outer ring, grouped by category: watch history by
channel, GitHub stars by language, and your work and sources by kind. The
**Layers** bar (bottom left) turns each layer on or off; the choice is kept in `localStorage`. Search matches
categories as well as techniques and posts: type `youtube` or `rust`, pick the category, and the canvas
flies to it, lights it and lists it in the shelf. `LAYERS=1 node scripts/shot.mjs <dir>` checks this on desktop and phone.

### Work: your projects as a repo map

The **Work** layer puts your own projects in the empty disc at the centre of the atlas, as nested packed
bubbles (the RepoMap idea from aodl-views, ported in `src/pack.js`). Zoom is depth:

| Depth | Bubbles | Shows |
|---|---|---|
| 0 Portfolio | products | name, status ring, "checked 2h ago"; a deadline arc if the product has one |
| 1 Product | its component areas | area = decayed recent work, colour = status, "also in <product>" |
| 2 Component | its pages, linked posts, films, PRs | thumbnails first, PRs as a row of chips |
| 3 Proof | lightbox | numbers, files touched per day, PRs with checks, main CI, repo heads, "You asked: …" |

Click a bubble to fly in, click the focused one again for its proof, Esc steps out one level. Status uses four
colours (on track, watch, at risk, blocked); anything past its refresh window draws grey and dashed, never as
live. A component that belongs to two products is drawn once; the other product shows a dashed portal to it.
The HUD scrubs "as of" (now, −1d, −3d, −7d) and the half-life, and the bubbles re-weigh in place. Any post's
detail view has **Link to work…**: the link is saved in `data/work-links.json` (`POST /api/work-links` on the
board server) and the post is tethered from its tile on the ring to the component, as a faint bundle when zoomed
out. Search finds products and components; `/#work:glide/taste` deep-links one; the shelf lists its pages and
linked posts; the Layers bar has a **Work** toggle.

A project with a storyboard reads like a deck. A player bar floats over the canvas (bottom left; under the search
bar on phones): **‹ Prev · 03 / 15 · Next ›**, and the arrow keys or PageUp/PageDown do the same. Tap the open
slide (on the canvas or its picture in the shelf) for a full-screen viewer: swipe sideways, use the arrows or the
edge buttons, Esc closes. Every step vibrates briefly where the phone supports it (the Sound Atlas haptic pattern).

```sh
node scripts/work.mjs [--dry] [--no-shots] [--no-gh]   # writes data/work.atlas.json (+ data/work-shots/)
```

`scripts/work.config.json` is the only hand-written part: products → component areas as path globs per repo
(first match wins, in file order), page lists, and where the status-board seed and asks live. Private URLs go
in `data/work.config.local.json` (same shape; pages merge by component id). Everything else is measured:
`git log --since` touches per component, `gh pr list --json …,files` (one call per repo maps PRs to
components) and `gh run list` for main CI, cached in `data/work-cache/` for 15 minutes (`WORK_GH_TTL`); a 403
or 429 writes a back-off file and no further call is made until it expires. Pages that answer are screenshotted
with Playwright; the rest are listed as down. A missing repo or gh makes that part `unknown`.

`data/work.atlas.json` (`kind: "taste-atlas.work.v1"`) is shaped so a RepoMap-style consumer can read it:

```js
{ generated, generatedAt /* epoch s */, halfLifeHours, windowDays,
  products: [{ id, label, name, weight, lastTouched, touches: [[epochSeconds, files], …],
    status: { value: "on-track"|"watch"|"at-risk"|"blocked"|"unknown", why, source: "live"|"board 11-10", checked, window },
    verdict, deadline, metrics: [[label, value, source]], repos: [{ id, ok, head, headMsg, headAt, commits }],
    components: [ids], portals: [ids], notes, links, asks: [{ t, text }], films: [itemIds] }],
  components: [{ id: "product/component", product, label, name, also: [productIds], repos, weight, lastTouched, touches,
    status, prs: [{ repo, number, title, state, draft, t, url, checks: { pass, fail, pending } }],
    pages: [{ name, url | file, shot, state: "up"|"down", code, checked }], metrics, asks, films }],
  ci: { "<owner/repo>": { conclusion, t, url } }, repos, unmapped, errors }
```

**From an entity trace.** A traced graph of one repository (`{nodes, edges}`: repos, businesses, the sites, pages
and videos made for them, and lineage edges such as `reuses`, `descends_from` and `implements`, each with evidence)
opens in the same repo map and project lens, without git or gh:

```sh
node scripts/entities.mjs trace.graph.json [--root repo:<name>] [--id <product>] [--out <dataDir>] [--merge] [--dry]
ATLAS_DATA=<dataDir> node scripts/board.mjs serve --port 8790   # then /#work:<product> and /#project:<product>
```

The repo becomes a product and each business with a site, page or film becomes a component whose tiles are those
items (labelled SITE / PAGE / ▶ FILM cards until a node carries a `shot`). Items several businesses share and nothing
else gather under their site. Lineage that leaves the repo becomes parts of the other repos' products: shared back
into this one as portals, listed as "also in <repo>" on the business, and in the lens's **Built on** list. Opening the
product greys the two repos it shares the most with. Lineage inside the repo (a film copied from another business's)
shows as "built from". `--merge` replaces only these products in an existing `work.atlas.json`.
`node --test scripts/entities.test.mjs` covers it on a synthetic graph.

`weight` is the decayed touch weight at `generatedAt`; `touches` are raw so a consumer can re-weigh at any
"as of" and half-life (`weightAt` in `src/pack.js`). Status from the board seed is labelled with its source and
only used while fresh (24 h); after that the live rule takes over. `node --test scripts/work.test.mjs` covers
the importer; `WORK=1 node scripts/shot.mjs <dir>` checks the layer end to end.

### Board canvas: Excalidraw or Ink

`/s/<id>/canvas` (the board's "canvas ↗" link) lays a board out freely in five frames: Inspo, Kept,
Directions, Ideas and Noped. The owner picks the engine at the top, and the choice is remembered:
**Excalidraw** edits it in the browser, and **Ink** ([Inkboard](https://github.com/VictorLetirand/inkboard))
edits it on the desktop through `.excalidraw` or `.canvas` ([JSON Canvas](https://jsoncanvas.org)) files.
Both are MIT and need no license key. Dragging a ref into Kept likes it, and Noped nopes it, in either
engine. Inkboard saves fresh ids and turns frames into plain cards, so an import is matched back onto
the board by content (frame titles, picture bytes, card text, nearest same-size shape); checked against
its `ink convert` output for both formats. `board.mjs canvas <id> [--ink]`, `export` and `import` do the same from the CLI. Build and
check: [`canvas/README.md`](canvas/README.md).

## Public collaboration layer (Wave 4A)

Two small features, both built only from public facts in your own imported library.

**Open Source & Public Context (Focus Drawer).** Maker Focus and Artifact Focus gain a section that lists the public
GitHub repos by that maker which you saved or starred, each with four links: Repo, Issues, Pull requests and
Contributing. The links are built only from a canonical `https://github.com/<owner>/<repo>` URL you already hold
(`githubRepoLinks` in `src/focus-drawer.js`). Profile URLs, other hosts, lookalike hosts, userinfo, odd ports and
non-https URLs are rejected, so nothing is invented. "Contributing" is the conventional path
(`/blob/HEAD/CONTRIBUTING.md`) and is not checked, so it can 404 on repos without that file. The section also lists your
own Projects inspired by that maker or item (click opens Project Focus in the same drawer). Other saved works stay in
the existing "More from this maker" list. Nothing here is looked up.

**Handoff contract `taste-atlas.handoff.v1` (frozen).** A file you export or copy yourself that names the public
identities you follow, so another tool on your own side can resolve them. It is ID-only:

```json
{
  "schema": "taste-atlas.handoff.v1",
  "exportedAt": "2026-12-12T00:00:00.000Z",
  "entities": [
    { "id": "youtube:UCxxxxxxxxxxxxxxxxxxxxxx", "kind": "channel", "platform": "youtube",
      "handle": "UCxxxxxxxxxxxxxxxxxxxxxx", "label": "Channel name",
      "url": "https://www.youtube.com/channel/UCxxxxxxxxxxxxxxxxxxxxxx", "followed": true }
  ]
}
```

- Exactly those keys, nothing else (`validateHandoff` treats unknown keys as errors). `followed` is always `true`: it
  records that you chose to hand the maker off, not a relationship.
- `platform` is `github`, `youtube`, `x` or `web`; `id` is `platform:handle` (lowercase), except a YouTube `UC...`
  channel id, which keeps its exact case. The `url` is rebuilt from platform and handle, never copied.
- Every payload goes through `stripPrivateFields` and `assertSafePublicImport`, and the export fails closed if anything
  private survives.
- Two explicit buttons, nothing automatic: **Copy Maker ID** (Maker Focus; copies one entity) and **Export Maker IDs**
  (Makers lens; downloads `taste-atlas-makers.handoff.json` with every maker you follow). There is no third overlay.
- To change the schema, bump the schema string and the tests together.

**Zero-probing boundary.** `src/` and `api/` never probe, discover, fetch, open a socket to or navigate to localhost,
127.0.0.1, Tailscale (`ts.net`) or any local service, and the handoff has no knowledge of any private viewer. There are
no warm intros, mutual relationship scores, outreach readiness, queues or inference. Enforced by
`scripts/wave4-oss.test.mjs` (source scans) and `e2e/wave4.e2e.mjs`, which fails on any request or WebSocket to a
private host. Two known exceptions in `api/` are the existing OAuth dev-origin string comparisons
(`api/_lib/auth.js`, `api/auth/session.js`, `api/auth/providers.js`); they never make a request. `?film=1` is untouched:
no drawer, Makers lens or handoff controls mount.

Check: `node --test scripts/wave4-*.test.mjs`, then build and `node e2e/wave4.e2e.mjs` (needs Playwright; see the file header).

## Agents

`scripts/atlas.mjs` turns the atlas into briefs an agent can build a site or UI component from
(`export`, `list`, `get`, `search`, `suggest`, `brief <ids> [--component] [--md]`). The same brief
builder (`src/brief.js`) backs the card's "Copy site brief" / "Component brief" buttons and
`window.__atlas.brief()`. The agent workflow is `skills/taste-atlas/SKILL.md`.

## Checks

`node scripts/shot.mjs <dir>` screenshots key states, runs the feature journeys and asserts the
canvas and SVG layers stay registered mid-zoom (`MOBILE=1` adds phone shots).
`HISTORY=1 node scripts/shot.mjs <dir>` checks `/history` on desktop and phone (a card per source, calendars
drawn, every cover loads). `WORK=1 node scripts/shot.mjs <dir>` checks the Work layer (every product
on screen, a real click into glide and Taste pages, thumbnails drawn, the proof lightbox, a post linked and tethered after a
reload, search, deep link, toggle, stale rendering, light theme and a 390 px phone). `ONBOARD=1 FIXTURES=<dir> node scripts/shot.mjs <dir>` runs the import journey on desktop and phone: point
the server at an empty `ATLAS_DATA`, and it uploads every file in `FIXTURES` through the real file input,
waits for the import, and checks that the source cards and Atlas layers turn on.
`node --test scripts/*.test.mjs` covers detection and the importers without network. `node scripts/lod.mjs` checks deep zoom: clips autoplay without costing frames, and
at the 24× maximum tiles show the original file (X's full-resolution upload or a native-size video frame) and
native-size clips; a photo's detail view opens at its original width.
`node scripts/perf.mjs` measures idle load and zoom frame times on desktop and a 4x-throttled phone;
it exits 1 if the phone p95 frame exceeds `BUDGET_MS` (default 34).

### Zero-leak checks

`npm run check:privacy` (also a CI step in `.github/workflows/check-skills.yml`) fails if a private-data or retired file
is tracked in git (`Connections.csv`, `*.atlas.json`, `*.db`, `*.sqlite*`, `network.html`, `src/mission/*`, ...), if
`src/` or `api/` mention people, warmth or LinkedIn markers (`reach-private`, `warmth_score`, `linkedin_connections`,
...), or if a built `dist/` holds anything off the allowlist. The rules live in `scripts/zero-leak-rules.mjs` and are
shared by the build, the check and `scripts/zero-leak.test.mjs`.

## Films

`film.html?cut=launch` (1080×1080, 18 s) and `film.html?cut=reel` (1080×1920, 21 s) drive the same
renderer from `window.seek(t)`, so a capture tool can render them frame by frame. Opened in a normal
browser they play in real time.

## Edit the taxonomy

Add a row to `T` in `src/taxonomy.js`: `[operation, domain, id, name, specimen family, mechanism, executions]`,
and its web recipe to `UI`.
A new specimen family is one function in `src/specimens.js` that returns SVG for `(seed, palette, rng, t)`.
