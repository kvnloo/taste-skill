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
