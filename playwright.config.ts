import { defineConfig, devices } from "@playwright/test";

const PORT = 4322;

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
  testDir: "./tests/browser",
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
  webServer: {
    url: `http://localhost:${PORT}/met-components.js`,
    // The dist/ this serves must already reflect the current source - a
    // stale build silently testing yesterday's code is a real, easy-to-
    // hit trap (see scripts/prune-unused-math-engine.mjs's own commit
    // history for exactly this mistake caught during development). CI
    // always builds fresh (BROWSER_TEST_SKIP_BUILD unset there); locally,
    // set it only once you've just run `pnpm run build` yourself and want
    // to iterate on tests without rebuilding every time.
    command: process.env.BROWSER_TEST_SKIP_BUILD
      ? "node scripts/serve-browser-test-fixtures.mjs"
      : "pnpm run build && node scripts/serve-browser-test-fixtures.mjs",
    // Never skip the command merely because something already owns the port:
    // standalone runs must rebuild, while `verify` deliberately sets
    // BROWSER_TEST_SKIP_BUILD only after its own fresh production build.
    reuseExistingServer: false,
    timeout: 120_000,
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
});
