// Serverless privacy audit as a test: api/**/*.js must not log request data and must not load analytics, telemetry or
// error-reporter SDKs. Bodies, cookies and tokens only ever pass through memory, in transit. Pure Node, no deps.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { walk } from "./zero-leak-rules.mjs";

const app = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const api = join(app, "api");
const files = walk(api).filter((f) => /\.(js|mjs)$/.test(f));

// Any console.* call, process.stdout/stderr writes and debugger statements: serverless logs are retained by the host.
export const LOGGING = [
  [/\bconsole\s*\.\s*\w+/, "console.*"],
  [/\bconsole\s*\[/, "console[...]"],
  [/\bprocess\s*\.\s*(stdout|stderr)\b/, "process.stdout/stderr"],
  [/\bdebugger\b/, "debugger"],
];

// Analytics, telemetry, session replay and error-reporting SDKs or endpoints.
export const ANALYTICS = [
  /@sentry\b|\bsentry\b/i, /posthog/i, /mixpanel/i, /segment\.(io|com)|analytics-node|@segment/i, /datadog|dd-trace/i, /amplitude/i,
  /logrocket/i, /bugsnag/i, /rollbar/i, /honeybadger/i, /newrelic|new-relic/i, /@vercel\/(analytics|speed-insights)/i, /\bgtag\b|google-analytics|googletagmanager/i,
  /plausible/i, /fullstory/i, /hotjar/i, /opentelemetry|@opentelemetry/i, /\bapm\b.*\bagent\b/i, /highlight\.io|@highlight-run/i, /logtail|papertrail|loggly/i,
];

test("api/ has serverless functions to audit", () => {
  assert.ok(files.length >= 5, `expected api files, found ${files.join(", ")}`);
});

for (const f of files) {
  const text = readFileSync(join(api, f), "utf8");
  test(`api/${f}: no logging calls`, () => {
    for (const [re, name] of LOGGING) assert.ok(!re.test(text), `${name} found in api/${f}`);
  });
  test(`api/${f}: no analytics, telemetry or error-reporter SDKs`, () => {
    for (const re of ANALYTICS) assert.ok(!re.test(text), `${re} matched in api/${f}`);
  });
}

test("api/ imports only node: builtins, relative modules and nothing third-party", () => {
  for (const f of files) {
    const text = readFileSync(join(api, f), "utf8");
    for (const m of text.matchAll(/(?:import\s[^"']*?from\s*|import\s*\(\s*|require\s*\(\s*)["']([^"']+)["']/g)) {
      assert.ok(/^(node:|\.{1,2}\/)/.test(m[1]), `api/${f} imports ${m[1]}`);
    }
  }
});

test("the privacy patterns themselves catch what they should (self-check)", () => {
  assert.ok(LOGGING.some(([re]) => re.test("console.log(req.body)")));
  assert.ok(LOGGING.some(([re]) => re.test("process.stderr.write(token)")));
  assert.ok(ANALYTICS.some((re) => re.test('import * as Sentry from "@sentry/node"')));
  assert.ok(ANALYTICS.some((re) => re.test("posthog.capture('x')")));
  assert.ok(!LOGGING.some(([re]) => re.test("res.statusCode = 200;")));
});

test("api/ never echoes cookies, tokens or bodies into a response header or thrown message", () => {
  for (const f of files) {
    const text = readFileSync(join(api, f), "utf8");
    assert.ok(!/throw new Error\([^)]*(access_token|refresh_token|req\.body|cookie)/i.test(text), `api/${f} puts a secret in an Error message`);
  }
});

// ---- Runtime privacy (Wave 2.5). Browser-side import paths reject private data structurally and never echo input. ----
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { validateDist, validateSource, validateTracked } from "./zero-leak-rules.mjs";
import * as E from "../src/entities.js";
import { ingestText } from "../src/import-sheet.js";
import { createTasteAdapter } from "../src/taste-adapter.js";

const J = (...p) => p.join("");
const memStore = () => { const rows = []; return { rows, upsertBookmarks: async (b) => { rows.push(...b); return { added: b.length }; }, upsertGraph: async () => ({}), replaceAll: async () => ({}) }; };
const refused = (e) => e?.code === "PRIVATE_DATA_REFUSED" && e.message === E.LEAK_MESSAGE;

test("private relationship fields are rejected at any depth, in any casing, and inside stringified JSON", () => {
  const field = J("warm", "thScore");
  assert.ok(E.detectPrivateImport({ a: { b: [{ c: { [field]: 1 } }] } }));
  assert.ok(E.detectPrivateImport({ wrapper: JSON.stringify({ deep: JSON.stringify({ [J("Connected", " On")]: "2024" }) }) }));
  assert.ok(E.detectPrivateImport({ [J("out", "reach-note")]: "x" }));
  assert.ok(E.detectPrivateImport([{ "First Name": "A", "Last Name": "B", Company: "C", Position: "D" }]));
  assert.equal(E.detectPrivateImport({ url: "https://github.com/ada", title: "warm colours" }), null);
});

test("LinkedIn CSV headers are rejected even after a Notes: preamble and with renamed casing", () => {
  assert.ok(E.detectPrivateImport('Notes:\n"When exporting your connection data..."\n\nFirst Name,Last Name,URL,Email Address,Company,Position\nA,B,u,e,c,p'));
  assert.ok(E.detectPrivateImport("first_name,last_name,email_address\nA,B,e"));
  assert.ok(E.detectPrivateImport("CONVERSATION ID,CONVERSATION TITLE,FROM,SENDER PROFILE URL\n1,t,f,u"));
  assert.equal(E.detectPrivateImport("url,title\nhttps://x.com/ada/status/1,hi"), null);
});

test("the engine paste/drop parser (adapter importer) refuses private data with the fixed message only", () => {
  const parse = createTasteAdapter({}).importer.parse;
  const secret = "zz-private-marker-91";
  assert.throws(() => parse(`First Name,Last Name,URL,Email Address\n${secret},B,https://x,e@f`), (e) => refused(e) && !e.message.includes(secret));
  assert.throws(() => parse(JSON.stringify([{ url: "https://x.com/a", [J("warmth", "_score")]: secret }])), refused);
});

test("ingestText never echoes the payload back: private, malformed and empty inputs return fixed messages", async () => {
  const secret = "zz-echo-marker-42";
  const priv = await ingestText(`First Name,Last Name,URL,Email Address\n${secret},B,u,e`, { store: memStore() });
  assert.equal(priv.ok, false); assert.equal(priv.kind, "private"); assert.equal(priv.message, E.LEAK_MESSAGE);
  for (const bad of [`{"broken": "${secret}`, `${secret} ${secret}`, `<html><a href="javascript:${secret}">x</a>`]) {
    const r = await ingestText(bad, { store: memStore() });
    assert.equal(r.ok, false);
    assert.ok(!JSON.stringify(r).includes(secret), `payload echoed for ${bad.slice(0, 12)}…`);
  }
});

// Files that run in a visitor's browser or as a public function. Tests and the rules module are not shipped.
const shipped = (dir) => (existsSync(join(app, dir)) ? walk(join(app, dir)) : []).filter((f) => /\.(js|mjs|html)$/.test(f)).map((f) => ({ path: `${dir}/${f}`, text: readFileSync(join(app, dir, f), "utf8") }));
const srcFiles = shipped("src"), apiFiles = shipped("api");

test("no tailnet, CGNAT or loopback auto-probing from shipped code", () => {
  for (const { path, text } of [...srcFiles, ...apiFiles]) {
    assert.ok(!/\.ts\.net\b/i.test(text), `${path} names a tailnet host`);
    assert.ok(!/\b100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.\d{1,3}\.\d{1,3}\b/.test(text), `${path} names a CGNAT/tailnet address`);
  }
  for (const { path, text } of srcFiles) assert.ok(!/localhost|127\.0\.0\.1|\[::1\]/i.test(text), `${path} names a loopback host`);
  // api/ may classify a request's own origin as local; it must never call out to one.
  for (const { path, text } of apiFiles) {
    assert.ok(!/(fetch|WebSocket|sendBeacon|EventSource|request)\s*\(\s*[`"']https?:\/\/(localhost|127\.|\[::1\])/i.test(text), `${path} calls a loopback host`);
  }
});

test("no global capture-phase drop/paste interception in shipped browser code", () => {
  for (const { path, text } of srcFiles) {
    for (const m of text.matchAll(/addEventListener\(\s*["'](drop|dragover|dragenter|paste)["'][^\n]*/g)) {
      assert.ok(!/,\s*(true|\{[^}]*capture\s*:\s*true)/.test(m[0]), `${path}: capture-phase ${m[1]} listener`);
      assert.ok(!/stopImmediatePropagation/.test(m[0]), `${path}: ${m[1]} listener stops other listeners`);
    }
  }
  const pill = readFileSync(join(app, "src/taste-account.js"), "utf8");
  assert.ok(!/stopImmediatePropagation/.test(pill), "the account pill must not swallow drops globally");
  assert.ok(!/\/api\/onboard/.test(pill), "the account pill must not probe the local onboarding server");
});

// ---- CI coverage: the same gates check:privacy runs, asserted against the real tree so `npm test` alone catches them. ----
test("every api/**/*.js file parses (node --check)", () => {
  for (const { path } of apiFiles) execFileSync(process.execPath, ["--check", join(app, path)], { stdio: "pipe" });
});

test("tracked files in this app contain no private-data or retired-feature files", (t) => {
  let tracked;
  try { tracked = execFileSync("git", ["ls-files", "-z", "--", "."], { cwd: app, encoding: "utf8" }).split("\0").filter(Boolean); }
  catch { return t.skip("not a git checkout"); }
  assert.ok(tracked.length > 10);
  assert.deepEqual(validateTracked(tracked), []);
});

test("src/ and api/ contain no forbidden strings", () => {
  const files = [...shipped("src"), ...shipped("api")].concat(
    (existsSync(join(app, "src")) ? walk(join(app, "src")) : []).filter((f) => /\.(css|json)$/.test(f)).map((f) => ({ path: `src/${f}`, text: readFileSync(join(app, "src", f), "utf8") })));
  assert.deepEqual(validateSource(files), []);
});

test("a built dist/ (when present) is allowlisted and clean, with no *.atlas.json", (t) => {
  const dist = join(app, "dist");
  if (!existsSync(dist)) return t.skip("dist/ not built");
  const { files: built, problems } = validateDist(dist);
  assert.deepEqual(problems, []);
  assert.equal(built.filter((f) => /\.atlas\.json$/i.test(f)).length, 0);
});
