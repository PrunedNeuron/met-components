#!/usr/bin/env node
/**
 * Bundles the DokuWiki plugin's page-level stylesheets
 * (dokuwiki-plugin/metcomponents/inc/stylesheets.json, in cascade order)
 * for action.php, in two forms:
 *
 * 1. Per stylesheet, minified and content-hashed into dist/chunks/
 *    (`met-css-<name>-<hash>.css`), plus dist/css-map.json naming each
 *    file and the component tags it styles. A page then loads only the
 *    core sheets and the sheets of the components it actually uses
 *    (recorded in its metadata) - no unused CSS, and every file is cached
 *    for a year (dist/chunks/ is immutable, see .htaccess) and shared by
 *    every page that needs it.
 * 2. One minified dist/met-components.css with everything, used when a
 *    page's component list is not known (no metadata yet, other actions).
 *
 * Without this build output action.php inlines the source files.
 */
import { createHash } from "node:crypto";
import {
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { transform } from "lightningcss";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const INC = resolve(ROOT, "dokuwiki-plugin/metcomponents/inc");
const DIST = resolve(ROOT, "dokuwiki-plugin/metcomponents/dist");
const OUT = resolve(DIST, "met-components.css");
const CHUNKS = resolve(DIST, "chunks");
const MAP = resolve(DIST, "css-map.json");

/**
 * The component tags a stylesheet styles - a sheet not listed here is a
 * core sheet every page gets (tokens, the pre-upgrade fallback, text and
 * the shared justification policy). Each listed sheet's rules are scoped
 * under these tags only (checked below).
 */
/** @type {Record<string, string[]>} */
const SHEET_TAGS = {
  "project.css": [
    "met-project",
    "met-project-body",
    "met-project-header",
    "met-project-references",
    "met-project-section",
  ],
  "tabs.css": ["met-tabs", "met-tab"],
  "tabs-preview.css": ["met-tabs"],
  // Native-element components (recorded under `styles`, not `tags`).
  "layout.css": ["met-hero", "met-section", "met-logo-grid"],
  "table.css": ["met-table"],
  "card-grid.css": ["met-card-grid"],
  "card-section.css": ["met-card-section"],
  "slider.css": ["met-slider", "met-slide"],
};

/** @type {string[]} */
const files = JSON.parse(
  readFileSync(resolve(INC, "stylesheets.json"), "utf8"),
);
for (const file of Object.keys(SHEET_TAGS)) {
  if (!files.includes(file)) {
    throw new Error(`build-plugin-css: ${file} is not in stylesheets.json`);
  }
}

/** @param {string} filename @param {string} source */
const minify = (filename, source) =>
  transform({ filename, code: Buffer.from(source), minify: true }).code;

// 1. Per-sheet, content-hashed files.
mkdirSync(CHUNKS, { recursive: true });
for (const stale of readdirSync(CHUNKS)) {
  if (/^met-css-.*\.css$/.test(stale)) rmSync(resolve(CHUNKS, stale));
}
/** @type {{ file: string, href: string, tags: string[] | null }[]} */
const sheets = [];
for (const file of files) {
  const code = minify(file, readFileSync(resolve(INC, file), "utf8"));
  const hash = createHash("sha256").update(code).digest("hex").slice(0, 10);
  const name = `met-css-${file.replace(/\.css$/, "")}-${hash}.css`;
  writeFileSync(resolve(CHUNKS, name), code);
  sheets.push({
    file,
    href: `chunks/${name}`,
    tags: SHEET_TAGS[file] ?? null,
  });
}
writeFileSync(MAP, `${JSON.stringify({ sheets }, null, 2)}\n`);

// 2. The everything bundle.
const source = files
  .map((file) => readFileSync(resolve(INC, file), "utf8"))
  .join("\n");
const code = minify("met-components.css", source);
mkdirSync(dirname(OUT), { recursive: true });
writeFileSync(OUT, code);
const core = sheets.filter((s) => s.tags === null).map((s) => s.file);
console.log(
  `build-plugin-css: bundled ${files.length} stylesheet(s), ${(source.length / 1024).toFixed(1)} KB -> ${(code.length / 1024).toFixed(1)} KB; per-page core: ${core.join(", ")}`,
);
