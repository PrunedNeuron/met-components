import { expect, test } from "@playwright/test";

// Visual regression coverage for Carousel's actual loaded appearance,
// using the real first slide from carousel_glass.txt (the authoritative
// legacy source - see Carousel.css's own header comment) verbatim: same
// image (a locally committed fixture copy - never depends on the
// university server being reachable from CI), same alt/title/caption/CTA
// text. `animations: "disabled"` (Playwright's own mechanism) forces the
// caption's entry transition to its finished state before capturing,
// rather than a `waitForTimeout` racing an arbitrary duration against the
// real 0.55s transition.
//
// A future accidental regression this is specifically meant to catch:
// 8px radius -> some other radius, the white glass caption -> a solid
// panel, blue/gray pagination -> some other scheme, the fluid `clamp()`
// slide height -> a fixed one, or the caption losing its balanced width.
test.describe("met-carousel visual regression", () => {
  async function waitReady(page: import("@playwright/test").Page) {
    const carousel = page.locator("met-carousel#carousel");
    const activeImg = carousel.locator(
      ".swiper-slide-active img.met-carousel__image",
    );
    await expect(activeImg).toHaveJSProperty("complete", true);
    await expect(activeImg).toHaveJSProperty("naturalWidth", 1600);
    await page.evaluate(() => document.fonts.ready);
    return carousel;
  }

  test("desktop reference layout", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto("/carousel-visual.html");
    const carousel = await waitReady(page);
    await expect(carousel).toHaveScreenshot("carousel-desktop.png", {
      animations: "disabled",
    });
  });

  test("tablet width", async ({ page }) => {
    await page.setViewportSize({ width: 834, height: 1100 });
    await page.goto("/carousel-visual.html");
    const carousel = await waitReady(page);
    await expect(carousel).toHaveScreenshot("carousel-tablet.png", {
      animations: "disabled",
    });
  });

  test("mobile width", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 900 });
    await page.goto("/carousel-visual.html");
    const carousel = await waitReady(page);
    await expect(carousel).toHaveScreenshot("carousel-mobile.png", {
      animations: "disabled",
    });
  });
});
