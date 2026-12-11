// 12 sample X bookmarks for the "Try sample bookmarks" path: short original design-craft notes written for this demo.
// They are synthetic records (no real accounts, no private data, no remote media), shaped exactly like X API output so
// the whole import -> classify -> atlas pipeline can be tried without OAuth or API credits. Each one carries an explicit
// technique so the sample spreads across all six visual operations.
import { classifyBookmark } from "./taste-classifier.js";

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
