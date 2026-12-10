#!/usr/bin/env node
// Deletes the glyph-metrics chunks of the MathJax fonts build.config.yaml
// did NOT select from the built dist/ output, after `vite build`.
// loadMathFont() (shared/mathjax/fonts.ts) keeps one lazy import() per font
// package, so every font's module is built even though exactly one is ever
// fetched; the deployed plugin folder has no reason to carry the others.
//
// Uses the chunk classification shared with check-bundle-size.mjs
// (scripts/math-chunks.mjs). A chunk is only deleted when nothing that
// survives imports it statically - otherwise the classification is wrong
// and the script fails instead of shipping a broken module graph.
import { readdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { join } from "node:path";
import { classifyMathChunk, staticChunkImports } from "./math-chunks.mjs";

const DIST_DIR = "dokuwiki-plugin/metcomponents/dist";
const CONFIG_PATH = "src/shared/generated-config.json";
const KB = 1024;
const FONT_PACKAGES = ["mathjax-newcm", "mathjax-stix2", "mathjax-fira"];

const { mathFont } = JSON.parse(readFileSync(CONFIG_PATH, "utf8"));

const chunksDir = join(DIST_DIR, "chunks");
const chunkFiles = readdirSync(chunksDir).filter((f) => f.endsWith(".js"));
const contents = new Map(
  chunkFiles.map((f) => [f, readFileSync(join(chunksDir, f), "utf8")]),
);

// Each font chunk names its own package ("mathjax-<font>").
const dead = new Set(
  chunkFiles.filter((f) => {
    const content = contents.get(f) ?? "";
    const mentioned = FONT_PACKAGES.filter((font) => content.includes(font));
    return mentioned.length === 1 && mentioned[0] !== mathFont;
  }),
);

const survivors = [
  [
    "met-components.js",
    readFileSync(join(DIST_DIR, "met-components.js"), "utf8"),
  ],
  ...[...contents].filter(([f]) => !dead.has(f)),
];
const brokenBy = [];
for (const [importer, content] of survivors) {
  for (const imported of staticChunkImports(content)) {
    if (dead.has(imported)) brokenBy.push(`${importer} -> ${imported}`);
  }
}
if (brokenBy.length > 0) {
  console.error(
    "prune-unused-math-fonts: FATAL - refusing to prune: these surviving modules statically import a chunk classified as an unselected font:\n" +
      brokenBy.map((edge) => `  - ${edge}`).join("\n"),
  );
  process.exit(1);
}

let removedBytes = 0;
for (const file of dead) {
  const path = join(chunksDir, file);
  removedBytes += statSync(path).size;
  rmSync(path);
}

// Safety net: the engine itself must have survived.
const engineAlive = chunkFiles.some(
  (f) =>
    !dead.has(f) && classifyMathChunk(f, contents.get(f) ?? "") === "mathjax",
);
if (!engineAlive) {
  console.error(
    "prune-unused-math-fonts: FATAL - no MathJax chunks survived pruning; the classification needs fixing.",
  );
  process.exitCode = 1;
} else if (dead.size === 0) {
  console.log("prune-unused-math-fonts: nothing to prune.");
} else {
  console.log(
    `prune-unused-math-fonts: removed ${dead.size} unselected math font chunk(s), ${(removedBytes / KB).toFixed(1)} KB:`,
  );
  for (const f of dead) console.log(`  - ${f}`);
}
