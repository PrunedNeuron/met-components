import { expect, test } from "@playwright/test";

/**
 * TABS.md §16D's permanent no-JS regression fixture - a real browser
 * fixture where `<met-tabs>`/`<met-tab>` never upgrade (JavaScript
 * disabled at the browser-context level, so the JS bundle's own
 * `<script type="module">` tag never executes at all), asserting every
 * panel's content and every fallback heading stay visible and readable.
 * This is the one test in the whole suite standing in for "the JS chunk
 * failed to load" - keep it permanently, even once every other Tabs test
 * exists, per the brief's own explicit instruction.
 */
test.use({ javaScriptEnabled: false });

test.describe("<met-tabs>/<met-tab> without JavaScript", () => {
  test("every panel's content and fallback heading stay visible - nothing is hidden", async ({
    page,
  }) => {
    await page.goto("/tabs-no-js.html");

    const panels = page.locator("met-tab");
    await expect(panels).toHaveCount(4);

    // No tablist/tab-button chrome exists at all - it is only ever built
    // by the enhancement effect, which never ran.
    await expect(page.locator('[role="tablist"]')).toHaveCount(0);

    for (const id of [
      "abstract",
      "final-report-2026",
      "2025",
      "2024",
    ] as const) {
      // Attribute selector, not `#${id}` - a couple of these ids start
      // with a digit ("2025", "2024"), which is not a valid CSS ID
      // selector without escaping.
      const panel = page.locator(`met-tab[id="${id}"]`);
      await expect(panel).toBeVisible();
      // Never hidden by any mechanism - no [hidden], no [inert], no
      // display:none reaching it via the fallback CSS or anything else.
      await expect(panel).not.toHaveAttribute("hidden", /.*/);
      await expect(panel).not.toHaveAttribute("inert", /.*/);
      await expect(panel).toHaveJSProperty("hidden", false);

      const heading = panel.locator("[data-met-tab-fallback-heading]");
      await expect(heading).toBeVisible();
      await expect(heading).not.toHaveAttribute("hidden", /.*/);
    }

    // Nested content (a figure, a secondary in-panel heading, more than
    // one paragraph) is present and not hidden by anything Tabs itself
    // does. `<met-figure>` is asserted merely attached/un-hidden, not
    // `toBeVisible()` - an un-upgraded, childless `<met-figure>` has no
    // intrinsic layout size of its own with no JS (a separate, pre-
    // existing, unrelated characteristic of Figure's own no-JS story,
    // not something this test is about).
    const nestedFigure = page.locator("met-figure");
    await expect(nestedFigure).toBeAttached();
    await expect(nestedFigure).not.toHaveAttribute("hidden", /.*/);
    await expect(page.locator("#sec-polarimetric")).toBeVisible();
    await expect(page.getByText("After the figure, more prose.")).toBeVisible();

    // A disabled tab's content is STILL part of the stacked fallback
    // document - "disabled" is an enhanced-tablist concept only; the
    // no-JS document has no tablist to disable a tab within at all.
    const disabledPanel = page.locator('met-tab[id="2024"]');
    await expect(disabledPanel).toBeVisible();
    await expect(
      disabledPanel.getByText(
        "In the first project year, simultaneous snowfall measurements were performed.",
      ),
    ).toBeVisible();
  });

  test("panels stack vertically as an ordinary long document, not run together inline", async ({
    page,
  }) => {
    await page.goto("/tabs-no-js.html");

    const abstractBox = await page.locator("met-tab#abstract").boundingBox();
    const nextBox = await page
      .locator("met-tab#final-report-2026")
      .boundingBox();
    expect(abstractBox).not.toBeNull();
    expect(nextBox).not.toBeNull();
    // The second panel starts below the first, not beside/inside it - the
    // `display: block` fallback rule is what makes this true; an
    // undefined custom element defaults to `display: inline`, which would
    // run everything together on one line instead.
    expect(nextBox?.y ?? 0).toBeGreaterThan(
      (abstractBox?.y ?? 0) + (abstractBox?.height ?? 0) - 1,
    );
  });
});
