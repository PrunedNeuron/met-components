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
      borderTopColor: style.borderTopColor,
      borderRadius: style.borderTopLeftRadius,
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

  test("modern's own default border/radius/shadow are its literal preset values, not the generic :host defaults", async ({
    page,
  }) => {
    await mountFigure(page, "modern-default", {
      variant: "modern",
      caption: "x",
    });
    // Also mounted here (not just in the shadow="none" test below) so this
    // one test alone proves modern's default shadow is neither empty nor
    // coincidentally identical to an ordinary figure's own invisible
    // default - i.e. that modern really does supply its own subtle preset
    // shadow out of the box, not just that shadow="none" can remove it.
    await mountFigure(page, "plain-baseline-for-default", { caption: "x" });

    const style = await cardComputedStyle(page, "modern-default");
    const plainBaseline = await mediaComputedStyle(
      page,
      "plain-baseline-for-default",
    );
    expect(style.borderRadius).toBe("14px");
    expect(style.borderTopWidth).toBe("1px");
    expect(style.boxShadow).not.toBe("none");
    expect(style.boxShadow).not.toBe("");
    expect(style.boxShadow).not.toBe(plainBaseline.boxShadow);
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
    // The plain (non-modern) .met-figure__media base rule resolves
    // borderColor/borderOpacity through the exact same
    // `color-mix(in srgb, <color> calc(<opacity> * 100%), transparent)`
    // formula (Figure.css) - comparing against it verifies the override
    // took effect without hardcoding Chromium's own current color-mix()
    // serialization (CSS Color 4's color() function rather than rgb(),
    // even at 100% - a detail that could change across browser versions).
    await mountFigure(page, "plain-border-color", {
      "border-width": "1",
      "border-color": "rgb(255, 0, 0)",
      "border-opacity": "1",
      caption: "x",
    });

    const modern = await cardComputedStyle(page, "modern-border-color");
    const plain = await mediaComputedStyle(page, "plain-border-color");
    expect(modern.borderTopColor).toBe(plain.borderTopColor);
    // And it genuinely differs from modern's own neutral preset default -
    // the override actually took effect, not just coincidentally equal.
    await mountFigure(page, "modern-default-border-color", {
      variant: "modern",
      caption: "x",
    });
    const modernDefault = await cardComputedStyle(
      page,
      "modern-default-border-color",
    );
    expect(modern.borderTopColor).not.toBe(modernDefault.borderTopColor);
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

  test("modifiers=\"quiet\" wins over modern's own chrome when combined - no outer border/shadow/surface/caption padding/divider, and the media keeps quiet's ordinary (non-square) geometry", async ({
    page,
  }) => {
    await mountFigure(page, "modern-quiet", {
      variant: "modern",
      modifiers: "quiet",
      caption: "x",
    });
    // Plain quiet (no modern) - the ground truth this combination must
    // match, rather than a set of independently-guessed values.
    await mountFigure(page, "quiet-only", {
      modifiers: "quiet",
      caption: "x",
    });

    const modernQuietCard = await cardComputedStyle(page, "modern-quiet");
    const quietOnlyCard = await cardComputedStyle(page, "quiet-only");
    expect(modernQuietCard.borderTopWidth).toBe("0px");
    expect(modernQuietCard.boxShadow).toBe("none");
    expect(modernQuietCard.borderRadius).toBe(quietOnlyCard.borderRadius);
    expect(modernQuietCard.backgroundColor).toBe(quietOnlyCard.backgroundColor);

    const modernQuietMedia = await mediaComputedStyle(page, "modern-quiet");
    const quietOnlyMedia = await mediaComputedStyle(page, "quiet-only");
    // Not forced square (border-radius: 0) by modern's own media rule -
    // matches plain quiet's own (non-zero, generic) media radius exactly.
    expect(modernQuietMedia.borderRadius).toBe(quietOnlyMedia.borderRadius);
    expect(modernQuietMedia.borderRadius).not.toBe("0px");

    const modernQuietCaption = await captionBorders(page, "modern-quiet");
    expect(modernQuietCaption.borderTopWidth).toBe("0px");
    expect(modernQuietCaption.borderBottomWidth).toBe("0px");

    const modernQuietClass = await page.evaluate(() => {
      const fig = document.getElementById("modern-quiet") as HTMLElement;
      return fig.shadowRoot?.querySelector("figure")?.className ?? "";
    });
    expect(modernQuietClass).not.toContain("met-figure--caption-divider");
  });
});

test.describe('<met-figure-grid> variant="modern" - the separate .met-figure-grid-item--modern selector also consumes the override chain', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/figure-grid-slotted.html");
  });

  test('shadow="none" radius="8" on a legacy images[] grid overrides every modern item, with no doubled inner image border', async ({
    page,
  }) => {
    await page.evaluate(
      ({ src }) => {
        const grid = document.createElement("met-figure-grid");
        grid.setAttribute("variant", "modern");
        grid.setAttribute("shadow", "none");
        grid.setAttribute("radius", "8");
        grid.setAttribute(
          "images",
          JSON.stringify([
            { src, alt: "A" },
            { src, alt: "B" },
          ]),
        );
        document.querySelector("#host")?.appendChild(grid);
      },
      { src: IMG },
    );
    await page.waitForFunction(
      () => customElements.get("met-figure-grid") !== undefined,
    );

    const { itemStyle, imgBorderWidth } = await page.evaluate(() => {
      const grid = document.querySelector("met-figure-grid") as HTMLElement;
      const item = grid.shadowRoot?.querySelector(
        ".met-figure-grid-item--modern",
      ) as HTMLElement;
      const img = item.querySelector(
        ".met-figure-grid-item__img",
      ) as HTMLElement;
      const style = getComputedStyle(item);
      return {
        itemStyle: {
          boxShadow: style.boxShadow,
          borderRadius: style.borderTopLeftRadius,
        },
        imgBorderWidth: getComputedStyle(img).borderTopWidth,
      };
    });

    // shadow="none" resolves through SHADOW_PRESETS.none's own all-zero,
    // fully-transparent value (a real, invisible box-shadow declaration),
    // not literally "none" - same Chromium serialization already
    // established in the Figure-level shadow="none" test above.
    expect(itemStyle.boxShadow).toBe("rgba(0, 0, 0, 0) 0px 0px 0px 0px");
    expect(itemStyle.borderRadius).toBe("8px");
    expect(imgBorderWidth).toBe("0px");
  });
});
