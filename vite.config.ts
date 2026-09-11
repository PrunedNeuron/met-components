import { createReadStream, existsSync, readFileSync, rmSync } from "node:fs";
import { cp as cpAsync } from "node:fs/promises";
import { dirname, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";

const __dirname = dirname(fileURLToPath(import.meta.url));
const DIST_DIR = "dokuwiki-plugin/metcomponents/dist";

/**
 * self-hosts the ONE MathJax font build.config.yaml's math.font selects
 * (src/shared/mathjax/fonts.ts) instead of MathJax's own jsdelivr CDN
 * default - same "unknown deploy base path, no external runtime
 * dependency" reasoning as this file's own assetsInlineLimit comment for
 * KaTeX's fonts, below. Font packages ship their woff2 glyph data as real
 * files (chtml/woff2/ + chtml/dynamic/, confirmed by inspecting the
 * installed @mathjax/*-font packages directly) rather than a CSS-embeddable
 * string, so unlike KaTeX's fonts this can't just be an `?inline` import -
 * it needs actual files at a real, fetchable URL, in both `vite build`
 * (closeBundle: copy them into dist/) and `vite dev` (configureServer: a
 * middleware serving the same files at the same relative-to-fonts.ts path,
 * so local iteration isn't a special case that only "works once deployed").
 * A no-op in either mode when math.font is null (KaTeX mode) - nothing to
 * copy or serve.
 */
function mathjaxFontAssets(): Plugin {
  function resolveSelectedFont(): { mathFont: string; pkgDir: string } | null {
    const configPath = resolve(__dirname, "src/shared/generated-config.json");
    if (!existsSync(configPath)) return null;
    const { mathFont } = JSON.parse(readFileSync(configPath, "utf8"));
    if (!mathFont) return null;
    const pkgJsonUrl = import.meta.resolve(
      `@mathjax/${mathFont}-font/package.json`,
    );
    return { mathFont, pkgDir: dirname(fileURLToPath(pkgJsonUrl)) };
  }

  // Resolved from the ACTUAL build config in configResolved below, rather
  // than trusted as the hardcoded DIST_DIR - this file's own vite config
  // is reused as-is by other tools that build to a different output
  // directory (Storybook's `build-storybook`, notably: it merges this
  // project's vite.config.ts for its own preview bundle, so its stories
  // get real MathJax font assets too, not just the app's own `pnpm build`).
  // A real bug this fixes: with the hardcoded path, Storybook's build
  // still ran this plugin (confirmed by its own console output) but wrote
  // the copied fonts into dokuwiki-plugin/metcomponents/dist/ regardless -
  // never where Storybook's own build actually serves static assets from -
  // so every Math story silently 404'd on its font files there.
  let outDir = resolve(__dirname, DIST_DIR);

  return {
    name: "met-components:mathjax-font-assets",
    configResolved(config) {
      outDir = config.build.outDir;
    },
    configureServer(server) {
      const font = resolveSelectedFont();
      if (!font) return;
      const chtmlDir = resolve(font.pkgDir, "chtml");
      const prefix = "/src/shared/mathjax-fonts/";
      server.middlewares.use((req, res, next) => {
        if (!req.url?.startsWith(prefix)) return next();
        // Strip the "<font-name>/" segment fonts.ts's own URL includes
        // (it names the font explicitly so switching fonts never serves
        // stale files from a previous selection) before joining onto
        // this ONE resolved font's own chtml/ directory.
        const afterPrefix = req.url.slice(prefix.length).split("?")[0];
        const rel = afterPrefix.slice(afterPrefix.indexOf("/") + 1);
        const filePath = resolve(chtmlDir, rel);
        if (!filePath.startsWith(chtmlDir) || !existsSync(filePath)) {
          return next();
        }
        res.setHeader("Content-Type", "font/woff2");
        createReadStream(filePath).pipe(res);
      });
    },
    async closeBundle() {
      const font = resolveSelectedFont();
      if (!font) return;
      const destBase = resolve(outDir, "mathjax-fonts", font.mathFont);
      rmSync(destBase, { recursive: true, force: true });
      for (const sub of ["woff2", "dynamic"]) {
        await cpAsync(
          resolve(font.pkgDir, "chtml", sub),
          resolve(destBase, sub),
          {
            recursive: true,
          },
        );
      }
      console.log(
        `met-components:mathjax-font-assets copied ${font.mathFont}'s chtml/{woff2,dynamic} -> ${relative(process.cwd(), destBase)}/`,
      );
    },
  };
}

// Vite 8 ships Rolldown as its bundler by default - no extra config needed,
// `vite build` is already the fast Rust-based build.
export default defineConfig({
  plugins: [react(), mathjaxFontAssets()],

  // Lightning CSS (Rust-based, same performance tier as the Rolldown
  // bundler above) replaces the default esbuild CSS transform: real
  // minification and automatic vendor-prefixing for whatever browsers you
  // target, entirely at build time. Zero runtime cost - unlike CSS-in-JS
  // libraries (Emotion, styled-components), nothing about this touches the
  // browser; it's purely a smaller, more compatible static output.
  css: {
    transformer: "lightningcss",
  },

  // React itself reads process.env.NODE_ENV internally. Vite's normal app
  // build replaces this automatically; it's set explicitly here because
  // this build has no separate downstream bundler consuming its output -
  // this ships straight to the browser, so the replacement has to happen
  // here or the browser hits a literal `process is not defined` at runtime.
  define: {
    "process.env.NODE_ENV": JSON.stringify("production"),
  },

  // `vite` (dev server) serves index.html at the project root as the local
  // test harness (which loads src/register.ts directly, eagerly - see that
  // file's own comment for why the dev-only path stays eager) - open
  // http://localhost:5173 while developing.
  //
  // `vite build` ignores index.html/register.ts entirely: the single real
  // entry point is src/bootstrap.ts, which is deliberately NOT an eager,
  // "bundle everything into one file" build (register.ts's job) but a
  // page-aware loader that dynamically imports only whichever components
  // are actually present on a given page - see bootstrap.ts's own comment
  // for the full mechanism. That means real multi-chunk output, which is
  // why the previous `build.lib` (single-entry, forced-IIFE) config is
  // gone - lib mode's IIFE output can't do real code-splitting at all
  // (a self-contained IIFE has no module loader to fetch a SEPARATE file
  // from at runtime - confirmed empirically: dynamic import() calls
  // inside a previous IIFE-mode build were silently inlined right back
  // into the same single file, defeating the entire point).
  build: {
    // Matches tsconfig.json's own `target: "ES2022"` - without this,
    // Vite/Rolldown's own build target defaults to a more conservative
    // "widely-available baseline" and would down-level ES2022 syntax
    // (e.g. class static blocks, Array.prototype.at) to older
    // equivalents unnecessarily. That conservatism buys nothing here:
    // every browser old enough to lack ES2022 support ALSO lacks Shadow
    // DOM's adoptedStyleSheets and Container Queries, both of which this
    // project already depends on outright (no polyfill, no fallback) -
    // so aligning the syntax target with the APIs already assumed avoids
    // pointless transpilation overhead for a browser floor that was
    // already unreachable regardless.
    target: "es2022",
    // Vite's generic "chunk over 500kB" warning is a reasonable default
    // for most projects, but fires on KaTeX's own minified library file
    // (~1.46 MB) every single build - a chunk that's LARGE ON PURPOSE:
    // it's lazily loaded only when a page actually uses math (see
    // Math.element.ts/katexStyles.ts), never downloaded by pages that
    // don't. The real, meaningful check for this is
    // scripts/check-bundle-size.mjs (run via `pnpm run check:bundle-size`,
    // and in CI - see .github/workflows/ci.yml), which explicitly
    // asserts KaTeX stays isolated to its own chunk(s) and that every
    // OTHER chunk stays within its own specific budget - a far more
    // precise check than "any single chunk over a flat 500kB", and
    // unaffected by this setting. This just raises Vite's own generic
    // warning threshold enough to stop repeating something already-known
    // and already-verified on every build, while still comfortably
    // catching a genuinely new, unexpected bloat in any non-KaTeX chunk
    // (anything else approaching 1.5 MB would be a real red flag).
    chunkSizeWarningLimit: 1600,
    rollupOptions: {
      input: {
        // "bootstrap" is the ONLY entry action.php ever references
        // directly (by its fixed, un-hashed filename - see output.
        // entryFileNames below). Every other chunk this build produces
        // (each component, plus whatever they share, like React) is
        // reached exclusively through bootstrap's own dynamic import()
        // calls, whose correct (content-hashed) URLs Vite bakes directly
        // into bootstrap's own compiled code at build time - PHP never
        // needs to know those names, or that they exist at all.
        bootstrap: "src/bootstrap.ts",
      },
      output: {
        // The loader keeps ONE fixed, predictable filename across builds
        // (action.php's own cache-busting - a `?v=<file mtime>` query
        // param - depends on referencing a name that doesn't change).
        // Every other chunk gets a content hash instead: since a changed
        // file gets a brand new URL automatically, THAT'S what makes
        // long-term caching safe for chunks nobody server-side ever
        // references by name - no manual cache-busting needed for them
        // at all.
        entryFileNames: (chunk) =>
          chunk.name === "bootstrap"
            ? "met-components.js"
            : "chunks/[name]-[hash].js",
        chunkFileNames: "chunks/[name]-[hash].js",
      },
    },
    // React + ReactDOM are bundled IN (this build has to be fully
    // self-contained - the DokuWiki page has no import map of its own for
    // bare specifiers like "react" to resolve against). Vite/Rollup's
    // normal multi-entry chunking automatically extracts shared
    // dependencies like this into their OWN chunk once there's more than
    // one real entry point pulling them in - so React is fetched once and
    // shared across whichever components a given page actually uses,
    // never duplicated per component.
    //
    // Building STRAIGHT INTO the plugin folder (instead of a top-level
    // dist/ that then has to be copied somewhere) means the copy step
    // disappears entirely for local testing: Docker's bind mount (or a
    // real local site checkout) already points at this exact folder, so
    // `pnpm run build` alone is enough - nothing to cp/rsync until you're
    // deploying to the actual remote server.
    outDir: "dokuwiki-plugin/metcomponents/dist",
    emptyOutDir: true,
    // KaTeX's CSS references its own font files via url(...) - previously
    // a non-issue since the single-bundle build happened to base64-embed
    // everything the ?inline CSS import touched. The new multi-chunk
    // build instead emitted them as real, separate asset files referenced
    // by a root-relative /assets/... path - confirmed by inspecting the
    // actual built output, and confirmed broken: this bundle gets
    // deployed under /lib/plugins/metcomponents/dist/, not the domain
    // root, and the wiki page embedding it can be at any path at all, so
    // a root-relative reference resolves to the wrong place regardless.
    // More fundamentally, this CSS is never loaded as a real external
    // stylesheet with a browser-tracked base URL to resolve relative
    // paths against in the first place - it's parsed from a plain string
    // via CSSStyleSheet.replaceSync() (see shared/stylesheets.ts) and
    // adopted onto shadow roots, a context with no "base URL" concept at
    // all. Raising the inline threshold well above the largest KaTeX font
    // file's size (confirmed ~64KB) restores true self-containment - the
    // fonts become base64 data URLs baked directly into the CSS string,
    // which works correctly regardless of where that string is parsed or
    // adopted.
    assetsInlineLimit: 100_000,
  },
});
