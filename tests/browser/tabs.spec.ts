import { expect, test } from "@playwright/test";

/** A real touch-capable browser context - Chromium derives `(hover: none)`/
 * `(pointer: coarse)` from `hasTouch`, a genuine capability-query match
 * (not a viewport/device-width check), matching Tabs.css's own suppression
 * rule exactly. */
async function newTouchPage(
  browser: import("@playwright/test").Browser,
): Promise<{
  page: import("@playwright/test").Page;
  context: import("@playwright/test").BrowserContext;
}> {
  const context = await browser.newContext({ hasTouch: true });
  const page = await context.newPage();
  return { page, context };
}

test.describe("met-tabs (core enhancement)", () => {
  test("pointer click selects a tab and reveals its panel", async ({
    page,
  }) => {
    await page.goto("/tabs.html");
    const tabs = page.locator("met-tabs#tabs");
    await tabs.locator('[role="tablist"]').waitFor();

    await tabs.getByRole("tab", { name: "Final Report 2026" }).click();

    await expect(page.locator("met-tab#final-report-2026")).toBeVisible();
    await expect(page.locator("met-tab#abstract")).toBeHidden();
    await expect(
      tabs.getByRole("tab", { name: "Final Report 2026" }),
    ).toHaveAttribute("aria-selected", "true");
  });

  test("ARIA relationships: tablist/tab/tabpanel roles and roving tabindex", async ({
    page,
  }) => {
    await page.goto("/tabs.html");
    const tabs = page.locator("met-tabs#tabs");
    await tabs.locator('[role="tablist"]').waitFor();

    await expect(tabs.locator('[role="tablist"]')).toHaveAttribute(
      "aria-label",
      "CORSIPP project reports",
    );
    const activeTab = tabs.getByRole("tab", { name: "Abstract" });
    await expect(activeTab).toHaveAttribute("tabindex", "0");
    await expect(
      tabs.getByRole("tab", { name: "Final Report 2026" }),
    ).toHaveAttribute("tabindex", "-1");

    await expect(page.locator("met-tab#abstract")).toHaveAttribute(
      "role",
      "tabpanel",
    );
  });

  test("disabled tabs are skipped by keyboard navigation and carry the native disabled attribute", async ({
    page,
  }) => {
    await page.goto("/tabs.html");
    const tabs = page.locator("met-tabs#tabs");
    await tabs.locator('[role="tablist"]').waitFor();

    const disabledTab = tabs.getByRole("tab", { name: "2024" });
    await expect(disabledTab).toBeDisabled();

    // Arrow from the last enabled tab (2025) wraps back to the first
    // (Abstract), skipping the disabled 2024 tab entirely.
    await tabs.getByRole("tab", { name: "Abstract" }).click();
    await tabs.getByRole("tab", { name: "Abstract" }).focus();
    await page.keyboard.press("ArrowLeft");
    await expect(tabs.getByRole("tab", { name: "2025" })).toBeFocused();
  });

  test("keyboard: ArrowRight/Home/End move focus and activate immediately (activation=auto, the default)", async ({
    page,
  }) => {
    await page.goto("/tabs.html");
    const tabs = page.locator("met-tabs#tabs");
    await tabs.locator('[role="tablist"]').waitFor();

    await tabs.getByRole("tab", { name: "Abstract" }).focus();
    await page.keyboard.press("ArrowRight");
    await expect(
      tabs.getByRole("tab", { name: "Final Report 2026" }),
    ).toBeFocused();
    await expect(page.locator("met-tab#final-report-2026")).toBeVisible();

    await page.keyboard.press("End");
    await expect(tabs.getByRole("tab", { name: "2025" })).toBeFocused();
    await expect(page.locator('met-tab[id="2025"]')).toBeVisible();

    await page.keyboard.press("Home");
    await expect(tabs.getByRole("tab", { name: "Abstract" })).toBeFocused();
    await expect(page.locator("met-tab#abstract")).toBeVisible();
  });

  test("keyboard: loop=false stops at the ends instead of wrapping", async ({
    page,
  }) => {
    await page.goto("/tabs.html");
    const tabs = page.locator("met-tabs#no-loop-tabs");
    await tabs.locator('[role="tablist"]').waitFor();

    await tabs.getByRole("tab", { name: "A" }).focus();
    await page.keyboard.press("ArrowLeft");
    await expect(tabs.getByRole("tab", { name: "A" })).toBeFocused();

    await tabs.getByRole("tab", { name: "C" }).focus();
    await page.keyboard.press("ArrowRight");
    await expect(tabs.getByRole("tab", { name: "C" })).toBeFocused();
  });

  test("manual activation: arrow keys move focus without activating, Enter/Space activates", async ({
    page,
  }) => {
    await page.goto("/tabs.html");
    const tabs = page.locator("met-tabs#manual-tabs");
    await tabs.locator('[role="tablist"]').waitFor();

    await tabs.getByRole("tab", { name: "A" }).focus();
    await page.keyboard.press("ArrowRight");
    await expect(tabs.getByRole("tab", { name: "B" })).toBeFocused();
    // Not yet activated - still on A's panel.
    await expect(page.locator("met-tab#m-a")).toBeVisible();
    await expect(page.locator("met-tab#m-b")).toBeHidden();

    await page.keyboard.press("Enter");
    await expect(page.locator("met-tab#m-b")).toBeVisible();
    await expect(page.locator("met-tab#m-a")).toBeHidden();
  });

  test("met-tabs-change fires with the right detail on a genuine change, crosses the shadow boundary (composed: true), and never duplicates on a no-op re-selection", async ({
    page,
  }) => {
    await page.goto("/tabs.html");
    const tabsHandle = page.locator("met-tabs#tabs");
    await tabsHandle.locator('[role="tablist"]').waitFor();

    await page.evaluate(() => {
      const el = document.querySelector("met-tabs#tabs") as HTMLElement;
      (window as unknown as { __log: unknown[] }).__log = [];
      const log = (window as unknown as { __log: unknown[] }).__log;
      el.addEventListener("met-tabs-change", (e) =>
        log.push((e as CustomEvent).detail),
      );
      document.addEventListener("met-tabs-change", () =>
        log.push("doc-heard-it"),
      );
    });

    await tabsHandle.getByRole("tab", { name: "2025" }).click();
    await expect
      .poll(() =>
        page.evaluate(() => (window as unknown as { __log: unknown[] }).__log),
      )
      .toContainEqual({
        active: "2025",
        previous: "abstract",
        source: "pointer",
      });
    await expect
      .poll(() =>
        page.evaluate(() => (window as unknown as { __log: unknown[] }).__log),
      )
      .toContain("doc-heard-it");

    // Re-clicking the same, already-active tab is a no-op - no second event.
    await tabsHandle.getByRole("tab", { name: "2025" }).click();
    const log = await page.evaluate(
      () => (window as unknown as { __log: unknown[] }).__log,
    );
    expect(log.filter((entry) => entry === "doc-heard-it")).toHaveLength(1);
  });

  test("the active property and activate() method use the normal state path", async ({
    page,
  }) => {
    await page.goto("/tabs.html");
    const tabs = page.locator("met-tabs#tabs");
    await tabs.locator('[role="tablist"]').waitFor();

    await page.evaluate(() => {
      const el = document.querySelector("met-tabs#tabs") as HTMLElement & {
        active?: string;
        activate?: (id: string) => void;
      };
      el.active = "2025";
    });

    await expect(page.locator('met-tab[id="2025"]')).toBeVisible();
    await expect(tabs.getByRole("tab", { name: "2025" })).toHaveAttribute(
      "aria-selected",
      "true",
    );

    await page.evaluate(() => {
      const el = document.querySelector("met-tabs#tabs") as HTMLElement & {
        active?: string;
        activate?: (id: string) => void;
      };
      el.active = "abstract";
    });
    await expect(page.locator("met-tab#abstract")).toBeVisible();

    await page.evaluate(() => {
      const el = document.querySelector("met-tabs#tabs") as HTMLElement & {
        activate?: (id: string) => void;
      };
      el.activate?.("2025");
    });
    await expect(page.locator('met-tab[id="2025"]')).toBeVisible();
    await expect(tabs.getByRole("tab", { name: "2025" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
  });

  test("dynamically added <met-tab> children are picked up live", async ({
    page,
  }) => {
    await page.goto("/tabs.html");
    const tabs = page.locator("met-tabs#second-tabs");
    await tabs.locator('[role="tablist"]').waitFor();
    await expect(tabs.getByRole("tab")).toHaveCount(2);

    await page.evaluate(() => {
      const el = document.querySelector("met-tabs#second-tabs") as HTMLElement;
      const tab = document.createElement("met-tab");
      tab.id = "s-z";
      tab.setAttribute("label", "Z");
      tab.innerHTML =
        "<h3 data-met-tab-fallback-heading>Z</h3><p>Z content.</p>";
      el.appendChild(tab);
    });

    await expect(tabs.getByRole("tab")).toHaveCount(3);
    await expect(tabs.getByRole("tab", { name: "Z" })).toBeVisible();
  });

  test("keyboard navigation on one instance does not affect a second, independent instance", async ({
    page,
  }) => {
    await page.goto("/tabs.html");
    const first = page.locator("met-tabs#tabs");
    const second = page.locator("met-tabs#second-tabs");
    await first.locator('[role="tablist"]').waitFor();
    await second.locator('[role="tablist"]').waitFor();

    await first.getByRole("tab", { name: "Abstract" }).focus();
    await page.keyboard.press("ArrowRight");

    // The second instance's own selection is completely untouched.
    await expect(second.getByRole("tab", { name: "X" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
  });

  test("a page dynamically inserting a whole <met-tabs> block still upgrades via the existing bootstrap loader", async ({
    page,
  }) => {
    await page.goto("/tabs.html");
    await page.evaluate(() => {
      const el = document.createElement("met-tabs");
      el.id = "dynamic-tabs";
      el.setAttribute("label", "Dynamically inserted");
      el.innerHTML =
        '<met-tab id="d-a" label="A"><h3 data-met-tab-fallback-heading>A</h3><p>A.</p></met-tab>' +
        '<met-tab id="d-b" label="B"><h3 data-met-tab-fallback-heading>B</h3><p>B.</p></met-tab>';
      document.body.appendChild(el);
    });

    await expect(
      page.locator("met-tabs#dynamic-tabs [role='tablist']"),
    ).toBeVisible();
  });
});

test.describe("met-tabs (responsive/overflow)", () => {
  test("shows edge scroll controls only when the strip genuinely overflows, and scrolling reveals the rest", async ({
    page,
  }) => {
    await page.goto("/tabs.html");
    const tabs = page.locator("met-tabs#overflow-tabs");
    await tabs.locator('[role="tablist"]').waitFor();

    await expect(tabs.locator('[part~="scroll-end"]')).toBeVisible();
    // The start control is entirely ABSENT at the very start of the strip
    // - never a visible-but-disabled bar (TABS.md's own compact-chevron
    // treatment: directional availability gates rendering itself).
    await expect(tabs.locator('[part~="scroll-start"]')).toHaveCount(0);

    await tabs.locator('[part~="scroll-end"]').click();
    await expect
      .poll(async () =>
        tabs.evaluate(
          (el) =>
            (el.shadowRoot?.querySelector(".met-tabs__scroller") as HTMLElement)
              ?.scrollLeft,
        ),
      )
      .toBeGreaterThan(0);
    // Having scrolled away from the very start, the start control now
    // appears too.
    await expect(tabs.locator('[part~="scroll-start"]')).toBeVisible();
    // One click scrolls 80% of the strip's width, which here is more than
    // its whole overflow, so the strip ends up at its end and the end
    // control goes away once the smooth scroll lands. The middle of the
    // strip is therefore set directly (the controls follow scroll events),
    // rather than caught mid-animation: both controls present there.
    await expect(tabs.locator('[part~="scroll-end"]')).toHaveCount(0);
    await tabs.evaluate((el) => {
      const scroller = el.shadowRoot?.querySelector(
        ".met-tabs__scroller",
      ) as HTMLElement;
      scroller.scrollTo({
        left: (scroller.scrollWidth - scroller.clientWidth) / 2,
        behavior: "instant",
      });
    });
    await expect(tabs.locator('[part~="scroll-start"]')).toBeVisible();
    await expect(tabs.locator('[part~="scroll-end"]')).toBeVisible();

    // Each visible control sits ON the strip it scrolls (vertically
    // centered on it - not on the whole component, which used to place
    // the chevron below the strip, or in the middle of a tall panel), and
    // never on top of a readable half of a tab: the reserved clearance is
    // padding inside the scroll area, so mid-scroll a tab does slide
    // underneath the raised chevron - with no fade or mask over the tabs.
    const geometry = await tabs.evaluate((el) => {
      const shadow = el.shadowRoot as ShadowRoot;
      const scroller = shadow.querySelector(
        ".met-tabs__scroller",
      ) as HTMLElement;
      const s = scroller.getBoundingClientRect();
      const mask = getComputedStyle(scroller).maskImage;
      return {
        mask,
        controls: [
          shadow.querySelector('[part~="scroll-start"]'),
          shadow.querySelector('[part~="scroll-end"]'),
        ].map((control) => {
          if (!control) return null;
          const c = control.getBoundingClientRect();
          return {
            centeredOnStrip:
              Math.abs((c.top + c.bottom) / 2 - (s.top + s.bottom) / 2) <= 1,
            // At its own end of the strip (the 2rem chevron plus its
            // own 4px inset).
            atStripEnd: c.left - s.left <= 40 || s.right - c.right <= 40,
          };
        }),
      };
    });
    expect(geometry.mask).toBe("none");
    for (const control of geometry.controls) {
      expect(control).not.toBeNull();
      expect(control?.centeredOnStrip).toBe(true);
      expect(control?.atStripEnd).toBe(true);
    }
  });

  test("touch/coarse-pointer: explicit chevrons stay suppressed even when overflowing, but the strip still scrolls", async ({
    browser,
  }) => {
    const { page, context } = await newTouchPage(browser);
    try {
      await page.goto("/tabs.html");
      const tabs = page.locator("met-tabs#overflow-tabs");
      await tabs.locator('[role="tablist"]').waitFor();

      // No VISIBLE chevrons at all under a coarse pointer - the button
      // still renders (JS gates it on `canScroll*`/`scrollControls`
      // alone, independent of pointer type), only Tabs.css's own
      // `(hover: none), (pointer: coarse)` rule hides it, so this checks
      // visibility, not DOM presence (see the "shows edge scroll
      // controls..." test above for the fine-pointer, present-and-visible
      // case on this exact strip).
      await expect(tabs.locator('[part~="scroll-end"]')).toBeHidden();

      // Native scrolling itself is completely untouched - only the
      // explicit button affordance disappears.
      const scrolled = await tabs.evaluate((el) => {
        const scroller = el.shadowRoot?.querySelector(
          ".met-tabs__scroller",
        ) as HTMLElement;
        scroller.scrollLeft = 40;
        return scroller.scrollLeft > 0;
      });
      expect(scrolled).toBe(true);
    } finally {
      await context.close();
    }
  });

  test("a non-overflowing tab strip shows no edge controls at all", async ({
    page,
  }) => {
    await page.goto("/tabs.html");
    const tabs = page.locator("met-tabs#tabs");
    await tabs.locator('[role="tablist"]').waitFor();

    await expect(tabs.locator('[part~="scroll-start"]')).toHaveCount(0);
    await expect(tabs.locator('[part~="scroll-end"]')).toHaveCount(0);
  });

  test('scroll-controls="never" never shows explicit chevrons, even overflowing', async ({
    page,
  }) => {
    await page.goto("/tabs.html");
    const tabs = page.locator("met-tabs#overflow-tabs");
    await tabs.evaluate((el) => {
      (el as HTMLElement).setAttribute("scroll-controls", "never");
    });
    await tabs.locator('[role="tablist"]').waitFor();
    await expect(tabs.locator('[part~="scroll-start"]')).toHaveCount(0);
    await expect(tabs.locator('[part~="scroll-end"]')).toHaveCount(0);
    // The strip itself remains genuinely scrollable (never disabled) even
    // with no explicit control shown.
    const scrolled = await tabs.evaluate((el) => {
      const scroller = el.shadowRoot?.querySelector(
        ".met-tabs__scroller",
      ) as HTMLElement;
      scroller.scrollLeft = 40;
      return scroller.scrollLeft > 0;
    });
    expect(scrolled).toBe(true);
  });

  test("no horizontal page overflow at a narrow (320-360px) container width", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    await page.goto("/tabs.html");
    const tabs = page.locator("met-tabs#overflow-tabs");
    await tabs.locator('[role="tablist"]').waitFor();

    const overflowX = await page.evaluate(
      () =>
        document.documentElement.scrollWidth >
        document.documentElement.clientWidth,
    );
    expect(overflowX).toBe(false);
  });

  test("an exceptionally long tab label remains fully readable, never truncated", async ({
    page,
  }) => {
    await page.goto("/tabs.html");
    const tabs = page.locator("met-tabs#long-label-tabs");
    await tabs.locator('[role="tablist"]').waitFor();

    const longLabelButton = tabs.getByRole("tab", {
      name: "An exceptionally long tab label that genuinely will not fit on one line at any reasonable width",
    });
    await expect(longLabelButton).toBeVisible();
    const overflowsWithEllipsis = await longLabelButton.evaluate((el) => {
      const style = getComputedStyle(el.querySelector("span") ?? el);
      return style.textOverflow === "ellipsis" && style.overflow === "hidden";
    });
    expect(overflowsWithEllipsis).toBe(false);
  });

  test('variant="underline" and variant="minimal" render without error and expose the correct aria-selected tab', async ({
    page,
  }) => {
    await page.goto("/tabs.html");
    for (const id of ["underline-tabs", "minimal-tabs"]) {
      const tabs = page.locator(`met-tabs#${id}`);
      await tabs.locator('[role="tablist"]').waitFor();
      await expect(tabs.getByRole("tab").first()).toHaveAttribute(
        "aria-selected",
        "true",
      );
    }
  });

  test('fit="fill" divides the available width evenly among visible tabs', async ({
    page,
  }) => {
    await page.goto("/tabs.html");
    const tabs = page.locator("met-tabs#fill-tabs");
    await tabs.locator('[role="tablist"]').waitFor();

    const widths = await tabs.evaluate((el) =>
      Array.from(el.shadowRoot?.querySelectorAll(".met-tabs__tab") ?? []).map(
        (b) => (b as HTMLElement).getBoundingClientRect().width,
      ),
    );
    expect(widths).toHaveLength(3);
    const [a, b, c] = widths;
    expect(Math.abs((a ?? 0) - (b ?? 0))).toBeLessThan(2);
    expect(Math.abs((b ?? 0) - (c ?? 0))).toBeLessThan(2);
  });

  test("the active tab auto-scrolls into view in an overflowing strip", async ({
    page,
  }) => {
    await page.goto("/tabs.html");
    const tabs = page.locator("met-tabs#overflow-tabs");
    await tabs.locator('[role="tablist"]').waitFor();

    await page.evaluate(() => {
      const el = document.querySelector(
        "met-tabs#overflow-tabs",
      ) as HTMLElement & {
        active?: string;
      };
      el.active = "o-8";
    });

    await expect
      .poll(() =>
        tabs.evaluate((el) => {
          const scroller = el.shadowRoot?.querySelector(
            ".met-tabs__scroller",
          ) as HTMLElement;
          const button = el.shadowRoot?.querySelector(
            "#tab-button-o-8",
          ) as HTMLElement;
          const scrollerRect = scroller.getBoundingClientRect();
          const buttonRect = button.getBoundingClientRect();
          return (
            buttonRect.left >= scrollerRect.left - 1 &&
            buttonRect.right <= scrollerRect.right + 1
          );
        }),
      )
      .toBe(true);
  });
});

test.describe("met-tabs on a phone", () => {
  /** tabs.html at phone width, its first tab set optionally inside a card. */
  async function phone(page: import("@playwright/test").Page, card: boolean) {
    await page.setViewportSize({ width: 360, height: 800 });
    if (card) {
      await page.route("**/tabs.html", async (route) => {
        const response = await route.fetch();
        const html = (await response.text())
          .replace(
            '<met-tabs id="tabs"',
            '<div style="padding:16px;border:1px solid #ddd;border-radius:16px"><met-tabs id="tabs"',
          )
          .replace("</met-tabs>", "</met-tabs></div>");
        await route.fulfill({ response, body: html });
      });
    }
    await page.goto("/tabs.html");
    const tabs = page.locator("met-tabs#tabs");
    await tabs.locator('[role="tablist"]').waitFor();
    return tabs;
  }

  test("in the page's column the strip runs to the screen's edges", async ({
    page,
  }) => {
    const tabs = await phone(page, false);
    await expect(tabs).toHaveAttribute("data-edge-to-edge", "");
  });

  test("short-label replaces the label on a narrow strip only; the name stays the full label", async ({
    page,
  }) => {
    await page.route("**/tabs.html", async (route) => {
      const response = await route.fetch();
      const html = (await response.text())
        .replace(
          'label="Final Report 2026"',
          'label="C1: Infrastructure" short-label="C1"',
        )
        .replace('label="2025"', 'label="Note: 2025"');
      await route.fulfill({ response, body: html });
    });
    await page.setViewportSize({ width: 360, height: 800 });
    await page.goto("/tabs.html");
    const tabs = page.locator("met-tabs#tabs");
    await tabs.locator('[role="tablist"]').waitFor();
    const short = tabs.getByRole("tab", {
      name: "C1: Infrastructure",
      exact: true,
    });
    const full = short.locator(".met-tabs__tab-label-full");
    const shortText = short.locator(".met-tabs__tab-label-short");
    await expect(shortText).toHaveText("C1");
    await expect(shortText).toBeVisible();
    await expect(full).toBeHidden();
    // A colon alone never shortens a label.
    await expect(
      tabs.getByRole("tab", { name: "Note: 2025", exact: true }),
    ).toHaveText("Note: 2025");
    await page.setViewportSize({ width: 1280, height: 800 });
    await expect(full).toBeVisible();
    await expect(shortText).toBeHidden();
  });

  test("inside a card the strip stays within the card", async ({ page }) => {
    const tabs = await phone(page, true);
    await expect(tabs).not.toHaveAttribute("data-edge-to-edge");
    const host = await tabs.boundingBox();
    const strip = await tabs.locator(".met-tabs__scroller").boundingBox();
    expect(strip?.x).toBeGreaterThanOrEqual((host?.x ?? 0) - 0.5);
    expect((strip?.x ?? 0) + (strip?.width ?? 0)).toBeLessThanOrEqual(
      (host?.x ?? 0) + (host?.width ?? 0) + 0.5,
    );
  });
});
