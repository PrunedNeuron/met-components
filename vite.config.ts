import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// Vite 8 ships Rolldown as its bundler by default - no extra config needed,
// `vite build` is already the fast Rust-based build.
export default defineConfig({
  plugins: [react()],

  // Lightning CSS (Rust-based, same performance tier as the Rolldown
  // bundler above) replaces the default esbuild CSS transform: real
  // minification and automatic vendor-prefixing for whatever browsers you
  // target, entirely at build time. Zero runtime cost - unlike CSS-in-JS
  // libraries (Emotion, styled-components), nothing about this touches the
  // browser; it's purely a smaller, more compatible static output.
  css: {
    transformer: "lightningcss",
  },

  // React itself reads process.env.NODE_ENV internally. In a normal Vite
  // app build this gets replaced automatically; in library mode it does
  // NOT, because library mode assumes some other downstream bundler will
  // handle it. Nothing downstream ever runs here - this bundle ships
  // straight to the browser - so we do the replacement ourselves, or the
  // browser hits a literal `process is not defined` at runtime.
  define: {
    "process.env.NODE_ENV": JSON.stringify("production"),
  },

  // `vite` (dev server) serves index.html at the project root as the local
  // test harness - open http://localhost:5173 while developing.
  //
  // `vite build` ignores index.html entirely because build.lib is set below:
  // it only cares about src/register.ts, and produces the single file that
  // actually gets shipped to the DokuWiki server.
  build: {
    lib: {
      entry: "src/register.ts",
      name: "WikiComponents",
      formats: ["iife"],
      fileName: () => "wiki-components.js",
    },
    rollupOptions: {
      output: {
        // keep any extracted CSS predictably named
        assetFileNames: (asset) =>
          asset.name?.endsWith(".css")
            ? "wiki-components.css"
            : "[name][extname]",
      },
    },
    // React + ReactDOM are bundled IN (this file has to be self-contained -
    // the DokuWiki page has no module loader / import map of its own).
    //
    // Building STRAIGHT INTO the plugin folder (instead of a top-level
    // dist/ that then has to be copied somewhere) means the copy step
    // disappears entirely for local testing: Docker's bind mount (or a
    // real local site checkout) already points at this exact folder, so
    // `pnpm run build` alone is enough - nothing to cp/rsync until you're
    // deploying to the actual remote server.
    outDir: "dokuwiki-plugin/wikicomponents/dist",
    emptyOutDir: true,
    cssCodeSplit: false,
  },
});
