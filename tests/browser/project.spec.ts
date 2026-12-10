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

test.describe("<met-project> - units, variants and layouts", () => {
  test("max-width accepts CSS units and ignores an unknown one", async ({
    page,
  }) => {
    await page.goto("/project.html");
    await expect(page.locator("met-project#percent-max-width")).toHaveCSS(
      "max-width",
      "50%",
    );
    await expect(page.locator("met-project#rem-max-width")).toHaveCSS(
      "max-width",
      "320px",
    );
    // An unknown unit falls back to the default width preset (1240px).
    await expect(page.locator("met-project#invalid-max-width")).toHaveCSS(
      "max-width",
      "1240px",
    );
  });

  test("variants resolve their surface, and an explicit prop still wins", async ({
    page,
  }) => {
    await page.goto("/project.html");
    const outlined = page.locator("met-project#variant-outlined");
    await expect(outlined).toHaveCSS("box-shadow", "none");
    const accent = await page
      .locator("met-project#variant-accent")
      .evaluate((el) => getComputedStyle(el).backgroundImage);
    expect(accent).toContain("linear-gradient");
    await expect(page.locator("met-project#variant-accent-shadow")).toHaveCSS(
      "box-shadow",
      "none",
    );
    // The default card keeps a single painted surface (no decoration layer).
    const plainImage = await page
      .locator("met-project#default")
      .evaluate((el) => getComputedStyle(el).backgroundImage);
    expect(plainImage.replaceAll(" ", "")).toMatch(/^none(,none)?$/);
  });

  test('layout="stack" spaces its children with a gap and pads itself', async ({
    page,
  }) => {
    await page.goto("/project.html");
    const stack = page.locator("met-project#layout-stack");
    await expect(stack).toHaveCSS("display", "flex");
    await expect(stack).toHaveCSS("flex-direction", "column");
    await expect(stack).toHaveCSS("padding-top", "24px");
  });

  test('layout="split" sits the title beside the content when wide and above it when narrow', async ({
    page,
  }) => {
    await page.goto("/project.html");
    const geometry = (id: string) =>
      page.locator(`met-project#${id}`).evaluate((el) => {
        const [title, content] = Array.from(el.children).map((c) =>
          c.getBoundingClientRect(),
        );
        return {
          titleRight: title?.right ?? 0,
          contentLeft: content?.left ?? 0,
          titleBottom: title?.bottom ?? 0,
          contentTop: content?.top ?? 0,
        };
      });
    const wide = await geometry("layout-split");
    expect(wide.contentLeft).toBeGreaterThanOrEqual(wide.titleRight - 1);
    const narrow = await geometry("layout-split-narrow");
    expect(narrow.contentTop).toBeGreaterThanOrEqual(narrow.titleBottom - 1);
  });
});

test.describe("<met-project-section> - frame props shared with <met section>", () => {
  test("variant, padding and the kind default", async ({ page }) => {
    await page.goto("/project.html");
    const style = (id: string) =>
      page.locator(`#${id}`).evaluate((el) => {
        const cs = getComputedStyle(el);
        return {
          border: cs.borderTopWidth,
          shadow: cs.boxShadow,
          padding: Number.parseFloat(cs.paddingTop),
        };
      });
    const card = await style("section-card");
    expect(card.border).toBe("1px");
    expect(card.padding).toBeGreaterThan(16);
    // An authored variant wins over the kind's default surface...
    const plain = await style("section-plain-summary");
    expect(plain.border).toBe("0px");
    expect(plain.padding).toBe(0);
    // ...and without one the kind default is unchanged.
    const legacy = await style("section-legacy-summary");
    expect(legacy.border).toBe("1px");
    // padding and shadow apply without a variant, over the kind default.
    const overrides = await style("section-summary-overrides");
    expect(overrides.border).toBe("1px");
    expect(overrides.padding).toBe(0);
    expect(overrides.shadow).toBe("none");
    expect((await style("section-plain-padded")).padding).toBeGreaterThan(16);
  });
});

test.describe("<met-project-section collapsible> glide", () => {
  test("closing glides over the visible content, then hides it", async ({
    page,
  }) => {
    await page.goto("/project.html");
    const section = page.locator("#section-collapse");
    const toggle = section.locator("[data-met-section-toggle]");
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    const mid = await section.evaluate((el) => ({
      running: el.getAnimations().some((a) => a.playState === "running"),
      contentShown:
        getComputedStyle(el.querySelector("p") as HTMLElement).display !==
        "none",
    }));
    expect(mid.running).toBe(true);
    expect(mid.contentShown).toBe(true);
    await expect(section).not.toHaveAttribute("data-closing", /.*/);
    expect(
      await section.evaluate((el) => el.getBoundingClientRect().height),
    ).toBeLessThan(120);
  });

  test("reduced motion toggles instantly", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/project.html");
    const section = page.locator("#section-collapse");
    await section.locator("[data-met-section-toggle]").click();
    expect(await section.evaluate((el) => el.getAnimations().length)).toBe(0);
  });

  test("the # permalink appears on hover", async ({ page }) => {
    await page.goto("/project.html");
    const heading = page.locator(
      "#section-collapse [data-met-section-heading]",
    );
    const link = heading.locator("a[data-met-section-anchor]");
    await expect(link).toHaveCSS("opacity", "0");
    await heading.hover();
    await expect(link).toHaveCSS("opacity", "1");
  });
});
