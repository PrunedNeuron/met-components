import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

// Automated accessibility checks for the lightbox's focus/dialog
// semantics - axe-core has native Shadow DOM traversal (since v4), so a
// whole-page scan already reaches into met-figure/met-figure-grid's
// shadow roots without any special selector. Covers what's mechanically
// checkable; does not replace a real screen-reader pass, which axe
// itself doesn't claim to either.
test.describe("accessibility", () => {
  test("the page has no axe violations before the lightbox opens", async ({
    page,
  }) => {
    await page.goto("/figure.html");
    await expect(page.locator("#fig .met-figure")).toHaveCSS("opacity", "1");
    const results = await new AxeBuilder({ page }).analyze();
    expect(results.violations).toEqual([]);
  });

  test("the open lightbox has no axe violations - dialog role, labeling, and focus semantics all check out", async ({
    page,
  }) => {
    await page.goto("/figure.html");
    await page.locator("met-figure button").click();
    await page.waitForTimeout(200);

    const results = await new AxeBuilder({ page }).analyze();
    expect(results.violations).toEqual([]);
  });

  test("the gallery lightbox (prev/next/counter) has no axe violations", async ({
    page,
  }) => {
    await page.goto("/figure-grid.html");
    await page.locator("met-figure-grid button").first().click();
    await page.waitForTimeout(200);

    const results = await new AxeBuilder({ page }).analyze();
    expect(results.violations).toEqual([]);
  });

  test("focus moves to the close button on open, and returns to the trigger on close - the two things native <dialog> autofocus/focus-restore do NOT do for free inside a Shadow DOM (see shared/Lightbox.tsx's own header comment)", async ({
    page,
  }) => {
    await page.goto("/figure.html");
    const trigger = page.locator("met-figure button");
    await trigger.click();
    await page.waitForTimeout(200);

    const activeElementLabel = () =>
      page.evaluate(() => {
        const host = document.querySelector("met-figure") as HTMLElement;
        const active = host.shadowRoot?.activeElement as HTMLElement | null;
        return active?.getAttribute("aria-label") ?? null;
      });
    expect(await activeElementLabel()).toBe("Close");

    await page.keyboard.press("Escape");
    await page.waitForTimeout(600); // exit animation (420ms) + margin

    const focusReturned = await page.evaluate(() => {
      const host = document.querySelector("met-figure") as HTMLElement;
      return (
        host.shadowRoot?.activeElement
          ?.getAttribute("aria-label")
          ?.startsWith("View larger image") ?? false
      );
    });
    expect(focusReturned).toBe(true);
  });
});
