import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

// axe-core has native Shadow DOM traversal (since v4), so a whole-page
// scan already reaches into every <met-tabs> instance's shadow root
// without any special selector - see accessibility.spec.ts's own header
// comment for the same note on Figure/FigureGrid.
test.describe("met-tabs accessibility", () => {
  test.beforeEach(async ({ page }) => {
    // Axe should inspect the stable rendered state, not a transient frame
    // of the deliberate entrance animation. Reduced-motion is a supported
    // production mode and deterministically disables those animations.
    await page.emulateMedia({ reducedMotion: "reduce" });
  });

  test("the page has no axe violations at rest", async ({ page }) => {
    await page.goto("/tabs.html");
    await page.locator("met-tabs#tabs [role='tablist']").waitFor();

    const results = await new AxeBuilder({ page }).analyze();
    expect(results.violations).toEqual([]);
  });

  test("has no axe violations at a narrow (~360px) container width, with an overflowing tab strip", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 900 });
    await page.goto("/tabs.html");
    await page.locator("met-tabs#overflow-tabs [role='tablist']").waitFor();

    const results = await new AxeBuilder({ page })
      .include("met-tabs#overflow-tabs")
      .analyze();
    expect(results.violations).toEqual([]);
  });

  test("has no axe violations after keyboard activation and with a disabled tab present", async ({
    page,
  }) => {
    await page.goto("/tabs.html");
    const tabs = page.locator("met-tabs#tabs");
    await tabs.locator('[role="tablist"]').waitFor();

    await tabs.getByRole("tab", { name: "Final Report 2026" }).click();

    const results = await new AxeBuilder({ page })
      .include("met-tabs#tabs")
      .analyze();
    expect(results.violations).toEqual([]);
  });

  test("has no axe violations on the pill/bordered variants or vertical orientation", async ({
    page,
  }) => {
    await page.goto("/tabs.html");
    for (const id of [
      "pill-tabs",
      "bordered-tabs",
      "vertical-tabs",
      "vertical-overflow-tabs",
      "vertical-narrow-tabs",
    ]) {
      await page.locator(`met-tabs#${id} [role="tablist"]`).waitFor();
    }

    const results = await new AxeBuilder({ page })
      .include("met-tabs#pill-tabs")
      .include("met-tabs#bordered-tabs")
      .include("met-tabs#vertical-tabs")
      .include("met-tabs#vertical-overflow-tabs")
      .include("met-tabs#vertical-narrow-tabs")
      .analyze();
    expect(results.violations).toEqual([]);
  });
});
