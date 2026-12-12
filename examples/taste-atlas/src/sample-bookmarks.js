// 12 sample X bookmarks for the "Try sample bookmarks" path: short original design-craft notes written for this demo.
// They are synthetic records (no real accounts, no private data, no remote media), shaped exactly like X API output so
// the whole import -> classify -> atlas pipeline can be tried without OAuth or API credits. Each one carries an explicit
// technique so the sample spreads across all six visual operations.
import { classifyBookmark } from "./taste-classifier.js";
import { subscriptionsToGraph } from "./entities.js";

const RAW = [
  { n: 1, author: "craftnotes", technique: "color-isolation", text: "One vermilion button on a page of warm greys. Nothing else is allowed to be that colour. The eye never has to search." },
  { n: 2, author: "typeroom", technique: "scale-jump", text: "Headline at 160px, caption at 11px, nothing in between. The jump in scale is the whole composition." },
  { n: 3, author: "gridsociety", technique: "visual-metaphor", text: "A loading bar drawn as a lit fuse. The metaphor does the explaining so the label can stay quiet." },
  { n: 4, author: "markstudy", technique: "genre-quotation", text: "Swiss timetable grid quoted for a pricing table: hairline rules, tabular numerals, no decoration. Borrowed authority." },
  { n: 5, author: "layoutlab", technique: "shared-grid", text: "Every card snaps to the same 12-column grid, even the oddly shaped ones. Alignment is what reads as 'designed'." },
  { n: 6, author: "spacingdaily", technique: "proximity", text: "Group related controls with 8px, separate groups with 32px. Proximity beats borders and boxes every time." },
  { n: 7, author: "wayfinding", technique: "reading-path", text: "Number, headline, one line, link: a Z-shaped reading path so the page tells you where to look next." },
  { n: 8, author: "hierarchyhq", technique: "value-hierarchy", text: "Darken the one thing that matters, lighten the rest to 55% ink. Value alone makes the hierarchy." },
  { n: 9, author: "motionpress", technique: "ease-settle", text: "Cards settle with a 280ms ease-out and a tiny overshoot. Fast arrival, slow stop, feels physical." },
  { n: 10, author: "staggerjs", technique: "stagger", text: "Stagger list items by 40ms. The cascade tells the eye the order before a single word is read." },
  { n: 11, author: "serifspecimen", technique: "editorial-serif", text: "Instrument Serif for the headline, a neutral sans for UI. The serif gives a magazine voice to a product page." },
  { n: 12, author: "paperfeel", technique: "tactile-surface", text: "Add 3% grain and a soft inner shadow to flat panels. Surfaces start to feel like paper you could touch." },
];

/** Raw (unclassified) sample records, X-API-shaped. */
export const SAMPLE_BOOKMARKS_RAW = RAW.map((r) => ({
  id: `x-sample-${String(r.n).padStart(2, "0")}`,
  sourceApp: "x",
  sample: true,
  technique: r.technique,
  text: r.text,
  author: r.author,
  url: null,
  thumb: null,
  hires: null,
  tags: ["sample"],
  createdAt: `2026-0${1 + (r.n % 9)}-1${r.n % 9}T12:00:00.000Z`,
}));

/** The 12 samples as classified specimens, ready for `bookmark-store.upsertBookmarks`. */
export function sampleBookmarks(opts = {}) {
  return SAMPLE_BOOKMARKS_RAW.map((r) => ({ ...classifyBookmark(r, { importedAt: opts.importedAt }), sample: true }));
}

// ---- multi-source sample (Import Sheet "Try a sample library") ------------------------------------------------------
// The same 12 craft notes with synthetic x.com status URLs (so each post proves its author), plus GitHub stars that
// carry the owner type the API returns, YouTube channel follows shaped like subscriptions.list items, one channel video,
// two plain web links and two records with no maker proof (they land in Unplaced). Everything is marked sample:true; ids are prefixed so clearing samples is exact.
const SAMPLE_STARS = [
  { owner: "mrdoob", ownerType: "User", repo: "three.js", technique: "alive-canvas", text: "JavaScript 3D library." },
  { owner: "pmndrs", ownerType: "Organization", repo: "react-three-fiber", technique: "alive-canvas", text: "A React renderer for three.js." },
  { owner: "pmndrs", ownerType: "Organization", repo: "drei", technique: "tactile-surface", text: "Useful helpers for react-three-fiber." },
  { owner: "motiondivision", ownerType: "Organization", repo: "motion", technique: "ease-settle", text: "A modern animation library for JavaScript and React." },
  { owner: "rsms", ownerType: "User", repo: "inter", technique: "value-hierarchy", text: "The Inter typeface family." },
];
const SAMPLE_CHANNELS = [
  { id: "UCsampleTypeAndGrid00001", title: "Type & Grid (sample)" },
  { id: "UCsampleMotionNotes00002", title: "Motion Notes (sample)" },
  { id: "UCsampleColorStudy000003", title: "Colour Study (sample)" },
];
const SAMPLE_LINKS = [
  { url: "https://example.com/essays/proximity-over-borders", title: "Proximity over borders", technique: "proximity" },
  { url: "https://example.org/notes/editorial-serif-on-product-pages", title: "An editorial serif on a product page", technique: "editorial-serif" },
];

/** Raw multi-source records: { bookmarks: [...raw], subscriptions: [...subscriptions.list items] }. */
export function multiSourceSampleRaw() {
  const x = SAMPLE_BOOKMARKS_RAW.map((r, i) => ({ ...r, id: `x-msample-${String(i + 1).padStart(2, "0")}`, url: `https://x.com/${r.author}/status/${1890000000000000100 + i}`, tags: ["sample"] }));
  const gh = SAMPLE_STARS.map((s, i) => ({ id: `gh-msample-${i + 1}`, sourceApp: "github", sample: true, url: `https://github.com/${s.owner}/${s.repo}`, title: `${s.owner}/${s.repo}`, text: s.text, author: s.owner, ownerType: s.ownerType, technique: s.technique, tags: ["sample"], createdAt: "2026-11-0" + (1 + i) + "T09:00:00.000Z" }));
  const ch = SAMPLE_CHANNELS[1];
  const yt = [{ id: "yt-msample-1", sourceApp: "youtube", sample: true, url: "https://www.youtube.com/watch?v=sampleVid01", title: "Why 280ms feels physical (sample)", text: "A short on ease-out timing.", author: ch.title, channelId: ch.id, channelTitle: ch.title, technique: "ease-settle", tags: ["sample"], createdAt: "2026-11-20T18:00:00.000Z" }];
  const web = SAMPLE_LINKS.map((l, i) => ({ id: `web-msample-${i + 1}`, sourceApp: "web", sample: true, url: l.url, title: l.title, technique: l.technique, tags: ["sample"], createdAt: "2026-10-1" + i + "T08:00:00.000Z" }));
  // Two records with no proof of maker, so the Makers lens shows its Unplaced drawer honestly.
  const unproven = [
    { id: "web-msample-noproof", sourceApp: "web", sample: true, url: null, title: "Screenshot of a pricing grid (saved without a link)", text: "Hairline rules and tabular numerals.", technique: "genre-quotation", tags: ["sample"], createdAt: "2026-10-20T08:00:00.000Z" },
    { id: "yt-msample-nochannel", sourceApp: "youtube", sample: true, url: "https://www.youtube.com/watch?v=sampleVid02", title: "Stagger timing walkthrough (link only)", technique: "stagger", tags: ["sample"], createdAt: "2026-11-21T18:00:00.000Z" },
  ];
  const subscriptions = SAMPLE_CHANNELS.map((c, i) => ({ id: `sub-msample-${i + 1}`, snippet: { title: c.title, publishedAt: `2026-09-0${i + 1}T00:00:00.000Z`, resourceId: { kind: "youtube#channel", channelId: c.id } } }));
  return { bookmarks: [...x, ...gh, ...yt, ...web, ...unproven], subscriptions };
}

/** Classified multi-source sample: { bookmarks, graph: { entities, edges } } (graph = YouTube follows). */
export function multiSourceSample(opts = {}) {
  const raw = multiSourceSampleRaw();
  const bookmarks = raw.bookmarks.map((r) => ({ ...classifyBookmark(r, { importedAt: opts.importedAt }), sample: true }));
  const graph = subscriptionsToGraph(raw.subscriptions, { now: opts.importedAt });
  return { bookmarks, graph: { entities: graph.entities.map((e) => ({ ...e, sample: true })), edges: graph.edges } };
}
