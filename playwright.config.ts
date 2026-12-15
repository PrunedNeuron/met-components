import { defineConfig, devices } from "@playwright/test";

const PORT = 4322;
const STORYBOOK_PORT = 4323;

/**
 * Real-browser tests exercise the production plugin bundle and the built
 * Storybook. Both fixture servers are needed: Storybook tests also load
 * plain plugin fixtures for parity checks.
 *
 * Locally, builds run by default. CI builds them in the job's own step
 * first and skips both build stages here.
 */
export default defineConfig({
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  // Playwright's default (half the CPUs) is one worker on a 2-vCPU runner,
  // but most of a test's time is spent waiting on the page (renders,
  // settling, timers), so more workers than CPUs finish sooner.
  workers: process.env.CI ? 3 : undefined,
  // A broken bundle fails every test, each after its full timeout: stop
  // early rather than spend the job's minutes confirming it.
  maxFailures: process.env.CI ? 10 : 0,
  // CI keeps a blob report (uploaded only on failure; turn it into the
  // HTML report with `playwright merge-reports`).
  reporter: process.env.CI ? [["github"], ["blob"]] : "list",
  use: {
    baseURL: `http://localhost:${PORT}`,
    // Recording a trace for every test costs time on the ~1,200 that pass;
    // CI retries a failure once, and that retry records one.
    trace: "on-first-retry",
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
    // Opt in locally with PLAYWRIGHT_FIREFOX_WRAP=1. CI installs Chromium only.
    ...(process.env.PLAYWRIGHT_FIREFOX_WRAP
      ? [
          {
            name: "firefox-wrap",
            testDir: "./tests/browser",
            testMatch: "scholar-wrap.spec.ts",
            use: {
              ...devices["Desktop Firefox"],
              launchOptions: { executablePath: undefined },
            },
          },
        ]
      : []),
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
