#!/usr/bin/env node
// Deletes the NOT-selected math engine's dead-at-runtime chunks from the
// built dist/ output, after `vite build`. Both engines' SOURCE code stays
// in the repo/npm dependencies either way (see build.config.yaml's
// math.font comment - switching engines is still a one-YAML-edit +
// rebuild, zero source changes needed) - this only prunes the DEPLOYED
// PLUGIN FOLDER (what actually gets rsynced to the production server per
// README.md), which has no reason to carry ~1.5-1.7MB of chunks that
// build.config.yaml's own configuration guarantees no real page will ever
// fetch. This is provably dead code, not just probably: mathRenderer.ts/
// RichCaption.tsx's engine dispatch is a plain `if (MATH_FONT)` branch on
// a value baked into generated-config.json at build time, so the losing
// branch's dynamic import() is never reached at runtime for this build.
//
// Uses the same chunk classification check-bundle-size.mjs relies on
// (scripts/math-chunks.mjs - KaTeX/MathJax payload markers, not just
// filename prefixes). A chunk is only deleted when nothing that survives
// imports it statically: a surviving module that statically imports a
// chunk loads it unconditionally, so deleting it would break that module
// - which means the classification is wrong, and the script fails instead.
import { readdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { join } from "node:path";
import { classifyMathChunk, staticChunkImports } from "./math-chunks.mjs";

const DIST_DIR = "dokuwiki-plugin/metcomponents/dist";
const CONFIG_PATH = "src/shared/generated-config.json";
const KB = 1024;

const { mathFont } = JSON.parse(readFileSync(CONFIG_PATH, "utf8"));
const usingMathJax = Boolean(mathFont);

const chunksDir = join(DIST_DIR, "chunks");
const chunkFiles = readdirSync(chunksDir).filter((f) => f.endsWith(".js"));
const contents = new Map(
  chunkFiles.map((f) => [f, readFileSync(join(chunksDir, f), "utf8")]),
);

const deadKind = usingMathJax ? "katex" : "mathjax";
const dead = new Set(
  chunkFiles.filter(
    (f) => classifyMathChunk(f, contents.get(f) ?? "") === deadKind,
  ),
);

// Within MathJax, loadMathFont() (shared/mathjax/fonts.ts) keeps one lazy
// import() per font package, so every font's glyph-metrics module is built
// even though build.config.yaml selects exactly one. Each such chunk names
// its own package ("mathjax-<font>"); the ones for fonts that were not
// selected can never be fetched, same as the unselected engine above.
const FONT_PACKAGES = ["mathjax-newcm", "mathjax-stix2", "mathjax-fira"];
let deadFontCount = 0;
if (usingMathJax) {
  for (const f of chunkFiles) {
    const content = contents.get(f) ?? "";
    const mentioned = FONT_PACKAGES.filter((font) => content.includes(font));
    if (mentioned.length === 1 && mentioned[0] !== mathFont) {
      dead.add(f);
      deadFontCount++;
    }
  }
}

// Every static import of a dead chunk from a surviving module (the
// loader included) is a module that would fail to load after pruning.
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
    `prune-unused-math-engine: FATAL - refusing to prune: these surviving modules statically import a chunk classified as dead ${deadKind} code:\n` +
      brokenBy.map((edge) => `  - ${edge}`).join("\n") +
      "\nThe chunk classification (scripts/math-chunks.mjs) is wrong for this build.",
  );
  process.exit(1);
}

let removedBytes = 0;
const removed = [];
for (const file of dead) {
  const path = join(chunksDir, file);
  removedBytes += statSync(path).size;
  removed.push(file);
  rmSync(path);
}

if (!usingMathJax) {
  // vite.config.ts's mathjaxFontAssets plugin is already a no-op when
  // math.font is null, so this directory shouldn't exist in that case -
  // removed anyway for correctness if that ever changes.
  rmSync(join(DIST_DIR, "mathjax-fonts"), { recursive: true, force: true });
}

// Safety net: confirm at least one chunk belonging to the engine THIS
// build actually configured survived pruning. A failure here means the
// classification above is wrong for this build's real output - fail
// loudly rather than silently ship a plugin folder whose active math
// engine is missing its own code.
const aliveKind = usingMathJax ? "mathjax" : "katex";
const aliveChunks = chunkFiles.filter(
  (f) =>
    !dead.has(f) && classifyMathChunk(f, contents.get(f) ?? "") === aliveKind,
);

if (aliveChunks.length === 0) {
  console.error(
    `prune-unused-math-engine: FATAL - no surviving ${aliveKind} chunks after pruning. ` +
      "The active math engine (build.config.yaml's math.font) would be broken in this build. " +
      "This indicates the classification logic needs fixing, not that it's safe to proceed.",
  );
  process.exitCode = 1;
} else if (removed.length === 0) {
  console.log("prune-unused-math-engine: nothing to prune.");
} else {
  console.log(
    `prune-unused-math-engine: removed ${removed.length} dead chunk(s) (${removed.length - deadFontCount} ${deadKind}, ${deadFontCount} unselected math font), ${(removedBytes / KB).toFixed(1)} KB:`,
  );
  for (const f of removed) console.log(`  - ${f}`);
}
