#!/usr/bin/env node
// Static file server for tests/browser/*.spec.ts (see playwright.config.ts's
// webServer). Serves three roots at once: this suite's own static HTML
// fixture pages (tests/browser/fixtures/) and the real built plugin
// bundle (dokuwiki-plugin/metcomponents/dist/, referenced by fixture pages
// as "./met-components.js" - the one filename vite.config.ts keeps fixed),
// plus the plugin's page-level progressive-enhancement stylesheet
// (dokuwiki-plugin/metcomponents/inc/fallback.css). This lets no-JS tests
// exercise the exact CSS DokuWiki injects rather than a copied fixture.
// Avoids either copying fixtures into dist/ (which
// `pnpm run build`'s emptyOutDir would wipe on the next rebuild) or
// pulling in a bundler/dev-server dependency for a handful of static
// pages - Node's own http module is enough.
import { readFileSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { extname, join } from "node:path";

import { gzipSync } from "node:zlib";

const DIST_DIR =
  process.env.BROWSER_TEST_DIST ?? "dokuwiki-plugin/metcomponents/dist";
const PLUGIN_INC_DIR = "dokuwiki-plugin/metcomponents/inc";
const FIXTURES_DIR = "tests/browser/fixtures";
// The docs' sample images (samples/*.svg), for pages that paste docs code.
const DOCS_PUBLIC_DIR = ".storybook/public";
// The plugin's real output per docs example (docs/expected/<release>.json),
// for fixtures/golden.html.
const SHARED_FIXTURES_DIR = "tests/fixtures";

// `--root <dir>` (repeatable) and `--port <n>` serve other static
// directories instead - the Storybook browser tests use it for the built
// `storybook-static/` (see playwright.config.ts).
const args = process.argv.slice(2);
const option = (/** @type {string} */ name) =>
  args.flatMap((a, i) => (a === name && args[i + 1] ? [args[i + 1]] : []));
const customRoots = option("--root");
const ROOTS = customRoots.length
  ? customRoots
  : [
      FIXTURES_DIR,
      DIST_DIR,
      PLUGIN_INC_DIR,
      DOCS_PUBLIC_DIR,
      SHARED_FIXTURES_DIR,
    ];
const PORT =
  Number(option("--port")[0]) || Number(process.env.BROWSER_TEST_PORT) || 4322;

/** @type {Record<string, string>} */
const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".woff2": "font/woff2",
  ".json": "application/json; charset=utf-8",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
};

/**
 * A build writes a content hash into these names (Vite's `[name]-[hash]`),
 * so a name always means the same bytes: the browser may keep them without
 * asking again, as the production server's long-lived caching allows.
 */
const HASHED =
  /(^|\/)(chunks|assets)\/[^/]+-[\w-]{8}\.(js|css|woff2?|svg|png)$/;

/**
 * Files read once and kept in memory, re-read when their mtime changes (a
 * local server outlives rebuilds: playwright.config.ts reuses it).
 * @type {Map<string, { mtimeMs: number, body: Buffer, etag: string, lastModified: string }>}
 */
const files = new Map();

/** @param {string} path */
function stat(path) {
  try {
    return statSync(path);
  } catch {
    return null;
  }
}

/** @param {string} safePath */
function lookup(safePath) {
  for (const root of ROOTS) {
    let filePath = join(root, safePath);
    let info = stat(filePath);
    if (info?.isDirectory()) {
      filePath = join(filePath, "index.html");
      info = stat(filePath);
    }
    if (!info?.isFile()) continue;
    let file = files.get(filePath);
    if (file?.mtimeMs !== info.mtimeMs) {
      file = {
        mtimeMs: info.mtimeMs,
        body: readFileSync(filePath),
        etag: `"${info.size.toString(36)}-${info.mtimeMs.toString(36)}"`,
        lastModified: info.mtime.toUTCString(),
      };
      files.set(filePath, file);
    }
    return { filePath, file };
  }
  return null;
}

const server = createServer((req, res) => {
  const urlPath = decodeURIComponent((req.url ?? "/").split("?")[0]);
  // Strips leading slashes and any ".." segment - this only ever needs to
  // serve files from the known roots above, not arbitrary filesystem paths
  // reachable via a crafted request.
  const safePath = urlPath.replace(/^\/+/, "").replace(/\.\./g, "");
  const found = lookup(safePath);
  if (!found) {
    res.statusCode = 404;
    res.end("not found");
    return;
  }
  const { filePath, file } = found;
  res.setHeader(
    "Content-Type",
    MIME[extname(filePath)] ?? "application/octet-stream",
  );
  // As a real web server sends for static files: validators, so a browser
  // context revalidates (and reuses its compiled scripts on a 304) instead
  // of downloading again; content-hashed files are kept outright. Each test
  // runs in a fresh browser context, so nothing is reused across tests.
  res.setHeader("ETag", file.etag);
  res.setHeader("Last-Modified", file.lastModified);
  res.setHeader(
    "Cache-Control",
    HASHED.test(safePath) ? "public, max-age=31536000, immutable" : "no-cache",
  );
  if (req.headers["if-none-match"] === file.etag) {
    res.statusCode = 304;
    res.end();
    return;
  }
  if (
    process.env.BROWSER_TEST_GZIP &&
    /\.(js|html|css|svg)$/.test(filePath) &&
    req.headers["accept-encoding"]?.includes("gzip")
  ) {
    res.setHeader("Content-Encoding", "gzip");
    res.end(req.method === "HEAD" ? undefined : gzipSync(file.body));
    return;
  }
  res.end(req.method === "HEAD" ? undefined : file.body);
});

server.listen(PORT, () => {
  console.log(`serve-browser-test-fixtures: http://localhost:${PORT}`);
});
