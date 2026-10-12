import { resolve } from "node:path";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

/**
 * Builds the React 19 harness page used by the browser tests that execute
 * generated React output against the real met-components bundle
 * (tests/browser/react-*.spec.ts). Output goes next to the other browser
 * fixtures (gitignored) so the fixture server serves it alongside
 * met-components.js - React here is the harness's own copy, exactly like
 * a consuming application's, never the bundle's internal one.
 */
export default defineConfig({
  root: import.meta.dirname,
  base: "./",
  plugins: [react()],
  build: {
    outDir: resolve(import.meta.dirname, "../fixtures/react-harness"),
    emptyOutDir: true,
  },
  logLevel: "warn",
});
