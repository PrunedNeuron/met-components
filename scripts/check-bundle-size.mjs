#!/usr/bin/env node
// Enforces deliberately generous raw-size budgets that catch eager-loading
// regressions while reporting real raw, gzip, and Brotli sizes for every
// JavaScript artifact. Math engines are allowed to be large only while their
// payload remains isolated behind the intended lazy-loading boundary.

import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { performance } from "node:perf_hooks";
import {
  brotliCompressSync,
  gzipSync,
  constants as zlibConstants,
} from "node:zlib";
import {
  KATEX_MARKER,
  looksKatexRelated,
  looksMathJaxRelated,
  MATHJAX_PAYLOAD_MARKER,
} from "./lib/math-engine-chunks.mjs";
import {
  failure,
  formatBytes,
  formatDuration,
  heading,
  success,
} from "./lib/terminal.mjs";

const DIST_DIR = "dokuwiki-plugin/metcomponents/dist";
const KB = 1024;
const LOADER_BUDGET = 15 * KB;
const COMPONENT_CHUNK_BUDGET = 100 * KB;
const SHARED_CHUNK_BUDGET = 300 * KB;

function compressedSizes(content) {
  return {
    gzip: gzipSync(content, { level: 9 }).length,
    brotli: brotliCompressSync(content, {
      params: { [zlibConstants.BROTLI_PARAM_QUALITY]: 11 },
    }).length,
  };
}

function fileReport(path, name) {
  const content = readFileSync(path);
  return {
    name,
    raw: statSync(path).size,
    content,
    ...compressedSizes(content),
  };
}

function printBundleTable(files) {
  const nameWidth = Math.max(...files.map(({ name }) => name.length));
  console.log(
    `  ${"File".padEnd(nameWidth)}   ${"Raw".padStart(9)}   ${"gzip".padStart(9)}   ${"Brotli".padStart(9)}`,
  );
  for (const file of files) {
    console.log(
      `  ${file.name.padEnd(nameWidth)}   ${formatBytes(file.raw).padStart(9)}   ` +
        `${formatBytes(file.gzip).padStart(9)}   ${formatBytes(file.brotli).padStart(9)}`,
    );
  }
}

heading("Bundle");
const started = performance.now();
const errors = [];
const loader = fileReport(
  join(DIST_DIR, "met-components.js"),
  "met-components.js",
);

if (loader.raw > LOADER_BUDGET) {
  errors.push(
    `met-components.js is ${formatBytes(loader.raw)}, over its ${formatBytes(LOADER_BUDGET)} budget. ` +
      "The page-scanning bootstrap must not import component code eagerly.",
  );
}

const chunksDir = join(DIST_DIR, "chunks");
const chunks = readdirSync(chunksDir)
  .filter((file) => file.endsWith(".js"))
  .map((file) => fileReport(join(chunksDir, file), `chunks/${file}`))
  .sort((a, b) => b.raw - a.raw || a.name.localeCompare(b.name));

for (const chunk of chunks) {
  const file = chunk.name.slice("chunks/".length);
  const text = chunk.content.toString("utf8");
  const hasEnginePayload =
    text.includes(KATEX_MARKER) || MATHJAX_PAYLOAD_MARKER.test(text);
  const looksMathRelated = looksKatexRelated(file) || looksMathJaxRelated(file);
  const isComponentChunk = /^(met|wiki)-/.test(file);
  const budget = isComponentChunk
    ? COMPONENT_CHUNK_BUDGET
    : SHARED_CHUNK_BUDGET;

  if (!hasEnginePayload && !looksMathRelated && chunk.raw > budget) {
    errors.push(
      `${file} is ${formatBytes(chunk.raw)}, over its ${formatBytes(budget)} ` +
        `${isComponentChunk ? "component" : "shared"}-chunk budget.`,
    );
  }

  if (hasEnginePayload && !looksMathRelated) {
    errors.push(
      `${file} contains math-engine payload outside a recognized lazy math chunk.`,
    );
  }
}

const files = [loader, ...chunks];
printBundleTable(files);

const totals = files.reduce(
  (sum, file) => ({
    raw: sum.raw + file.raw,
    gzip: sum.gzip + file.gzip,
    brotli: sum.brotli + file.brotli,
  }),
  { raw: 0, gzip: 0, brotli: 0 },
);

console.log(
  `\n  JavaScript total: ${formatBytes(totals.raw)} raw, ${formatBytes(totals.gzip)} gzip, ` +
    `${formatBytes(totals.brotli)} Brotli`,
);

if (errors.length > 0) {
  for (const error of errors) console.error(`\n  - ${error}`);
  failure(
    `Bundle budgets failed after ${formatDuration(performance.now() - started)}`,
  );
  process.exitCode = 1;
} else {
  success(
    `Bundle budgets and lazy math isolation passed in ${formatDuration(performance.now() - started)}`,
  );
}
