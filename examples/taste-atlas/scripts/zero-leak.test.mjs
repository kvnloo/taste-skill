// Tests for the zero-leak rules shared by build-web.mjs and check-zero-leak.mjs. Pure Node, no deps, no network.
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { validateDist, validateDistFiles, validateSource, validateTracked } from "./zero-leak-rules.mjs";

// A realistic clean dist manifest, as build-web.mjs emits it.
const CLEAN = [
  "index.html", "atlas.html", "build.json", "share.json", "empty.json",
  "media/poster.jpg", "media/taste-canvas-demo.mp4",
  "src/main.js", "src/nav.js", "src/taste-theme.css",
  "engine/package.json", "engine/src/app/app.js", "engine/src/app/app.css",
];

test("clean dist output passes", () => {
  assert.deepEqual(validateDistFiles(CLEAN, () => "export const ok = 1;"), []);
});

for (const name of ["data/network.atlas.json", "data/nexus.atlas.json", "network.atlas.json", "nexus.atlas.json", "Connections.csv", "data/Connections.csv"]) {
  test(`validator catches ${name} in dist`, () => {
    const problems = validateDistFiles([...CLEAN, name]);
    assert.ok(problems.length >= 1, `expected a problem for ${name}`);
    assert.ok(problems.some((p) => p.includes(name)), problems.join("\n"));
  });
}

test("validator catches other private or retired files in dist", () => {
  for (const name of ["people.db", "x.sqlite3", "mission.html", "src/mission/mission.js", ".env", ".env.local", "scripts/board.mjs", "e2e/a.mjs", "node_modules/a/b.js", "reach-private.json"]) {
    assert.ok(validateDistFiles([...CLEAN, name]).length >= 1, name);
  }
});

test("validator rejects any file outside the allowlist", () => {
  assert.ok(validateDistFiles([...CLEAN, "notes.txt"]).some((p) => p.includes("allowlist")));
  assert.ok(validateDistFiles([...CLEAN, "src/sub/deep.js"]).length >= 1);
});

test("validator catches forbidden strings inside otherwise allowed text files", () => {
  for (const s of ["reach-private", "nexus.atlas.json", "network.atlas.json", "linkedin_connections", "linkedin_org_bridges", "warmth_score", "Connections.csv"]) {
    const problems = validateDistFiles(["src/main.js"], () => `fetch("/${s}")`);
    assert.ok(problems.some((p) => p.includes(s)), s);
  }
});

test("validateDist walks a real directory: clean passes, a planted network.atlas.json fails", () => {
  const root = mkdtempSync(join(tmpdir(), "zero-leak-"));
  try {
    for (const f of CLEAN) {
      mkdirSync(dirname(join(root, f)), { recursive: true });
      writeFileSync(join(root, f), "x");
    }
    assert.deepEqual(validateDist(root).problems, []);
    mkdirSync(join(root, "data"), { recursive: true });
    writeFileSync(join(root, "data/network.atlas.json"), "{}");
    const bad = validateDist(root);
    assert.ok(bad.problems.some((p) => p.includes("network.atlas.json")));
    writeFileSync(join(root, "Connections.csv"), "First Name,Last Name");
    assert.ok(validateDist(root).problems.some((p) => p.includes("Connections.csv")));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("tracked-file check flags private data and retired features, passes normal files", () => {
  assert.deepEqual(validateTracked(["README.md", "src/main.js", "scripts/board.mjs", "api/_lib/auth.js", "landing.html"]), []);
  for (const p of ["Connections.csv", "data/Connections.csv", "network.atlas.json", "data/nexus.atlas.json", "a.db", "b.sqlite", "b.sqlite3", "network.html", "scripts/network.mjs", "src/network.js", "mission.html", "src/mission/mission.js"]) {
    assert.equal(validateTracked([p]).length, 1, p);
  }
});

test("source check flags forbidden strings and passes clean source", () => {
  assert.deepEqual(validateSource([{ path: "src/a.js", text: "export const a = 1;" }]), []);
  const problems = validateSource([{ path: "api/x.js", text: "const w = row.warmth_score;" }, { path: "src/b.js", text: "ok" }]);
  assert.equal(problems.length, 1);
  assert.ok(problems[0].includes("warmth_score") && problems[0].includes("api/x.js"));
});
