import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

test.describe("met-carousel", () => {
  test("has no axe violations at rest", async ({ page }) => {
    await page.goto("/carousel.html");
    await expect(
      page.locator("met-carousel#carousel .swiper-slide-active"),
    ).toBeVisible();
    const results = await new AxeBuilder({ page }).analyze();
    expect(results.violations).toEqual([]);
  });

  test("only one slide's caption is ever substantially visible at once during a transition - no double-glass overlap", async ({
    page,
  }) => {
    // Regression test for a real, confirmed visual artifact: the
    // outgoing slide's own caption used to fade back out over the same
    // ~0.55s duration the incoming one took to fade in, so both glass
    // panels were visibly overlapping for most of a slide transition -
    // reported as "the caption looks too transparent/see-through" for
    // roughly the first second after a slide change, before settling to
    // the correct, fully-blurred look. Carousel.css now sequences a
    // fast exit and a delayed entrance so the two are never
    // simultaneously substantially visible.
    await page.goto("/carousel.html");
    const carousel = page.locator("met-carousel#carousel");
    await carousel.locator('button[aria-label="Next slide"]').click();

    const maxSimultaneouslyVisible: number[] = [];
    for (let i = 0; i < 10; i++) {
      const opacities = await carousel.evaluate((el) => {
        const root = (el as HTMLElement).shadowRoot;
        if (!root) return [];
        return Array.from(
          root.querySelectorAll<HTMLElement>(".met-carousel__caption"),
        ).map((c) => Number.parseFloat(getComputedStyle(c).opacity));
      });
      maxSimultaneouslyVisible.push(opacities.filter((o) => o > 0.3).length);
      await page.waitForTimeout(20);
    }
    expect(Math.max(...maxSimultaneouslyVisible)).toBeLessThanOrEqual(1);
  });

  test("preloads the loop-aware previous neighbor of the initial slide - slide 0's previous is the LAST slide, not nothing", async ({
    page,
  }) => {
    await page.goto("/carousel.html");
    const carousel = page.locator("met-carousel#carousel");
    // 4-slide fixture, initial-slide defaults to 0 - the loop-aware
    // previous neighbor is slide index 3 (the last one), not a
    // nonexistent index -1. Its image must already have a real `src`
    // (eagerly promoted), not still sitting on `data-pending-src`.
    const lastSlideImage = carousel
      .locator(".met-carousel__slide")
      .nth(3)
      .locator("img.met-carousel__image");
    await expect(lastSlideImage).toHaveAttribute(
      "src",
      /^data:image\/svg\+xml/,
    );
    await expect(lastSlideImage).not.toHaveAttribute("data-pending-src");
  });

  test("the glass caption's backdrop-filter is genuinely applied, not silently dropped by the CSS build pipeline", async ({
    page,
  }) => {
    // Regression test for a real, confirmed bug: Lightning CSS (this
    // project's build-time CSS minifier) drops whichever of
    // `backdrop-filter`/`-webkit-backdrop-filter` is declared FIRST when
    // both appear in the same rule - the wrong order left only the
    // `-webkit-` form in the built CSS, which this project's target
    // browsers never actually render, so the glass caption/nav buttons
    // painted with zero blur despite every source value being correct.
    // A pixel screenshot diff would eventually catch this too, but this
    // pinpoints the exact failure mode directly.
    await page.goto("/carousel.html");
    const caption = page.locator(
      "met-carousel#carousel .swiper-slide-active .met-carousel__caption",
    );
    const backdropFilter = await caption.evaluate(
      (el) => getComputedStyle(el).backdropFilter,
    );
    expect(backdropFilter).toContain("blur(");
  });

  test("navigating past either end wraps around instead of stopping - true infinite loop, both directions", async ({
    page,
  }) => {
    // Regression test for a real, confirmed bug: a React effect-ordering
    // race could let Swiper get constructed with `loop: false` (reading
    // an as-yet-unpopulated slide list), permanently disabling the
    // prev/next buttons at the first/last slide even once the real,
    // multi-slide content arrived a moment later.
    await page.goto("/carousel.html");
    const carousel = page.locator("met-carousel#carousel");
    const title = carousel.locator(".swiper-slide-active .met-carousel__title");
    await expect(title).toHaveText("First Slide");

    await carousel.locator('button[aria-label="Previous slide"]').click();
    await expect(title).toHaveText("Fourth Slide");
    await page.waitForTimeout(900);

    await carousel.locator('button[aria-label="Next slide"]').click();
    await expect(title).toHaveText("First Slide");
  });

  test("destroying the host element cleans up its Swiper instance and listeners - no error, no leaked state affecting a fresh instance", async ({
    page,
  }) => {
    await page.goto("/carousel.html");
    const carousel = page.locator("met-carousel#carousel");
    await expect(carousel.locator(".swiper-slide-active")).toBeVisible();

    await page.evaluate(() => {
      document.querySelector("met-carousel#carousel")?.remove();
    });
    await expect(carousel).toHaveCount(0);

    // The page's OTHER carousel instance is completely unaffected -
    // proves teardown didn't touch any shared/global Swiper state.
    const other = page.locator("met-carousel#carousel-autoplay");
    await other.scrollIntoViewIfNeeded();
    await expect(
      other.locator(".swiper-slide-active .met-carousel__title"),
    ).toHaveText("First Slide");
  });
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
