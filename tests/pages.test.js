import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, readdir, rm, writeFile, copyFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { buildPages } from "../scripts/build-pages.mjs";

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const sourceFiles = [
  "web/index.html",
  "web/app.js",
  "web/style.css",
  "web/ui.js",
  "web/data-sources.js",
  "web/core/claims.js",
  "web/core/draft.js",
  "web/core/evidence.js",
  "web/core/live.js",
  "web/core/recommend.js",
  "web/core/report.js",
  "web/core/tendencies.js",
  "web/demo/drafts.json",
  "web/demo/data-sources.js",
];

async function copyFixture(root) {
  for (const path of sourceFiles) {
    const destination = join(root, path);
    await mkdir(dirname(destination), { recursive: true });
    await copyFile(join(projectRoot, path), destination);
  }
}

async function collectFiles(root, directory = root) {
  const found = [];
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) found.push(...await collectFiles(root, path));
    else found.push(path.slice(root.length + 1));
  }
  return found;
}

test("builds a relative-path synthetic-only Pages site and safely rebuilds it", async () => {
  const temporary = await mkdtemp(join(tmpdir(), "receipts-pages-"));
  const sourceRoot = join(temporary, "fixture");
  const outputDir = join(temporary, "published");
  const derivedCanary = "LICENSED-DERIVED-CANARY-must-not-be-packaged";

  try {
    await copyFixture(sourceRoot);
    await mkdir(join(sourceRoot, "derived"), { recursive: true });
    await writeFile(join(sourceRoot, "derived/drafts.json"), JSON.stringify({ canary: derivedCanary }));

    await buildPages({ sourceRoot, outputDir });

    const paths = await collectFiles(outputDir);
    const generated = await Promise.all(paths.map(async (path) => [path, await readFile(join(outputDir, path), "utf8")]));
    assert.ok(generated.some(([path]) => path === "index.html"));
    assert.ok(generated.some(([path]) => path === "demo/drafts.json"));
    assert.ok(generated.every(([path]) => !path.includes("derived")));
    assert.ok(generated.every(([, content]) => !content.includes(derivedCanary)));
    assert.ok(generated.every(([, content]) => !content.includes("../derived/drafts.json")));

    const contents = new Map(generated);
    const html = contents.get("index.html");
    assert.match(html, /SYNTHETIC demo data/);
    const references = [...html.matchAll(/\b(?:src|href)\s*=\s*(["'])(.*?)\1/g)].map((match) => match[2]);
    assert.ok(references.length > 0);
    for (const reference of references) {
      assert.doesNotMatch(reference, /^(?:\/|\\|[a-z][a-z\d+.-]*:)/i);
      const resolved = new URL(reference, "https://example.test/repo/");
      assert.equal(resolved.origin, "https://example.test");
      assert.ok(resolved.pathname.startsWith("/repo/"));
    }

    const sourceConfig = contents.get("data-sources.js");
    assert.match(sourceConfig, /"demo\/drafts\.json"/);
    assert.doesNotMatch(sourceConfig, /derived/);
    for (const [path, content] of generated.filter(([path]) => path.endsWith(".js"))) {
      for (const match of content.matchAll(/^\s*(?:import\s+(?:[^"']+?\s+from\s+)?|export\s+[^"']+?\s+from\s+)["']([^"']+)["']/gm)) {
        assert.ok(match[1].startsWith("./") || match[1].startsWith("../"), `${path} has non-relative module path ${match[1]}`);
      }
    }

    assert.equal(contents.get("demo/drafts.json"), await readFile(join(sourceRoot, "web/demo/drafts.json"), "utf8"));

    await mkdir(join(outputDir, "demo"), { recursive: true });
    await writeFile(join(outputDir, "demo/obsolete.json"), "stale");
    const manifestPath = join(outputDir, ".pages-build-manifest.json");
    const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
    manifest.files.push("demo/obsolete.json");
    await writeFile(manifestPath, JSON.stringify(manifest));

    await buildPages({ sourceRoot, outputDir });
    assert.ok(!(await collectFiles(outputDir)).includes("demo/obsolete.json"));
  } finally {
    await rm(temporary, { recursive: true, force: true });
  }
});

test("does not overwrite a nonempty unmanaged Pages output directory", async () => {
  const temporary = await mkdtemp(join(tmpdir(), "receipts-pages-unmanaged-"));
  const sourceRoot = join(temporary, "fixture");
  const outputDir = join(temporary, "output");
  const preservedPath = join(outputDir, "keep.txt");

  try {
    await copyFixture(sourceRoot);
    await mkdir(outputDir);
    await writeFile(preservedPath, "user file");
    await assert.rejects(buildPages({ sourceRoot, outputDir }), /nonempty unmanaged Pages output directory/);
    assert.equal(await readFile(preservedPath, "utf8"), "user file");
  } finally {
    await rm(temporary, { recursive: true, force: true });
  }
});
test("every relative import in the built Pages site resolves to a built file (regression: core/live.js was missing)", async () => {
  const temporary = await mkdtemp(join(tmpdir(), "receipts-pages-imports-"));
  const outputDir = join(temporary, "published");
  try {
    await buildPages({ sourceRoot: projectRoot, outputDir });
    const built = new Set(await collectFiles(outputDir));
    const missing = [];
    for (const path of built) {
      if (!path.endsWith(".js")) continue;
      const source = await readFile(join(outputDir, path), "utf8");
      for (const match of source.matchAll(/(?:import|export)\s[^;]*?from\s+["'](\.{1,2}\/[^"']+)["']/g)) {
        const target = join(dirname(path), match[1]);
        if (!built.has(target)) missing.push(path + " -> " + match[1]);
      }
    }
    assert.deepEqual(missing, []);
  } finally {
    await rm(temporary, { recursive: true, force: true });
  }
});
