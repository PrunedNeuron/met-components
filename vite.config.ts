import { spawnSync } from "node:child_process";
import {
  createReadStream,
  existsSync,
  readFileSync,
  rmSync,
  statSync,
} from "node:fs";
import { cp as cpAsync } from "node:fs/promises";
import {
  dirname,
  extname,
  isAbsolute,
  relative,
  resolve,
  sep,
} from "node:path";
import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";

const __dirname = dirname(fileURLToPath(import.meta.url));
const DIST_DIR = "dokuwiki-plugin/metcomponents/dist";

/**
 * Self-hosts the MathJax font build.config.yaml's math.font selects
 * (shared/mathjax/fonts.ts), instead of MathJax's own jsdelivr CDN
 * default - same reasoning as this file's assetsInlineLimit comment for
 * KaTeX's fonts. Font packages ship woff2 glyph data as real files
 * (chtml/woff2/, chtml/dynamic/), so unlike KaTeX's CSS this needs actual
 * files at a fetchable URL in both `vite build` (closeBundle: copy into
 * dist/) and `vite dev` (configureServer: serve the same files at the
 * same relative path). A no-op when math.font is null (KaTeX mode).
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

  // Resolved from the actual build config in configResolved below, not
  // trusted as the hardcoded DIST_DIR - this vite config is reused as-is
  // by other tools with a different output directory (Storybook's
  // storybook:build merges it for its own preview bundle). Fixes a real
  // bug: with a hardcoded path, Storybook's build ran this plugin but
  // wrote fonts to dokuwiki-plugin/metcomponents/dist/ regardless, never
  // where Storybook serves static assets from - every Math story 404'd.
  let outDir = resolve(__dirname, DIST_DIR);
  let isBuild = false;

  return {
    name: "met-components:mathjax-font-assets",
    configResolved(config) {
      outDir = config.build.outDir;
      isBuild = config.command === "build";
    },
    configureServer(server) {
      const font = resolveSelectedFont();
      if (!font) return;
      const chtmlDir = resolve(font.pkgDir, "chtml");
      const mhchemDir = resolve(mhchemFontDir(), "chtml");
      server.middlewares.use((req, res, next) => {
        const asset = req.url
          ? resolveFontAsset(
              req.url.startsWith(`${FONT_ASSET_PREFIX}${MHCHEM_FONT}/`)
                ? mhchemDir
                : chtmlDir,
              req.url,
            )
          : null;
        if (!asset) return next();
        res.setHeader("Content-Type", asset.contentType);
        createReadStream(asset.filePath)
          .on("error", (err) => next(err))
          .pipe(res);
      });
    },
    async closeBundle() {
      // A dev server (vite dev, or a script's SSR loader) also runs
      // closeBundle when it closes - copying 2.4 MB of fonts into dist/
      // there is pointless and races anything serving dist/.
      if (!isBuild) return;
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
      // mhchem's arrow glyphs: fetched only by a page whose math uses
      // \ce/\pu (see engine.ts ensureMhchemFont).
      const mhchemDest = resolve(outDir, "mathjax-fonts", MHCHEM_FONT);
      rmSync(mhchemDest, { recursive: true, force: true });
      await cpAsync(
        resolve(mhchemFontDir(), "chtml", "woff2"),
        resolve(mhchemDest, "woff2"),
        { recursive: true },
      );
      console.log(
        `met-components:mathjax-font-assets copied ${font.mathFont}'s chtml/{woff2,dynamic} and the mhchem extension -> ${relative(process.cwd(), destBase)}/`,
      );
    },
  };
}

const FONT_ASSET_PREFIX = "/src/shared/mathjax-fonts/";
const MHCHEM_FONT = "mathjax-mhchem";

function mhchemFontDir(): string {
  return dirname(
    fileURLToPath(
      import.meta.resolve(
        "@mathjax/mathjax-mhchem-font-extension/package.json",
      ),
    ),
  );
}
const FONT_ASSET_TYPES: Record<string, string> = {
  ".woff2": "font/woff2",
  // chtml/dynamic/*.js - glyph data MathJax imports on demand.
  ".js": "text/javascript",
};

/**
 * Maps a dev-server request for a self-hosted MathJax font asset
 * (`/src/shared/mathjax-fonts/<font>/<woff2|dynamic>/<file>`, see
 * shared/mathjax/fonts.ts) to a file inside the selected font's `chtml/`
 * directory, or null when it is not one. Containment is checked on the
 * resolved path relative to that directory (a bare prefix check also
 * admitted siblings such as `chtml.js`), only regular files of a known
 * type are served, and each type gets its real MIME type (dynamic glyph
 * modules were sent as `font/woff2`, which browsers refuse to execute).
 */
export function resolveFontAsset(
  chtmlDir: string,
  url: string,
): { filePath: string; contentType: string } | null {
  if (!url.startsWith(FONT_ASSET_PREFIX)) return null;
  let path: string;
  try {
    path = decodeURIComponent(
      url.slice(FONT_ASSET_PREFIX.length).split(/[?#]/)[0] ?? "",
    );
  } catch {
    return null;
  }
  // Drops the "<font-name>/" segment fonts.ts's URL includes.
  const slash = path.indexOf("/");
  if (slash === -1 || path.includes("\0")) return null;
  const filePath = resolve(chtmlDir, path.slice(slash + 1));
  const inside = relative(chtmlDir, filePath);
  if (
    inside === "" ||
    inside.startsWith(`..${sep}`) ||
    inside === ".." ||
    isAbsolute(inside)
  ) {
    return null;
  }
  const contentType = FONT_ASSET_TYPES[extname(filePath)];
  if (!contentType) return null;
  try {
    if (!statSync(filePath).isFile()) return null;
  } catch {
    return null;
  }
  return { filePath, contentType };
}

/**
 * `pnpm run build:bundle` chains these after `vite build`; `vite build --watch`
 * (`pnpm run build:watch`) has no such chain, and its first build empties
 * dist/ - deleting the component manifest the PHP plugin reads and the
 * editor metadata - so they are regenerated after every watch rebuild.
 * Keep in step with package.json's "build:bundle" script.
 */
const POST_BUILD_SCRIPTS = [
  "scripts/generate-component-manifest.mjs",
  "scripts/generate-editor-metadata.mjs",
  "scripts/prune-unused-math-engine.mjs",
  "scripts/build-plugin-css.mjs",
  "scripts/generate-asset-map.mjs",
];

function watchModeArtifacts(): Plugin {
  return {
    name: "met-components:watch-artifacts",
    apply: "build",
    closeBundle() {
      if (!this.meta.watchMode) return;
      for (const script of POST_BUILD_SCRIPTS) {
        const { status } = spawnSync(process.execPath, [script], {
          cwd: __dirname,
          stdio: "inherit",
        });
        if (status !== 0) {
          this.warn(`${script} failed - generated artifacts may be stale.`);
          return;
        }
      }
    },
  };
}

// Vite 8 ships Rolldown as its bundler by default - no extra config needed,
// `vite build` is already the fast Rust-based build.
export default defineConfig(({ mode }) => ({
  plugins: [react(), mathjaxFontAssets(), watchModeArtifacts()],

  // The bundle deploys under <wiki>/lib/plugins/metcomponents/dist/, not
  // the domain root. With the default base ("/"), Vite's preload helper
  // builds every `<link rel="modulepreload">` URL as "/chunks/...", which
  // 404s on a real wiki (DokuWiki then answers with an HTML page, so the
  // browser logs a blocked "text/html" module for each one). A relative
  // base resolves those URLs against the importing module instead - the
  // same way the dynamic import()s themselves already resolve.
  base: "./",

  // Lightning CSS replaces the default esbuild CSS transform: real
  // minification and vendor-prefixing at build time, zero runtime cost.
  css: {
    transformer: "lightningcss",
  },

  // React reads process.env.NODE_ENV internally. Set explicitly since
  // this build ships straight to the browser with no downstream bundler
  // to do the usual replacement, or the browser hits `process is not
  // defined` at runtime. Follows Vite's mode: `vite build` is production;
  // the dev server (and `--mode development`) keeps React's development
  // build, with its warnings.
  define: {
    "process.env.NODE_ENV": JSON.stringify(
      mode === "production" ? "production" : "development",
    ),
  },

  // `vite` (dev server) serves index.html at the project root as a local
  // test harness, loading src/register.ts eagerly - open
  // http://localhost:5173 while developing.
  //
  // `vite build` ignores index.html/register.ts: the real entry point is
  // src/bootstrap.ts, a page-aware loader that dynamically imports only
  // the components actually present on a given page (see bootstrap.ts).
  // That needs real multi-chunk output, which a single-entry IIFE
  // (`build.lib`) can't do - a self-contained IIFE has no module loader
  // to fetch a separate file from at runtime.
  build: {
    // Matches tsconfig.json's target - every browser old enough to lack
    // ES2022 also lacks Shadow DOM's adoptedStyleSheets and Container
    // Queries, both already assumed outright (no polyfill), so a more
    // conservative build target would only add pointless transpilation.
    target: "es2022",
    // Vite's generic "chunk over 500kB" warning fires on KaTeX's own
    // minified file (~1.46MB) every build - large on purpose, since it's
    // lazily loaded only when a page uses math. The real check is
    // scripts/check-bundle-size.mjs (run in CI), which asserts KaTeX
    // stays isolated and every other chunk stays within its own budget -
    // this just raises the generic warning threshold to stop repeating
    // something already verified.
    chunkSizeWarningLimit: 1600,
    rolldownOptions: {
      input: {
        // The only entry action.php references directly, by its fixed
        // filename (see entryFileNames below). Every other chunk is
        // reached exclusively through bootstrap's own dynamic import()
        // calls, whose content-hashed URLs Vite bakes into its compiled
        // code - PHP never needs to know those names exist.
        bootstrap: "src/bootstrap.ts",
      },
      output: {
        // bootstrap keeps one fixed filename across builds (action.php's
        // cache-busting depends on a name that doesn't change). Every
        // other chunk gets a content hash instead, so a changed file
        // gets a new URL automatically - safe long-term caching with no
        // manual cache-busting.
        entryFileNames: (chunk) =>
          chunk.name === "bootstrap"
            ? "met-components.js"
            : "chunks/[name]-[hash].js",
        // Optional TeX packages (optionalPackages.mjs) load on demand
        // from MathJax modules named "<Package>Configuration"; renamed
        // "engine-<package>" so the math-chunk classifier
        // (scripts/math-chunks.mjs) and readers both see them as part of
        // the MathJax engine.
        // Shared MathJax internals the bundler splits out between the
        // engine and those package chunks (TeX Configuration, NodeFactory)
        // get the same prefix.
        // MathJax's shared core (TeX parser, MathML tree, CHTML output)
        // stays together in the engine chunk instead of being split into
        // a dozen tiny shared chunks between it and the optional package
        // chunks - fewer requests on every math page. The optional TeX
        // packages and mhchem's parser stay separate, loaded on demand.
        codeSplitting: {
          groups: [
            {
              name: "engine",
              test: (id: string) =>
                id.includes("/@mathjax/src/mjs/") &&
                !/\/input\/tex\/(mhchem|physics|cancel|color|gensymb|boldsymbol)\//.test(
                  id,
                ),
            },
          ],
        },
        chunkFileNames: (chunk) => {
          if (chunk.facadeModuleId?.includes("mhchem-font-extension")) {
            return "chunks/engine-mhchem-font-[hash].js";
          }
          const pkg = /^(\w+)Configuration$/.exec(chunk.name)?.[1];
          if (pkg && chunk.facadeModuleId?.includes("@mathjax")) {
            return `chunks/engine-${pkg.toLowerCase()}-[hash].js`;
          }
          const allMathJax =
            chunk.moduleIds.length > 0 &&
            chunk.moduleIds.every((id) => id.includes("/@mathjax/src/"));
          if (allMathJax && !/^(engine|chtml|FontData)/.test(chunk.name)) {
            return `chunks/engine-${chunk.name.toLowerCase()}-[hash].js`;
          }
          return "chunks/[name]-[hash].js";
        },
      },
    },
    // React + ReactDOM are bundled in - the DokuWiki page has no import
    // map for bare specifiers like "react" to resolve against. Vite's
    // multi-entry chunking extracts them into their own shared chunk
    // once more than one entry point pulls them in.
    //
    // Builds straight into the plugin folder rather than a top-level
    // dist/ - Docker's bind mount (or a real site checkout) already
    // points here, so `pnpm run build` alone is enough for local testing.
    outDir: "dokuwiki-plugin/metcomponents/dist",
    emptyOutDir: true,
    // KaTeX's CSS references its own fonts via url(...). The multi-chunk
    // build emits those as separate assets at a root-relative path,
    // which is wrong here: this bundle deploys under
    // /lib/plugins/metcomponents/dist/, not the domain root, and this
    // CSS is parsed from a plain string via CSSStyleSheet.replaceSync()
    // and adopted onto shadow roots - a context with no base URL to
    // resolve a relative path against at all. Raising the inline
    // threshold above the largest KaTeX font file (~64KB) bakes them as
    // base64 data URLs into the CSS string instead, which works
    // regardless of where that string is parsed or adopted.
    assetsInlineLimit: 100_000,
  },
}));
