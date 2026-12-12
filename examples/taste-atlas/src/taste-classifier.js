// Deterministic multi-signal taste classifier + bookmark normalizers (pure ESM, no DOM, no network).
//
// Every saved thing (an X post, a GitHub star, a browser bookmark, a pasted URL) becomes one "specimen" record
// with the same shape, filed under one of the 30 TECHNIQUES. The same input always files to the same technique:
//   1. keyword signals in the text / title / tags / url path        (strongest)
//   2. author-handle heuristics (type foundries, motion accounts)   (medium)
//   3. domain heuristics (dribbble, fonts.google.com, github.com)   (medium)
//   4. GitHub topics + language                                     (strong for stars)
//   5. a source-app prior pool, tie-broken by a stable hash of the id (never "random", never name.length)
//
//   classifyBookmark(raw, opts) -> full specimen
//   normalizeXBookmarksResponse(json) / normalizeXExport(input) / parseNetscapeBookmarksHtml(html)
//   parseUrlOrJsonInput(text) / normalizeGitHubStars(repos)
import { TECHNIQUES } from "./taxonomy.js";
import { TECH_META } from "./taste-data.js";

const BY_ID = new Map(TECHNIQUES.map((t) => [t.id, t]));

// ---- 1. keyword signals ---------------------------------------------------------------------------------------
// [regex, weight]. Regexes run on a lower-cased haystack of text + title + tags + url path.
const KEYWORDS = {
  "color-isolation": [[/\b(one|single|only) (accent )?colou?r\b|\bmonochrom|\bspot colou?r|\baccent colou?r|\bpop of colou?r/, 3], [/\bcolou?r (pop|accent|isolat)|\bvermilion|\bhighlighter\b/, 2], [/\bcolou?r\b|\bpalette\b|\bhue\b/, 1]],
  "scale-jump": [[/\bscale (jump|contrast)|\bhuge (type|headline)|\boversized|\bgiant (type|number)|\bmassive (type|text)/, 3], [/\bbig(ger)? (type|headline|number)|\bhero (type|text)|\bdisplay type|\bmacro\b/, 2], [/\bscale\b|\bhuge\b|\bgiant\b/, 1]],
  "texture-break": [[/\btexture (break|contrast)|\bgrain\b|\bnoise\b|\bhalftone|\bglitch\b/, 2.5], [/\btexture\b|\bpaper\b|\bgrunge\b|\bdithering?\b/, 1.5]],
  "semantic-contrast": [[/\bsemantic|\bironic|\bjuxtapos|\bcontrast of (meaning|idea)s?|\bpunk meets|\bsoft (on|and) brutal|\bbrutalist? (meets|vs)/, 3], [/\bparadox\b|\boxymoron\b|\bunexpected pairing/, 2]],
  isolation: [[/\bwhite ?space|\bnegative space|\bbreathing room|\bempty space|\bminimal(ist|ism)?\b|\bmuch space/, 2.5], [/\bwhitespace\b|\bairy\b|\bsparse\b|\bquiet layout|\bisolat/, 2], [/\bspacing\b|\bpadding\b/, 1]],
  "complementary-pairing": [[/\bcomplementary|\bcolou?r (pair|clash)|\borange (and|\+|&) (blue|teal)|\bteal (and|\+|&) orange|\bcolou?r wheel/, 3], [/\bduotone\b|\bgradient map\b|\bpairing\b/, 1.5]],
  "visual-metaphor": [[/\bvisual metaphor|\bmetaphor\b|\bsymboli[sz]|\ballegor|\bconceptual (design|art|poster)/, 3], [/\bconcept(ual)?\b|\bposter\b|\bnarrative\b/, 1]],
  "form-substitution": [[/\bform substitution|\bshape(s)? (becomes?|as|into)|\bletters? (as|become|into)|\bobject as (a )?(letter|type)|\bpictogram|\bambigram/, 3], [/\blogo(s|type)?\b|\bmonogram|\bglyph\b|\bicon(s)? (set|design)/, 1.5], [/\bicons?\b/, 1]],
  synecdoche: [[/\bsynecdoche|\bcrop(ped|ping)? (to|into|tight)|\bpart (for|of) the whole|\bclose-?up\b|\bdetail shot|\bcropped\b/, 3], [/\bmacro\b|\bzoom(ed)?\b|\bfragment\b/, 1.5]],
  closure: [[/\bclosure\b|\bimplied (shape|form|line)|\bnegative[- ]space (logo|mark)|\bhidden (shape|arrow|symbol)|\bfill(s)? in the gap|\bunfinished/, 3], [/\bcut ?out\b|\bimplied\b/, 1.5]],
  "genre-quotation": [[/\bgenre\b|\bpastiche|\bhomage|\bnostalgi|\bretro\b|\bvintage\b|\by2k\b|\b(80s|90s|70s|60s)\b|\bskeuomorph|\bbauhaus|\bswiss (style|design)|\bart deco|\bmemphis\b|\bvaporwave|\bsynthwave|\bmid-?century|\bfaux[- ]/, 2.5], [/\bstyle of\b|\binspired by\b|\bthrowback\b|\bclassic\b|\brevival\b/, 1.5]],
  "instrument-language": [[/\bdashboard\b|\bhud\b|\bcockpit|\bgauge\b|\btelemetry|\bterminal\b|\bcli\b|\btui\b|\bmonospace|\bdata ?viz|\bcharts?\b|\boscilloscope|\bwaveform|\binstrument\b|\bplot\b|\bmetrics\b/, 2.5], [/\bdeveloper tool|\bdevtool|\binspector\b|\bobservability|\bmonitor(ing)?\b|\bbloomberg/, 1.5]],
  proximity: [[/\bproximity|\bgroup(ed|ing) by (space|distance|gap)|\bclose together|\bgap between|\bcluster(ed|ing)?\b/, 2.5], [/\bgrouping\b|\bgrouped\b|\bspacing system/, 1.5]],
  similarity: [[/\bsimilarity|\brepetition\b|\brepeat(ed|ing)? (pattern|shape|form)|\bpattern\b|\bconsistent (style|icon|look)|\bicon family|\bdesign tokens?\b|\bsystematic\b|\bvariants?\b/, 2.5], [/\bset of\b|\bseries\b|\bconsisten/, 1]],
  "common-region": [[/\bcommon region|\bcard(s)?\b|\bcontainer\b|\bpanel(s)?\b|\bbento\b|\boutlined box|\bborder(ed)? (box|group)|\bfenced\b|\bsection background|\btiles?\b/, 2.5], [/\bbox(es)?\b|\bmodal\b|\bsheet\b/, 1]],
  continuity: [[/\bcontinuity\b|\bflow(ing)? (line|path|curve)|\bcontinuous (line|curve|stroke|path)|\bone[- ]line\b|\bribbon\b|\bwave\b|\bsinuous|\bcurved? path/, 3], [/\bflow\b|\bcurve(s|d)?\b|\bspline\b|\bbezier\b/, 1.5]],
  "shared-grid": [[/\bgrid\b|\bgrid system|\bswiss\b|\bmodular\b|\bbaseline\b|\bcolumns?\b|\balignment\b|\bmasonry\b|\blayout system|\bflexbox\b|\bcss grid|\bcontainer queries|\btailwind\b/, 2.5], [/\blayout\b|\balign(ed)?\b|\bgutter\b|\bcomposition\b/, 1.5]],
  "leading-lines": [[/\bleading lines?|\bvanishing point|\bperspective lines?|\bconverging lines?|\bdiagonal(s)?\b|\barrow(s)? (point|lead)|\blines? (lead|guide|point)/, 3], [/\bperspective\b|\bhorizon\b|\bdirection(al)?\b|\barrows?\b/, 1.5]],
  "reading-path": [[/\breading (path|order|flow)|\bf-pattern|\bz-pattern|\bvisual flow|\bscroll(ing)? (story|narrative|path)|\bscrollytelling|\bstep(s)? (1|one)|\bonboarding\b|\bwalkthrough|\bhow (it|to) works?\b|\bnumbered\b/, 3], [/\bflow\b|\bstorytelling\b|\bsequence\b|\bnarrative\b|\bwizard\b/, 1]],
  "figure-ground": [[/\bfigure[- ]ground|\bnegative space|\bsilhouette|\bcutout|\bhigh[- ]contrast|\bblack (and|&) white|\bmonochrome (poster|photo)|\bstencil|\bduotone\b/, 3], [/\bdark mode\b|\bdark theme\b|\binverted?\b|\bknockout|\bcontrast\b/, 1.5]],
  "value-hierarchy": [[/\bhierarchy\b|\bvisual weight|\btype scale|\bheading(s)? (size|scale)|\bfont (size|weight)s?\b|\bemphasis\b|\bhierarchical|\bprimary action|\bcta\b/, 3], [/\btypograph(y|ic)\b|\bweight\b|\bbold\b|\bheadline\b|\blanding page|\bhero\b|\bsaas\b/, 1.5]],
  "ease-settle": [[/\bease\b|\beasing\b|\bspring\b|\bbounce\b|\bdamping\b|\bsettle|\bcubic[- ]bezier|\bmicro-?interactions?\b|\bmicro-?animation|\bframer motion|\bmotion design\b|\bhover (effect|state|animation)|\btransitions?\b/, 3], [/\banimation\b|\banimate\b|\blottie\b|\brive\b|\bgsap\b|\bkeyframes?\b|\bmotion\b/, 1.5]],
  stagger: [[/\bstagger|\bcascad(e|ing)|\bsequenced? (reveal|animation|entrance)|\bdelay(ed)? (children|reveal)|\blist (reveal|entrance)|\bwave (in|reveal)|\bsplit[- ]text|\bchar(acter)? (by|reveal)|\bword[- ]by[- ]word/, 3], [/\breveal\b|\bentrance\b|\bon scroll\b|\bscroll[- ]trigger|\bscroll[- ]driven|\bintersection ?observer/, 1.5]],
  morph: [[/\bmorph(ing|s)?\b|\bshape[- ]shift|\bshared element|\bview transitions?|\btransform(ing)? into|\bsvg (path )?(animation|morph)|\bliquid\b|\bblob\b|\bmetaball|\bflip (animation|technique)/, 3], [/\bfluid\b|\btransition\b|\btransform\b/, 1]],
  "parallax-depth": [[/\bparallax|\bdepth\b|\b3d\b|\bz-?axis|\bthree\.?js|\bwebgl\b|\bblender\b|\bisometric|\bdepth of field|\bwebgpu|\bspline 3d|\bshader(s)?\b|\bglass(morphism)?\b|\blayered\b|\bdepth map/, 2.5], [/\bperspective\b|\btilt\b|\blayers?\b|\brender(ed|ing)?\b|\bthree\b|\bcanvas\b/, 1.2]],
  ticker: [[/\bticker\b|\bmarquee\b|\bscrolling (text|banner)|\binfinite (scroll|loop)|\bcounter\b|\bodometer|\blive (data|feed|price)|\bstock (price|ticker)|\bcount[- ]?up\b|\brolling (number|digit)|\bflip (clock|board)|\bsplit[- ]flap/, 3], [/\bloop(ing)?\b|\bnumber(s)? (roll|tick|animate)|\brealtime\b|\breal-time\b/, 1.5]],
  "tactile-surface": [[/\btactile\b|\bneumorph|\bskeuomorph|\bsoft ui\b|\bclay(morphism)?\b|\bemboss|\bdeboss|\binner shadow|\bmaterial\b|\bphysical (feel|button|ui)|\bbutton(s)? (that|you can) (press|feel)|\bhardware\b|\btextured? ui\b|\bleather\b|\bwood(en)?\b|\bmetal(lic)?\b|\bbrushed\b|\bsurface\b/, 2.5], [/\bshadow(s)?\b|\bbevel\b|\bsoft\b|\brealistic\b|\bknob\b|\bdial\b/, 1.2]],
  "warm-neutrals": [[/\bwarm neutrals?\b|\bcream\b|\bbeige\b|\bsand\b|\bstone\b|\becru\b|\bparchment|\boff[- ]white\b|\bearth(y)? tones?\b|\bterracotta|\bclay\b|\bwarm (palette|tones?|gray|grey)|\bnatural (palette|tones)|\bmuted (palette|tones?|colou?rs?)|\bpastel\b/, 3], [/\bwarm\b|\bcozy\b|\bhuman\b|\borganic\b|\bcalm\b|\bsoft\b|\bnatural\b/, 1.2]],
  "editorial-serif": [[/\bserif\b|\beditorial\b|\bmagazine\b|\bnewspaper\b|\bdidone?\b|\bgaramond\b|\bplayfair\b|\bcaslon\b|\bbodoni\b|\binstrument serif|\bfraunces\b|\bmasthead\b|\bpull ?quote\b|\bdrop cap\b|\btypeface\b|\bfont (pairing|design|release)|\bspecimen\b|\btype foundry|\bfoundry\b|\bcolophon\b/, 3], [/\btypograph(y|ic)\b|\bfonts?\b|\bletterpress\b|\blettering\b|\bcalligraph|\bkerning\b|\btracking\b|\bleading\b/, 1.8]],
  "alive-canvas": [[/\bgenerative\b|\bcreative coding|\bp5\.?js\b|\bprocessing\b|\bparticles?\b|\bflow field|\bnoise field|\bboids\b|\bcellular automat|\bfluid sim|\breaction[- ]diffusion|\bshadertoy|\bglsl\b|\bcanvas (animation|art)|\balive\b|\bliving (background|canvas|poster)|\bautonomous|\bswarm\b|\bsimulation\b|\bgame of life|\bwebgl (background|shader)/, 3], [/\binteractive (art|background)|\bcanvas\b|\bart(work)? (that|which)|\bkinetic\b|\bphysics\b/, 1.5]],
};

// ---- 2. author-handle heuristics -------------------------------------------------------------------------------
const AUTHOR_HINTS = [
  [/type|font|serif|grotesk|foundry|letter|glyph|kern/i, { "editorial-serif": 2 }],
  [/motion|anim|lottie|rive|gsap|easing|spring/i, { "ease-settle": 1.5, stagger: 1 }],
  [/grid|swiss|layout|bento/i, { "shared-grid": 2 }],
  [/color|colour|palette|hue|chroma/i, { "color-isolation": 1.5, "complementary-pairing": 1 }],
  [/brand|identity|logo|mark/i, { "form-substitution": 1.5, "genre-quotation": 1 }],
  [/3d|render|blender|webgl|three|shader|glsl/i, { "parallax-depth": 2, "alive-canvas": 1 }],
  [/gen(erative)?art|creative.?cod|p5|algo|sim(ul)?/i, { "alive-canvas": 2 }],
  [/chart|data|viz|dash|metric|stat/i, { "instrument-language": 2 }],
  [/minimal|space|void|quiet/i, { isolation: 1.5 }],
  [/craft|ui|ux|interface|design/i, { "value-hierarchy": 0.8 }],
];

// ---- 3. domain heuristics ----------------------------------------------------------------------------------------
const DOMAIN_HINTS = [
  [/(^|\.)fonts\.google\.com$|(^|\.)typewolf\.com$|(^|\.)fontsinuse\.com$|(^|\.)fontshare\.com$|(^|\.)myfonts\.com$/, { "editorial-serif": 3 }],
  [/(^|\.)dribbble\.com$|(^|\.)behance\.net$|(^|\.)awwwards\.com$|(^|\.)siteinspire\.com$|(^|\.)godly\.website$|(^|\.)land-book\.com$|(^|\.)lapa\.ninja$|(^|\.)mobbin\.com$/, { "value-hierarchy": 2, "shared-grid": 1 }],
  [/(^|\.)are\.na$|(^|\.)cosmos\.so$|(^|\.)savee\.it$|(^|\.)pinterest\./, { "genre-quotation": 1.5, "warm-neutrals": 1 }],
  [/(^|\.)codepen\.io$|(^|\.)codesandbox\.io$|(^|\.)stackblitz\.com$|(^|\.)jsfiddle\.net$/, { "ease-settle": 1.5, stagger: 1 }],
  [/(^|\.)shadertoy\.com$|(^|\.)openprocessing\.org$|(^|\.)editor\.p5js\.org$|(^|\.)glslsandbox\.com$/, { "alive-canvas": 3 }],
  [/(^|\.)threejs\.org$|(^|\.)spline\.design$|(^|\.)sketchfab\.com$|(^|\.)artstation\.com$/, { "parallax-depth": 3 }],
  [/(^|\.)observablehq\.com$|(^|\.)d3js\.org$|(^|\.)grafana\.com$|(^|\.)datadoghq\.com$|(^|\.)bloomberg\.com$/, { "instrument-language": 3 }],
  [/(^|\.)lottiefiles\.com$|(^|\.)rive\.app$|(^|\.)framer\.com$|(^|\.)motion\.dev$|(^|\.)greensock\.com$|(^|\.)gsap\.com$/, { "ease-settle": 2.5, stagger: 1 }],
  [/(^|\.)tailwindcss\.com$|(^|\.)every-layout\.dev$|(^|\.)css-tricks\.com$|(^|\.)web\.dev$|(^|\.)developer\.mozilla\.org$/, { "shared-grid": 2 }],
  [/(^|\.)colorhunt\.co$|(^|\.)coolors\.co$|(^|\.)realtimecolors\.com$|(^|\.)color\.adobe\.com$/, { "color-isolation": 2, "complementary-pairing": 2 }],
  [/(^|\.)typeset\.sh$|(^|\.)readymag\.com$|(^|\.)pentagram\.com$|(^|\.)itsnicethat\.com$|(^|\.)eyeondesign\.aiga\.org$/, { "editorial-serif": 2, "genre-quotation": 1 }],
  [/(^|\.)linear\.app$|(^|\.)vercel\.com$|(^|\.)stripe\.com$|(^|\.)raycast\.com$/, { "value-hierarchy": 1.5, "figure-ground": 1 }],
];

// ---- 4. GitHub topic / language signals -------------------------------------------------------------------------------
const TOPIC_HINTS = [
  [/^(design-system|ui-kit|component-library|css-framework|tailwindcss?|bootstrap|style-guide|storybook|shadcn)/, { similarity: 2, "shared-grid": 1.5 }],
  [/^(animation|animations|framer-motion|gsap|lottie|rive|transitions?|motion|spring|easing|react-spring|auto-animate)/, { "ease-settle": 2.5, stagger: 1 }],
  [/^(three-?js|webgl|webgpu|3d|shader|glsl|babylonjs|r3f|react-three-fiber|spline)/, { "parallax-depth": 2.5, "alive-canvas": 1.5 }],
  [/^(generative-?art|creative-coding|p5-?js|processing|particles|simulation|canvas|boids)/, { "alive-canvas": 3 }],
  [/^(data-?visuali[sz]ation|dataviz|charts?|d3|plotting|dashboard|grafana|observability|terminal|cli|tui|monitoring|metrics|ratatui|bubbletea)/, { "instrument-language": 3 }],
  [/^(fonts?|typography|typeface|variable-fonts?|serif)/, { "editorial-serif": 3 }],
  [/^(icons?|svg|svg-icons|icon-set|iconography|emoji|pictograms?)/, { "form-substitution": 2, synecdoche: 1 }],
  [/^(colou?rs?|palette|color-palette|color-scheme|oklch|colorspace|theming|themes?)/, { "color-isolation": 2.5, "complementary-pairing": 1 }],
  [/^(layout|grid|flexbox|css-grid|masonry|responsive|container-queries)/, { "shared-grid": 3 }],
  [/^(dark-?mode|dark-theme|contrast|accessibility|a11y)/, { "figure-ground": 2, "semantic-contrast": 1 }],
  [/^(scroll|scrollytelling|parallax|smooth-scroll|lenis|locomotive)/, { "parallax-depth": 2, "reading-path": 1.5, stagger: 1 }],
  [/^(ticker|marquee|counter|odometer|realtime|real-time)/, { ticker: 3 }],
  [/^(neumorphism|glassmorphism|skeuomorphism|tactile|material-design|ios)/, { "tactile-surface": 2.5 }],
  [/^(landing-page|website-template|portfolio|saas|hero)/, { "value-hierarchy": 2, "reading-path": 1 }],
  [/^(retro|vintage|pixel-art|8-?bit|ascii|vaporwave|nostalgia|y2k)/, { "genre-quotation": 3 }],
  [/^(minimal|minimalism|whitespace|zen|notes|markdown)/, { isolation: 2 }],
];
const LANGUAGE_HINTS = { css: { "shared-grid": 1.2, similarity: 0.8 }, scss: { "shared-grid": 1.2 }, glsl: { "alive-canvas": 2.5 }, wgsl: { "alive-canvas": 2.5 }, shell: { "instrument-language": 1.2 }, rust: { "instrument-language": 0.8 }, svelte: { "ease-settle": 0.8 }, "jupyter notebook": { "instrument-language": 1.5 }, tex: { "editorial-serif": 2 }, typst: { "editorial-serif": 2.5 }, swift: { "tactile-surface": 0.8 }, lua: { "alive-canvas": 0.8 }, python: { "instrument-language": 0.4 } };

// ---- 5. source-app priors (candidate pool used only when nothing else fires, hash picks the winner) ----------------
const PRIORS = {
  x: ["value-hierarchy", "figure-ground", "isolation", "editorial-serif", "ease-settle", "color-isolation"],
  github: ["instrument-language", "shared-grid", "similarity", "common-region", "ticker"],
  browser: ["shared-grid", "reading-path", "value-hierarchy", "common-region", "isolation"],
  web: ["reading-path", "value-hierarchy", "shared-grid", "common-region"],
  youtube: ["alive-canvas", "ease-settle", "value-hierarchy", "figure-ground", "editorial-serif"],
  sample: ["value-hierarchy", "isolation", "editorial-serif", "ease-settle"],
};

// ---- helpers --------------------------------------------------------------------------------------------------------
export const SOURCE_APPS = ["x", "github", "youtube", "browser", "web", "sample"];

// FNV-1a 32-bit: stable across runtimes, which is the entire point (a re-import must not reshuffle the atlas).
export function stableHash(str) {
  let h = 0x811c9dc5;
  const s = String(str ?? "");
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h >>> 0;
}
const hashId = (s) => stableHash(s).toString(36);

export function hostOf(url) {
  try { return new URL(String(url)).hostname.toLowerCase().replace(/^www\./, ""); } catch { return ""; }
}

const clean = (s) => String(s ?? "").replace(/\s+/g, " ").trim();
const decodeEntities = (s) => String(s ?? "")
  .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
  .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
  .replace(/&quot;/g, '"').replace(/&apos;|&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");

function addScore(scores, hints, why, signals) {
  for (const [id, w] of Object.entries(hints)) {
    if (!BY_ID.has(id)) continue;
    scores[id] = (scores[id] ?? 0) + w;
    signals.push(`${why}:${id}`);
  }
}

/** Score all techniques for one raw record. Returns {scores, signals}. */
export function scoreTechniques(raw = {}) {
  const sourceApp = raw.sourceApp ?? "web";
  const url = raw.url ?? "";
  let path = "";
  try { path = decodeURIComponent(new URL(url).pathname).replace(/[-_/+.]+/g, " "); } catch { path = ""; }
  const tags = Array.isArray(raw.tags) ? raw.tags : [];
  const hay = [raw.text, raw.title, raw.description, tags.join(" "), path].map(clean).filter(Boolean).join(" \n ").toLowerCase();
  const scores = {};
  const signals = [];

  for (const [id, rules] of Object.entries(KEYWORDS)) {
    if (!BY_ID.has(id)) continue;
    for (const [re, w] of rules) {
      if (re.test(hay)) { scores[id] = (scores[id] ?? 0) + w; signals.push(`kw:${id}`); }
    }
  }
  const author = String(raw.author ?? "").replace(/^@/, "");
  if (author) for (const [re, hints] of AUTHOR_HINTS) if (re.test(author)) addScore(scores, hints, "author", signals);
  const host = hostOf(url);
  if (host) for (const [re, hints] of DOMAIN_HINTS) if (re.test(host)) addScore(scores, hints, "domain", signals);
  for (const tag of tags) {
    const t = String(tag).toLowerCase().replace(/^#/, "");
    for (const [re, hints] of TOPIC_HINTS) if (re.test(t)) addScore(scores, hints, "topic", signals);
  }
  const lang = String(raw.language ?? "").toLowerCase();
  if (lang && LANGUAGE_HINTS[lang]) addScore(scores, LANGUAGE_HINTS[lang], "lang", signals);
  // Media-bearing posts lean visual; link-only posts lean reading-path.
  if (sourceApp === "x" && raw.thumb) { scores["value-hierarchy"] = (scores["value-hierarchy"] ?? 0) + 0.2; }
  return { scores, signals };
}

/** Pick one technique id deterministically. Highest score wins; equal scores break on a stable hash of the id. */
export function pickTechnique(raw = {}) {
  const { scores, signals } = scoreTechniques(raw);
  const ranked = Object.entries(scores).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1] || stableHash(`${raw.id}|${a[0]}`) - stableHash(`${raw.id}|${b[0]}`));
  if (ranked.length) {
    const [id, top] = ranked[0];
    const second = ranked[1]?.[1] ?? 0;
    const confidence = Math.max(0.2, Math.min(0.98, top / (top + second + 2)));
    return { technique: id, confidence: Number(confidence.toFixed(2)), signals, ranked: ranked.slice(0, 4).map(([k]) => k) };
  }
  const pool = PRIORS[raw.sourceApp] ?? PRIORS.web;
  const pick = pool[stableHash(`${raw.id ?? ""}|${raw.url ?? ""}|${raw.title ?? ""}`) % pool.length];
  return { technique: pick, confidence: 0.15, signals: [`prior:${raw.sourceApp ?? "web"}`], ranked: [pick] };
}

/**
 * Turn any raw bookmark-ish record into a full specimen.
 * Accepts already-filed records too: a valid `technique` is kept (private data files filed by hand win).
 */
export function classifyBookmark(raw = {}, opts = {}) {
  const sourceApp = SOURCE_APPS.includes(raw.sourceApp) ? raw.sourceApp : (opts.sourceApp ?? "web");
  const url = raw.url ?? null;
  const id = String(raw.id ?? `${sourceApp}-${hashId(url ?? raw.text ?? raw.title ?? JSON.stringify(raw))}`);
  const base = { ...raw, id, sourceApp };
  const keep = raw.technique && BY_ID.has(raw.technique) ? raw.technique : null;
  const picked = keep ? { technique: keep, confidence: raw.confidence ?? 1, signals: ["given"], ranked: [keep] } : pickTechnique(base);
  const tech = BY_ID.get(picked.technique);
  const meta = TECH_META[tech.id] ?? { variable: "structure", m: { contrast: 55, density: 50, warmth: 50, kinetic: 20 }, also: [] };
  const text = clean(raw.text ?? raw.description ?? "");
  const title = clean(raw.title ?? (text ? text.slice(0, 80) : (raw.author ? `@${String(raw.author).replace(/^@/, "")}` : hostOf(url) || tech.name)));
  const importedAt = raw.importedAt ?? opts.importedAt ?? new Date().toISOString();
  return {
    id,
    title,
    technique: tech.id,
    op: tech.op,
    domain: tech.domain,
    variable: meta.variable,
    m: { ...meta.m },
    also: [...new Set([...(raw.also ?? []), ...(meta.also ?? [])])].filter((x) => BY_ID.has(x) && x !== tech.id),
    sourceApp,
    imported: true,
    importedAt,
    createdAt: raw.createdAt ?? null,
    layer: raw.layer ?? "saved",
    thumb: raw.thumb ?? raw.image ?? null,
    hires: raw.hires ?? raw.orig ?? raw.thumb ?? raw.image ?? null,
    url,
    author: raw.author ? String(raw.author).replace(/^@/, "") : null,
    text,
    tags: Array.isArray(raw.tags) ? raw.tags.map(String) : [],
    why: raw.why ?? `${tech.name}: ${picked.signals.slice(0, 3).join(", ")}`,
    confidence: picked.confidence,
    signals: picked.signals.slice(0, 8),
    // Attribution proof for the entity.v1 graph (src/entities.js), carried only when the source gave it.
    ...pickProof(raw),
  };
}
const PROOF_KEYS = ["ownerType", "channelId", "channelUrl", "channelTitle", "channel"];
function pickProof(raw) {
  const out = {};
  for (const k of PROOF_KEYS) if (raw[k] != null && raw[k] !== "") out[k] = raw[k];
  return out;
}

// ---- X ------------------------------------------------------------------------------------------------------------------
const xStatusUrl = (user, id) => `https://x.com/${user || "i"}/${user ? "status" : "web/status"}/${id}`;
const sizedMedia = (u, name) => {
  if (!u) return null;
  if (!/pbs\.twimg\.com\/media\//.test(u)) return u;
  return `${u.split("?")[0]}?name=${name}`;
};
const hashtagsOf = (entities) => (entities?.hashtags ?? []).map((h) => h.tag ?? h.text).filter(Boolean);

/** X API v2 `GET /2/users/:id/bookmarks` JSON -> specimens. Joins media + users from `includes`. */
export function normalizeXBookmarksResponse(json, opts = {}) {
  const media = new Map((json?.includes?.media ?? []).map((m) => [m.media_key, m]));
  const users = new Map((json?.includes?.users ?? []).map((u) => [u.id, u]));
  const out = [];
  for (const t of json?.data ?? []) {
    if (!t?.id) continue;
    const user = users.get(t.author_id);
    const mm = (t.attachments?.media_keys ?? []).map((k) => media.get(k)).filter(Boolean);
    const first = mm.find((m) => m.type === "photo" && m.url) ?? mm.find((m) => m.preview_image_url);
    const rawThumb = first ? (first.type === "photo" ? first.url : first.preview_image_url) : null;
    const text = clean(decodeEntities(t.note_tweet?.text ?? t.text ?? ""));
    out.push(classifyBookmark({
      id: `x-${t.id}`,
      sourceApp: "x",
      text,
      author: user?.username ?? null,
      authorName: user?.name ?? null,
      url: xStatusUrl(user?.username, t.id),
      thumb: sizedMedia(rawThumb, "medium"),
      hires: sizedMedia(rawThumb, "orig"),
      tags: hashtagsOf(t.entities),
      createdAt: t.created_at ?? null,
      alt: mm.map((m) => m.alt_text).filter(Boolean).join(" "),
      description: mm.map((m) => m.alt_text).filter(Boolean).join(" "),
      metrics: t.public_metrics ?? null,
    }, opts));
  }
  return out;
}

function parseJsonLoose(text) {
  const s = String(text ?? "").trim();
  if (!s) return null;
  // X archive: `window.YTD.bookmarks.part0 = [ ... ]`
  const m = s.match(/^window\.YTD\.[\w.]+\s*=\s*([\s\S]*?);?\s*$/);
  const body = m ? m[1] : s;
  try { return JSON.parse(body); } catch { return null; }
}

/** twitter-cli JSON array, X archive `bookmarks.js`, or { data, includes } API pages -> specimens. */
export function normalizeXExport(input, opts = {}) {
  const data = typeof input === "string" ? parseJsonLoose(input) : input;
  if (!data) return [];
  if (!Array.isArray(data) && Array.isArray(data.data) && data.includes) return normalizeXBookmarksResponse(data, opts);
  const list = Array.isArray(data) ? data : (data.tweets ?? data.bookmarks ?? data.items ?? data.data ?? []);
  const out = [];
  for (const row of list) {
    const r = row?.bookmark ?? row?.tweet ?? row; // archive wraps each row as { bookmark: {...} }
    if (!r || typeof r !== "object") continue;
    const id = String(r.id ?? r.id_str ?? r.tweetId ?? r.tweet_id ?? "");
    const url = r.url ?? r.expandedUrl ?? r.expanded_url ?? null;
    const idFromUrl = url?.match(/status(?:es)?\/(\d+)/)?.[1];
    const tid = id || idFromUrl;
    if (!tid && !url) continue;
    const author = r.author?.screenName ?? r.author?.username ?? r.screenName ?? r.screen_name ?? r.user?.screen_name ?? r.username ?? url?.match(/(?:x|twitter)\.com\/([^/]+)\/status/i)?.[1] ?? null;
    const m0 = (r.media ?? r.extended_entities?.media ?? r.entities?.media ?? [])[0];
    const rawThumb = m0 ? (m0.url ?? m0.media_url_https ?? m0.preview_image_url ?? m0.previewUrl ?? null) : null;
    out.push(classifyBookmark({
      id: `x-${tid}`,
      sourceApp: "x",
      text: clean(decodeEntities(r.text ?? r.fullText ?? r.full_text ?? "")),
      author: author && author !== "i" ? author : null,
      url: url && /status/.test(url) ? url : xStatusUrl(author, tid),
      thumb: sizedMedia(rawThumb, "medium"),
      hires: sizedMedia(rawThumb, "orig"),
      tags: (r.hashtags ?? r.entities?.hashtags?.map((h) => h.text) ?? []).filter(Boolean),
      createdAt: r.createdAtISO ?? r.created_at ?? r.createdAt ?? null,
    }, opts));
  }
  return out;
}

// ---- browser bookmarks (Netscape HTML) ----------------------------------------------------------------------------------
const SKIP_PROTO = /^(javascript|place|about|chrome|edge|file|data|vivaldi|brave|moz-extension|chrome-extension):/i;

/** Netscape bookmark HTML (Chrome / Firefox / Safari / Edge export) -> specimens, folder names become tags. */
export function parseNetscapeBookmarksHtml(html, opts = {}) {
  const src = String(html ?? "");
  const tokens = src.matchAll(/<h3\b[^>]*>([\s\S]*?)<\/h3>|<dl\b[^>]*>|<\/dl>|<a\b([^>]*)>([\s\S]*?)<\/a>/gi);
  const stack = [];
  let pending = null;
  const out = [];
  const seen = new Set();
  for (const m of tokens) {
    const tok = m[0].toLowerCase();
    if (tok.startsWith("<h3")) { pending = clean(decodeEntities(m[1].replace(/<[^>]+>/g, ""))); continue; }
    if (tok.startsWith("<dl")) { stack.push(pending); pending = null; continue; }
    if (tok.startsWith("</dl")) { stack.pop(); continue; }
    const attrs = m[2] ?? "";
    const href = attrs.match(/\bhref\s*=\s*("([^"]*)"|'([^']*)'|([^\s>]+))/i);
    const url = decodeEntities(href?.[2] ?? href?.[3] ?? href?.[4] ?? "").trim();
    if (!/^https?:\/\//i.test(url) || SKIP_PROTO.test(url) || seen.has(url)) continue;
    seen.add(url);
    const add = attrs.match(/\badd_date\s*=\s*"?(\d+)"?/i)?.[1];
    const n = add ? Number(add) : null;
    const createdAt = n ? new Date(n > 1e14 ? n / 1000 : n > 1e11 ? n : n * 1000).toISOString() : null;
    const folders = stack.filter(Boolean).filter((f) => !/^(bookmarks?( bar| menu)?|favorites( bar)?|other bookmarks|mobile bookmarks|bookmarks toolbar|reading list)$/i.test(f));
    const icon = attrs.match(/\bicon_uri\s*=\s*"(https?:[^"]+)"/i)?.[1];
    const title = clean(decodeEntities(m[3].replace(/<[^>]+>/g, ""))) || hostOf(url);
    out.push(classifyBookmark({
      id: `br-${hashId(url)}`,
      sourceApp: opts.sourceApp ?? "browser",
      title,
      url,
      createdAt,
      tags: folders,
      thumb: null,
      favicon: icon ?? null,
      text: title,
    }, opts));
  }
  return out;
}

// ---- GitHub stars -----------------------------------------------------------------------------------------------------
/** `GET /user/starred` JSON array (plain or star+json media type) -> specimens with OpenGraph preview cards. */
export function normalizeGitHubStars(repos, opts = {}) {
  const out = [];
  for (const row of Array.isArray(repos) ? repos : []) {
    const r = row?.repo ?? row; // `application/vnd.github.star+json` wraps { starred_at, repo }
    const full = r?.full_name ?? (r?.owner?.login && r?.name ? `${r.owner.login}/${r.name}` : null);
    if (!full) continue;
    const [owner, name] = full.split("/");
    const topics = Array.isArray(r.topics) ? r.topics : [];
    const card = `https://opengraph.githubassets.com/1/${owner}/${name}`;
    out.push(classifyBookmark({
      id: `gh-${full.toLowerCase()}`,
      sourceApp: "github",
      title: full,
      text: clean(r.description ?? ""),
      description: clean(r.description ?? ""),
      author: owner,
      ownerType: r.owner?.type ?? null,
      url: r.html_url ?? `https://github.com/${full}`,
      thumb: card,
      hires: card,
      tags: [...topics, ...(r.language ? [r.language] : [])],
      language: r.language ?? null,
      stars: r.stargazers_count ?? null,
      createdAt: row?.starred_at ?? null,
    }, opts));
  }
  return out;
}

// ---- generic paste / drop input -----------------------------------------------------------------------------------------
const STATUS_URL = /https?:\/\/(?:www\.|mobile\.)?(?:x|twitter)\.com\/([A-Za-z0-9_]+)\/status(?:es)?\/(\d+)/gi;

/**
 * Sniff and parse whatever the user dropped or pasted: Netscape HTML, X archive/JSON, GitHub stars JSON, a generic
 * [{url,title}] JSON list, or plain lines of URLs (x.com/twitter.com status URLs become X bookmarks).
 */
export function parseUrlOrJsonInput(text, opts = {}) {
  const s = String(text ?? "").trim();
  if (!s) return [];
  if (/<a\s[^>]*href\s*=|<!doctype\s+netscape-bookmark/i.test(s)) return parseNetscapeBookmarksHtml(s, opts);
  if (/^window\.YTD\./.test(s) || /^[\[{]/.test(s)) {
    const data = parseJsonLoose(s);
    if (data) {
      const list = Array.isArray(data) ? data : (data.items ?? data.tweets ?? data.bookmarks ?? data.data ?? []);
      const first = Array.isArray(list) ? list[0] : null;
      if (!Array.isArray(data) && Array.isArray(data.data) && data.includes) return normalizeXBookmarksResponse(data, opts);
      if (first && (first.stargazers_count !== undefined || first.full_name || first.repo?.full_name)) return normalizeGitHubStars(list, opts);
      if (first && (first.bookmark || first.tweet || first.tweetId || first.fullText || first.screenName || first.author?.screenName || /(?:x|twitter)\.com\/.+\/status/.test(first.url ?? first.expandedUrl ?? ""))) return normalizeXExport(data, opts);
      if (Array.isArray(list)) {
        return list.filter((r) => r && typeof r === "object" && /^https?:/i.test(r.url ?? r.href ?? "")).map((r) => {
          const url = r.url ?? r.href;
          return classifyBookmark({
            id: r.id != null ? `web-${r.id}` : `web-${hashId(url)}`,
            sourceApp: opts.sourceApp ?? "web",
            title: r.title ?? r.name ?? hostOf(url), text: r.title ?? r.name ?? "", url,
            tags: Array.isArray(r.tags) ? r.tags : (typeof r.folder === "string" ? [r.folder] : []),
            createdAt: r.created ?? r.createdAt ?? r.date_added ?? null,
            thumb: r.thumb ?? r.image ?? null,
          }, opts);
        });
      }
    }
  }
  // Plain lines. Status URLs -> X bookmarks (id + author only; the text is not fetched), everything else -> web.
  const out = [];
  const seen = new Set();
  for (const m of s.matchAll(STATUS_URL)) {
    if (seen.has(m[2])) continue;
    seen.add(m[2]);
    out.push(classifyBookmark({ id: `x-${m[2]}`, sourceApp: "x", author: m[1], url: `https://x.com/${m[1]}/status/${m[2]}`, text: "", title: `@${m[1]} post ${m[2].slice(-6)}` }, opts));
  }
  const plain = s.replace(STATUS_URL, " ");
  for (const m of plain.matchAll(/https?:\/\/[^\s<>"')\]]+/gi)) {
    const url = m[0].replace(/[.,;]+$/, "");
    if (seen.has(url)) continue;
    seen.add(url);
    out.push(classifyBookmark({ id: `web-${hashId(url)}`, sourceApp: opts.sourceApp ?? "web", url, title: hostOf(url), text: "" }, opts));
  }
  return out;
}

export const TECHNIQUE_IDS = TECHNIQUES.map((t) => t.id);
