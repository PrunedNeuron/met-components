import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";

// One compact real-browser spec for <met-slider>: only what jsdom cannot
// prove (layout mode chosen by CSS, native scrolling, layout stability, the
// no-JavaScript strip, the autoplay governor with real timers). Everything
// else - config, autoplay arithmetic, lifecycle - is covered by fast unit
// tests in src/components/slider/. Chromium only, by design: the other
// engines are covered by how the CSS is written (hand-written prefixes and
// @supports fallbacks, checked statically by check-bundle-size.mjs).

async function open(page: Page, attrs = "") {
  await page.goto("/slider.html");
  if (attrs) {
    await page.evaluate((a) => {
      for (const part of a.split(" ").filter(Boolean)) {
        const [k, v = ""] = part.split("=");
        document.querySelector("met-slider")?.setAttribute(k as string, v);
      }
    }, attrs);
  }
  await expect(page.locator("met-slider")).toHaveAttribute("data-ready", "");
  return page.locator("met-slider");
}

const index = (page: Page) =>
  page.evaluate(
    () =>
      (document.querySelector("met-slider") as unknown as { index: number })
        .index,
  );

test.describe("met-slider", () => {
  test("wide classic: stacked cross-fade, one visible slide, buttons and keys move it", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1100, height: 800 });
    const slider = await open(page);
    await expect(slider).toHaveAttribute("data-mode", "fade");
    const visible = () =>
      page.evaluate(() =>
        [...document.querySelectorAll("met-slide")].map(
          (s) => getComputedStyle(s).visibility === "visible",
        ),
      );
    expect(await visible()).toEqual([true, false, false]);

    await slider.getByRole("button", { name: "Next slide" }).click();
    await expect.poll(() => index(page)).toBe(1);
    await expect.poll(visible).toEqual([false, true, false]);

    await slider.getByRole("button", { name: "Next slide" }).focus();
    await page.keyboard.press("ArrowRight");
    await expect.poll(() => index(page)).toBe(2);
    await page.keyboard.press("Home");
    await expect.poll(() => index(page)).toBe(0);
    // The geometry the carousel had: a 16:9 frame capped at 650px.
    const box = await slider.boundingBox();
    expect(box?.width).toBeLessThanOrEqual(1200);
    expect(box?.height).toBeLessThanOrEqual(650 + 1);
  });

  test("narrow touch: a native scroll-snap strip that leaves vertical scrolling alone", async ({
    browser,
  }) => {
    const context = await browser.newContext({
      viewport: { width: 390, height: 800 },
      hasTouch: true,
      isMobile: true,
    });
    const page = await context.newPage();
    const slider = await open(page);
    await expect(slider).toHaveAttribute("data-mode", "scroll");
    const track = page.locator(".met-slider__track");
    const style = await track.evaluate((t) => {
      const s = getComputedStyle(t);
      return {
        snap: s.scrollSnapType,
        touch: s.touchAction,
        overflow: s.overflowX,
      };
    });
    expect(style.snap).toContain("x mandatory");
    expect(style.touch).not.toBe("none");
    expect(style.overflow).toBe("auto");

    await slider.getByRole("button", { name: "Next slide" }).click();
    await expect.poll(() => index(page)).toBe(1);
    await expect
      .poll(() => track.evaluate((t) => Math.round(t.scrollLeft)))
      .toBeGreaterThan(300);
    // The caption is a plain card under the image: no backdrop blur to pay for.
    const caption = await page
      .locator("met-slide[data-active] .met-slide__caption")
      .evaluate((c) => ({
        position: getComputedStyle(c).position,
        blur: getComputedStyle(c).backdropFilter,
      }));
    expect(caption.position).not.toBe("absolute");
    expect(caption.blur).toBe("none");
    await context.close();
  });

  test("the first paint does not shift when the script arrives", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1100, height: 800 });
    await page.addInitScript(() => {
      // @ts-expect-error test-only global
      window.__cls = 0;
      new PerformanceObserver((list) => {
        for (const e of list.getEntries() as unknown as {
          hadRecentInput: boolean;
          value: number;
        }[]) {
          // @ts-expect-error test-only global
          if (!e.hadRecentInput) window.__cls += e.value;
        }
      }).observe({ type: "layout-shift", buffered: true });
    });
    await open(page);
    await page.waitForTimeout(500);
    const cls = await page.evaluate(
      // @ts-expect-error test-only global
      () => window.__cls as number,
    );
    expect(cls).toBeLessThan(0.01);
  });

  test("without JavaScript every slide is in a swipeable strip", async ({
    browser,
  }) => {
    const context = await browser.newContext({
      viewport: { width: 1100, height: 800 },
      javaScriptEnabled: false,
    });
    const page = await context.newPage();
    await page.goto("/slider.html");
    const widths = await page.evaluate(() => {
      const t = document.querySelector(".met-slider__track") as HTMLElement;
      return {
        scroll: t.scrollWidth,
        client: t.clientWidth,
        visible: [...document.querySelectorAll("met-slide")].map(
          (s) => getComputedStyle(s).visibility,
        ),
      };
    });
    expect(widths.scroll).toBeGreaterThan(widths.client * 2);
    expect(widths.visible).toEqual(["visible", "visible", "visible"]);
    await context.close();
  });

  test("autoplay advances, pauses for good once paused, and never runs under reduced motion", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1100, height: 800 });
    const slider = await open(page, "autoplay autoplay-delay=1000");
    await expect.poll(() => index(page), { timeout: 4000 }).toBeGreaterThan(0);
    await slider.getByRole("button", { name: /Pause/ }).click();
    const at = await index(page);
    await page.mouse.move(0, 0);
    await page.waitForTimeout(2300);
    expect(await index(page)).toBe(at);

    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.reload();
    const calm = await open(page, "autoplay autoplay-delay=1000");
    await page.waitForTimeout(2300);
    expect(await index(page)).toBe(0);
    await expect(calm.locator("[data-met-slider-play]")).toBeHidden();
  });

  test("a hidden tab pauses autoplay", async ({ page }) => {
    await page.setViewportSize({ width: 1100, height: 800 });
    await open(page, "autoplay autoplay-delay=1000");
    await page.evaluate(() => {
      Object.defineProperty(document, "visibilityState", {
        configurable: true,
        get: () => "hidden",
      });
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await page.waitForTimeout(2300);
    expect(await index(page)).toBe(0);
  });

  test("passes axe and names its landmarks", async ({ page }) => {
    await page.setViewportSize({ width: 1100, height: 800 });
    const slider = await open(page);
    await expect(slider).toHaveAttribute("role", "region");
    await expect(slider).toHaveAttribute("aria-roledescription", "carousel");
    const results = await new AxeBuilder({ page })
      .include("met-slider")
      .analyze();
    expect(results.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
  });
});
