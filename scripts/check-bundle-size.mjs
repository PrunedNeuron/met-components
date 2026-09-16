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

// Carousel's own component chunk is a deliberate exception to
// COMPONENT_CHUNK_BUDGET_KB: `shared/swiperEngine.ts` (Swiper Core plus
// the six modules Carousel actually uses) is a plain static import of
// Carousel's own already-lazy chunk now (see that module's own header
// comment for why - it used to be a second, sequential dynamic import,
// which cost Carousel's first image an extra network round trip for no
// real isolation benefit, since the chunk graph confines Swiper to
// Carousel's own lazy boundary either way). That merges a genuinely
// larger third-party dependency into the "met-carousel" chunk file - a
// real, deliberate size increase, not a regression to catch, so it gets
// its own budget instead of raising the shared 100KB ceiling for every
// OTHER component too. Generous relative to the current actual merged
// size (~125KB) for the same "organic growth, not exact tuning" reason
// COMPONENT_CHUNK_BUDGET_KB's own comment gives.
const CAROUSEL_CHUNK_BUDGET_KB = 220;

// A stable, minification-surviving Swiper Core string (its own loop
// diagnostic's literal text - confirmed directly by inspecting a real
// built swiperEngine chunk) - used to identify which built "met-*" chunk
// is genuinely Carousel's own merged chunk, content-based rather than
// filename-based for the same reason the math-engine markers below are
// content-based (a generated chunk's exact filename/hash is not itself a
// semantic guarantee).
const SWIPER_MARKER = "Swiper Loop Warning";

// Content markers proving a chunk actually contains ONE of the two math
// rendering engines' own code/data (see build.config.yaml's math.font and
// shared/mathRenderer.ts) - confirmed by inspecting real built chunks for
// each engine directly. Content-based, not just filename-based: several
// MathJax-related source files coincidentally share a basename (chtml.js
// appears both in @mathjax/src's own CHTML output jax and inside every
// font package's own module), so multiple DISTINCT chunks all end up
// literally named "chtml-<hash>.js" - a filename-prefix check alone would
// silently miss some of them.
const KATEX_MARKER = "KaTeX_Main-Regular";

// `mjx-container` is deliberately referenced by our own rendering code when
// locating MathJax's rendered DOM output. It can therefore legitimately appear
// in ordinary shared chunks and is NOT proof that MathJax's engine payload was
// bundled there.
//
// Actual MathJax payload chunks contain many other `mjx-*` selectors/identifiers,
// so treat `mjx-*` as an engine-payload signature only when it is not the one
// public element name our application code intentionally references.
const MATHJAX_PAYLOAD_MARKER = /mjx-(?!container\b)/;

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
let sawEngineLeak = false;

for (const file of chunkFiles) {
  const path = join(chunksDir, file);
  const size = statSync(path).size;
  const content = readFileSync(path, "utf8");

  console.log(`  ${file}: ${kb(size)} KB`);

  const isMathEngineChunk =
    content.includes(KATEX_MARKER) || MATHJAX_PAYLOAD_MARKER.test(content);

  // Filename-based fallback for the budget exemption specifically: the
  // bare KaTeX JS library chunk (katex.min-*.js, from `import katex from
  // "katex"`) doesn't contain either content marker above (no CSS/font
  // data in it at all, just the renderToString implementation) but is
  // just as legitimately large-on-purpose as the chunks that do.
  const looksMathRelated = /^(katex|auto-render|engine|chtml|FontData)/.test(
    file,
  );

  const isComponentChunk = /^(met|wiki)-/.test(file);
  const isCarouselChunk = isComponentChunk && content.includes(SWIPER_MARKER);

  const budget = isCarouselChunk
    ? CAROUSEL_CHUNK_BUDGET_KB
    : isComponentChunk
      ? COMPONENT_CHUNK_BUDGET_KB
      : SHARED_CHUNK_BUDGET_KB;

  if (!isMathEngineChunk && !looksMathRelated && size > budget * KB) {
    const kind = isCarouselChunk
      ? "carousel"
      : isComponentChunk
        ? "component"
        : "shared";

    fail(
      `${file} is ${kb(size)} KB, over the ${budget} KB ${kind}-chunk ` +
        "budget - check what's actually being imported into it.",
    );
  }

  // A chunk other than Carousel's own should never contain Swiper's
  // payload - the actual invariant CAROUSEL_CHUNK_BUDGET_KB's higher
  // ceiling would otherwise silently let slip through unnoticed for the
  // WRONG chunk (e.g. Swiper accidentally getting pulled into Figure's
  // own chunk instead of staying confined to Carousel's).
  if (isCarouselChunk && !/^met-carousel-/.test(file)) {
    fail(
      `${file} contains Swiper's own payload but isn't Carousel's own chunk - ` +
        "check what's actually importing shared/swiperEngine.ts.",
    );
  }

  // The real invariant isn't "no chunk may contain math-engine code" -
  // both engines' OWN chunks obviously do, and that's fine: they're only
  // ever fetched lazily, once build.config.yaml's math.font selects that
  // engine AND a real page actually renders math (see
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
  // Note that this deliberately does NOT use a bare "KaTeX"/"MathJax"
  // substring as either marker. Both engines are mentioned by name in
  // harmless application comments/log messages. Likewise, `mjx-container`
  // is intentionally referenced by application code when locating rendered
  // MathJax output and is therefore explicitly excluded from the MathJax
  // payload marker above.
  if (isMathEngineChunk && !looksMathRelated) {
    sawEngineLeak = true;

    fail(
      `${file} appears to contain math-rendering-engine code/data despite ` +
        "not looking like a math-engine chunk by name. Inspect the generated " +
        "chunk graph for a possible regression in the intended lazy-loading " +
        "boundary.",
    );
  }
}

if (!sawEngineLeak) {
  console.log(
    "\nBoth math rendering engines confirmed isolated to their own lazily-loaded chunk(s).",
  );
}

if (process.exitCode) {
  console.error("\nBundle size budget check FAILED.");
} else {
  console.log("\nBundle size budget check passed.");
}
