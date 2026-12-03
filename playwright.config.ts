import { defineConfig, devices } from "@playwright/test";

const PORT = 4322;
const STORYBOOK_PORT = 4323;

/**
 * Real-browser tests exercise the production plugin bundle and the built
 * Storybook. Both fixture servers are needed: Storybook tests also load
 * plain plugin fixtures for parity checks.
 *
 * Locally, builds run by default. CI downloads all generated artifacts
 * from its same-commit build job and explicitly skips both build stages.
 */
export default defineConfig({
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: "retain-on-failure",
    // Only override Playwright's matching browser for local development.
    launchOptions: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE
      ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE }
      : {},
  },
  webServer: [
    {
      url: `http://localhost:${PORT}/met-components.js`,
      // Do not skip locally unless the output reflects the current source.
      command: `${process.env.BROWSER_TEST_SKIP_BUILD ? "" : "pnpm run build:bundle && "}${process.env.BROWSER_TEST_SKIP_HARNESS_BUILD ? "" : "pnpm run docs:snippets && pnpm run build:react-harness && "}node scripts/serve-browser-test-fixtures.mjs`,
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
    },
    {
      url: `http://localhost:${STORYBOOK_PORT}/index.json`,
      command: `${process.env.STORYBOOK_STATIC_PREBUILT || process.env.BROWSER_TEST_SKIP_BUILD ? "" : "pnpm run storybook:build && "}node scripts/serve-browser-test-fixtures.mjs --root storybook-static --port ${STORYBOOK_PORT}`,
      reuseExistingServer: !process.env.CI,
      timeout: 600_000,
    },
  ],
  projects: [
    {
      name: "chromium",
      testDir: "./tests/browser",
      use: { ...devices["Desktop Chrome"] },
    },
    {
      name: "storybook",
      testDir: "./tests/storybook",
      use: {
        ...devices["Desktop Chrome"],
        baseURL: `http://localhost:${STORYBOOK_PORT}`,
        permissions: ["clipboard-read", "clipboard-write"],
      },
    },
  ],
});
