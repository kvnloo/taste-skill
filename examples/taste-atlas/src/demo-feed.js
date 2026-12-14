// Curated public "Trending UI/UX" demo feed for zero-sign-in exploration on the hosted site.
// Every entry is a verified public design-engineering essay, interactive reference or open-source UI library,
// spanning all 6 visual operations and 20 distinct techniques so a visitor can explore the Radial Atlas,
// Library view, Dissect studio and Makers lens immediately without signing in.
//
// Zero private data: only public URLs, public OpenGraph previews and public maker profiles.
import { classifyBookmark } from "./taste-classifier.js";
import { parsePastedRefs } from "./entities.js";

export const DEMO_CLEARED_KEY = "taste-atlas:demo-cleared:v1";

const RAW_POSTS = [
  // ---- Differentiate ----
  {
    id: "demo-ui-01",
    sourceApp: "web",
    technique: "color-isolation",
    title: "Jakub Krehel — Design Engineering & Micro-Interactions",
    author: "jakubkrehel",
    url: "https://jakub.kr/",
    thumb: "https://oiszjiwtfc65cwa2.public.blob.vercel-storage.com/og-images/jakub-krehel.png",
    text: "Restrained monochrome surfaces where a single accent state carries the entire interaction cue.",
    createdAt: "2026-12-10T15:00:00.000Z",
  },
  {
    id: "demo-ui-02",
    sourceApp: "web",
    technique: "scale-jump",
    title: "Inter — Variable UI Typeface Specimen",
    author: "rsms",
    url: "https://rsms.me/inter/",
    thumb: "https://rsms.me/inter/res/share.png",
    text: "Oversized display glyphs paired with tight tabular UI metadata so hierarchy reads at a glance.",
    createdAt: "2026-12-09T14:00:00.000Z",
  },
  {
    id: "demo-ui-03",
    sourceApp: "github",
    ownerType: "Organization",
    technique: "isolation",
    title: "dip/cmdk — Fast, Unstyled Command Menu",
    author: "dip",
    url: "https://github.com/dip/cmdk",
    thumb: "https://repository-images.githubusercontent.com/514395914/6c371328-6c92-4363-a9e0-dd6effe9bd5b",
    text: "One focused keyboard palette surrounded by generous negative space; nothing competes with the prompt.",
    createdAt: "2026-12-08T16:30:00.000Z",
  },

  // ---- Infer ----
  {
    id: "demo-ui-04",
    sourceApp: "web",
    technique: "visual-metaphor",
    title: "A Friendly Introduction to Spring Physics",
    author: "joshwcomeau",
    url: "https://www.joshwcomeau.com/animation/a-friendly-introduction-to-spring-physics/",
    thumb: "https://www.joshwcomeau.com/images/og-a-friendly-introduction-to-spring-physics.png",
    text: "Interactive tension, friction and mass weights turn spring math into an intuitive physical metaphor.",
    createdAt: "2026-12-07T13:00:00.000Z",
  },
  {
    id: "demo-ui-05",
    sourceApp: "web",
    technique: "genre-quotation",
    title: "Stripe.dev — Developer Craft & Tactile Grids",
    author: "stripe",
    url: "https://stripe.dev/",
    thumb: "https://stripe.dev/dev_social.jpeg",
    text: "Quotes Swiss technical manuals and blueprint hairlines to signal precision in developer tooling.",
    createdAt: "2026-12-06T12:00:00.000Z",
  },
  {
    id: "demo-ui-06",
    sourceApp: "web",
    technique: "instrument-language",
    title: "You Don't Need Animations — Emil Kowalski",
    author: "emilkowalski",
    url: "https://emilkowal.ski/ui/you-dont-need-animations",
    thumb: "https://emilkowal.ski/ui/you-dont-need-animations/opengraph-image.png?d664ff971f636490",
    text: "High-frequency keyboard tools stay instant; treat UI like a calibrated instrument, not a showcase reel.",
    createdAt: "2026-12-12T18:00:00.000Z",
  },

  // ---- Group ----
  {
    id: "demo-ui-07",
    sourceApp: "web",
    technique: "shared-grid",
    title: "Vercel Geist — Design System & Layout Grid",
    author: "vercel",
    url: "https://vercel.com/geist/introduction",
    thumb: "https://k2mkucxia43oc7fa.public.blob.vercel-storage.com/front/design/geist-og.jpg",
    text: "Hairline architectural cells lock components, typography and spacing to one strict mathematical grid.",
    createdAt: "2026-12-05T11:00:00.000Z",
  },
  {
    id: "demo-ui-08",
    sourceApp: "github",
    ownerType: "Organization",
    technique: "proximity",
    title: "mui/base-ui — Unstyled Accessible UI Primitives",
    author: "mui",
    url: "https://github.com/mui/base-ui",
    thumb: "https://base-ui.com/opengraph-image-j8qpfc.png?b1b9e0366e512854",
    text: "Tight control spacing and origin-aware popovers let proximity organize menus without heavy chrome.",
    createdAt: "2026-12-04T10:30:00.000Z",
  },
  {
    id: "demo-ui-09",
    sourceApp: "github",
    ownerType: "Organization",
    technique: "common-region",
    title: "shadcn-ui/ui — Composable Design System Foundation",
    author: "shadcn-ui",
    url: "https://github.com/shadcn-ui/ui",
    thumb: "https://opengraph.githubassets.com/1/shadcn-ui/ui",
    text: "Subtle 1px borders and tonal elevation group dense SaaS controls into crisp, scannable regions.",
    createdAt: "2026-12-03T17:15:00.000Z",
  },

  // ---- Direct ----
  {
    id: "demo-ui-10",
    sourceApp: "web",
    technique: "value-hierarchy",
    title: "Linear Method — Practices for Building Software",
    author: "linear",
    url: "https://linear.app/method",
    thumb: "https://linear.app/api/og/method?title=Practices+for+building&v=3",
    text: "Luminance alone separates primary actions from secondary metadata across deep dark surfaces.",
    createdAt: "2026-12-02T09:45:00.000Z",
  },
  {
    id: "demo-ui-11",
    sourceApp: "web",
    technique: "reading-path",
    title: "Laws of UX — Psychology of User Interfaces",
    author: "jonyablonski",
    url: "https://lawsofux.com/",
    thumb: "https://lawsofux.com/home/social.en.png",
    text: "Numbered editorial cards establish an unmistakable eye path from principle title to practical heuristic.",
    createdAt: "2026-12-01T15:20:00.000Z",
  },
  {
    id: "demo-ui-12",
    sourceApp: "github",
    ownerType: "User",
    technique: "figure-ground",
    title: "emilkowalski/vaul — Tactile Unstyled Drawer",
    author: "emilkowalski",
    url: "https://github.com/emilkowalski/vaul",
    thumb: "https://vaul.emilkowal.ski/opengraph-image.png?47825169375546cf",
    text: "Scaling the background page down behind a rising sheet makes spatial depth immediately legible.",
    createdAt: "2026-11-30T14:00:00.000Z",
  },

  // ---- Animate ----
  {
    id: "demo-ui-13",
    sourceApp: "web",
    technique: "ease-settle",
    title: "Why Animations Matter — Great Animations",
    author: "emilkowalski",
    url: "https://emilkowal.ski/ui/great-animations",
    thumb: "https://emilkowal.ski/ui/great-animations/opengraph-image.png?27e55da94c3d85c3",
    text: "Fast arrival with an interruptible ease-out curve keeps drawers and popovers feeling immediate and physical.",
    createdAt: "2026-12-11T19:00:00.000Z",
  },
  {
    id: "demo-ui-14",
    sourceApp: "github",
    ownerType: "User",
    technique: "stagger",
    title: "emilkowalski/sonner — Opinionated Toast Stack",
    author: "emilkowalski",
    url: "https://github.com/emilkowalski/sonner",
    thumb: "https://sonner.emilkowal.ski/opengraph-image.png?d5e368c2f1b9b507",
    text: "Stacked notifications fan out smoothly on hover and dismiss along the swipe axis without jarring jumps.",
    createdAt: "2026-11-29T16:10:00.000Z",
  },
  {
    id: "demo-ui-15",
    sourceApp: "web",
    technique: "morph",
    title: "Family Values — Fluid Interface Craft by Benji Taylor",
    author: "benjitaylor",
    url: "https://benji.org/family-values",
    thumb: "https://benji.org/family-values/opengraph-image-tyvd56.png?da5a95b5261dfdd5",
    text: "Continuous container morphs keep spatial orientation intact as trays shift height and state.",
    createdAt: "2026-12-13T11:00:00.000Z",
  },
  {
    id: "demo-ui-16",
    sourceApp: "github",
    ownerType: "User",
    technique: "ticker",
    title: "barvian/number-flow — Animated Numeric Transitions",
    author: "barvian",
    url: "https://github.com/barvian/number-flow",
    thumb: "https://number-flow.barvian.me/_astro/preview.BEmN6myI_Z1D6JPw.png",
    text: "Tabular digits roll slot-by-slot with tabular-nums stability so live counters never jitter horizontally.",
    createdAt: "2026-11-28T13:30:00.000Z",
  },

  // ---- Evoke ----
  {
    id: "demo-ui-17",
    sourceApp: "web",
    technique: "tactile-surface",
    title: "Invisible Details of Interaction Design — Rauno Freiberg",
    author: "raunofreiberg",
    url: "https://rauno.me/craft/interaction-design",
    thumb: "https://rauno.me/static/craft/og-interaction-design2.png",
    text: "Micro-bevels, spring resistance and velocity-aware gestures make flat web pixels feel physically weighted.",
    createdAt: "2026-12-12T10:00:00.000Z",
  },
  {
    id: "demo-ui-18",
    sourceApp: "web",
    technique: "editorial-serif",
    title: "Interfaces › Design Engineering Magazine",
    author: "interfaces",
    url: "https://interfaces.dev/",
    thumb: "https://ho1jr3x2dcwdu3t5.public.blob.vercel-storage.com/og-image.png",
    text: "Editorial serif headlines paired with crisp mono metadata give software craft writing print permanence.",
    createdAt: "2026-12-11T09:15:00.000Z",
  },
  {
    id: "demo-ui-19",
    sourceApp: "web",
    technique: "alive-canvas",
    title: "What Will You Ship? — Interactive Shader Craft",
    author: "raunofreiberg",
    url: "https://rauno.me/craft/vercel",
    thumb: "https://rauno.me/static/craft/og-vercel3.png",
    text: "Pointer-reactive canvas fields respond with subtle optical shimmer rather than looping distraction.",
    createdAt: "2026-11-27T12:00:00.000Z",
  },
  {
    id: "demo-ui-20",
    sourceApp: "web",
    technique: "warm-neutrals",
    title: "Craft of UI — Curated Interface Architecture",
    author: "craftofui",
    url: "https://www.craftofui.com/",
    thumb: "https://the-craft-of-ui.vercel.app/api/og",
    text: "Warm cream and charcoal neutrals soften harsh contrast while letting subtle typography lead.",
    createdAt: "2026-11-26T17:00:00.000Z",
  },
];

const DEMO_FOLLOW_REFS = [
  "https://github.com/emilkowalski",
  "https://github.com/shadcn-ui",
  "https://github.com/motiondivision",
  "https://github.com/mui",
  "https://github.com/rsms",
];

/** Raw curated records before classification. */
export const TRENDING_UI_UX_RAW = RAW_POSTS.map((r) => ({
  ...r,
  hires: r.thumb,
  demo: true,
  tags: ["trending-ui-ux"],
}));

/** Classified trending UI/UX demo library: { bookmarks, graph: { entities, edges } }. */
export function trendingUiUxDemo({ importedAt } = {}) {
  const now = importedAt ?? new Date().toISOString();
  const bookmarks = TRENDING_UI_UX_RAW.map((r) => ({
    ...classifyBookmark(r, { importedAt: now }),
    thumb: r.thumb,
    hires: r.hires,
    tags: ["trending-ui-ux"],
    demo: true,
  }));
  const parsed = parsePastedRefs(DEMO_FOLLOW_REFS.join("\n"), { now });
  const graph = {
    entities: parsed.entities.map((e) => ({ ...e, demo: true })),
    edges: parsed.edges,
  };
  return { bookmarks, graph };
}

export function isDemoDismissed(storage = globalThis.localStorage) {
  try { return storage?.getItem?.(DEMO_CLEARED_KEY) === "1"; } catch { return false; }
}

export function setDemoDismissed(flag, storage = globalThis.localStorage) {
  try {
    if (flag) storage?.setItem?.(DEMO_CLEARED_KEY, "1");
    else storage?.removeItem?.(DEMO_CLEARED_KEY);
  } catch { /* ignore private-mode storage errors */ }
}

/**
 * Seed the curated Trending UI/UX demo into `store` only when the browser library is empty and the user has not
 * explicitly cleared it (pass `{ force: true }` for a manual reload click). Never overwrites existing user saves.
 */
export async function seedTrendingDemoIfEmpty(store, { force = false, storage = globalThis.localStorage, importedAt } = {}) {
  if (!force && isDemoDismissed(storage)) return { seeded: false, reason: "dismissed", bookmarks: 0, follows: 0 };
  if (!force) {
    const sum = await store.getSummary?.().catch(() => null);
    if ((sum?.saved ?? 0) > 0 || (sum?.follows ?? 0) > 0) {
      return { seeded: false, reason: "non-empty", bookmarks: sum.saved ?? 0, follows: sum.follows ?? 0 };
    }
  }
  const demo = trendingUiUxDemo({ importedAt });
  await store.upsertBookmarks(demo.bookmarks);
  await store.upsertGraph(demo.graph);
  setDemoDismissed(false, storage);
  return { seeded: true, reason: force ? "forced" : "empty", bookmarks: demo.bookmarks.length, follows: demo.graph.edges.length };
}
