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

test.describe("met-text - implied wrap, variants, typography, block features", () => {
  const wrapOf = (page: import("@playwright/test").Page, id: string) =>
    page
      .locator(`#${id}`)
      .evaluate((el) => getComputedStyle(el).textWrapStyle ?? "");

  test("justified text defaults to text-wrap: pretty; nothing else is implied", async ({
    page,
  }) => {
    await page.goto("/text.html");
    expect(await wrapOf(page, "justify-implied-pretty")).toBe("pretty");
    expect(await wrapOf(page, "align-justify-implied-pretty")).toBe("pretty");
    expect(await wrapOf(page, "justify-explicit-balance")).toBe("balance");
    expect(await wrapOf(page, "justify-overridden-by-align")).not.toBe(
      "pretty",
    );
    expect(await wrapOf(page, "not-justified")).not.toBe("pretty");
    expect(await wrapOf(page, "noop")).not.toBe("pretty");
  });

  test('variant="eyebrow" is uppercase and tracked; explicit props override it', async ({
    page,
  }) => {
    await page.goto("/text.html");
    await expect(page.locator("#eyebrow")).toHaveCSS(
      "text-transform",
      "uppercase",
    );
    await expect(page.locator("#eyebrow")).toHaveCSS("font-weight", "600");
    await expect(page.locator("#eyebrow-override")).toHaveCSS(
      "text-transform",
      "none",
    );
    await expect(page.locator("#eyebrow-override")).toHaveCSS(
      "color",
      "rgb(95, 102, 109)",
    );
    await expect(page.locator("#quote")).toHaveCSS("display", "block");
    await expect(page.locator("#quote")).toHaveCSS("font-style", "italic");
  });

  test("typography props map to CSS", async ({ page }) => {
    await page.goto("/text.html");
    const el = page.locator("#typography");
    await expect(el).toHaveCSS("font-weight", "700");
    await expect(el).toHaveCSS("font-style", "italic");
    await expect(el).toHaveCSS("font-variant-numeric", "tabular-nums");
    const family = await el.evaluate((n) => getComputedStyle(n).fontFamily);
    expect(family).toContain("monospace");
  });

  test("lines clamps visually while keeping the full text in the DOM", async ({
    page,
  }) => {
    await page.goto("/text.html");
    const el = page.locator("#lines");
    await expect(el).toHaveCSS("overflow", "hidden");
    const { height, lineHeight, text } = await el.evaluate((n) => ({
      height: n.getBoundingClientRect().height,
      lineHeight: Number.parseFloat(getComputedStyle(n).lineHeight) || 24,
      text: n.textContent ?? "",
    }));
    expect(height).toBeLessThanOrEqual(lineHeight * 2 + 2);
    expect(text).toContain("assistive technology alike");
  });

  test("columns collapse to one in a narrow container; dropcap renders as a block", async ({
    page,
  }) => {
    await page.goto("/text.html");
    const used = await page
      .locator("#columns-narrow")
      .evaluate((n) => getComputedStyle(n).columnCount);
    expect(used).toBe("2"); // requested; the 18rem minimum width does the collapsing
    const width = await page
      .locator("#columns-narrow")
      .evaluate((n) => n.getBoundingClientRect().width);
    expect(width).toBeLessThan(2 * 18 * 16);
    await expect(page.locator("#dropcap")).toHaveCSS("display", "block");
  });
});
