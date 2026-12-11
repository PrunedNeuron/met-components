#!/usr/bin/env node
// Merges the shared bibliography rules (src/shared/bibliographyProfiles.json,
// needed at first paint, and src/shared/bibliographyRules.json, the lazily
// loaded extractor lexicons) into the DokuWiki plugin (inc/bibrules.json),
// so the PHP extractor reads exactly the data the TypeScript code bundles. `--check` fails when
// the copy is stale.
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
/** @param {string} path */
const read = (path) => JSON.parse(readFileSync(resolve(root, path), "utf8"));
const { $comment: _, ...profiles } = read(
  "src/shared/bibliographyProfiles.json",
);
const target = resolve(root, "dokuwiki-plugin/metcomponents/inc/bibrules.json");
const merged = { ...read("src/shared/bibliographyRules.json"), ...profiles };
const expected = `${JSON.stringify(merged, null, 2)}\n`;

if (process.argv.includes("--check")) {
  let actual = "";
  try {
    actual = readFileSync(target, "utf8");
  } catch {}
  if (actual !== expected) {
    console.error(
      "inc/bibrules.json is stale: run node scripts/generate-bib-rules.mjs",
    );
    process.exit(1);
  }
} else {
  writeFileSync(target, expected);
}
