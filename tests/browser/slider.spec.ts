import AxeBuilder from "@axe-core/playwright";
import { type Browser, expect, type Page, test } from "@playwright/test";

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

    // Touch screens swipe: no arrows to aim at, the dots under the slides.
    await expect(slider.locator(".met-slider__nav").first()).toBeHidden();
    const media = await page
      .locator("met-slide[data-active] .met-slide__media")
      .boundingBox();
    const dots = await page.locator(".met-slider__pagination").boundingBox();
    expect(dots?.y ?? 0).toBeGreaterThanOrEqual(
      (media?.y ?? 0) + (media?.height ?? 0),
    );
    await slider.locator(".met-slider__item").nth(1).click();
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
    // Time flows normally; runFor() skips ahead through autoplay's delays
    // instead of waiting them out.
    await page.clock.install();
    const slider = await open(page, "autoplay autoplay-delay=1000");
    await page.clock.runFor(1500);
    await expect.poll(() => index(page), { timeout: 4000 }).toBeGreaterThan(0);
    await slider.getByRole("button", { name: /Pause/ }).click();
    const at = await index(page);
    await page.mouse.move(0, 0);
    await page.clock.runFor(2300);
    expect(await index(page)).toBe(at);

    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.reload();
    const calm = await open(page, "autoplay autoplay-delay=1000");
    await page.clock.runFor(2300);
    expect(await index(page)).toBe(0);
    await expect(calm.locator("[data-met-slider-play]")).toBeHidden();
  });

  test("a hidden tab pauses autoplay", async ({ page }) => {
    await page.setViewportSize({ width: 1100, height: 800 });
    await page.clock.install();
    await open(page, "autoplay autoplay-delay=1000");
    await page.evaluate(() => {
      Object.defineProperty(document, "visibilityState", {
        configurable: true,
        get: () => "hidden",
      });
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await page.clock.runFor(2300);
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

  test.describe("variant layouts", () => {
    /** The fixture with `variant` written in its markup, as the plugin would. */
    async function variant(page: Page, name: string, width = 1024) {
      await page.setViewportSize({ width, height: 900 });
      await page.route("**/slider.html", async (route) => {
        const response = await route.fetch();
        const html = (await response.text()).replace(
          '<met-slider id="s"',
          `<met-slider id="s" variant="${name}"`,
        );
        await route.fulfill({ response, body: html });
      });
      const slider = await open(page);
      const box = (selector: string) =>
        slider
          .locator(selector)
          .first()
          .boundingBox()
          .then((b) => b ?? { x: 0, y: 0, width: 0, height: 0 });
      return { slider, box };
    }

    test("hero: a cross-fade with the caption over the picture and a progress bar", async ({
      page,
    }) => {
      const { slider, box } = await variant(page, "hero");
      await expect(slider).toHaveAttribute("data-mode", "fade");
      const media = await box("[data-active] .met-slide__media");
      const caption = await box("[data-active] .met-slide__caption");
      expect(caption.y).toBeGreaterThanOrEqual(media.y);
      expect(caption.y + caption.height).toBeLessThanOrEqual(
        media.y + media.height + 1,
      );
      await expect(
        slider.locator(".met-slider__pagination--progress"),
      ).toHaveCount(1);
    });

    test("gallery: the whole picture, the caption under it and a counter", async ({
      page,
    }) => {
      const { slider, box } = await variant(page, "gallery");
      await expect(slider).toHaveAttribute("data-mode", "scroll");
      await expect(
        slider.locator("[data-active] .met-slide__media img"),
      ).toHaveCSS("object-fit", "contain");
      const media = await box("[data-active] .met-slide__media");
      const caption = await box("[data-active] .met-slide__caption");
      expect(caption.y).toBeGreaterThanOrEqual(media.y + media.height - 1);
      await expect(slider.locator(".met-slider__counter")).toHaveText("1 / 3");
    });

    test("gallery of bare pictures: the strip itself takes keyboard focus", async ({
      page,
    }) => {
      await page.route("**/slider.html", async (route) => {
        const response = await route.fetch();
        const html = (await response.text())
          .replace('<met-slider id="s"', '<met-slider id="s" variant="gallery"')
          .replace(/<a class="met-slide__cta"[^>]*>[^<]*<\/a>/g, "");
        await route.fulfill({ response, body: html });
      });
      await page.setViewportSize({ width: 1024, height: 900 });
      const slider = await open(page);
      const track = slider.locator(".met-slider__track");
      await expect(track).toHaveAttribute("tabindex", "0");
      await track.focus();
      await page.keyboard.press("ArrowRight");
      await expect(slider.locator(".met-slider__counter")).toHaveText("2 / 3");
      const results = await new AxeBuilder({ page })
        .include("met-slider")
        .analyze();
      expect(results.violations.map((v) => v.id)).toEqual([]);
    });

    test("a strip with a link in it adds no extra tab stop", async ({
      page,
    }) => {
      const { slider } = await variant(page, "gallery");
      await expect(slider.locator(".met-slider__track")).not.toHaveAttribute(
        "tabindex",
      );
    });

    test("cards: three side by side from 960px, two below, with dots per position", async ({
      page,
    }) => {
      const { slider } = await variant(page, "cards");
      const widths = () =>
        slider
          .locator("met-slide")
          .evaluateAll((s) =>
            s.map((x) => Math.round(x.getBoundingClientRect().width)),
          );
      const track = await slider
        .locator(".met-slider__track")
        .evaluate((t) => t.clientWidth);
      const three = await widths();
      expect(new Set(three).size).toBe(1);
      expect(three[0]).toBeLessThan(track / 2.5);
      // Everything fits: nowhere to go, so no arrows and no dots.
      await expect(slider.locator(".met-slider__nav")).toHaveCount(0);

      await page.setViewportSize({ width: 760, height: 900 });
      await expect
        .poll(async () => (await widths())[0])
        .toBeGreaterThan(track / 3);
      await expect(slider.locator(".met-slider__item")).toHaveCount(2);
    });

    test("thumbs: a thumbnail per slide under the picture, and one jumps to its slide", async ({
      page,
    }) => {
      const { slider, box } = await variant(page, "thumbs");
      const thumbs = slider.locator(".met-slider__item");
      await expect(thumbs).toHaveCount(3);
      const media = await box("[data-active] .met-slide__media");
      const thumb = await box(".met-slider__item");
      expect(thumb.y).toBeGreaterThanOrEqual(media.y + media.height - 1);
      await thumbs.nth(2).click();
      await expect.poll(() => index(page)).toBe(2);
    });

    test("editorial: the picture beside its text from 720px, stacked below", async ({
      page,
    }) => {
      const { slider, box } = await variant(page, "editorial");
      let media = await box("[data-active] .met-slide__media");
      let caption = await box("[data-active] .met-slide__caption");
      expect(caption.x).toBeGreaterThanOrEqual(media.x + media.width - 1);
      await expect(slider.locator(".met-slider__counter")).toHaveText("1 / 3");

      await page.setViewportSize({ width: 600, height: 900 });
      await expect
        .poll(async () => (await box("[data-active] .met-slide__caption")).y)
        .toBeGreaterThan(media.y);
      media = await box("[data-active] .met-slide__media");
      caption = await box("[data-active] .met-slide__caption");
      expect(caption.y).toBeGreaterThanOrEqual(media.y + media.height - 1);
    });

    /** The variant on a phone: 390px, touch, `mobile-variant` as written. */
    async function phone(browser: Browser, attrs: string, hasTouch = true) {
      const context = await browser.newContext({
        viewport: { width: 390, height: 844 },
        hasTouch,
        isMobile: hasTouch,
      });
      const page = await context.newPage();
      await page.route("**/slider.html", async (route) => {
        const response = await route.fetch();
        const html = (await response.text()).replace(
          '<met-slider id="s"',
          `<met-slider id="s" ${attrs}`,
        );
        await route.fulfill({ response, body: html });
      });
      const slider = await open(page);
      const rects = (selector: string) =>
        slider
          .locator(selector)
          .evaluateAll((els) =>
            els.map((e) => e.getBoundingClientRect().toJSON() as DOMRect),
          );
      return { context, page, slider, rects };
    }

    for (const name of [
      "classic",
      "hero",
      "gallery",
      "cards",
      "thumbs",
      "editorial",
    ]) {
      test(`${name} on a phone: no arrows, nothing over the picture but hero's, the next slide peeking`, async ({
        browser,
      }) => {
        const { context, slider, rects } = await phone(
          browser,
          `variant="${name}"`,
        );
        await expect(slider).toHaveAttribute("data-mobile-variant", name);
        await expect(slider).toHaveAttribute("data-mode", "scroll");
        await expect(slider.locator(".met-slider__nav").first()).toBeHidden();
        const [media] = await rects("met-slide[data-active] .met-slide__media");
        const [pagination] = await rects(".met-slider__pagination");
        const [caption] = await rects(
          "met-slide[data-active] .met-slide__caption",
        );
        if (!media || !pagination || !caption) throw new Error("no layout");
        if (name === "hero") {
          // Type on the photograph is hero's job; the progress line too.
          expect(caption.bottom).toBeLessThanOrEqual(media.bottom + 1);
          expect(pagination.top).toBeLessThan(caption.top);
        } else {
          expect(pagination.top).toBeGreaterThanOrEqual(media.bottom - 1);
          expect(caption.top).toBeGreaterThanOrEqual(media.bottom - 1);
        }
        const slides = await rects("met-slide");
        const heights = await slider
          .locator("met-slide")
          .evaluateAll((els) =>
            els.map((e) => (e as HTMLElement).offsetHeight),
          );
        const track = (await rects(".met-slider__track"))[0];
        if (!track) throw new Error("no track");
        if (["classic", "gallery", "cards", "editorial"].includes(name)) {
          // The next slide shows, so there is visibly more to swipe to.
          expect(slides[1]?.left ?? 0).toBeLessThan(track.right - 12);
          expect(slides[0]?.width ?? 0).toBeGreaterThan(track.width * 0.6);
        } else {
          expect(slides[0]?.width ?? 0).toBeGreaterThan(track.width - 2);
        }
        if (["classic", "cards", "editorial"].includes(name)) {
          // One height for every card, so the strip never jumps.
          expect(new Set(heights).size).toBe(1);
        }
        await context.close();
      });
    }

    test("a phone preset of its own: classic wide, cards narrow, and the slide kept across the switch", async ({
      browser,
    }) => {
      const { context, page, slider } = await phone(
        browser,
        'variant="classic" mobile-variant="cards"',
        false,
      );
      await expect(slider).toHaveAttribute("data-mobile-variant", "cards");
      // A mouse on a narrow window gets small arrows in the row under the cards.
      const next = slider.getByRole("button", { name: "Next slide" });
      await expect(next).toBeVisible();
      const media = await slider
        .locator("met-slide[data-active] .met-slide__media")
        .boundingBox();
      const arrow = await next.boundingBox();
      expect(arrow?.y ?? 0).toBeGreaterThan(
        (media?.y ?? 0) + (media?.height ?? 0),
      );
      await next.click();
      await expect.poll(() => index(page)).toBe(1);

      await page.setViewportSize({ width: 1100, height: 844 });
      await expect(slider).toHaveAttribute("data-mode", "fade");
      expect(await index(page)).toBe(1);
      await slider.getByRole("button", { name: "Previous slide" }).click();
      await slider.getByRole("button", { name: "Previous slide" }).click();
      await expect.poll(() => index(page)).toBe(2); // classic loops
      await page.setViewportSize({ width: 390, height: 844 });
      await expect(slider).toHaveAttribute("data-mode", "scroll");
      expect(await index(page)).toBe(2);
      await context.close();
    });

    test("radius, shadow and border restyle the variant's surface on both tiers", async ({
      browser,
    }) => {
      const attrs =
        'variant="cards" radius="0" shadow="none" border="strong" border-color="rgb(4, 120, 87)" accent-color="rgb(194, 65, 12)"';
      const { context, page, slider } = await phone(browser, attrs);
      const card = slider.locator("met-slide").first();
      const look = () =>
        card.evaluate((c) => {
          const s = getComputedStyle(c);
          const edge = getComputedStyle(c, "::after");
          return [
            s.borderTopLeftRadius,
            s.boxShadow,
            edge.borderTopStyle,
            edge.borderTopColor,
          ];
        });
      expect(await look()).toEqual(["0px", "none", "solid", "rgb(4, 120, 87)"]);
      await expect(
        slider.locator(".met-slider__item[aria-current='true']"),
      ).toHaveCSS("--met-slider-accent-attr", "rgb(194, 65, 12)");
      await page.setViewportSize({ width: 1100, height: 844 });
      await expect(slider).toHaveAttribute("data-mode", "scroll");
      expect(await look()).toEqual(["0px", "none", "solid", "rgb(4, 120, 87)"]);
      await context.close();
    });

    test("fit and direction reach the layout, not only the controls", async ({
      page,
    }) => {
      const { slider } = await variant(page, "gallery");
      const img = slider.locator("[data-active] .met-slide__media img");
      await expect(img).toHaveCSS("object-fit", "contain");
      await slider.evaluate((el) => el.setAttribute("fit", "cover"));
      await expect(img).toHaveCSS("object-fit", "cover");
      await slider.evaluate((el) => el.setAttribute("direction", "rtl"));
      await expect(slider).toHaveAttribute("data-dir", "rtl");
      const track = slider.locator(".met-slider__track");
      await expect(track).toHaveCSS("direction", "rtl");
      await slider.locator(".met-slider__nav--next").click();
      await expect(slider.locator(".met-slider__counter")).toHaveText("2 / 3");
      // The second slide sits to the left of the first in a right-to-left strip.
      expect(await track.evaluate((t) => t.scrollLeft)).toBeLessThan(0);
    });

    test("an unknown variant renders as classic", async ({ page }) => {
      const { slider } = await variant(page, "coverflow");
      await expect(slider).toHaveAttribute("data-mode", "fade");
      await expect(slider.locator(".met-slider__item")).toHaveCount(3);
    });
  });
});
