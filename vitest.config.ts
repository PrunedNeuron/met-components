import react from "@vitejs/plugin-react";
import { configDefaults, defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [react()],
  test: {
    environment: "jsdom",
    pool: "vmThreads",
    globals: true,
    setupFiles: ["./src/test-setup.ts"],
    // tests/browser/*.spec.ts and tests/storybook/*.spec.ts are @playwright/test files (see
    // playwright.config.ts, run via `pnpm run test:browser`), not
    // Vitest's - Vitest's own default include glob (**/*.{test,spec}.*)
    // would otherwise also try to import and run them, which fails
    // immediately (Playwright's `test()` isn't valid outside its own
    // runner). Extends (not replaces) Vitest's own sensible default
    // exclude list - specifying `exclude` at all overrides that default
    // entirely unless it's spread back in explicitly.
    exclude: [
      ...configDefaults.exclude,
      "tests/browser/**",
      "tests/storybook/**",
    ],
    coverage: {
      provider: "v8",
      reporter: ["text", "html", "lcov"],
      exclude: [
        ...(configDefaults.coverage.exclude ?? []),
        "tests/browser/**",
        "tests/storybook/**",
        "**/*.stories.{ts,tsx}",
        "**/*.mdx",
        "src/test-setup.ts",
        "src/shared/generated-config.json",
        "src/shared/generated-tokens.css",
        ".storybook/**",
        "scripts/**",
      ],
    },
  },
});
