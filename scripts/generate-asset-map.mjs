#!/usr/bin/env node
/**
 * Writes dist/asset-map.json, which action.php reads to serve the bundle
 * efficiently - run after every other post-build step (it describes the
 * final files, after scripts/prune-unused-math-engine.mjs):
 *
 * - `versions`: a content hash of the two fixed-name files the page links
 *   (`met-components.js`, `met-components.css`), used as their `?v=`
 *   cache-busting value - unlike a file's mtime, it changes exactly when
 *   the content does, however the files were copied or deployed.
 * - `entryImports`: the chunks the loader imports statically, and
 * - `tags`: for each custom element, its chunk and every chunk that one
 *   imports statically (transitively) - what the browser must fetch
 *   before that element can upgrade, so action.php can
 *   `<link rel="modulepreload">` them for the components a page uses
 *   instead of discovering them one round trip at a time.
 *
 * The tag-to-chunk mapping is read from the built loader's own compiled
 * `import.meta.glob` map (src/bootstrap.ts), and imports from the chunk
 * files themselves, so nothing here can drift from what is deployed;
 * every listed file is checked to exist.
 */
import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { staticChunkImports } from "./math-chunks.mjs";

/**
 * @typedef {{
 *   versions: Record<string, string>,
 *   entryImports: string[],
 *   tags: Record<string, string[]>,
 * }} AssetMap
 */

const ENTRY = "met-components.js";
const STYLESHEET = "met-components.css";

/**
 * @param {string} content
 * @returns {string}
 */
export function contentVersion(content) {
  return createHash("sha256").update(content).digest("hex").slice(0, 12);
}

/**
 * `{"met-tabs": "met-tabs-BD_6qqbD.js", ...}` from the loader's compiled
 * `"./entries/<tag>.ts": () => ... import(`./chunks/<file>`)` map.
 * @param {string} entry
 * @returns {Map<string, string>}
 */
export function entryChunksByTag(entry) {
  const map = new Map();
  for (const m of entry.matchAll(
    /["']\.\/entries\/([a-z][a-z0-9-]*)\.ts["']\s*:\s*\(\)\s*=>[^`"']*?import\(\s*[`"']\.\/chunks\/([^`"'/]+\.js)[`"']/g,
  )) {
    map.set(/** @type {string} */ (m[1]), /** @type {string} */ (m[2]));
  }
  return map;
}

/**
 * @param {string} distDir
 * @returns {AssetMap}
 */
export function buildAssetMap(distDir) {
  const read = (/** @type {string} */ path) => {
    const full = resolve(distDir, path);
    if (!existsSync(full)) {
      throw new Error(`asset map: ${path} is referenced but not in dist/`);
    }
    return readFileSync(full, "utf8");
  };
  /** @type {Map<string, Set<string>>} */
  const importsCache = new Map();
  const chunkImports = (/** @type {string} */ file) => {
    let imports = importsCache.get(file);
    if (!imports) {
      imports = staticChunkImports(read(`chunks/${file}`));
      importsCache.set(file, imports);
    }
    return imports;
  };
  /** Every chunk `files` need, depth-first, each once, in load order. */
  const closure = (/** @type {Iterable<string>} */ files) => {
    /** @type {string[]} */
    const out = [];
    const visit = (/** @type {string} */ file) => {
      if (out.includes(`chunks/${file}`)) return;
      out.push(`chunks/${file}`);
      for (const dep of chunkImports(file)) visit(dep);
    };
    for (const file of files) visit(file);
    return out;
  };

  const entry = read(ENTRY);
  const byTag = entryChunksByTag(entry);
  if (byTag.size === 0) {
    throw new Error(`asset map: no component chunks found in ${ENTRY}`);
  }
  /** @type {Record<string, string[]>} */
  const tags = {};
  for (const [tag, file] of [...byTag].sort(([a], [b]) => a.localeCompare(b))) {
    tags[tag] = closure([file]);
  }
  return {
    versions: {
      [ENTRY]: contentVersion(entry),
      [STYLESHEET]: contentVersion(read(STYLESHEET)),
    },
    entryImports: closure(staticChunkImports(entry)),
    tags,
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const distDir = resolve(
    dirname(fileURLToPath(import.meta.url)),
    "../dokuwiki-plugin/metcomponents/dist",
  );
  const map = buildAssetMap(distDir);
  writeFileSync(
    resolve(distDir, "asset-map.json"),
    `${JSON.stringify(map, null, 1)}\n`,
  );
  console.log(
    `asset-map.json: ${Object.keys(map.tags).length} tags, ${map.entryImports.length} loader import(s)`,
  );
}
