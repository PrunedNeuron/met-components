#!/usr/bin/env node
// Static file server for tests/browser/*.spec.ts (see playwright.config.ts's
// webServer). Serves three roots at once: this suite's own static HTML
// fixture pages (tests/browser/fixtures/) and the real built plugin
// bundle (dokuwiki-plugin/metcomponents/dist/, referenced by fixture pages
// as "./met-components.js" - the one filename vite.config.ts keeps fixed),
// plus the plugin's page-level progressive-enhancement stylesheet
// (dokuwiki-plugin/metcomponents/inc/fallback.css). This lets no-JS tests
// exercise the exact CSS DokuWiki injects rather than a copied fixture.
// across builds). Avoids either copying fixtures into dist/ (which
// `pnpm run build`'s emptyOutDir would wipe on the next rebuild) or
// pulling in a bundler/dev-server dependency for a handful of static
// pages - Node's own http module is enough.
import { createReadStream, existsSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { extname, join } from "node:path";

const DIST_DIR = "dokuwiki-plugin/metcomponents/dist";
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

const server = createServer((req, res) => {
  const urlPath = decodeURIComponent((req.url ?? "/").split("?")[0]);
  // Strips leading slashes and any ".." segment - this only ever needs to
  // serve files from the two known roots below, not arbitrary filesystem
  // paths reachable via a crafted request.
  const safePath = urlPath.replace(/^\/+/, "").replace(/\.\./g, "");

  for (const root of ROOTS) {
    let filePath = join(root, safePath);
    if (existsSync(filePath) && statSync(filePath).isDirectory()) {
      filePath = join(filePath, "index.html");
    }
    if (existsSync(filePath) && statSync(filePath).isFile()) {
      res.setHeader(
        "Content-Type",
        MIME[extname(filePath)] ?? "application/octet-stream",
      );
      // As a real web server (Apache, nginx) sends for static files: with a
      // validator, the browser may reuse a response within the page, e.g. a
      // component's <img> picking up the plugin's server-rendered fallback
      // image instead of requesting it again. Each test runs in a fresh
      // browser context, so nothing is reused across tests.
      res.setHeader("Last-Modified", statSync(filePath).mtime.toUTCString());
      createReadStream(filePath).pipe(res);
      return;
    }
  }
  res.statusCode = 404;
  res.end("not found");
});

server.listen(PORT, () => {
  console.log(`serve-browser-test-fixtures: http://localhost:${PORT}`);
});
