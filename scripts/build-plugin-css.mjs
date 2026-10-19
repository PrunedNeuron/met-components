#!/usr/bin/env node
/**
 * Bundles the DokuWiki plugin's page-level stylesheets
 * (dokuwiki-plugin/metcomponents/inc/stylesheets.json, in cascade order)
 * into one minified dist/met-components.css. action.php links it as a
 * single cacheable, cache-busted stylesheet instead of inlining ~80 KB of
 * CSS into every page's <head>; it falls back to inlining the source
 * files when this build output is missing.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { transform } from "lightningcss";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const INC = resolve(ROOT, "dokuwiki-plugin/metcomponents/inc");
const OUT = resolve(
  ROOT,
  "dokuwiki-plugin/metcomponents/dist/met-components.css",
);

/** @type {string[]} */
const files = JSON.parse(
  readFileSync(resolve(INC, "stylesheets.json"), "utf8"),
);
const source = files
  .map((file) => readFileSync(resolve(INC, file), "utf8"))
  .join("\n");
// Minify only - no `targets`, so no syntax is lowered or re-prefixed and
// the cascade stays exactly as authored.
const { code } = transform({
  filename: "met-components.css",
  code: Buffer.from(source),
  minify: true,
});
mkdirSync(dirname(OUT), { recursive: true });
writeFileSync(OUT, code);
console.log(
  `build-plugin-css: bundled ${files.length} stylesheet(s), ${(source.length / 1024).toFixed(1)} KB -> ${(code.length / 1024).toFixed(1)} KB`,
);
