#!/usr/bin/env node
/**
 * Writes the documentation's deterministic sample imagery to
 * .storybook/public/samples/ as real SVG files (served by Storybook at
 * `samples/<name>.svg`), from the same generators the docs have always
 * used (src/components/docs/sampleImages.ts). Examples reference these
 * short paths instead of embedding multi-kilobyte data: URIs, so the
 * copyable DokuWiki/HTML/React code stays readable and never depends on
 * an external image host.
 *
 *   node scripts/generate-docs-samples.mjs          # write
 *   node scripts/generate-docs-samples.mjs --check  # verify committed files
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const OUT = resolve(ROOT, ".storybook/public/samples");

const server = await createServer({
  root: ROOT,
  server: { middlewareMode: true },
  appType: "custom",
  logLevel: "silent",
});
let files;
try {
  const { SAMPLE_ASSETS } = await server.ssrLoadModule(
    "/src/components/docs/sampleAssets.ts",
  );
  files = SAMPLE_ASSETS.map((asset) => ({
    name: asset.file,
    svg: decodeURIComponent(
      asset.dataUri().replace(/^data:image\/svg\+xml,/, ""),
    ),
  }));
} finally {
  await server.close();
}

let stale = 0;
mkdirSync(OUT, { recursive: true });
for (const { name, svg } of files) {
  const path = resolve(OUT, name);
  const content = `${svg.trim()}\n`;
  if (process.argv.includes("--check")) {
    let current = "";
    try {
      current = readFileSync(path, "utf8");
    } catch {}
    if (current !== content) {
      stale++;
      console.error(`stale: .storybook/public/samples/${name}`);
    }
  } else {
    writeFileSync(path, content);
  }
}
if (stale) process.exit(1);
console.log(
  `generate-docs-samples: ${files.length} sample image(s) ${process.argv.includes("--check") ? "current" : "written"}`,
);
