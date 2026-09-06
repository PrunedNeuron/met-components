#!/usr/bin/env node
// Fails the build if the ONE script every page loads (the loader,
// met-components.js) or any individual component chunk exceeds a
// sane budget - catching an accidental regression back to eager-
// bundling everything together (the exact problem this project's
// code-splitting work fixed - see PROJECT_PLAN.md) before it ships,
// rather than noticing after the fact that the loader mysteriously
// grew from ~2KB back to ~2MB.
//
// Budgets are deliberately generous, not tuned to the current exact
// sizes - the point is catching a REGRESSION (something that shouldn't
// be in a given chunk ending up there anyway), not nagging about
// normal, expected growth as components gain features over time.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const DIST_DIR = "dokuwiki-plugin/metcomponents/dist";
const KB = 1024;

// The loader must stay tiny - it's the only thing EVERY page pays for,
// regardless of which (if any) components that page actually uses. A
// budget this small only allows for the page-scanning/MutationObserver
// bootstrap logic itself, not any component code at all - if this ever
// fails, something has very likely started importing component code
// eagerly again instead of behind a dynamic import().
const LOADER_BUDGET_KB = 15;

// Individual, non-KaTeX COMPONENT chunks (the wiki-figure/wiki-figure-grid/
// etc. entry chunks specifically) - generous relative to their current
// actual size (Figure, the most feature-rich component, is ~35KB),
// catching an accidental large dependency getting pulled into one of
// them, not their organic growth. Shared/vendor chunks (React, utility
// modules used by multiple components) get their own, larger budget
// below - they're legitimately bigger since they're loaded once and
// shared, not really comparable to a single component's own code.
const COMPONENT_CHUNK_BUDGET_KB = 100;
const SHARED_CHUNK_BUDGET_KB = 300;

function kb(bytes) {
  return (bytes / KB).toFixed(1);
}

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
let sawKatexOutsideMathChunk = false;
for (const file of chunkFiles) {
  const size = statSync(join(chunksDir, file)).size;
  console.log(`  ${file}: ${kb(size)} KB`);

  const isKatexChunk = file.startsWith("katex");
  const isComponentChunk = file.startsWith("wiki-");
  const budget = isComponentChunk
    ? COMPONENT_CHUNK_BUDGET_KB
    : SHARED_CHUNK_BUDGET_KB;
  if (!isKatexChunk && size > budget * KB) {
    const kind = isComponentChunk ? "component" : "shared";
    fail(
      `${file} is ${kb(size)} KB, over the ${budget} KB ${kind}-chunk ` +
        "budget - check what's actually being imported into it.",
    );
  }
}

// A cheap, extra signal (not exhaustive): if a non-math, non-katex chunk's
// own source references KaTeX by name, something is very likely importing
// it statically rather than through the lazy loadKatexCss()/dynamic
// import() pattern shared/katexStyles.ts and shared/RichCaption.tsx use.
for (const file of chunkFiles) {
  if (file.startsWith("katex") || file.startsWith("auto-render")) continue;
  const content = readFileSync(join(chunksDir, file), "utf8");
  if (content.includes("KaTeX_Main-Regular")) {
    sawKatexOutsideMathChunk = true;
    fail(
      `${file} appears to contain KaTeX font data directly, meaning ` +
        "something imported katex's CSS statically instead of via the " +
        "lazy loadKatexCss() path.",
    );
  }
}
if (!sawKatexOutsideMathChunk) {
  console.log("\nKaTeX confirmed isolated to its own lazily-loaded chunk(s).");
}

if (process.exitCode) {
  console.error("\nBundle size budget check FAILED.");
} else {
  console.log("\nBundle size budget check passed.");
}
