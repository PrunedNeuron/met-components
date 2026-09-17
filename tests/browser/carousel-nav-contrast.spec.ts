import { expect, test } from "@playwright/test";

// Real-browser coverage for useAdaptiveNavContrast.ts/navContrastSampling.ts -
// the object-fit: cover math and luminance thresholding themselves are
// unit-tested (navContrastSampling.test.ts); this exercises the actual
// canvas sampling, real layout, and the Swiper-event/ResizeObserver
// wiring together, using a real image split bright/dark left/right.
test.describe("met-carousel adaptive nav-arrow contrast", () => {
  test("the left (bright-background) and right (dark-background) nav buttons resolve to different tones", async ({
    page,
  }) => {
    await page.goto("/carousel-nav-contrast.html");
    const carousel = page.locator("met-carousel#carousel");
    await expect(
      carousel.locator(".swiper-slide-active img.met-carousel__image"),
    ).toHaveJSProperty("complete", true);

    const prevButton = carousel.locator('button[aria-label="Previous slide"]');
    const nextButton = carousel.locator('button[aria-label="Next slide"]');
    await expect(prevButton).toHaveAttribute("data-tone", "dark");
    await expect(nextButton).toHaveAttribute("data-tone", "light");
  });

  test("recomputes after a slide change and after a resize, without ever throwing", async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (err) => errors.push(String(err)));

    await page.goto("/carousel-nav-contrast.html");
    const carousel = page.locator("met-carousel#carousel");
    const prevButton = carousel.locator('button[aria-label="Previous slide"]');
    const nextButton = carousel.locator('button[aria-label="Next slide"]');
    await expect(prevButton).toHaveAttribute("data-tone", "dark");

    // Both slides use the same split-luminance image, so the tones must
    // stay identical across a real navigation (the recompute this
    // triggers is the thing under test, not a different result).
    await nextButton.click();
    await page.waitForTimeout(900);
    await expect(prevButton).toHaveAttribute("data-tone", "dark");
    await expect(nextButton).toHaveAttribute("data-tone", "light");

    // A real viewport resize (this component's own ResizeObserver
    // trigger, not a slide change) - the carousel is fluid-width, so
    // this genuinely changes the image's own rendered box.
    await page.setViewportSize({ width: 800, height: 700 });
    await page.waitForTimeout(300);
    await expect(prevButton).toHaveAttribute("data-tone", "dark");
    await expect(nextButton).toHaveAttribute("data-tone", "light");

    expect(errors).toEqual([]);
  });

  test("destroying the host element during an in-flight recompute does not throw", async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (err) => errors.push(String(err)));

    await page.goto("/carousel-nav-contrast.html");
    await expect(
      page.locator('met-carousel#carousel button[aria-label="Previous slide"]'),
    ).toHaveAttribute("data-tone", "dark");

    await page.evaluate(() => {
      document.querySelector("met-carousel#carousel")?.remove();
      // Immediately force a resize-driven recompute attempt on whatever
      // observers/timers were still pending at the moment of removal.
      window.dispatchEvent(new Event("resize"));
    });
    await page.waitForTimeout(300);

    expect(errors).toEqual([]);
  });
});
