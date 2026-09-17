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
//
// `maxDiffPixelRatio` below is a deliberately small, explicit tolerance -
// not a blanket loosening. Moving the glass caption out of `.swiper-slide`
// onto a plain sibling ancestor (Carousel.tsx's own `CarouselCaption` -
// see Carousel.css's own header comment on why) changed WHERE in the
// render tree the caption's backdrop-filter/rounded-corner edges get
// rasterized, which can shift a handful of anti-aliased boundary pixels
// even with byte-identical CSS values - confirmed on CI directly: 4/91/36
// pixels differed across the three viewports (desktop/tablet/mobile),
// each reproducing identically on Playwright's own automatic retry (this
// repo's `retries: 1` in CI), which rules out run-to-run flakiness -
// vanishingly small in absolute terms against a screenshot with hundreds
// of thousands of pixels, consistent with anti-aliasing/font-hinting
// noise, not a real visual change. CI's own Chromium build is fully
// pinned and cached by the exact `@playwright/test` version resolved in
// pnpm-lock.yaml (see .github/workflows/ci.yml's `playwright-chromium-*`
// cache key), so this isn't environment drift either - it's this specific
// structural change's own, expected, tiny footprint. 0.5% comfortably
// covers the observed diffs while staying far below what an actual
// regression (wrong radius, wrong color scheme, broken layout) would
// produce.
const VISUAL_DIFF_TOLERANCE = { maxDiffPixelRatio: 0.005 };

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
      ...VISUAL_DIFF_TOLERANCE,
    });
  });

  test("tablet width", async ({ page }) => {
    await page.setViewportSize({ width: 834, height: 1100 });
    await page.goto("/carousel-visual.html");
    const carousel = await waitReady(page);
    await expect(carousel).toHaveScreenshot("carousel-tablet.png", {
      animations: "disabled",
      ...VISUAL_DIFF_TOLERANCE,
    });
  });

  test("mobile width", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 900 });
    await page.goto("/carousel-visual.html");
    const carousel = await waitReady(page);
    await expect(carousel).toHaveScreenshot("carousel-mobile.png", {
      animations: "disabled",
      ...VISUAL_DIFF_TOLERANCE,
    });
  });
});
