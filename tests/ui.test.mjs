import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");

test("Scout and Self-scout expose dynamic patch and opt-in past-player filters", async () => {
  const html = await readFile(resolve(projectRoot, "web/index.html"), "utf8");
  const app = await readFile(resolve(projectRoot, "web/app.js"), "utf8");

  for (const prefix of ["scout", "self"]) {
    assert.match(html, new RegExp('id="' + prefix + '-patch"'));
    assert.match(html, new RegExp('id="' + prefix + '-past"'));
    assert.doesNotMatch(html, new RegExp('id="' + prefix + '-past"[^>]*checked'));
    assert.match(app, new RegExp('patch: \\$\\("' + prefix + '-patch"\\)\\.value'));
    assert.match(app, new RegExp('includePast: \\$\\("' + prefix + '-past"\\)\\.checked'));
    assert.match(app, new RegExp('"' + prefix + '-patch"'));
    assert.match(app, new RegExp('"' + prefix + '-past"'));
  }
  assert.match(app, /function fillPatchSelect/);
});

test("Fearless shift renders games 1-5 and guards percentages by each row's sample", async () => {
  const app = await readFile(resolve(projectRoot, "web/app.js"), "utf8");

  assert.match(app, /\[1, 2, 3, 4, 5\]\.map\(\(n\) => fearlessGame/);
  assert.match(app, /Top picks/);
  assert.match(app, /Top bans/);
  assert.match(app, /r\.n < 5 \? "n too small" : pct\(r\.rate\)/);
});