import { copyFile, lstat, mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { dirname, isAbsolute, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const manifestName = ".pages-build-manifest.json";
const owner = "receipts-pages-build-v1";
const files = [
  ["web/index.html", "index.html"],
  ["web/app.js", "app.js"],
  ["web/style.css", "style.css"],
  ["web/ui.js", "ui.js"],
  ["web/core/claims.js", "core/claims.js"],
  ["web/core/draft.js", "core/draft.js"],
  ["web/core/evidence.js", "core/evidence.js"],
  ["web/core/live.js", "core/live.js"],
  ["web/core/recommend.js", "core/recommend.js"],
  ["web/core/report.js", "core/report.js"],
  ["web/core/tendencies.js", "core/tendencies.js"],
  ["web/demo/drafts.json", "demo/drafts.json"],
  ["web/demo/data-sources.js", "data-sources.js"],
];

function safeRelativePath(path) {
  return typeof path === "string" && path !== "" && !isAbsolute(path) &&
    !path.split(/[\\/]/).includes("..") && path !== manifestName;
}

async function removePreviousFiles(outputDir, previousFiles, currentFiles) {
  const current = new Set(currentFiles);
  for (const path of previousFiles) {
    if (!safeRelativePath(path)) throw new Error("Unsafe path in Pages build manifest: " + path);
    if (!current.has(path)) {
      const file = join(outputDir, path);
      const resolved = resolve(file);
      if (!resolved.startsWith(outputDir + sep)) throw new Error("Pages build path escapes output directory");
      await rm(file, { force: true });
    }
  }
}

export async function buildPages({ sourceRoot = projectRoot, outputDir = join(sourceRoot, "site") } = {}) {
  const root = resolve(sourceRoot);
  const output = resolve(outputDir);
  if (output === root || output === join(root, "web") || output === join(root, "derived")) {
    throw new Error("Refusing to use a source directory as the Pages output");
  }

  let outputExists = false;
  try {
    const info = await lstat(output);
    if (info.isSymbolicLink() || !info.isDirectory()) throw new Error("Pages output path is not a regular directory: " + output);
    outputExists = true;
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }

  const outputFiles = files.map(([, destination]) => destination);
  let previousFiles = [];
  if (outputExists) {
    const entries = await readdir(output);
    if (entries.length) {
      let manifest;
      try {
        manifest = JSON.parse(await readFile(join(output, manifestName), "utf8"));
      } catch {
        throw new Error("Refusing to overwrite a nonempty unmanaged Pages output directory: " + output);
      }
      if (manifest.owner !== owner || !Array.isArray(manifest.files)) {
        throw new Error("Refusing to overwrite an unmanaged Pages output directory: " + output);
      }
      previousFiles = manifest.files;
    }
  }

  await mkdir(output, { recursive: true });
  await removePreviousFiles(output, previousFiles, outputFiles);
  for (const [source, destination] of files) {
    const sourcePath = join(root, source);
    const destinationPath = join(output, destination);
    await mkdir(dirname(destinationPath), { recursive: true });
    if (destination === "index.html") {
      const html = await readFile(sourcePath, "utf8");
      const sourceLabel = '<div id="source" class="source"></div>';
      if (!html.includes(sourceLabel)) throw new Error("Could not find source label in web/index.html");
      await writeFile(destinationPath, html.replace(sourceLabel, '<div id="source" class="source">SYNTHETIC demo data</div>'));
    } else {
      await copyFile(sourcePath, destinationPath);
    }
  }
  await writeFile(join(output, manifestName), JSON.stringify({ owner, files: outputFiles }, null, 2) + "\n");
  return output;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const outputDir = process.argv[2] ? resolve(process.argv[2]) : join(projectRoot, "site");
  buildPages({ outputDir }).then((output) => {
    console.log("Built synthetic GitHub Pages site at " + output);
  }).catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}