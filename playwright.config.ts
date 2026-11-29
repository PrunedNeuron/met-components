import { defineConfig, devices } from "@playwright/test";

const PORT = 4322;
const STORYBOOK_PORT = 4323;

/**
 * The committed home for real-browser verification - promoting the ad hoc
 * Playwright scripts this project's history has relied on per-session into
 * a standing, repeatable suite (see docs/ARCHITECTURE.md §2). Covers
 * exactly what Vitest's jsdom environment can't:
 * real CSS layout, Shadow DOM, `<dialog>`/`::backdrop` behavior, genuine
 * pointer/touch input, and the actual built `dist/met-components.js`
 * bundle - not source code re-imported into a test file.
 *
 * `webServer` builds the real plugin bundle once, then serves it
 * alongside this suite's own static HTML fixtures (see
 * scripts/serve-browser-test-fixtures.mjs) - every test loads a page
 * exactly the way a real DokuWiki page would (a `<script type="module"
 * src="/met-components.js">`), not a bundler-assisted test harness.
 */
export default defineConfig({
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  // "github" annotates failures inline on the PR/commit; "html" (never
  // auto-opened) is what CI uploads as an artifact on failure - see
  // .github/workflows/ci.yml's "browser" job.
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: "retain-on-failure",
    // Unset by default, in which case Playwright resolves its own
    // matching browser build normally (what CI does, via `playwright
    // install`). Only set PLAYWRIGHT_CHROMIUM_EXECUTABLE for a local
    // environment with a pre-installed Chromium at a fixed path whose
    // revision doesn't line up with this pinned @playwright/test version.
    launchOptions: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE
      ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE }
      : {},
  },
  webServer: [
    {
      url: `http://localhost:${PORT}/met-components.js`,
      // The dist/ this serves must already reflect the current source - a
      // stale build silently testing yesterday's code is a real, easy-to-
      // hit trap (see scripts/prune-unused-math-engine.mjs's own commit
      // history for exactly this mistake caught during development). CI
      // sets BROWSER_TEST_SKIP_BUILD only in its browser shards, which test
      // the dist/ its build job just made from the same commit; locally,
      // set it only once you've just run `pnpm run build` yourself and want
      // to iterate on tests without rebuilding every time.
      // The React harness (tests/browser/react-harness/) and the generated
      // React docs snippets it executes are gitignored test artifacts that
      // `pnpm run build` does not make, so they are generated either way.
      // `build:bundle` is `build` without its two type-check passes, which
      // the lint/build jobs (and the test:browser script's own tsc) cover.
      command: `${process.env.BROWSER_TEST_SKIP_BUILD ? "" : "pnpm run build:bundle && "}pnpm run docs:snippets && pnpm run build:react-harness && node scripts/serve-browser-test-fixtures.mjs`,
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
    },
    {
      // The built Storybook (`pnpm run storybook:build`) - the docs site
      // itself, tested as readers use it. Built fresh by default, like the
      // bundle above, so a leftover storybook-static/ is never tested by
      // mistake. STORYBOOK_STATIC_PREBUILT skips the build;
      // BROWSER_TEST_SKIP_BUILD (CI's browser shards, which download the
      // build job's storybook-static/) skips it too.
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
