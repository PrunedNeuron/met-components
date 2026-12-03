import { expect, test } from "@playwright/test";

test.describe("met-tabs (additional variants)", () => {
  test('variant="pill" renders fully-rounded tabs', async ({ page }) => {
    await page.goto("/tabs.html");
    const tabs = page.locator("met-tabs#pill-tabs");
    await tabs.locator('[role="tablist"]').waitFor();

    const activeTab = tabs.getByRole("tab", { name: "A" });
    const { radius, height } = await activeTab.evaluate((el) => {
      const style = getComputedStyle(el);
      return {
        radius: Number.parseFloat(style.borderTopLeftRadius),
        height: el.getBoundingClientRect().height,
      };
    });
    // A genuine pill shape clamps its own corner radius to (at most) half
    // its own height - browsers cap an over-large `border-radius` request
    // automatically, so "close to height / 2" is the correct signal, not
    // a literal 999px.
    expect(radius).toBeGreaterThanOrEqual(height / 2 - 1);
  });

  test('variant="bordered" gives each tab its own visible outline', async ({
    page,
  }) => {
    await page.goto("/tabs.html");
    const tabs = page.locator("met-tabs#bordered-tabs");
    await tabs.locator('[role="tablist"]').waitFor();

    const activeTab = tabs.getByRole("tab", { name: "A" });
    const style = await activeTab.evaluate((el) => {
      const cs = getComputedStyle(el);
      return { width: cs.borderTopWidth, styleKind: cs.borderTopStyle };
    });
    expect(style.width).not.toBe("0px");
    expect(style.styleKind).toBe("solid");
  });

  test('variant="legacy" gives the active tab a bold, primary-colored background and the inactive tab a lighter background at medium weight', async ({
    page,
  }) => {
    await page.goto("/tabs.html");
    const tabs = page.locator("met-tabs#legacy-tabs");
    await tabs.locator('[role="tablist"]').waitFor();

    const activeTab = tabs.getByRole("tab", { name: "A" });
    const inactiveTab = tabs.getByRole("tab", { name: "B" });
    await expect(activeTab).toHaveAttribute("aria-selected", "true");
    await expect(inactiveTab).toHaveAttribute("aria-selected", "false");

    const [activeStyle, inactiveStyle] = await Promise.all([
      activeTab.evaluate((el) => {
        const cs = getComputedStyle(el);
        return { bg: cs.backgroundColor, weight: cs.fontWeight };
      }),
      inactiveTab.evaluate((el) => {
        const cs = getComputedStyle(el);
        return { bg: cs.backgroundColor, weight: cs.fontWeight };
      }),
    ]);
    // The active tab's own background differs from the inactive tab's -
    // primary-colored vs. the light `#f8f9fa` fallback - and only the
    // active tab goes bold (TABS.md brief's legacy-only font-weight rule).
    expect(activeStyle.bg).not.toBe(inactiveStyle.bg);
    expect(Number(activeStyle.weight)).toBeGreaterThan(
      Number(inactiveStyle.weight),
    );
  });

  test('variant="legacy" with overflow="wrap" wraps the tab strip onto multiple rows in a narrow container', async ({
    page,
  }) => {
    await page.goto("/tabs.html");
    const tabs = page.locator("met-tabs#legacy-wrap-tabs");
    const tablist = tabs.locator('[role="tablist"]');
    await tablist.waitFor();

    const wrapped = await tablist.evaluate((el) => {
      const style = getComputedStyle(el);
      return style.flexWrap === "wrap";
    });
    expect(wrapped).toBe(true);

    const [firstBox, lastBox] = await Promise.all([
      tabs.getByRole("tab").first().boundingBox(),
      tabs.getByRole("tab").last().boundingBox(),
    ]);
    expect(firstBox).not.toBeNull();
    expect(lastBox).not.toBeNull();
    // Genuinely wrapped onto a later row, not merely overflowing off-screen.
    expect(lastBox?.y ?? 0).toBeGreaterThan((firstBox?.y ?? 0) + 5);
  });
});

test.describe("met-tabs (vertical orientation)", () => {
  test("renders a side tab column with aria-orientation=vertical, stacked top-to-bottom", async ({
    page,
  }) => {
    await page.goto("/tabs.html");
    const tabs = page.locator("met-tabs#vertical-tabs");
    const tablist = tabs.locator('[role="tablist"]');
    await tablist.waitFor();

    await expect(tablist).toHaveAttribute("aria-orientation", "vertical");

    const first = tabs.getByRole("tab", { name: "Abstract" });
    const second = tabs.getByRole("tab", { name: "Final Report 2026" });
    const [firstBox, secondBox] = await Promise.all([
      first.boundingBox(),
      second.boundingBox(),
    ]);
    expect(firstBox).not.toBeNull();
    expect(secondBox).not.toBeNull();
    // A vertical column: roughly the same horizontal position, the second
    // tab strictly below the first.
    expect(Math.abs((firstBox?.x ?? 0) - (secondBox?.x ?? 0))).toBeLessThan(2);
    expect(secondBox?.y ?? 0).toBeGreaterThan(firstBox?.y ?? 0);
  });

  test("panel content sits beside (not below) the vertical tab column", async ({
    page,
  }) => {
    await page.goto("/tabs.html");
    const tabs = page.locator("met-tabs#vertical-tabs");
    await tabs.locator('[role="tablist"]').waitFor();

    const tablistBox = await tabs.locator('[role="tablist"]').boundingBox();
    const panelBox = await page.locator("met-tab#v-a").boundingBox();
    expect(tablistBox).not.toBeNull();
    expect(panelBox).not.toBeNull();
    // The panel starts to the right of (greater x than) the tab column,
    // and roughly at the same vertical position - a row layout, not a
    // column one.
    expect(panelBox?.x ?? 0).toBeGreaterThan(
      (tablistBox?.x ?? 0) + (tablistBox?.width ?? 0) - 5,
    );
  });

  test("ArrowDown/ArrowUp move roving focus in vertical orientation; ArrowLeft/ArrowRight do not", async ({
    page,
  }) => {
    await page.goto("/tabs.html");
    const tabs = page.locator("met-tabs#vertical-tabs");
    await tabs.locator('[role="tablist"]').waitFor();

    const firstTab = tabs.getByRole("tab", { name: "Abstract" });
    await firstTab.focus();

    await page.keyboard.press("ArrowRight");
    await expect(firstTab).toHaveAttribute("aria-selected", "true");

    await page.keyboard.press("ArrowDown");
    await expect(
      tabs.getByRole("tab", { name: "Final Report 2026" }),
    ).toHaveAttribute("aria-selected", "true");

    await page.keyboard.press("ArrowUp");
    await expect(firstTab).toHaveAttribute("aria-selected", "true");
  });

  test("disabled tabs are still skipped by Up/Down in vertical orientation", async ({
    page,
  }) => {
    await page.goto("/tabs.html");
    const tabs = page.locator("met-tabs#vertical-tabs");
    await tabs.locator('[role="tablist"]').waitFor();

    await tabs.getByRole("tab", { name: "2025" }).focus();
    await page.keyboard.press("ArrowDown");
    // "2024" is disabled and loop=true (the default) - Down from the last
    // enabled tab wraps back to the first, skipping the disabled one.
    await expect(tabs.getByRole("tab", { name: "Abstract" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
  });

  test("shows edge scroll controls only when the vertical column genuinely overflows its constrained height, and scrolling reveals the rest", async ({
    page,
  }) => {
    await page.goto("/tabs.html");
    const tabs = page.locator("met-tabs#vertical-overflow-tabs");
    await tabs.locator('[role="tablist"]').waitFor();

    await expect(tabs.locator('[part~="scroll-end"]')).toBeVisible();
    await expect(
      tabs.getByRole("tab", { name: "August" }),
    ).not.toBeInViewport();
    // The column scrolls within the component's own height - it never
    // grows past it (a regression once the strip got its own box).
    const heights = await tabs.evaluate((el) => {
      const shadow = el.shadowRoot as ShadowRoot;
      return {
        scroller: (shadow.querySelector(".met-tabs__scroller") as HTMLElement)
          .clientHeight,
        wrapper: (shadow.querySelector(".met-tabs__wrapper") as HTMLElement)
          .clientHeight,
      };
    });
    expect(heights.scroller).toBeLessThanOrEqual(heights.wrapper);

    // Two clicks, not one - the compact edge controls now reserve real
    // scrollable clearance at both ends of the column (so a floating
    // chevron never sits on top of a tab's own label), which genuinely
    // lengthens `scrollHeight`; a single 80%-of-viewport click no longer
    // reaches this far-down a target on its own.
    // Two clicks, not one - the compact edge controls now reserve real
    // scrollable clearance at both ends of the column, which genuinely
    // lengthens `scrollHeight`; a single 80%-of-viewport click no longer
    // reaches this far-down a target on its own. Waited between clicks so
    // the second click's own scroll delta is computed from the FIRST
    // click's already-settled (not still-animating) position.
    await tabs.locator('[part~="scroll-end"]').click();
    await expect
      .poll(() =>
        tabs.evaluate(
          (el) =>
            (el.shadowRoot?.querySelector(".met-tabs__scroller") as HTMLElement)
              ?.scrollTop,
        ),
      )
      .toBeGreaterThan(0);
    await tabs.locator('[part~="scroll-end"]').click();
    await expect(tabs.getByRole("tab", { name: "August" })).toBeInViewport({
      timeout: 5000,
    });
  });

  test("no horizontal page overflow in vertical orientation with a narrow container and a long label - the label wraps instead", async ({
    page,
  }) => {
    await page.goto("/tabs.html");
    const tabs = page.locator("met-tabs#vertical-narrow-tabs");
    await tabs.locator('[role="tablist"]').waitFor();

    const hasOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1,
    );
    expect(hasOverflow).toBe(false);

    // The long label genuinely wraps onto more than one line now (not
    // merely "not ellipsized") - `getClientRects()` on the label SPAN
    // ITSELF would report just one rect regardless (it's `inline-block`,
    // a single atomic box from the outside); a `Range` over its text
    // content reports one rect per actual visual line instead.
    const longLabelButton = tabs.getByRole("tab", {
      name: "An exceptionally long tab label that genuinely will not fit on one line at any reasonable width",
    });
    const lineCount = await longLabelButton.evaluate((el) => {
      const span = el.querySelector("span");
      if (!span) return 0;
      const range = document.createRange();
      range.selectNodeContents(span);
      return range.getClientRects().length;
    });
    expect(lineCount).toBeGreaterThan(1);
  });

  test("collapses to a top tab bar (panel stacked below, not beside) once the container is narrower than the responsive breakpoint", async ({
    page,
  }) => {
    await page.goto("/tabs.html");
    const tabs = page.locator("met-tabs#vertical-collapsed-tabs");
    await tabs.locator('[role="tablist"]').waitFor();

    const tablistBox = await tabs.locator('[role="tablist"]').boundingBox();
    const panelBox = await page.locator("met-tab#vc-a").boundingBox();
    expect(tablistBox).not.toBeNull();
    expect(panelBox).not.toBeNull();
    // A side-column layout would put the panel to the RIGHT of the tab
    // list at roughly the same vertical position; the collapsed/top-bar
    // layout instead puts the panel BELOW it, spanning back to the same
    // inline start - the opposite of the "vertical orientation" side-
    // column test above at a wide container.
    expect(panelBox?.y ?? 0).toBeGreaterThanOrEqual(
      (tablistBox?.y ?? 0) + (tablistBox?.height ?? 0) - 2,
    );

    // Still fully functional in the collapsed layout - clicking a tab
    // still switches panels correctly.
    await tabs.getByRole("tab", { name: "2025" }).click();
    await expect(page.locator("met-tab#vc-b")).toBeVisible();
    await expect(page.locator("met-tab#vc-a")).toBeHidden();
  });
});

test.describe("met-tabs (modern variants and strip options)", () => {
  test('variant="segmented" raises the active tab as a chip on a recessed track', async ({
    page,
  }) => {
    await page.goto("/tabs.html");
    const tabs = page.locator("met-tabs#segmented-tabs");
    await tabs.locator('[role="tablist"]').waitFor();
    const track = await tabs.locator('[role="tablist"]').evaluate((el) => {
      const cs = getComputedStyle(el);
      return { bg: cs.backgroundColor, divider: cs.borderBottomWidth };
    });
    expect(track.bg).not.toBe("rgba(0, 0, 0, 0)");
    expect(track.divider).toBe("0px");
    const active = await tabs
      .getByRole("tab", { name: "Alpha" })
      .evaluate((el) => getComputedStyle(el).boxShadow);
    expect(active).not.toBe("none");
  });

  test('variant="solid" fills the active tab and keeps the inactive one transparent', async ({
    page,
  }) => {
    await page.goto("/tabs.html");
    const tabs = page.locator("met-tabs#solid-tabs");
    await tabs.locator('[role="tablist"]').waitFor();
    const bg = (name: string) =>
      tabs
        .getByRole("tab", { name })
        .evaluate((el) => getComputedStyle(el).backgroundColor);
    expect(await bg("Alpha")).not.toBe("rgba(0, 0, 0, 0)");
    expect(await bg("Beta")).toBe("rgba(0, 0, 0, 0)");
    await expect(tabs.getByRole("tab", { name: "Alpha" })).toHaveCSS(
      "color",
      "rgb(255, 255, 255)",
    );
  });

  test("every variant keeps the label font-weight identical active/inactive", async ({
    page,
  }) => {
    await page.goto("/tabs.html");
    for (const v of ["segmented", "enclosed", "solid", "overline", "glass"]) {
      const tabs = page.locator(`met-tabs#${v}-tabs`);
      await tabs.locator('[role="tablist"]').waitFor();
      const weight = (name: string) =>
        tabs
          .getByRole("tab", { name })
          .evaluate((el) => getComputedStyle(el).fontWeight);
      expect(await weight("Alpha"), v).toBe(await weight("Beta"));
    }
  });

  test("align/size/divider/accent and a tab badge/hint apply", async ({
    page,
  }) => {
    await page.goto("/tabs.html");
    const tabs = page.locator("met-tabs#options-tabs");
    const tablist = tabs.locator('[role="tablist"]');
    await tablist.waitFor();
    await expect(tablist).toHaveCSS("justify-content", /center/);
    await expect(tablist).toHaveCSS("border-bottom-width", "0px");
    // `align` positions the tabs only - never the panel text (the legacy
    // HTML `align` presentational hint is neutralized).
    await expect(page.locator("met-tab#opt-a")).not.toHaveCSS(
      "text-align",
      "center",
    );
    const results = tabs.getByRole("tab", { name: "Results 3" });
    await expect(results).toHaveAttribute("title", "Three new results");
    // accent: #0f766e -> the active label uses it, mixed 80% with black
    // for AA contrast on the tinted fill (Chromium serializes the
    // color-mix() result as `color(srgb ...)`: 12/255, 94.4/255, 88/255)
    await expect(results).toHaveCSS(
      "color",
      /rgb\(12, 94, 88\)|color\(srgb 0\.047\d* 0\.370\d* 0\.345\d*\)/,
    );
    const sizes = await page.evaluate(() => {
      const host = document.querySelector("met-tabs#options-tabs");
      const tab = host?.shadowRoot?.querySelector<HTMLElement>("[role=tab]");
      return {
        tab: Number.parseFloat(getComputedStyle(tab as Element).fontSize),
        host: Number.parseFloat(getComputedStyle(host as Element).fontSize),
      };
    });
    expect(sizes.tab).toBeGreaterThan(sizes.host);
  });

  test("sticky keeps the strip pinned while its long panel scrolls", async ({
    page,
  }) => {
    await page.goto("/tabs.html");
    const tabs = page.locator("met-tabs#sticky-tabs");
    await tabs.locator('[role="tablist"]').waitFor();
    await tabs.evaluate((el) =>
      window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY + 600),
    );
    // Pinned at the viewport top plus the docked strip's air
    // (`--met-tabs-stuck-inset`, a registered length, so it reads in px).
    const { top, inset } = await tabs.evaluate((el) => ({
      top:
        el.shadowRoot
          ?.querySelector('[part="scroller"]')
          ?.getBoundingClientRect().top ?? -1,
      inset: Number.parseFloat(
        getComputedStyle(el).getPropertyValue(
          "--met-tabs-stuck-inset-resolved",
        ),
      ),
    }));
    expect(inset).toBeGreaterThan(0);
    expect(Math.abs(top - inset)).toBeLessThan(2);
  });

  test("the default slide transition is directional", async ({ page }) => {
    await page.goto("/tabs.html");
    const tabs = page.locator("met-tabs#segmented-tabs");
    await tabs.locator('[role="tablist"]').waitFor();
    const direction = () =>
      tabs.evaluate(
        (el) =>
          el.shadowRoot
            ?.querySelector(".met-tabs__wrapper")
            ?.getAttribute("data-direction") ?? null,
      );
    await tabs.getByRole("tab", { name: "Beta" }).click();
    expect(await direction()).toBe("forward");
    await tabs.getByRole("tab", { name: "Alpha" }).click();
    expect(await direction()).toBe("backward");
  });
});

test.describe("met-tabs (sticky strip with scroll controls)", () => {
  test("the scroll control sticks with the strip and stays clickable above its backdrop", async ({
    page,
  }) => {
    await page.goto("/tabs.html");
    const tabs = page.locator("met-tabs#sticky-overflow-tabs");
    await tabs.locator('[role="tablist"]').waitFor();
    const end = tabs.locator('[part="scroll-end"]');
    await expect(end).toBeVisible();
    await tabs.evaluate((el) =>
      window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY + 900),
    );
    const geometry = await tabs.evaluate((el) => {
      const root = el.shadowRoot as ShadowRoot;
      const scroller = root
        .querySelector('[part="scroller"]')
        ?.getBoundingClientRect();
      const control = root.querySelector('[part="scroll-end"]') as HTMLElement;
      const box = control.getBoundingClientRect();
      const hit = root.elementFromPoint(
        box.left + box.width / 2,
        box.top + box.height / 2,
      );
      return {
        inset: Number.parseFloat(
          getComputedStyle(el).getPropertyValue(
            "--met-tabs-stuck-inset-resolved",
          ),
        ),
        scrollerTop: scroller?.top ?? -1,
        scrollerBottom: scroller?.bottom ?? -1,
        controlCenter: box.top + box.height / 2,
        onTop: hit === control || control.contains(hit),
      };
    });
    // The strip is pinned at the viewport top (plus its docked air)...
    expect(Math.abs(geometry.scrollerTop - geometry.inset)).toBeLessThan(2);
    // ...the control moved with it (centered on the strip)...
    expect(geometry.controlCenter).toBeGreaterThan(geometry.scrollerTop);
    expect(geometry.controlCenter).toBeLessThan(geometry.scrollerBottom);
    // ...and nothing (the sticky backdrop) covers it.
    expect(geometry.onTop).toBe(true);
    const before = await tabs
      .locator('[part="scroller"]')
      .evaluate((el) => el.scrollLeft);
    await end.click();
    await expect
      .poll(() =>
        tabs.locator('[part="scroller"]').evaluate((el) => el.scrollLeft),
      )
      .toBeGreaterThan(before);
  });
});

test.describe("met-tabs (ignored tabs)", () => {
  test("an ignored tab has no button and its panel is never shown; a disabled one stays visible but unusable", async ({
    page,
  }) => {
    await page.goto("/tabs.html");
    const tabs = page.locator("met-tabs#ignored-tabs");
    await tabs.locator('[role="tablist"]').waitFor();
    await expect(tabs.getByRole("tab")).toHaveCount(2);
    await expect(tabs.getByRole("tab", { name: "Draft" })).toHaveCount(0);
    await expect(tabs.getByRole("tab", { name: "Greyed" })).toBeDisabled();
    await expect(page.locator("met-tab#ig-b")).toBeHidden();
    // Un-ignoring brings it back live.
    await page
      .locator("met-tab#ig-b")
      .evaluate((el) => el.removeAttribute("ignored"));
    await expect(tabs.getByRole("tab", { name: "Draft" })).toBeVisible();
    await tabs.getByRole("tab", { name: "Draft" }).click();
    await expect(page.locator("met-tab#ig-b")).toBeVisible();
  });
});

test.describe("keyboard: modifiers, reading direction, collapsed vertical strip", () => {
  test("modified arrow keys are left to the browser (Alt+Left is Back)", async ({
    page,
  }) => {
    await page.goto("/tabs.html");
    const tabs = page.locator("met-tabs#vertical-tabs");
    await tabs.locator('[role="tablist"]').waitFor();
    const first = tabs.getByRole("tab", { name: "Abstract" });
    await first.focus();
    for (const key of ["Alt+ArrowDown", "Control+ArrowDown", "Meta+End"]) {
      await page.keyboard.press(key);
      await expect(first).toHaveAttribute("aria-selected", "true");
    }
  });

  test("in a right-to-left page, ArrowLeft moves to the next tab", async ({
    page,
  }) => {
    await page.goto("/tabs.html");
    const tabs = page.locator("met-tabs").first();
    await tabs.locator('[role="tablist"]').waitFor();
    await tabs.evaluate((el) => el.setAttribute("dir", "rtl"));
    const all = tabs.getByRole("tab");
    await all.first().focus();
    await page.keyboard.press("ArrowLeft");
    await expect(all.nth(1)).toBeFocused();
    await page.keyboard.press("ArrowRight");
    await expect(all.first()).toBeFocused();
  });

  test("a vertical tablist drawn as a horizontal strip (narrow container) also takes Left/Right", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 400, height: 800 });
    await page.goto("/tabs.html");
    const tabs = page.locator("met-tabs#vertical-tabs");
    await tabs.locator('[role="tablist"]').waitFor();
    const first = tabs.getByRole("tab", { name: "Abstract" });
    await first.focus();
    await page.keyboard.press("ArrowRight");
    await expect(first).not.toBeFocused();
    await page.keyboard.press("ArrowLeft");
    await expect(first).toBeFocused();
  });
});

test("right-to-left: the edge chevron points toward the hidden tabs and the edge mask fades that side", async ({
  page,
}) => {
  // Regression: Tabs.css used :dir(rtl), which the build lowers to
  // :lang(...) selectors that never match a dir="rtl" attribute.
  await page.goto("/tabs.html");
  const tabs = page.locator("met-tabs#rtl-overflow-tabs");
  await tabs.locator('[role="tablist"]').waitFor();
  const state = await tabs.evaluate((el) => {
    const shadow = el.shadowRoot as ShadowRoot;
    const wrapper = shadow.querySelector(".met-tabs__wrapper") as Element;
    const scroller = shadow.querySelector(".met-tabs__scroller") as Element;
    const svg = shadow.querySelector('[part~="scroll-end"] svg') as Element;
    return {
      rtl: wrapper.hasAttribute("data-rtl"),
      mask: getComputedStyle(scroller).maskImage,
      flip: getComputedStyle(svg).transform,
    };
  });
  expect(state.rtl).toBe(true);
  expect(state.mask).toContain("to left");
  // scaleX(-1): the end chevron points left, toward the hidden tabs.
  expect(state.flip).toBe("matrix(-1, 0, 0, 1, 0, 0)");
});
