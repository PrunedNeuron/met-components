#!/usr/bin/env node
// Fails the build if the ONE script every page loads (the loader,
// met-components.js) or any individual component chunk exceeds a
// sane budget - catching an accidental regression back to eager-
// bundling everything together (the exact problem this project's
// code-splitting work fixed - see docs/ARCHITECTURE.md §2) before it ships,
// rather than noticing after the fact that the loader mysteriously
// grew from ~2KB back to ~2MB.
//
// Budgets are deliberately generous, not tuned to the current exact
// sizes - the point is catching a REGRESSION (something that shouldn't
// be in a given chunk ending up there anyway), not nagging about
// normal, expected growth as components gain features over time.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { brotliCompressSync, gzipSync } from "node:zlib";
import { hasMathEnginePayload, looksMathRelated } from "./math-chunks.mjs";

const DIST_DIR = "dokuwiki-plugin/metcomponents/dist";
const KB = 1024;

// The loader must stay tiny - it's the only thing EVERY page pays for,
// regardless of which (if any) components that page actually uses. A
// budget this small only allows for the page-scanning/MutationObserver
// bootstrap logic itself, not any component code at all - if this ever
// fails, something has very likely started importing component code
// eagerly again instead of behind a dynamic import().
const LOADER_BUDGET_KB = 15;

// Individual, non-math-engine COMPONENT chunks (the met-figure/wiki-figure/
// met-figure-grid/etc. entry chunks specifically - both the canonical and
// legacy-alias tag name compile to their own near-empty chunk, see
// docs/ARCHITECTURE.md §8) - generous relative to their current actual
// size (Figure, the most feature-rich component, is ~16KB), catching an
// accidental large dependency getting pulled into one of them, not their
// organic growth. Shared/vendor chunks (React, utility modules used by
// multiple components) get their own, larger budget below - they're
// legitimately bigger since they're loaded once and shared, not really
// comparable to a single component's own code.
const COMPONENT_CHUNK_BUDGET_KB = 100;
const SHARED_CHUNK_BUDGET_KB = 300;

// Math-engine chunk detection is shared with prune-unused-math-fonts.mjs
// (scripts/math-chunks.mjs), so the two can never classify differently.

/** @param {number} bytes */
function kb(bytes) {
  return (bytes / KB).toFixed(1);
}

/** @param {string} message */
function fail(message) {
  console.error(`FAIL: ${message}`);
  process.exitCode = 1;
}

const loaderPath = join(DIST_DIR, "met-components.js");
const loaderSize = statSync(loaderPath).size;
console.log(
  `loader (met-components.js): ${kb(loaderSize)} KB (budget: ${LOADER_BUDGET_KB} KB)`,
);
if (loaderSize > LOADER_BUDGET_KB * KB) {
  fail(
    `met-components.js is ${kb(loaderSize)} KB, over the ${LOADER_BUDGET_KB} KB budget. ` +
      "This file is supposed to be the tiny page-scanning bootstrap ONLY " +
      "(see src/bootstrap.ts) - every component should be reached via a " +
      "dynamic import() in a *.element.ts file, never a static import " +
      "anywhere in the bootstrap's own module graph.",
  );
}

const chunksDir = join(DIST_DIR, "chunks");
const chunkFiles = readdirSync(chunksDir).filter((f) => f.endsWith(".js"));

console.log("\nchunks:");
let sawEngineLeak = false;

for (const file of chunkFiles) {
  const path = join(chunksDir, file);
  const size = statSync(path).size;
  const content = readFileSync(path, "utf8");

  console.log(`  ${file}: ${kb(size)} KB`);

  const isMathEngineChunk = hasMathEnginePayload(content);
  // Filename-based fallback for the budget exemption: MathJax engine and
  // font modules are large on purpose.
  const isMathNamed = looksMathRelated(file);

  const isComponentChunk = /^(met|wiki)-/.test(file);
  const budget = isComponentChunk
    ? COMPONENT_CHUNK_BUDGET_KB
    : SHARED_CHUNK_BUDGET_KB;

  if (!isMathEngineChunk && !isMathNamed && size > budget * KB) {
    const kind = isComponentChunk ? "component" : "shared";

    fail(
      `${file} is ${kb(size)} KB, over the ${budget} KB ${kind}-chunk ` +
        "budget - check what's actually being imported into it.",
    );
  }

  // The real invariant isn't "no chunk may contain math-engine code" -
  // the engine's OWN chunks obviously do, and that's fine: they're only
  // ever fetched lazily, once a real page actually renders math (see
  // shared/mathRenderer.ts, shared/RichCaption.tsx, shared/mathjax/
  // engine.ts).
  //
  // The real invariant is "no chunk reachable WITHOUT first going through
  // one of those lazy-loading paths contains the math engine payload".
  //
  // This check approximates that invariant by flagging generated chunks
  // whose CONTENT contains a strong math-engine payload signature while
  // their filename does not otherwise look math-related. Generated chunk
  // names are not themselves a semantic guarantee, so a failure here is
  // evidence that the final bundle graph should be inspected - not proof
  // that a static import necessarily caused the problem.
  //
  // Note that this deliberately does NOT use a bare "MathJax" substring
  // as the marker. The engine is mentioned by name in
  // harmless application comments/log messages. Likewise, `mjx-container`
  // is intentionally referenced by application code when locating rendered
  // MathJax output and is therefore explicitly excluded from the MathJax
  // payload marker above.
  if (isMathEngineChunk && !isMathNamed) {
    sawEngineLeak = true;

    fail(
      `${file} appears to contain math-rendering-engine code/data despite ` +
        "not looking like a math-engine chunk by name. Inspect the generated " +
        "chunk graph for a possible regression in the intended lazy-loading " +
        "boundary.",
    );
  }
}

// Lean light-DOM components: <met-table> and <met-text> render without
// React, and the rich-text pipeline and the config validator load only on
// demand. A static import that drags any of them back into these chunks'
// graphs (dist/asset-map.json) is a regression, whatever its size.
const LEAN_TAGS = ["met-table", "met-text", "met-slider", "met-slide"];
const HEAVY_STATIC =
  /^chunks\/(?:jsx-runtime|RichCaption|RichText|richTextCore|runtimeConfigStore|defineMetElement)-/;
/** @type {{ mathAssets?: string[], entryImports?: string[], entryDeferred?: string[], tags?: Record<string, string[]>, deferredTags?: Record<string, string[]> }} */
const assetMap = JSON.parse(
  readFileSync(join(DIST_DIR, "asset-map.json"), "utf8"),
);
const mathAssets = new Set(assetMap.mathAssets);
if (!mathAssets.size)
  fail("Missing MathJax module provenance. Rebuild the production bundle.");
for (const [entry, files] of Object.entries({
  bootstrap: assetMap.entryImports,
  ...assetMap.tags,
})) {
  for (const file of files ?? [])
    if (mathAssets.has(file))
      fail(`MathJax in server preloads: ${entry} -> ${file}`);
}
for (const tag of LEAN_TAGS) {
  const heavy = (assetMap.tags?.[tag] ?? []).filter((c) =>
    HEAVY_STATIC.test(c),
  );
  if (heavy.length) {
    fail(
      `<${tag}> statically loads ${heavy.join(", ")} - keep it React-free and load rich text/config on demand.`,
    );
  } else {
    console.log(
      `<${tag}>: no React, rich-text pipeline or config validator in its static graph.`,
    );
  }
}
// No component's static graph may include the config validator: it is
// loaded by bootstrap.ts only when a page ships a site config.
for (const [tag, chunks] of Object.entries(assetMap.tags ?? {})) {
  if (chunks.some((c) => /^chunks\/runtimeConfigStore-/.test(c))) {
    fail(
      `<${tag}> statically loads the runtime-config validator (runtimeConfigStore).`,
    );
  }
}

// The CSS every page gets (dist/css-map.json core sheets), minified.
const CORE_CSS_BUDGET_KB = 24;
/** @type {{ sheets: { tags: string[] | null, href: string }[] }} */
const cssMap = JSON.parse(readFileSync(join(DIST_DIR, "css-map.json"), "utf8"));
const coreCss = cssMap.sheets
  .filter((s) => s.tags === null)
  .reduce((sum, s) => sum + statSync(join(DIST_DIR, s.href)).size, 0);
if (coreCss > CORE_CSS_BUDGET_KB * KB) {
  fail(
    `core page CSS is ${(coreCss / KB).toFixed(1)} KB, over its ${CORE_CSS_BUDGET_KB} KB budget.`,
  );
} else {
  console.log(
    `core page CSS: ${(coreCss / KB).toFixed(1)} KB (budget ${CORE_CSS_BUDGET_KB} KB).`,
  );
}

// <met-slider> ships its whole behavior (both engines, controls, autoplay) in
// one lean chunk, and its stylesheet only to pages that use it. Both are
// held well under the removed third-party implementation; the CSS also has to keep the
// vendor-prefixed and fallback declarations the build does not add for us
// (Lightning CSS runs without browser targets, see docs/ARCHITECTURE.md).
// The sheet is light-DOM CSS that has to out-specify the DokuWiki template
// part by part, and carries six complete variant designs twice - one set
// for wide containers, one purpose-made for phones (`mobile-variant`):
// about 56 KB minified, about 10 KB gzipped, the badge looks included.
const SLIDER_CHUNK_BUDGET_KB = 40;
const SLIDER_CSS_BUDGET_KB = 57;
const sliderChunk = chunkFiles.find((f) => /^met-slider-/.test(f));
if (!sliderChunk) {
  fail("no met-slider chunk was built.");
} else {
  const size = statSync(join(chunksDir, sliderChunk)).size;
  if (size > SLIDER_CHUNK_BUDGET_KB * KB) {
    fail(
      `${sliderChunk} is ${kb(size)} KB, over the ${SLIDER_CHUNK_BUDGET_KB} KB slider budget.`,
    );
  }
}
const sliderSheet = cssMap.sheets.find((s) => s.tags?.includes("met-slider"));
if (!sliderSheet) {
  fail("no met-slider stylesheet in css-map.json.");
} else {
  const css = readFileSync(join(DIST_DIR, sliderSheet.href), "utf8");
  if (css.length > SLIDER_CSS_BUDGET_KB * KB) {
    fail(
      `slider CSS is ${(css.length / KB).toFixed(1)} KB, over its ${SLIDER_CSS_BUDGET_KB} KB budget.`,
    );
  }
  for (const needle of [
    "-webkit-backdrop-filter",
    "::-webkit-scrollbar",
    "scrollbar-width",
    "-webkit-user-drag",
  ]) {
    if (!css.includes(needle)) {
      fail(
        `slider CSS lost its "${needle}" declaration (no browser targets: prefixes are written by hand).`,
      );
    }
  }
}

if (!sawEngineLeak) {
  console.log("\nMathJax isolated from component entries and server preloads.");
}

// Whole distribution inventory, including compressed transfer estimates.
/** @type {{name:string,raw:number,gzip:number,br:number}[]} */
const allFiles = [];
/** @param {string} dir */
function walk(dir) {
  for (const name of readdirSync(join(DIST_DIR, dir), {
    withFileTypes: true,
  })) {
    const rel = join(dir, name.name);
    if (name.isDirectory()) walk(rel);
    else {
      const data = readFileSync(join(DIST_DIR, rel));
      allFiles.push({
        name: rel,
        raw: data.length,
        gzip: gzipSync(data, { level: 9 }).length,
        br: brotliCompressSync(data).length,
      });
    }
  }
}
walk("");
const totals = allFiles.reduce(
  (a, f) => ({ raw: a.raw + f.raw, gzip: a.gzip + f.gzip, br: a.br + f.br }),
  { raw: 0, gzip: 0, br: 0 },
);
console.log(
  `\nDistribution · ${allFiles.length} files · raw ${kb(totals.raw)} KB · gzip ${kb(totals.gzip)} KB · Brotli ${kb(totals.br)} KB`,
);
console.log("Largest assets (raw / gzip / Brotli):");
for (const f of [...allFiles].sort((a, b) => b.raw - a.raw).slice(0, 10))
  console.log(
    `  ${f.name.padEnd(42)} ${kb(f.raw).padStart(8)} / ${kb(f.gzip).padStart(7)} / ${kb(f.br).padStart(7)} KB`,
  );

const fileMetrics = new Map(
  allFiles.map((f) => [f.name.replaceAll("\\", "/"), f]),
);
/** @param {string[]} files */
const totalsFor = (files) =>
  [...new Set(files)].reduce(
    (a, file) => {
      const m = fileMetrics.get(file);
      return m
        ? { raw: a.raw + m.raw, gzip: a.gzip + m.gzip, br: a.br + m.br }
        : a;
    },
    { raw: 0, gzip: 0, br: 0 },
  );
console.log(
  "\nComponent static payload (JS closure + component CSS; raw / gzip / Brotli):",
);
for (const [tag, files] of Object.entries(assetMap.tags ?? {}).sort(
  ([a], [b]) => a.localeCompare(b),
)) {
  const css = cssMap.sheets
    .filter((s) => s.tags?.includes(tag))
    .map((s) => s.href);
  const m = totalsFor([...files, ...css]);
  console.log(
    `  <${tag}> ${kb(m.raw).padStart(8)} / ${kb(m.gzip).padStart(7)} / ${kb(m.br).padStart(7)} KB · ${files.length} JS chunks, ${css.length} CSS`,
  );
}
// Every emitted JS chunk must be reachable from the page loader, a component
// entry, or a dynamic edge in one of those graphs. This catches outputs that
// survive pruning but cannot be requested by any page.
const reachableChunks = new Set([
  ...(assetMap.entryImports ?? []),
  ...(assetMap.entryDeferred ?? []),
  ...Object.values(assetMap.tags ?? {}).flat(),
  ...Object.values(assetMap.deferredTags ?? {}).flat(),
]);
const orphanChunks = chunkFiles
  .map((file) => `chunks/${file}`)
  .filter((file) => !reachableChunks.has(file));
if (orphanChunks.length) {
  fail(`unreachable emitted chunks: ${orphanChunks.join(", ")}`);
} else {
  console.log(
    `All ${chunkFiles.length} emitted JS chunks are reachable from loader/component graphs.`,
  );
}

// The scholarly components keep their heavy, interaction-only code out of
// the eager graph: the citation preview (with its positioning library) is
// loaded on first hover/focus/tap, the reference extractor only when a
// reference has extraction on (`extract` defaults to off).
const SCHOLARLY_TAGS = [
  "met-cite",
  "met-xref",
  "met-reference",
  "met-bibliography",
];
const LAZY_ONLY = [
  /\/ScholarPreview-/,
  /\/referenceExtract-/,
  /\/referenceExport-/,
];
for (const tag of SCHOLARLY_TAGS) {
  const eager = assetMap.tags?.[tag] ?? [];
  if (!eager.length) continue;
  const leaked = eager.filter((file) => LAZY_ONLY.some((re) => re.test(file)));
  if (leaked.length) {
    fail(
      `<${tag}> loads ${leaked.join(", ")} eagerly; it must stay behind a dynamic import()`,
    );
  }
}

const deferred = assetMap.deferredTags ?? {};
if (Object.keys(deferred).length) {
  console.log("\nDeferred payloads (loaded when a dynamic-import path runs):");
  for (const [tag, files] of Object.entries(deferred).sort(([a], [b]) =>
    a.localeCompare(b),
  )) {
    const m = totalsFor(files);
    console.log(
      `  <${tag}> ${kb(m.raw)} / ${kb(m.gzip)} / ${kb(m.br)} KB · ${files.length} chunks`,
    );
  }
}

if (process.exitCode) {
  console.error("\nBundle size budget check FAILED.");
} else {
  console.log("\nBundle size budget check passed.");
}
