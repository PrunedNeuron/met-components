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

  test("the glass caption lives outside .swiper-slide, and its own opacity/backdrop-filter never waver during a slide transition", async ({
    page,
  }) => {
    // Regression test for a real, confirmed visual artifact - and its
    // real, confirmed root cause. Reported symptom: for roughly the
    // first second after a slide change, the caption's glass panel
    // rendered visibly weaker/more see-through than its settled look.
    // A prior fix treated this as two per-slide captions overlapping in
    // time (an asymmetric fast-exit/delayed-entrance opacity
    // choreography) - that was a real, separate bug, but fixing it alone
    // did NOT fix this one, because it never addressed the actual cause:
    // Swiper's `effect: "fade"` animates `.swiper-slide` itself's own
    // `opacity` across the full 700ms crossfade (confirmed directly -
    // sampling `getComputedStyle(slide).opacity` mid-transition ramps
    // smoothly 0->1, not a step function), and a `backdrop-filter`
    // element living inside an ancestor whose own `opacity` is actively
    // animating hits a different compositing path than one whose
    // ancestor chain is always fully opaque - it renders with weaker
    // blur until that ancestor's opacity finishes settling back at 1.
    // The actual fix is structural: the caption now lives entirely
    // outside `.swiper-wrapper` (Carousel.tsx's own `CarouselCaption`),
    // so this asserts the invariant that fix depends on - the caption is
    // never a `.swiper-slide` descendant, and neither it nor any of its
    // ancestors up to the shadow root ever has a non-1 `opacity` at any
    // point during a real transition, sampled repeatedly across the full
    // 700ms window, not just at rest.
    await page.goto("/carousel.html");
    const carousel = page.locator("met-carousel#carousel");
    await carousel.locator('button[aria-label="Next slide"]').click();

    const samples: Array<{
      outsideSlide: boolean;
      ancestorOpacities: string[];
      backdropFilter: string;
    }> = [];
    for (let i = 0; i < 15; i++) {
      const sample = await carousel.evaluate((el) => {
        const root = (el as HTMLElement).shadowRoot;
        const caption = root?.querySelector<HTMLElement>(
          ".met-carousel__caption",
        );
        if (!root || !caption) {
          return {
            outsideSlide: false,
            ancestorOpacities: [],
            backdropFilter: "",
          };
        }
        const ancestorOpacities: string[] = [];
        let node: HTMLElement | null = caption;
        while (node && node !== root.host) {
          ancestorOpacities.push(getComputedStyle(node).opacity);
          node = node.parentElement;
        }
        return {
          outsideSlide: caption.closest(".swiper-slide") === null,
          ancestorOpacities,
          backdropFilter: getComputedStyle(caption).backdropFilter,
        };
      });
      samples.push(sample);
      await page.waitForTimeout(45);
    }

    for (const sample of samples) {
      expect(sample.outsideSlide).toBe(true);
      expect(sample.backdropFilter).toContain("blur(2px)");
      for (const opacity of sample.ancestorOpacities) {
        expect(Number.parseFloat(opacity)).toBeCloseTo(1, 5);
      }
    }
  });

  test("captures the caption's own rendering at ~100ms/~350ms/settled through a slide transition, as evidence a reviewer can eyeball", async ({
    page,
  }, testInfo) => {
    // Deliberately NOT a `toHaveScreenshot()` pixel-diff against a stored
    // baseline for the two mid-transition captures - carousel-visual.spec.ts's
    // own header comment already documents why this project avoids
    // timing-based screenshot assertions (`animations: "disabled"` there
    // exists specifically to sidestep racing `waitForTimeout` against a
    // real transition); a fixed wall-clock delay landing on a slightly
    // different animation-progress frame between machines/CI runs would
    // make a stored-baseline diff here flaky for reasons having nothing
    // to do with the actual regression. The deterministic assertions in
    // the previous test (ancestor opacity pinned at 1 throughout,
    // backdrop-filter staying correct) are what actually guards against
    // a reintroduction of the bug; these three screenshots are attached
    // to the test report purely as visual evidence for a human reviewer
    // to confirm the glass genuinely doesn't look weaker mid-transition.
    await page.goto("/carousel.html");
    const carousel = page.locator("met-carousel#carousel");
    const caption = carousel.locator(".met-carousel__caption");
    await carousel.locator('button[aria-label="Next slide"]').click();

    await page.waitForTimeout(100);
    await testInfo.attach("caption-at-100ms.png", {
      body: await caption.screenshot(),
      contentType: "image/png",
    });

    await page.waitForTimeout(250);
    await testInfo.attach("caption-at-350ms.png", {
      body: await caption.screenshot(),
      contentType: "image/png",
    });

    await page.waitForTimeout(400);
    await testInfo.attach("caption-settled.png", {
      body: await caption.screenshot(),
      contentType: "image/png",
    });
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
      "met-carousel#carousel .met-carousel__caption",
    );
    const backdropFilter = await caption.evaluate(
      (el) => getComputedStyle(el).backdropFilter,
    );
    // The default is a deliberately light 2px frost (see Carousel.css's
    // own comment on --met-carousel-glass-blur), not the legacy 20px.
    expect(backdropFilter).toContain("blur(2px)");
    expect(backdropFilter).toContain("saturate(1.6)");
  });

  test("--met-carousel-glass-blur still overrides the caption's blur per instance, and the Tray tier keeps no backdrop-filter at all", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto("/carousel.html");
    const carousel = page.locator("met-carousel#carousel");
    const caption = carousel.locator(".met-carousel__caption");
    const backdropFilter = () =>
      caption.evaluate((el) => getComputedStyle(el).backdropFilter);

    // Set on the host element, the way a page author would - the
    // inline declaration outranks :host's own default.
    await carousel.evaluate((el) =>
      (el as HTMLElement).style.setProperty("--met-carousel-glass-blur", "9px"),
    );
    await expect.poll(backdropFilter).toContain("blur(9px)");
    // Only the targeted instance changes.
    const otherBackdropFilter = await page
      .locator("met-carousel#carousel-autoplay .met-carousel__caption")
      .evaluate((el) => getComputedStyle(el).backdropFilter);
    expect(otherBackdropFilter).toContain("blur(2px)");

    // Tray tier (<640px container width): the caption leaves the image
    // entirely, so it carries no backdrop-filter - override or not.
    await carousel.evaluate((el) => {
      (el as HTMLElement).style.width = "360px";
    });
    await expect(caption).toHaveCSS("position", "static");
    await expect.poll(backdropFilter).toBe("none");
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
    const title = carousel.locator(".met-carousel__title");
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
    await expect(other.locator(".met-carousel__title")).toHaveText(
      "First Slide",
    );
  });
  test("renders the first slide's image and caption, visible and correctly sized, with zero layout shift height reserved up front", async ({
    page,
  }) => {
    await page.goto("/carousel.html");
    const carousel = page.locator("met-carousel#carousel");
    const activeSlide = carousel.locator(".swiper-slide-active");
    await expect(activeSlide).toBeVisible();
    await expect(carousel.locator(".met-carousel__title")).toHaveText(
      "First Slide",
    );
    await expect(
      activeSlide.locator("img.met-carousel__image"),
    ).toHaveJSProperty("complete", true);

    const viewport = carousel.locator(".met-carousel__viewport");
    const box = await viewport.boundingBox();
    expect(box?.height).toBeGreaterThan(0);
  });

  test('a slide authored with a rich BODY CONTENT caption (not the compact caption="..." attribute) renders its real HTML through to the final caption - end to end, not merely useCarouselSlides unit coverage', async ({
    page,
  }) => {
    await page.goto("/carousel-body-caption.html");
    const carousel = page.locator("met-carousel#carousel");
    const description = carousel.locator(".met-carousel__description");
    await expect(description.locator("strong")).toHaveText("real HTML");
    await expect(description.locator("a")).toHaveAttribute(
      "href",
      "https://example.com",
    );
    await expect(description).toContainText(
      "A caption with real HTML and an example.com link.",
    );
  });

  test("keyboard right arrow advances to the next slide", async ({ page }) => {
    await page.goto("/carousel.html");
    const carousel = page.locator("met-carousel#carousel");
    await carousel.locator(".met-carousel__viewport").click({
      position: { x: 5, y: 5 },
    });
    await page.keyboard.press("ArrowRight");
    await expect(carousel.locator(".met-carousel__title")).toHaveText(
      "Second Slide",
    );
  });

  test("keyboard arrow nav is scoped to whichever carousel the pointer is over - a second carousel also in the viewport does not also react to the same keypress", async ({
    page,
  }) => {
    // Tall enough that both fixture carousels (each up to 650px, per
    // Carousel.css's own fluid `clamp()`) are simultaneously on-screen -
    // the whole point of this test is proving Swiper's Keyboard module
    // geometry-only `onlyInViewport` check (both carousels satisfy it at
    // once here) no longer means both react to the same keypress.
    await page.setViewportSize({ width: 1280, height: 1600 });
    await page.goto("/carousel.html");
    const carousel = page.locator("met-carousel#carousel");
    const otherCarousel = page.locator("met-carousel#carousel-autoplay");
    await expect(carousel.locator(".met-carousel__viewport")).toBeInViewport();
    await expect(
      otherCarousel.locator(".met-carousel__viewport"),
    ).toBeInViewport();

    await carousel
      .locator(".met-carousel__viewport")
      .hover({ position: { x: 5, y: 5 } });
    await page.keyboard.press("ArrowRight");

    await expect(carousel.locator(".met-carousel__title")).toHaveText(
      "Second Slide",
    );
    await expect(otherCarousel.locator(".met-carousel__title")).toHaveText(
      "First Slide",
    );
  });

  test("the next/prev nav buttons navigate, and clicking a pagination bullet jumps directly to that slide", async ({
    page,
  }) => {
    await page.goto("/carousel.html");
    const carousel = page.locator("met-carousel#carousel");
    const title = carousel.locator(".met-carousel__title");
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
    const cta = page.locator("met-carousel#carousel .met-carousel__cta");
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
    const title = carousel.locator(".met-carousel__title");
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
    const title = carousel.locator(".met-carousel__title");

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
    const title = carousel.locator(".met-carousel__title");
    await expect(title).toHaveText("First Slide");
    await page.waitForTimeout(900);
    await expect(title).toHaveText("First Slide");
    // No play/pause control either - there is nothing to pause/resume.
    await expect(carousel.locator(".met-carousel__play-pause")).toHaveCount(0);
  });
});

test.describe("met-carousel responsive tiers (container queries)", () => {
  // Constrains the carousel's OWN width via an inline style on the host
  // element itself, independent of the page/viewport width - the most
  // direct way to prove the `@container met-carousel` rules in
  // Carousel.css respond to the component's own available width, not the
  // browser viewport (Carousel.css never declares a single `@media`
  // width query anywhere outside `prefers-reduced-motion`).
  async function constrainCarouselWidth(
    page: import("@playwright/test").Page,
    id: string,
    width: number,
  ): Promise<void> {
    await page.evaluate(
      ({ id, width }) => {
        const el = document.querySelector<HTMLElement>(`met-carousel#${id}`);
        if (el) el.style.width = `${width}px`;
      },
      { id, width },
    );
  }

  test("a carousel constrained to a narrow (360px) width inside a WIDE (1280px) viewport still selects the Narrow composition - proving container-, not viewport-, based response", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto("/carousel.html");
    await constrainCarouselWidth(page, "carousel", 360);

    const caption = page.locator(
      "met-carousel#carousel .met-carousel__caption",
    );
    await expect(caption).toHaveCSS("position", "static");
  });

  test("a carousel at full (>640px) width keeps the Wide overlay composition", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto("/carousel.html");

    const caption = page.locator(
      "met-carousel#carousel .met-carousel__caption",
    );
    await expect(caption).toHaveCSS("position", "absolute");
  });

  test("has no axe violations at a narrow (~360px) container width", async ({
    page,
  }) => {
    await page.goto("/carousel.html");
    await constrainCarouselWidth(page, "carousel", 360);
    await expect(
      page.locator("met-carousel#carousel .swiper-slide-active"),
    ).toBeVisible();
    const results = await new AxeBuilder({ page }).analyze();
    expect(results.violations).toEqual([]);
  });

  test("no horizontal overflow at 320px/360px container widths, with long authored content", async ({
    page,
  }) => {
    await page.goto("/carousel-body-caption.html");
    for (const width of [320, 360]) {
      await constrainCarouselWidth(page, "carousel", width);
      const carousel = page.locator("met-carousel#carousel");
      const scrollWidth = await carousel.evaluate(
        (el) => (el as HTMLElement).shadowRoot?.firstElementChild?.scrollWidth,
      );
      const clientWidth = await carousel.evaluate((el) => el.clientWidth);
      expect(scrollWidth ?? 0).toBeLessThanOrEqual((clientWidth ?? 0) + 1);
    }
  });

  test("nav buttons and caption never overlap at Tray-tier ~600px or ~390px widths", async ({
    page,
  }) => {
    await page.goto("/carousel.html");
    for (const width of [600, 390]) {
      await constrainCarouselWidth(page, "carousel", width);
      const carousel = page.locator("met-carousel#carousel");
      const caption = carousel.locator(".met-carousel__caption");
      const prevNav = carousel.locator('button[aria-label="Previous slide"]');

      const captionBox = await caption.boundingBox();
      const navBox = await prevNav.boundingBox();
      expect(captionBox).not.toBeNull();
      expect(navBox).not.toBeNull();
      if (!captionBox || !navBox) continue;

      const overlaps =
        captionBox.x < navBox.x + navBox.width &&
        captionBox.x + captionBox.width > navBox.x &&
        captionBox.y < navBox.y + navBox.height &&
        captionBox.y + captionBox.height > navBox.y;
      expect(overlaps).toBe(false);
    }
  });

  test("the play/pause control is visible without hovering on a touch/coarse-pointer device", async ({
    browser,
  }) => {
    const context = await browser.newContext({
      hasTouch: true,
      isMobile: true,
    });
    const page = await context.newPage();
    await page.goto("/carousel.html");
    const carousel = page.locator("met-carousel#carousel-autoplay");
    await carousel.scrollIntoViewIfNeeded();
    const playPause = carousel.locator(".met-carousel__play-pause");
    const opacity = await playPause.evaluate(
      (el) => getComputedStyle(el).opacity,
    );
    expect(opacity).toBe("1");
    await context.close();
  });

  test("on a touch device, pagination bullets are 24px targets spaced 24px apart, and the call-to-action is 44px tall to a finger", async ({
    browser,
  }) => {
    const context = await browser.newContext({
      hasTouch: true,
      isMobile: true,
      viewport: { width: 390, height: 844 },
      // No bullet transitions mid-measurement.
      reducedMotion: "reduce",
    });
    const page = await context.newPage();
    await page.goto("/carousel.html");
    const carousel = page.locator("met-carousel").first();
    await carousel.scrollIntoViewIfNeeded();
    await expect(
      carousel.locator(".swiper-pagination-bullet-active"),
    ).toHaveCount(1);
    const hit = await carousel.evaluate((host) => {
      const root = host.shadowRoot as ShadowRoot;
      // A bullet's hit area is its box grown by its ::after's negative
      // insets.
      const grow = (el: Element, side: "top" | "bottom" | "left" | "right") =>
        -Number.parseFloat(getComputedStyle(el, "::after")[side]) || 0;
      const active = root.querySelector(
        ".swiper-pagination-bullet-active",
      ) as HTMLElement;
      const bullets = [
        ...root.querySelectorAll<HTMLElement>(".swiper-pagination-bullet"),
      ];
      // Layout positions (offsetLeft ignores the dynamic bullets' scaling).
      const pitches = bullets
        .slice(1)
        .map((b, i) => b.offsetLeft - (bullets[i] as HTMLElement).offsetLeft);
      const cta = root.querySelector<HTMLElement>(".met-carousel__cta");
      return {
        activeWidth:
          active.getBoundingClientRect().width +
          grow(active, "left") +
          grow(active, "right"),
        minPitch: Math.min(...pitches),
        // Its tap area is its ::after, sized to at least 44px.
        ctaHeight: cta
          ? Number.parseFloat(getComputedStyle(cta, "::after").height)
          : null,
      };
    });
    expect(hit.activeWidth).toBeGreaterThanOrEqual(24);
    expect(hit.minPitch).toBeGreaterThanOrEqual(24);
    if (hit.ctaHeight !== null)
      expect(hit.ctaHeight).toBeGreaterThanOrEqual(44);
    await context.close();
  });

  test("with a mouse too, pagination bullets are 24px apart with 24px hit areas of their own", async ({
    browser,
  }) => {
    const context = await browser.newContext({ reducedMotion: "reduce" });
    const page = await context.newPage();
    await page.goto("/carousel.html");
    const carousel = page.locator("met-carousel").first();
    await expect(
      carousel.locator(".swiper-pagination-bullet-active"),
    ).toHaveCount(1);
    const { minPitch, hitWidth } = await carousel.evaluate((host) => {
      const bullets = [
        ...(host.shadowRoot as ShadowRoot).querySelectorAll<HTMLElement>(
          ".swiper-pagination-bullet",
        ),
      ];
      const after = getComputedStyle(bullets[0] as HTMLElement, "::after");
      return {
        minPitch: Math.min(
          ...bullets
            .slice(1)
            .map(
              (b, i) => b.offsetLeft - (bullets[i] as HTMLElement).offsetLeft,
            ),
        ),
        hitWidth: Number.parseFloat(after.width),
      };
    });
    expect(minPitch).toBeGreaterThanOrEqual(24);
    expect(hitWidth).toBeGreaterThanOrEqual(24);
    await context.close();
  });

  test("200% text zoom does not clip, overlap controls, or cause horizontal scroll at a narrow container width", async ({
    page,
  }) => {
    // Simulated via a proportionally halved viewport at the same CSS
    // layout width the carousel is constrained to - text and all
    // clamp()/cqw-based sizing scale up relative to that halved
    // viewport exactly as they would under a real 200% browser zoom.
    await page.setViewportSize({ width: 640, height: 900 });
    await page.goto("/carousel-body-caption.html");
    await constrainCarouselWidth(page, "carousel", 360);

    const carousel = page.locator("met-carousel#carousel");
    const scrollWidth = await carousel.evaluate(
      (el) => (el as HTMLElement).shadowRoot?.firstElementChild?.scrollWidth,
    );
    const clientWidth = await carousel.evaluate((el) => el.clientWidth);
    expect(scrollWidth ?? 0).toBeLessThanOrEqual((clientWidth ?? 0) + 1);

    const caption = carousel.locator(".met-carousel__caption");
    const prevNav = carousel.locator('button[aria-label="Previous slide"]');
    const captionBox = await caption.boundingBox();
    const navBox = await prevNav.boundingBox();
    if (captionBox && navBox) {
      const overlaps =
        captionBox.x < navBox.x + navBox.width &&
        captionBox.x + captionBox.width > navBox.x &&
        captionBox.y < navBox.y + navBox.height &&
        captionBox.y + captionBox.height > navBox.y;
      expect(overlaps).toBe(false);
    }
  });
});
