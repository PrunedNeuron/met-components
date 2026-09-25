import { expect, test } from "@playwright/test";

// variant="modern" as a genuine visual PRESET - a real browser is required
// here because this whole mechanism hinges on CSS custom-property
// cascade/fallback semantics (var(--x-override, var(--x-preset-default)))
// that jsdom (Figure.test.tsx/FigureGrid.test.tsx) cannot resolve at all;
// those Vitest suites only assert whether the *-override var is written to
// the inline style, never what the CSS actually renders as a result. This
// spec is that missing other half: it verifies the real, rendered
// computed style.
const IMG =
  "data:image/svg+xml,%3Csvg xmlns=%27http://www.w3.org/2000/svg%27 width=%27400%27 height=%27300%27%3E%3Crect width=%27400%27 height=%27300%27 fill=%27%232f6feb%27/%3E%3C/svg%3E";

type FigureAttrs = Record<string, string>;

async function mountFigure(
  page: import("@playwright/test").Page,
  id: string,
  attrs: FigureAttrs,
) {
  await page.evaluate(
    ({ id, attrs, src }) => {
      const fig = document.createElement("met-figure");
      fig.id = id;
      fig.setAttribute("src", src);
      for (const [name, value] of Object.entries(attrs)) {
        fig.setAttribute(name, value);
      }
      document.querySelector("#host")?.appendChild(fig);
    },
    { id, attrs, src: IMG },
  );
  await page.waitForFunction(
    () => customElements.get("met-figure") !== undefined,
  );
}

async function cardComputedStyle(
  page: import("@playwright/test").Page,
  id: string,
) {
  return page.evaluate((id) => {
    const fig = document.getElementById(id) as HTMLElement;
    const card = fig.shadowRoot?.querySelector(
      "figure.met-figure",
    ) as HTMLElement;
    const style = getComputedStyle(card);
    return {
      boxShadow: style.boxShadow,
      borderTopWidth: style.borderTopWidth,
      borderTopColor: style.borderTopColor,
      borderRadius: style.borderTopLeftRadius,
      backgroundColor: style.backgroundColor,
    };
  }, id);
}

async function mediaComputedStyle(
  page: import("@playwright/test").Page,
  id: string,
) {
  return page.evaluate((id) => {
    const fig = document.getElementById(id) as HTMLElement;
    const media = fig.shadowRoot?.querySelector(
      ".met-figure__media",
    ) as HTMLElement;
    const style = getComputedStyle(media);
    return {
      backgroundColor: style.backgroundColor,
      borderTopWidth: style.borderTopWidth,
      boxShadow: style.boxShadow,
    };
  }, id);
}

async function captionBorders(
  page: import("@playwright/test").Page,
  id: string,
) {
  return page.evaluate((id) => {
    const fig = document.getElementById(id) as HTMLElement;
    const caption = fig.shadowRoot?.querySelector(
      ".met-figure__caption",
    ) as HTMLElement;
    const style = getComputedStyle(caption);
    return {
      borderTopWidth: style.borderTopWidth,
      borderBottomWidth: style.borderBottomWidth,
    };
  }, id);
}

test.describe('variant="modern" as a preset - real cascade/fallback behavior', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/figure-grid-slotted.html");
  });

  test("modern's own default border/radius are its literal preset values, not the generic :host defaults", async ({
    page,
  }) => {
    await mountFigure(page, "modern-default", {
      variant: "modern",
      caption: "x",
    });
    const style = await cardComputedStyle(page, "modern-default");
    expect(style.borderRadius).toBe("14px");
    expect(style.borderTopWidth).toBe("1px");
  });

  test("shadow=\"none\" removes modern's own default shadow entirely - resolves the same as an ordinary figure's own (invisible) default shadow", async ({
    page,
  }) => {
    await mountFigure(page, "modern-shadow-none", {
      variant: "modern",
      shadow: "none",
      caption: "x",
    });
    // The plain (non-modern) figure renders its resolved --met-figure-shadow
    // on .met-figure__media (Figure.css's base rule), not on the outer
    // <figure> - modern is the only variant that moved box-shadow onto the
    // outer card itself, so the two are compared at their own respective
    // element for an apples-to-apples resolved value.
    await mountFigure(page, "plain-baseline", { caption: "x" });

    const modernNone = await cardComputedStyle(page, "modern-shadow-none");
    const plainBaseline = await mediaComputedStyle(page, "plain-baseline");
    expect(modernNone.boxShadow).toBe(plainBaseline.boxShadow);
  });

  test('shadow="medium" overrides modern\'s own default shadow, matching the same resolved value an ordinary shadow="medium" figure gets', async ({
    page,
  }) => {
    await mountFigure(page, "modern-shadow-medium", {
      variant: "modern",
      shadow: "medium",
      caption: "x",
    });
    await mountFigure(page, "plain-shadow-medium", {
      shadow: "medium",
      caption: "x",
    });
    await mountFigure(page, "modern-default-2", {
      variant: "modern",
      caption: "x",
    });

    const modernMedium = await cardComputedStyle(page, "modern-shadow-medium");
    const plainMedium = await mediaComputedStyle(page, "plain-shadow-medium");
    expect(modernMedium.boxShadow).toBe(plainMedium.boxShadow);

    // And it genuinely differs from modern's own unset default - the
    // override actually took effect, not just coincidentally equal.
    const modernDefault2 = await cardComputedStyle(page, "modern-default-2");
    expect(modernMedium.boxShadow).not.toBe(modernDefault2.boxShadow);
  });

  test('radius="8" overrides modern\'s own 14px default', async ({ page }) => {
    await mountFigure(page, "modern-radius-8", {
      variant: "modern",
      radius: "8",
      caption: "x",
    });
    const style = await cardComputedStyle(page, "modern-radius-8");
    expect(style.borderRadius).toBe("8px");
  });

  test('border-width="0" removes modern\'s own default 1px border', async ({
    page,
  }) => {
    await mountFigure(page, "modern-border-0", {
      variant: "modern",
      "border-width": "0",
      caption: "x",
    });
    const style = await cardComputedStyle(page, "modern-border-0");
    expect(style.borderTopWidth).toBe("0px");
  });

  test("an explicit border-color/border-opacity override modern's own neutral preset border color", async ({
    page,
  }) => {
    await mountFigure(page, "modern-border-color", {
      variant: "modern",
      "border-color": "rgb(255, 0, 0)",
      "border-opacity": "1",
      caption: "x",
    });
    const style = await cardComputedStyle(page, "modern-border-color");
    // border-opacity=1 fully resolves color-mix to the override color alone
    // - Chromium serializes a color-mix() result through the CSS Color 4
    // color() function rather than back to rgb(), even at 100%.
    expect(style.borderTopColor).toBe("color(srgb 1 0 0)");
  });

  test("background overrides the media placeholder only - the outer card's own surface is untouched", async ({
    page,
  }) => {
    await mountFigure(page, "modern-bg", {
      variant: "modern",
      background: "rgb(247, 247, 247)",
      caption: "x",
    });
    const media = await mediaComputedStyle(page, "modern-bg");
    const card = await cardComputedStyle(page, "modern-bg");
    expect(media.backgroundColor).toBe("rgb(247, 247, 247)");
    expect(card.backgroundColor).not.toBe("rgb(247, 247, 247)");
  });

  test("the media element never draws its own border under modern - no doubled border even with an explicit border-width", async ({
    page,
  }) => {
    await mountFigure(page, "modern-no-double-border", {
      variant: "modern",
      "border-width": "4",
      caption: "x",
    });
    const media = await mediaComputedStyle(page, "modern-no-double-border");
    expect(media.borderTopWidth).toBe("0px");
  });

  test("caption-divider draws on the bottom-caption's top edge by default under modern, and the top-caption's bottom edge with captionPosition=\"top\"", async ({
    page,
  }) => {
    await mountFigure(page, "modern-divider-bottom", {
      variant: "modern",
      caption: "x",
    });
    const bottom = await captionBorders(page, "modern-divider-bottom");
    expect(bottom.borderTopWidth).toBe("1px");
    expect(bottom.borderBottomWidth).toBe("0px");

    await mountFigure(page, "modern-divider-top", {
      variant: "modern",
      "caption-position": "top",
      caption: "x",
    });
    const top = await captionBorders(page, "modern-divider-top");
    expect(top.borderBottomWidth).toBe("1px");
    expect(top.borderTopWidth).toBe("0px");
  });

  test('caption-divider="none" suppresses the divider entirely under modern', async ({
    page,
  }) => {
    await mountFigure(page, "modern-divider-none", {
      variant: "modern",
      "caption-divider": "none",
      caption: "x",
    });
    const borders = await captionBorders(page, "modern-divider-none");
    expect(borders.borderTopWidth).toBe("0px");
    expect(borders.borderBottomWidth).toBe("0px");
  });

  test("modern + full-bleed still flattens to a square corner even with an explicit radius override", async ({
    page,
  }) => {
    await mountFigure(page, "modern-full-bleed", {
      variant: "modern",
      position: "full-bleed",
      radius: "20",
      caption: "x",
    });
    const style = await cardComputedStyle(page, "modern-full-bleed");
    expect(style.borderRadius).toBe("0px");
  });
});
