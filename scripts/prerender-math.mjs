#!/usr/bin/env node
/**
 * Build-time math pre-render for crawlers and readers without JavaScript.
 *
 *   node scripts/prerender-math.mjs <dir-or-file>... [--out <file>]
 *
 * Scans DokuWiki pages (`*.txt`) for `<met math tex="...">` /
 * `<wiki-math ...>`, converts each expression to MathML with the SAME
 * MathJax TeX configuration the browser uses (packages, build.config.yaml
 * math.macros), and writes a cache the DokuWiki plugin reads
 * (inc/component.php inlineFallback): `{ "<sha1>": "<math>...</math>" }`,
 * keyed by sha1("D|"/"I|" + tex). The plugin then emits real MathML in the
 * page HTML instead of escaped TeX source. A cache miss, a missing cache or
 * an expression MathJax rejects all fall back to today's behaviour.
 *
 * Default output: dokuwiki-plugin/metcomponents/dist/math-cache.json - run it
 * as a deploy step after the wiki's pages change. The cache carries a
 * fingerprint of the math configuration; `--config` (run by build:bundle)
 * writes the plugin build's own fingerprint to dist/math-config.json, and
 * the plugin ignores a cache whose fingerprint differs. Numbered or
 * tagged equations are never cached: their number depends on the page.
 */
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { findDelimitedMath } from "../src/shared/mathDelimiters.mjs";

import {
  packagesUsedBy,
  registerPackages,
} from "../src/shared/mathjax/optionalPackages.mjs";
import {
  sanitizeMathml,
  texOptions,
  UNDEFINED_ATTRIBUTE,
  usesNumbering,
} from "../src/shared/mathjax/texSetup.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");

/**
 * Trims the way the plugin's trimHtmlSpace() does (ASCII whitespace only),
 * so a cache key here equals the plugin's key for the same attribute.
 * @param {string} value
 */
const trimHtmlSpace = (value) =>
  value.replace(/^[\t\n\f\r ]+|[\t\n\f\r ]+$/g, "");

/**
 * The plugin's boolAttr(): a bare attribute or "" is true, otherwise a
 * value starting t/y/1-9 (true, yes, 1...). Same rule as the client's
 * propCoercion.ts.
 * @param {string} value
 */
const boolAttr = (value) => value === "" || /^[ty1-9]/i.test(value);

/**
 * @param {string} tex
 * @param {boolean} display
 */
export const cacheKey = (tex, display) =>
  createHash("sha1")
    .update(`${display ? "D" : "I"}|${trimHtmlSpace(tex)}`)
    .digest("hex");

/**
 * Every `{tex, display}` a page's source asks `<met math>` to render.
 * @param {string} source
 * @returns {{tex: string, display: boolean, tag: boolean}[]}
 */
export function extractMath(source) {
  /** @type {{tex: string, display: boolean, tag: boolean}[]} */
  const found = [];
  const element = /<(?:met\s+math|wiki-math|met-math)\b([^>]*)>/gi;
  for (const [, attrs] of source.matchAll(element)) {
    // The plugin's parseAttrs(): name="value" / name='value' / bare name
    // (= "true"), values taken verbatim (the plugin never decodes them).
    /** @type {Record<string, string>} */
    const parsed = {};
    for (const [, name, , value] of attrs.matchAll(
      /([a-zA-Z][a-zA-Z0-9-]*)(?:\s*=\s*(["'])(.*?)\2)?/gs,
    )) {
      parsed[name.toLowerCase()] = value ?? "true";
    }
    const tex = trimHtmlSpace(parsed.tex ?? "");
    if (tex === "") continue;
    const display = parsed.display !== undefined && boolAttr(parsed.display);
    found.push({
      tex,
      display,
      tag: display && trimHtmlSpace(parsed.tag ?? "") !== "",
    });
  }
  // Delimited math ($...$, \[...\] ...) in a page that uses components:
  // syntax/mathdelim.php renders it as <met-math> inside component content
  // (or everywhere, by configuration), with this cache as its fallback.
  // Code and unformatted text are left out, as DokuWiki leaves them; tags
  // are blanked so attribute values are not read as text.
  if (/<(?:met|wc)\s/i.test(source)) {
    const text = source
      .replace(/<(code|file|nowiki|html)\b[^>]*>[\s\S]*?<\/\1>/gi, " ")
      .replace(/%%[\s\S]*?%%|''[\s\S]*?''/g, " ")
      .replace(/<[^>]*>/g, " ");
    for (const { tex, display } of findDelimitedMath(text)) {
      found.push({ tex, display, tag: false });
    }
  }
  return found;
}

/**
 * @param {string} path
 * @returns {Generator<string>}
 */
function* walk(path) {
  const stat = statSync(path);
  if (stat.isFile()) {
    if (path.endsWith(".txt")) yield path;
    return;
  }
  for (const entry of readdirSync(path, { withFileTypes: true })) {
    if (entry.name.startsWith(".")) continue;
    yield* walk(join(path, entry.name));
  }
}

async function createConverter() {
  const { liteAdaptor } = await import(
    "@mathjax/src/mjs/adaptors/liteAdaptor.js"
  );
  const { RegisterHTMLHandler } = await import(
    "@mathjax/src/mjs/handlers/html.js"
  );
  const { TeX } = await import("@mathjax/src/mjs/input/tex.js");
  const { STATE } = await import("@mathjax/src/mjs/core/MathItem.js");
  const { SerializedMmlVisitor } = await import(
    "@mathjax/src/mjs/core/MmlTree/SerializedMmlVisitor.js"
  );
  const { mathjax } = await import("@mathjax/src/mjs/mathjax.js");
  const config = readConfig();
  RegisterHTMLHandler(liteAdaptor());
  // The browser engine's exact TeX setup (src/shared/mathjax/texSetup.mjs),
  // without numbering: numbered equations are never cached (see below).
  const tex = new TeX(texOptions({ macros: config.mathMacros ?? {} }));
  const document = mathjax.document("", { InputJax: tex });
  const visitor = new SerializedMmlVisitor();
  const packages = config.mathPackages ?? {};
  /**
   * @param {string} source
   * @param {boolean} display
   * @returns {Promise<string | null>}
   */
  return async (source, display) => {
    await registerPackages(
      tex,
      packagesUsedBy(source, packages, config.mathMacros ?? {}),
    );
    const mml = visitor.visitTree(
      document.convert(source, { display, end: STATE.CONVERT }),
    );
    // MathJax draws mistakes as <merror> (or marked red text for an
    // unknown macro); never ship those to crawlers.
    if (mml.includes("<merror") || mml.includes(UNDEFINED_ATTRIBUTE)) {
      return null;
    }
    return sanitizeMathml(mml);
  };
}

/** generated-config.json: math macros, packages and numbering. */
function readConfig() {
  return JSON.parse(
    readFileSync(join(root, "src/shared/generated-config.json"), "utf8"),
  );
}

/**
 * The cache's config fingerprint: the plugin ignores a cache built for
 * different macros, packages or numbering (see inc/component.php
 * mathCache) rather than serve MathML the page would render differently.
 */
export function configFingerprint(config = readConfig()) {
  return createHash("sha1")
    .update(
      JSON.stringify({
        macros: config.mathMacros ?? {},
        packages: config.mathPackages ?? {},
        numbering: config.mathNumbering ?? "none",
      }),
    )
    .digest("hex");
}

/**
 * @param {string[]} files
 * @returns {Promise<{cache: Record<string, string>, failed: number, numbered: number}>}
 */
export async function prerender(files) {
  const convert = await createConverter();
  const numbering = readConfig().mathNumbering ?? "none";
  /** @type {Record<string, string>} */
  const cache = {};
  let failed = 0;
  let numbered = 0;
  for (const file of files) {
    for (const { tex, display, tag } of extractMath(
      readFileSync(file, "utf8"),
    )) {
      // A numbered equation's number depends on its place in the page, so
      // it can't come from a page-independent cache; the page numbers it
      // when the component upgrades (the plugin falls back to TeX text).
      if (tag || usesNumbering(tex, display, numbering)) {
        numbered += 1;
        continue;
      }
      const key = cacheKey(tex, display);
      if (key in cache) continue;
      let mml = null;
      try {
        mml = await convert(tex, display);
      } catch {
        mml = null;
      }
      if (mml === null) failed += 1;
      else cache[key] = mml;
    }
  }
  return { cache, failed, numbered };
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const args = process.argv.slice(2);
  const pluginDist = join(root, "dokuwiki-plugin/metcomponents/dist");
  if (args[0] === "--config") {
    // Run by build:bundle: records which math configuration this plugin
    // build renders with, so the plugin can reject a cache built for
    // another one.
    writeFileSync(
      join(pluginDist, "math-config.json"),
      `${JSON.stringify({ fingerprint: configFingerprint() })}\n`,
    );
    process.exit(0);
  }
  const outIndex = args.indexOf("--out");
  const out =
    outIndex >= 0
      ? resolve(args.splice(outIndex, 2)[1])
      : join(pluginDist, "math-cache.json");
  if (args.length === 0) {
    console.error("usage: prerender-math.mjs <dir-or-file>... [--out <file>]");
    process.exit(2);
  }
  const files = args.flatMap((p) => [...walk(resolve(p))]);
  const { cache, failed, numbered } = await prerender(files);
  writeFileSync(
    out,
    `${JSON.stringify({ version: 2, fingerprint: configFingerprint(), entries: cache })}\n`,
  );
  console.log(
    `prerender-math: ${Object.keys(cache).length} expression(s) from ${files.length} page(s) -> ${out}` +
      (failed ? ` (${failed} skipped: invalid TeX)` : "") +
      (numbered ? ` (${numbered} numbered: rendered in the page)` : ""),
  );
}
