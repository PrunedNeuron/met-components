import { expect, test } from "@playwright/test";

test.describe("met-text", () => {
  test("is a genuine no-op by default", async ({ page }) => {
    await page.goto("/text.html");
    const el = page.locator("#noop");
    const style = await el.evaluate((node) => {
      const computed = getComputedStyle(node);
      return {
        textAlign: computed.textAlign,
        textTransform: computed.textTransform,
      };
    });
    // jsdom-free real browser default: "start" (Chromium reports this as
    // the computed default rather than "left"), and "none" - identical
    // to the surrounding page's own ordinary paragraph, never touched.
    expect(style.textTransform).toBe("none");
    expect(["start", "left"]).toContain(style.textAlign);
  });

  test("justify (boolean shorthand) sets text-align: justify", async ({
    page,
  }) => {
    await page.goto("/text.html");
    await expect(page.locator("#justify-shorthand")).toHaveCSS(
      "text-align",
      "justify",
    );
  });

  test('align sets the matching text-align value, including align="justify"', async ({
    page,
  }) => {
    await page.goto("/text.html");
    await expect(page.locator("#align-center")).toHaveCSS(
      "text-align",
      "center",
    );
    await expect(page.locator("#align-justify")).toHaveCSS(
      "text-align",
      "justify",
    );
  });

  test("wrap sets text-wrap alongside justify", async ({ page }) => {
    await page.goto("/text.html");
    const el = page.locator("#wrap-pretty");
    await expect(el).toHaveCSS("text-align", "justify");
    const textWrap = await el.evaluate(
      (node) =>
        getComputedStyle(node).textWrap ??
        getComputedStyle(node).getPropertyValue("text-wrap"),
    );
    expect(textWrap).toBe("pretty");
  });

  test("case maps upper/lower/title to the matching text-transform", async ({
    page,
  }) => {
    await page.goto("/text.html");
    await expect(page.locator("#case-upper")).toHaveCSS(
      "text-transform",
      "uppercase",
    );
    await expect(page.locator("#case-lower")).toHaveCSS(
      "text-transform",
      "lowercase",
    );
    await expect(page.locator("#case-title")).toHaveCSS(
      "text-transform",
      "capitalize",
    );
  });

  test("an inline phrase usage doesn't break the surrounding paragraph's flow", async ({
    page,
  }) => {
    await page.goto("/text.html");
    const paragraph = page.locator("#inline-paragraph");
    await expect(paragraph).toContainText(
      "This sentence has an important word in the middle of it, and continues normally afterward.",
    );
    // An undefined custom element defaults to `display: inline` per the
    // UA stylesheet - <met-text> declares no `display` override of its
    // own (see text.css's own header comment), so this stays inline
    // rather than forcing its own line break around the phrase.
    await expect(page.locator("#inline-phrase")).toHaveCSS("display", "inline");
    // The whole one-line sentence renders on a single visual line - a
    // block-level phrase would force it onto (at least) two.
    const paragraphBox = await paragraph.boundingBox();
    expect(paragraphBox?.height).toBeLessThan(30);
  });

  test("works nested inside an active met-tab panel", async ({ page }) => {
    await page.goto("/text.html");
    const tabs = page.locator("met-tabs#tabs-with-text");
    await tabs.locator('[role="tablist"]').waitFor();
    await expect(page.locator("#in-tab-justify")).toHaveCSS(
      "text-align",
      "justify",
    );
    await expect(page.locator("#in-tab-justify")).toBeVisible();
  });
});
