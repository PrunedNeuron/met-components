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
// Reuses the exact content-based chunk classification
// check-bundle-size.mjs already relies on and CI already proves correct
// (KaTeX/MathJax payload markers, not just filename prefixes - several
// MathJax-related source files share a basename with unrelated files,
// see that script's own comment) - kept in sync with it deliberately;
// if either marker/pattern changes there, mirror the change here too.
import { readdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { join } from "node:path";

const DIST_DIR = "dokuwiki-plugin/metcomponents/dist";
const CONFIG_PATH = "src/shared/generated-config.json";
const KB = 1024;

const { mathFont } = JSON.parse(readFileSync(CONFIG_PATH, "utf8"));
const usingMathJax = Boolean(mathFont);

const KATEX_MARKER = "KaTeX_Main-Regular";
const MATHJAX_PAYLOAD_MARKER = /mjx-(?!container\b)/;
const looksKatexRelated = (file) => /^(katex|auto-render)/.test(file);
const looksMathJaxRelated = (file) => /^(engine|chtml|FontData)/.test(file);

function classify(file, content) {
  const isKatex = content.includes(KATEX_MARKER) || looksKatexRelated(file);
  const isMathJax =
    MATHJAX_PAYLOAD_MARKER.test(content) || looksMathJaxRelated(file);
  // A chunk matching both signatures is treated as neither dead nor
  // confirmed-alive - erring toward keeping it rather than risking
  // deleting something the active engine actually needs. Not expected in
  // practice (check-bundle-size.mjs's own "sawEngineLeak" invariant,
  // which this build already passed to get here, means these two
  // classifications shouldn't overlap for a real chunk).
  if (isKatex && isMathJax) return "ambiguous";
  if (isKatex) return "katex";
  if (isMathJax) return "mathjax";
  return "unrelated";
}

const chunksDir = join(DIST_DIR, "chunks");
const chunkFiles = readdirSync(chunksDir).filter((f) => f.endsWith(".js"));

let removedBytes = 0;
const removed = [];
const deadKind = usingMathJax ? "katex" : "mathjax";

for (const file of chunkFiles) {
  const path = join(chunksDir, file);
  const content = readFileSync(path, "utf8");
  if (classify(file, content) !== deadKind) continue;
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
const survivors = readdirSync(chunksDir)
  .filter((f) => f.endsWith(".js"))
  .filter(
    (f) => classify(f, readFileSync(join(chunksDir, f), "utf8")) === aliveKind,
  );

if (survivors.length === 0) {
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
    `prune-unused-math-engine: removed ${removed.length} dead ${deadKind} chunk(s), ${(removedBytes / KB).toFixed(1)} KB:`,
  );
  for (const f of removed) console.log(`  - ${f}`);
}
