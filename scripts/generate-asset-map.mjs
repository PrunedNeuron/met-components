#!/usr/bin/env node
/**
 * Writes dist/asset-map.json, which action.php reads to serve the bundle
 * efficiently - run after every other post-build step (it describes the
 * final files, after scripts/prune-unused-math-fonts.mjs):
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
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { assertMathIsolation, staticChunkImports } from "./math-chunks.mjs";

/**
 * @typedef {{
 *   versions: Record<string, string>,
 *   mathAssets?: string[],
 *   entryImports: string[],
 *   tags: Record<string, string[]>,
 *   deferredTags?: Record<string, string[]>,
 *   entryDeferred?: string[],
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
  const manifestPath = resolve(distDir, ".vite/manifest.json");
  /** @typedef {{file:string, src?:string, imports?:string[], dynamicImports?:string[], css?:string[], isEntry?:boolean}} ManifestEntry */
  /** @type {Record<string, ManifestEntry> | null} */
  const manifest = existsSync(manifestPath)
    ? JSON.parse(readFileSync(manifestPath, "utf8"))
    : null;
  /** @type {Map<string, Set<string>>} */
  const importsCache = new Map();
  const manifestKeyByFile = manifest
    ? new Map(Object.entries(manifest).map(([key, value]) => [value.file, key]))
    : null;
  const chunkImports = (/** @type {string} */ file) => {
    const cached = importsCache.get(file);
    if (cached) return cached;
    const key = manifestKeyByFile?.get(`chunks/${file}`);
    const refs = key && manifest ? manifest[key]?.imports : null;
    const imports = refs
      ? new Set(
          refs
            .map((ref) => manifest?.[ref]?.file?.replace(/^chunks\//, "") ?? "")
            .filter(Boolean),
        )
      : staticChunkImports(read(`chunks/${file}`));
    importsCache.set(file, imports);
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

  const graphPath = resolve(distDir, ".vite/math.json");
  const mathAssets = [];
  if (existsSync(graphPath)) {
    const { graph, preloads } = JSON.parse(readFileSync(graphPath, "utf8"));
    assertMathIsolation(graph, preloads);
    for (const file of Object.keys(graph)) {
      if (graph[file].math && existsSync(resolve(distDir, file)))
        mathAssets.push(file);
    }
  }
  const entry = read(ENTRY);
  const bootstrap = manifest?.["src/bootstrap.ts"];
  const byTag =
    manifest && bootstrap
      ? new Map(
          (bootstrap.dynamicImports ?? [])
            .filter((key) => key.startsWith("src/entries/"))
            .map((key) => [
              key.slice("src/entries/".length, -3),
              manifest[key]?.file?.replace(/^chunks\//, "") ?? "",
            ]),
        )
      : entryChunksByTag(entry);
  if (byTag.size === 0) {
    throw new Error(`asset map: no component chunks found in ${ENTRY}`);
  }
  /** @type {Record<string, string[]>} */
  const tags = {};
  for (const [tag, file] of [...byTag].sort(([a], [b]) => a.localeCompare(b))) {
    tags[tag] = closure([file]);
  }
  /** Static manifest closure for a source key, separate from dynamic edges. */
  const staticManifestKeys = (/** @type {Iterable<string>} */ starts) => {
    const graph = manifest;
    /** @type {Set<string>} */
    const keys = new Set();
    if (!graph) return keys;
    const visit = (/** @type {string} */ key) => {
      if (keys.has(key) || !graph[key]) return;
      keys.add(key);
      for (const dep of graph[key].imports ?? []) visit(dep);
    };
    for (const key of starts) visit(key);
    return keys;
  };
  /** @param {string} source */
  const staticPayloadForSource = (source) => {
    const graph = manifest;
    /** @type {Set<string>} */
    const files = new Set();
    if (!graph) return [];
    for (const key of staticManifestKeys([source])) {
      const item = graph[key];
      if (item.file?.startsWith("chunks/")) files.add(item.file);
      for (const css of item.css ?? []) files.add(css);
    }
    return [...files];
  };
  /** Deferred imports are discovered at every level of each static subgraph. */
  /** @param {string} source */
  const deferredForSource = (source) => {
    const graph = manifest;
    if (!graph) return [];
    const initialKeys = staticManifestKeys([source]);
    const initialFiles = new Set();
    const deferredFiles = new Set();
    const pending = [];
    const seenDynamic = new Set();
    for (const key of initialKeys) {
      const item = graph[key];
      if (item.file?.startsWith("chunks/")) initialFiles.add(item.file);
      for (const css of item.css ?? []) initialFiles.add(css);
      pending.push(...(item.dynamicImports ?? []));
    }
    while (pending.length) {
      const key = pending.pop();
      if (!key || seenDynamic.has(key) || !graph[key]) continue;
      seenDynamic.add(key);
      const nested = staticManifestKeys([key]);
      for (const nestedKey of nested) {
        /** @type {ManifestEntry} */
        const item = graph[nestedKey];
        if (item.file?.startsWith("chunks/") && !initialFiles.has(item.file))
          deferredFiles.add(item.file);
        for (const css of item.css ?? [])
          if (!initialFiles.has(css)) deferredFiles.add(css);
        pending.push(...(item.dynamicImports ?? []));
      }
    }
    return [...deferredFiles].sort();
  };
  const deferredTags = manifest
    ? Object.fromEntries(
        [...byTag.keys()]
          .sort()
          .map((tag) => [tag, deferredForSource(`src/entries/${tag}.ts`)])
          .filter(([, files]) => files.length),
      )
    : undefined;
  const entryDeferred =
    manifest && bootstrap
      ? [
          ...new Set(
            (bootstrap.dynamicImports ?? [])
              .filter((key) => !key.startsWith("src/entries/"))
              .flatMap((key) => [
                ...staticPayloadForSource(key),
                ...deferredForSource(key),
              ]),
          ),
        ].sort()
      : undefined;
  return {
    ...(mathAssets.length ? { mathAssets: mathAssets.sort() } : {}),
    versions: {
      [ENTRY]: contentVersion(entry),
      [STYLESHEET]: contentVersion(read(STYLESHEET)),
    },
    entryImports:
      manifest && bootstrap
        ? closure(
            (bootstrap.imports ?? [])
              .map((key) => manifest[key]?.file?.replace(/^chunks\//, "") ?? "")
              .filter(Boolean),
          )
        : closure(staticChunkImports(entry)),
    tags,
    ...(deferredTags && Object.keys(deferredTags).length
      ? { deferredTags }
      : {}),
    ...(entryDeferred?.length ? { entryDeferred } : {}),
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
  // Vite's manifest is a build intermediate; the public asset map retains
  // the graph data needed by deployment and validation without shipping it.
  rmSync(resolve(distDir, ".vite/manifest.json"), { force: true });
  rmSync(resolve(distDir, ".vite"), { recursive: true, force: true });
  console.log(
    `asset-map.json: ${Object.keys(map.tags).length} tags, ${map.entryImports.length} loader import(s)`,
  );
}
