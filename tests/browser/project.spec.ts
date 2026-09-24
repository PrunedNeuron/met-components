import { expect, test } from "@playwright/test";

test.describe("<met-project>", () => {
  test("default renders the prototype-matching card shell", async ({
    page,
  }) => {
    await page.goto("/project.html");
    const el = page.locator("met-project#default");
    await expect(el).toBeVisible();
    const style = await el.evaluate((node) => {
      const c = getComputedStyle(node);
      return {
        maxWidth: c.maxWidth,
        borderRadius: c.borderRadius,
        boxShadow: c.boxShadow,
        overflow: c.overflow,
        padding: c.paddingTop,
      };
    });
    expect(style.maxWidth).toBe("1240px");
    expect(style.borderRadius).toBe("16px");
    expect(style.boxShadow).not.toBe("none");
    expect(style.overflow).toBe("clip");
    expect(style.padding).toBe("0px");
  });

  test('variant="plain" removes the card chrome', async ({ page }) => {
    await page.goto("/project.html");
    const el = page.locator("met-project#plain");
    const style = await el.evaluate((node) => {
      const c = getComputedStyle(node);
      return {
        boxShadow: c.boxShadow,
        borderRadius: c.borderRadius,
        borderWidth: c.borderTopWidth,
      };
    });
    expect(style.boxShadow).toBe("none");
    expect(style.borderRadius).toBe("0px");
    expect(style.borderWidth).toBe("0px");
  });

  test("max-width overrides the width preset", async ({ page }) => {
    await page.goto("/project.html");
    const el = page.locator("met-project#custom-max-width");
    await expect(el).toHaveCSS("max-width", "1360px");
  });

  test("an explicit --met-project-max-width CSS override wins over the max-width attribute", async ({
    page,
  }) => {
    await page.goto("/project.html");
    const el = page.locator("met-project#css-max-width-override");
    // The attribute alone would resolve to 1360px (see the test above) -
    // the inline `--met-project-max-width: 800px` custom property must
    // still win, proving Project.element.ts's own attribute-derived write
    // never touches this public escape-hatch name directly.
    await expect(el).toHaveCSS("max-width", "800px");
  });

  test("width presets resolve correctly", async ({ page }) => {
    await page.goto("/project.html");
    await expect(page.locator("met-project#width-reading")).toHaveCSS(
      "max-width",
      "930px",
    );
    await expect(page.locator("met-project#width-full")).toHaveCSS(
      "max-width",
      "none",
    );
  });

  test("nested met-tabs/met-tab content stays visible and functional", async ({
    page,
  }) => {
    await page.goto("/project.html");
    await expect(page.locator("#nested-tab-content")).toBeVisible();
    await expect(page.locator("#nested-tabs [role='tablist']")).toBeVisible();
  });

  test("print styling removes the card chrome", async ({ page }) => {
    await page.goto("/project.html");
    await page.emulateMedia({ media: "print" });
    const el = page.locator("met-project#default");
    const style = await el.evaluate((node) => {
      const c = getComputedStyle(node);
      return { boxShadow: c.boxShadow, maxWidth: c.maxWidth };
    });
    expect(style.boxShadow).toBe("none");
    expect(style.maxWidth).toBe("none");
  });
});

test.describe("<met-project> without JavaScript", () => {
  test.use({ javaScriptEnabled: false });

  test("content stays visible and the card shell still applies", async ({
    page,
  }) => {
    await page.goto("/project.html");
    const el = page.locator("met-project#default");
    await expect(el).toBeVisible();
    await expect(el).toHaveCSS("max-width", "1240px");
    await expect(el).toHaveCSS("border-radius", "16px");
  });
});
