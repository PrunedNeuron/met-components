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
 * as a deploy step after the wiki's pages change.
 */
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");

/**
 * Decodes the few entities DokuWiki leaves in an authored attribute value.
 * @param {string} value
 */
const decode = (value) =>
  value
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");

/**
 * @param {string} tex
 * @param {boolean} display
 */
export const cacheKey = (tex, display) =>
  createHash("sha1")
    .update(`${display ? "D" : "I"}|${tex.trim()}`)
    .digest("hex");

/**
 * Every `{tex, display}` a page's source asks `<met math>` to render.
 * @param {string} source
 * @returns {{tex: string, display: boolean}[]}
 */
export function extractMath(source) {
  /** @type {{tex: string, display: boolean}[]} */
  const found = [];
  const tag = /<(?:met\s+math|wiki-math|met-math)\b([^>]*)>/gi;
  for (const [, attrs] of source.matchAll(tag)) {
    const tex = /\btex\s*=\s*(?:"([^"]*)"|'([^']*)')/.exec(attrs);
    if (!tex) continue;
    const display =
      /(?:^|\s)display(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|(\S+)))?(?=\s|$|\/)/.exec(
        attrs,
      );
    const value = display
      ? (display[1] ?? display[2] ?? display[3] ?? "")
      : null;
    found.push({
      tex: decode(tex[1] ?? tex[2] ?? ""),
      display: display !== null && !/^(false|0|no|off)$/i.test(value ?? ""),
    });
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
  await import("@mathjax/src/mjs/input/tex/ams/AmsConfiguration.js");
  await import("@mathjax/src/mjs/input/tex/base/BaseConfiguration.js");
  await import(
    "@mathjax/src/mjs/input/tex/configmacros/ConfigMacrosConfiguration.js"
  );
  await import(
    "@mathjax/src/mjs/input/tex/newcommand/NewcommandConfiguration.js"
  );
  await import(
    "@mathjax/src/mjs/input/tex/noundefined/NoUndefinedConfiguration.js"
  );
  const { STATE } = await import("@mathjax/src/mjs/core/MathItem.js");
  const { SerializedMmlVisitor } = await import(
    "@mathjax/src/mjs/core/MmlTree/SerializedMmlVisitor.js"
  );
  const { mathjax } = await import("@mathjax/src/mjs/mathjax.js");
  const config = JSON.parse(
    readFileSync(join(root, "src/shared/generated-config.json"), "utf8"),
  );
  RegisterHTMLHandler(liteAdaptor());
  // Mirrors src/shared/mathjax/engine.ts - keep the two in step.
  const document = mathjax.document("", {
    InputJax: new TeX({
      packages: ["base", "ams", "newcommand", "configmacros", "noundefined"],
      macros: config.mathMacros ?? {},
      maxMacros: 1000,
      maxBuffer: 5 * 1024,
    }),
  });
  const visitor = new SerializedMmlVisitor();
  /**
   * @param {string} tex
   * @param {boolean} display
   * @returns {string | null}
   */
  return (tex, display) => {
    const mml = visitor.visitTree(
      document.convert(tex, { display, end: STATE.CONVERT }),
    );
    // MathJax draws mistakes as <merror>; never ship those to crawlers.
    return mml.includes("<merror") ? null : mml;
  };
}

/**
 * @param {string[]} files
 * @returns {Promise<{cache: Record<string, string>, failed: number}>}
 */
export async function prerender(files) {
  const convert = await createConverter();
  /** @type {Record<string, string>} */
  const cache = {};
  let failed = 0;
  for (const file of files) {
    for (const { tex, display } of extractMath(readFileSync(file, "utf8"))) {
      const key = cacheKey(tex, display);
      if (key in cache) continue;
      let mml = null;
      try {
        mml = convert(tex.trim(), display);
      } catch {
        mml = null;
      }
      if (mml === null) failed += 1;
      else cache[key] = mml;
    }
  }
  return { cache, failed };
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const args = process.argv.slice(2);
  const outIndex = args.indexOf("--out");
  const out =
    outIndex >= 0
      ? resolve(args.splice(outIndex, 2)[1])
      : join(root, "dokuwiki-plugin/metcomponents/dist/math-cache.json");
  if (args.length === 0) {
    console.error("usage: prerender-math.mjs <dir-or-file>... [--out <file>]");
    process.exit(2);
  }
  const files = args.flatMap((p) => [...walk(resolve(p))]);
  const { cache, failed } = await prerender(files);
  writeFileSync(out, `${JSON.stringify(cache)}\n`);
  console.log(
    `prerender-math: ${Object.keys(cache).length} expression(s) from ${files.length} page(s) -> ${out}` +
      (failed ? ` (${failed} skipped: invalid TeX)` : ""),
  );
}
