#!/usr/bin/env node
// @ts-nocheck - dev-only measurement tool: untyped JSON/CDP records.
// Per-file raw/gzip/brotli sizes of the built plugin dist, written as JSON.
// Usage: node scripts/measure/bundle-size.mjs <out.json>
import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import { brotliCompressSync, gzipSync } from "node:zlib";

const root = new URL(
  "../../dokuwiki-plugin/metcomponents/dist/",
  import.meta.url,
).pathname;
const out = process.argv[2];

const walk = (dir) =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? walk(path) : [path];
  });

const files = {};
for (const path of walk(root)) {
  if (!/\.(js|css)$/.test(path)) continue;
  const buf = readFileSync(path);
  // Strip content hashes so before/after runs line up by logical name.
  const name = relative(root, path).replace(
    /-[A-Za-z0-9_-]{8}(?=\.(js|css)$)/,
    "",
  );
  const entry = {
    raw: buf.length,
    gzip: gzipSync(buf).length,
    brotli: brotliCompressSync(buf).length,
  };
  // Distinct chunks can share a hash-stripped name (e.g. several chtml-*.js):
  // accumulate rather than overwrite, and count them.
  const prev = files[name];
  files[name] = prev
    ? {
        raw: prev.raw + entry.raw,
        gzip: prev.gzip + entry.gzip,
        brotli: prev.brotli + entry.brotli,
        count: prev.count + 1,
      }
    : { ...entry, count: 1 };
}
const fonts = walk(root).filter((p) => p.includes("mathjax-fonts"));
const sum = (list, key) => list.reduce((n, f) => n + f[key], 0);
const all = Object.values(files);
const result = {
  totals: {
    raw: sum(all, "raw"),
    gzip: sum(all, "gzip"),
    brotli: sum(all, "brotli"),
  },
  mathFontAssetBytes: fonts.reduce((n, p) => n + statSync(p).size, 0),
  files,
};
if (out) writeFileSync(out, `${JSON.stringify(result, null, 2)}\n`);
else console.log(JSON.stringify(result.totals));
