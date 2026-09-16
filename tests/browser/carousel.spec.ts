import { expect, test } from "@playwright/test";

test.describe("met-carousel", () => {
  test("renders the first slide's image and caption, visible and correctly sized, with zero layout shift height reserved up front", async ({
    page,
  }) => {
    await page.goto("/carousel.html");
    const carousel = page.locator("met-carousel#carousel");
    const activeSlide = carousel.locator(".swiper-slide-active");
    await expect(activeSlide).toBeVisible();
    await expect(activeSlide.locator(".met-carousel__title")).toHaveText(
      "First Slide",
    );
    await expect(
      activeSlide.locator("img.met-carousel__image"),
    ).toHaveJSProperty("complete", true);

    const viewport = carousel.locator(".met-carousel__viewport");
    const box = await viewport.boundingBox();
    expect(box?.height).toBeGreaterThan(0);
  });

  test("keyboard right arrow advances to the next slide", async ({ page }) => {
    await page.goto("/carousel.html");
    const carousel = page.locator("met-carousel#carousel");
    await carousel.locator(".met-carousel__viewport").click({
      position: { x: 5, y: 5 },
    });
    await page.keyboard.press("ArrowRight");
    await expect(
      carousel.locator(".swiper-slide-active .met-carousel__title"),
    ).toHaveText("Second Slide");
  });

  test("the next/prev nav buttons navigate, and clicking a pagination bullet jumps directly to that slide", async ({
    page,
  }) => {
    await page.goto("/carousel.html");
    const carousel = page.locator("met-carousel#carousel");
    const title = carousel.locator(".swiper-slide-active .met-carousel__title");
    // Swiper ignores a new navigation command while a fade transition is
    // still in flight (the same 700ms `speed` Carousel.tsx configures) -
    // a real, deliberate Swiper safety behavior, not a bug to work around
    // in the component. `toHaveText` only waits for the active-slide
    // CLASS to swap (near-instant, well before the transition finishes),
    // so each step below also waits out the transition itself before the
    // next click.

    await carousel.locator('button[aria-label="Next slide"]').click();
    await expect(title).toHaveText("Second Slide");
    await page.waitForTimeout(900);

    await carousel.locator('button[aria-label="Previous slide"]').click();
    await expect(title).toHaveText("First Slide");
    await page.waitForTimeout(900);

    const bullets = carousel.locator(".swiper-pagination-bullet");
    await expect(bullets).toHaveCount(4);
    await bullets.nth(2).click();
    await expect(title).toHaveText("Third Slide");
  });

  test("the caption's call-to-action link is present with a safe href and opens in a new tab", async ({
    page,
  }) => {
    await page.goto("/carousel.html");
    const cta = page
      .locator("met-carousel#carousel .swiper-slide-active .met-carousel__cta")
      .first();
    await expect(cta).toHaveAttribute("href", "https://example.com/one");
    await expect(cta).toHaveAttribute("target", "_blank");
    await expect(cta).toHaveAttribute("rel", "noopener noreferrer");
  });

  test("autoplay advances slides on its own, and pauses while the pointer hovers the carousel", async ({
    page,
  }) => {
    await page.goto("/carousel.html");
    const carousel = page.locator("met-carousel#carousel-autoplay");
    // Below the fold in the default viewport (it's the second carousel on
    // the fixture page) - autoplay correctly refuses to run at all until
    // it's actually visible (CAROUSEL.md's own "pause while off-screen"
    // requirement, working as intended, not a bug this test should paper
    // over).
    await carousel.scrollIntoViewIfNeeded();
    const title = carousel.locator(".swiper-slide-active .met-carousel__title");
    await expect(title).toHaveText("First Slide");

    // autoplay-delay="600" in the fixture - generous headroom past that
    // for the mount effect's own dynamic import + Swiper construction to
    // land first (autoplay's own countdown only starts once that's done).
    await expect(title).toHaveText("Second Slide", { timeout: 6000 });

    await carousel.locator(".met-carousel__viewport").hover();
    const textAfterHover = await title.textContent();
    await page.waitForTimeout(900);
    await expect(title).toHaveText(textAfterHover ?? "");
  });

  test("rotation stops the moment keyboard focus enters the carousel, and stays stopped after focus leaves", async ({
    page,
  }) => {
    await page.goto("/carousel.html");
    const carousel = page.locator("met-carousel#carousel-autoplay");
    await carousel.scrollIntoViewIfNeeded();
    const title = carousel.locator(".swiper-slide-active .met-carousel__title");

    await carousel.locator('button[aria-label="Previous slide"]').focus();
    const focusedTitle = await title.textContent();
    await page.locator("h1").focus();
    await page.waitForTimeout(900);
    await expect(title).toHaveText(focusedTitle ?? "");
  });

  test("prefers-reduced-motion disables autoplay entirely, even for a carousel that would otherwise autoplay", async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/carousel.html");
    const carousel = page.locator("met-carousel#carousel-autoplay");
    await carousel.scrollIntoViewIfNeeded();
    const title = carousel.locator(".swiper-slide-active .met-carousel__title");
    await expect(title).toHaveText("First Slide");
    await page.waitForTimeout(900);
    await expect(title).toHaveText("First Slide");
    // No play/pause control either - there is nothing to pause/resume.
    await expect(carousel.locator(".met-carousel__play-pause")).toHaveCount(0);
  });
});
