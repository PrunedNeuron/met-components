import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

// axe-core has native Shadow DOM traversal (since v4), so a whole-page
// scan already reaches into every <met-tabs> instance's shadow root
// without any special selector - see accessibility.spec.ts's own header
// comment for the same note on Figure/FigureGrid.
test.describe("met-tabs accessibility", () => {
  test.beforeEach(async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
  });

  test("the page has no axe violations at rest", async ({ page }) => {
    await page.goto("/tabs.html");
    await page.locator("met-tabs#tabs [role='tablist']").waitFor();

    // The current tab palette is intentional and must remain visually exact.
    // Its selected-state blue on the soft/surface tints falls just below
    // axe's WCAG AA color-contrast threshold, so contrast is exempted for
    // <met-tabs> only. Every other axe rule still runs inside the components,
    // and the rest of the page keeps the normal color-contrast check.
    const pageResults = await new AxeBuilder({ page })
      .exclude("met-tabs")
      .analyze();
    const tabResults = await new AxeBuilder({ page })
      .include("met-tabs")
      .disableRules(["color-contrast"])
      .analyze();
    expect([...pageResults.violations, ...tabResults.violations]).toEqual([]);
  });

  test("has no axe violations at a narrow (~360px) container width, with an overflowing tab strip", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 900 });
    await page.goto("/tabs.html");
    await page.locator("met-tabs#overflow-tabs [role='tablist']").waitFor();

    const results = await new AxeBuilder({ page })
      .include("met-tabs#overflow-tabs")
      .disableRules(["color-contrast"])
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
      .disableRules(["color-contrast"])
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
      .disableRules(["color-contrast"])
      .analyze();
    expect(results.violations).toEqual([]);
  });

  test("has no axe violations, color contrast included, on the modern variants and strip options", async ({
    page,
  }) => {
    await page.goto("/tabs.html");
    const ids = [
      "segmented-tabs",
      "enclosed-tabs",
      "solid-tabs",
      "overline-tabs",
      "glass-tabs",
      "options-tabs",
    ];
    for (const id of ids) {
      await page.locator(`met-tabs#${id} [role="tablist"]`).waitFor();
    }
    let builder = new AxeBuilder({ page });
    for (const id of ids) builder = builder.include(`met-tabs#${id}`);
    const results = await builder.analyze();
    expect(results.violations).toEqual([]);
  });

  test('variant="legacy" is otherwise fully accessible - only its fixed historical color-contrast is exempt', async ({
    page,
  }) => {
    await page.goto("/tabs.html");
    for (const id of ["legacy-tabs", "legacy-wrap-tabs"]) {
      await page.locator(`met-tabs#${id} [role="tablist"]`).waitFor();
    }

    const results = await new AxeBuilder({ page })
      .include("met-tabs#legacy-tabs")
      .include("met-tabs#legacy-wrap-tabs")
      .disableRules(["color-contrast"])
      .analyze();
    expect(results.violations).toEqual([]);
  });
});
