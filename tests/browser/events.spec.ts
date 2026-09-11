import { expect, test } from "@playwright/test";

// Real-browser counterpart to src/shared/hostEvents.test.ts's jsdom
// coverage - confirms the events genuinely fire from the actual custom
// element registered by the real built dist/met-components.js, not just
// from a hand-constructed ShadowRoot in a unit test.
test.describe("met-figure custom events", () => {
  test("dispatches met-figure-open on click, and met-figure-close once the exit animation finishes", async ({
    page,
  }) => {
    await page.goto("/figure.html");
    await page.evaluate(() => {
      const fig = document.querySelector("met-figure") as HTMLElement;
      (window as unknown as { __log: string[] }).__log = [];
      const log = (window as unknown as { __log: string[] }).__log;
      fig.addEventListener("met-figure-open", (e) =>
        log.push(`open:${JSON.stringify((e as CustomEvent).detail)}`),
      );
      fig.addEventListener("met-figure-close", (e) =>
        log.push(`close:${JSON.stringify((e as CustomEvent).detail)}`),
      );
      // Also confirm it's observable via delegation on document - proves
      // `composed: true` actually crosses the shadow boundary.
      document.addEventListener("met-figure-open", () =>
        log.push("doc-heard-open"),
      );
    });

    await page.locator("met-figure button").click();
    await expect
      .poll(() =>
        page.evaluate(() => (window as unknown as { __log: string[] }).__log),
      )
      .toContain('open:{"index":0}');
    await expect
      .poll(() =>
        page.evaluate(() => (window as unknown as { __log: string[] }).__log),
      )
      .toContain("doc-heard-open");

    await page.keyboard.press("Escape");
    // Not yet - the exit animation hasn't finished.
    const midClose = await page.evaluate(
      () => (window as unknown as { __log: string[] }).__log,
    );
    expect(midClose).not.toContain('close:{"index":0}');

    await expect
      .poll(() =>
        page.evaluate(() => (window as unknown as { __log: string[] }).__log),
      )
      .toContain('close:{"index":0}');
  });
});

test.describe("met-figure-grid custom events", () => {
  test("dispatches met-figure-grid-open/-navigate/-close with the right index at each step", async ({
    page,
  }) => {
    await page.goto("/figure-grid.html");
    await page.evaluate(() => {
      const grid = document.querySelector("met-figure-grid") as HTMLElement;
      (window as unknown as { __log: string[] }).__log = [];
      const log = (window as unknown as { __log: string[] }).__log;
      for (const type of [
        "met-figure-grid-open",
        "met-figure-grid-navigate",
        "met-figure-grid-close",
      ]) {
        grid.addEventListener(type, (e) =>
          log.push(`${type}:${JSON.stringify((e as CustomEvent).detail)}`),
        );
      }
    });

    const buttons = page.locator("met-figure-grid button");
    await buttons.nth(1).click();
    await expect
      .poll(() =>
        page.evaluate(() => (window as unknown as { __log: string[] }).__log),
      )
      .toContain('met-figure-grid-open:{"index":1}');

    await page.locator('button[aria-label="Next image"]').click();
    await expect
      .poll(() =>
        page.evaluate(() => (window as unknown as { __log: string[] }).__log),
      )
      .toContain('met-figure-grid-navigate:{"index":2}');

    await page.keyboard.press("Escape");
    await expect
      .poll(() =>
        page.evaluate(() => (window as unknown as { __log: string[] }).__log),
      )
      .toContain('met-figure-grid-close:{"index":2}');
  });
});
