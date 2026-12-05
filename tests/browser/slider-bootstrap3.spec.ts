import { expect, type Page, test } from "@playwright/test";

/**
 * <met-slider> inside the Bootstrap3 DokuWiki template, with the consuming
 * sites' own typography. The slider is light DOM, so everything the template
 * does to page content reaches it. What it does, reproduced from the template
 * and the sites' user styles:
 *
 * - its PHP stamps `page-header pb-3 mb-4 mt-5` on every heading, which
 *   brings a border-bottom, padding and `!important` margins;
 * - its script adds `btn btn-default` to every button in the page content;
 * - Bootstrap underlines links on hover and paints `.btn-default` states;
 * - the sites' typography sets `.dokuwiki .page h2/h3/p/figcaption`;
 * - the sites' base styles put an `!important` outline on focused links.
 *
 * The same slides are measured once on the plain fixture and once in the
 * template: the caption must not move by more than a pixel. Chromium only,
 * like every browser spec here.
 */
const TEMPLATE_CSS = `
.dokuwiki .page { font-family: Georgia, serif; color: #22272b; font-size: 17px; line-height: 1.7; }
.dokuwiki .page h1, .dokuwiki .page h2, .dokuwiki .page h3 { font-family: Georgia, serif; font-weight: 300; }
.dokuwiki .page h2 { margin: 2.5rem 0 1rem; font-size: 1.75rem; line-height: 1.25; letter-spacing: -0.02em; }
.dokuwiki .page h3 { margin: 2rem 0 0.75rem; font-size: 1.375rem; line-height: 1.3; }
.dokuwiki .page p { margin: 0 0 1.25rem; font-size: 1.0625rem; line-height: 1.7; }
.dokuwiki .page figcaption { margin-top: 0.5rem; color: #6d737a; font-size: 0.875rem; line-height: 1.45; }
.page-header { padding-bottom: 9px; margin: 40px 0 20px; border-bottom: 1px solid #eee; }
.pb-3 { padding-bottom: 1rem !important; }
.mb-4 { margin-bottom: 1.5rem !important; }
.mt-5 { margin-top: 3rem !important; }
figure { margin: 0 0 1em; }
img { max-width: 100%; height: auto; vertical-align: middle; border: 1px solid #ccc; }
a:hover, a:focus { color: #23527c; text-decoration: underline; }
a:focus-visible { outline: 3px solid #f59e0b !important; outline-offset: 2px !important; }
.btn { display: inline-block; padding: 6px 12px; border: 1px solid transparent; border-radius: 4px; font-size: 14px; line-height: 1.42857143; }
.btn-default { color: #333; background-color: #fff; border-color: #ccc; text-shadow: 0 1px 0 #fff;
  background-image: linear-gradient(to bottom, #fff 0, #e0e0e0 100%); }
.btn-default:hover, .btn-default:focus { color: #333; background-color: #e6e6e6; border-color: #adadad; }
.btn-default:active { box-shadow: inset 0 3px 5px rgba(0, 0, 0, .125); }`;

/** The fixture as the template serves it: page structure, stamped headings, its CSS. */
async function routeTemplate(page: Page) {
  await page.route("**/slider.html", async (route) => {
    const response = await route.fetch();
    const html = (await response.text())
      .replace(
        "<main>",
        '<div class="dokuwiki"><div class="page" id="dokuwiki__content"><main>',
      )
      .replace("</main>", "</main></div></div>")
      .replaceAll(
        'class="met-slide__title"',
        'class="met-slide__title page-header pb-3 mb-4 mt-5"',
      )
      .replace("</head>", `<style>${TEMPLATE_CSS}</style></head>`);
    await route.fulfill({ response, body: html });
  });
}

async function ready(page: Page) {
  await page.goto("/slider.html");
  const slider = page.locator("met-slider");
  await expect(slider).toHaveAttribute("data-ready", "");
  await page.evaluate(() => document.fonts.ready);
  return slider;
}

/** The parts that must come out the same, relative to the slider. */
const measure = (page: Page) =>
  page.evaluate(() => {
    const slider = document.querySelector("met-slider") as HTMLElement;
    const base = slider.getBoundingClientRect();
    const box = (selector: string) => {
      const r = (
        slider.querySelector(selector) as HTMLElement
      ).getBoundingClientRect();
      return [r.x - base.x, r.y - base.y, r.width, r.height].map((n) =>
        Math.round(n),
      );
    };
    return {
      slider: [Math.round(base.width), Math.round(base.height)],
      caption: box("[data-active] .met-slide__caption"),
      title: box("[data-active] .met-slide__title"),
      media: box("[data-active] .met-slide__media"),
      image: box("[data-active] .met-slide__media img"),
      next: box(".met-slider__nav--next"),
    };
  });

for (const width of [1280, 390]) {
  test(`${width}px: the template leaves the slide layout as it is`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await ready(page);
    const plain = await measure(page);

    await routeTemplate(page);
    const slider = await ready(page);
    // What the template's script does to the buttons in the page content.
    await page.evaluate(() => {
      for (const b of document.querySelectorAll("#dokuwiki__content button")) {
        b.classList.add("btn", "btn-default");
      }
    });
    await expect(slider.locator("button.btn")).toHaveCount(0);

    const title = slider.locator("[data-active] .met-slide__title");
    await expect(title).toHaveClass("met-slide__title");
    await expect(title).toHaveCSS("border-bottom-width", "0px");
    expect(await measure(page)).toEqual(plain);

    const media = await slider
      .locator("[data-active] .met-slide__media")
      .boundingBox();
    const slide = await slider.locator("met-slide[data-active]").boundingBox();
    expect(media?.width).toBeCloseTo(slide?.width ?? 0, 0);
  });
}

test("hover and focus keep the slider's own control and link styles", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await routeTemplate(page);
  const slider = await ready(page);
  await page.evaluate(() => {
    for (const b of document.querySelectorAll("#dokuwiki__content button")) {
      b.classList.add("btn", "btn-default");
    }
  });
  const next = slider.locator(".met-slider__nav--next");
  await next.hover();
  await expect(next).not.toHaveClass(/\bbtn\b/);
  // Its own glass, not Bootstrap's white-to-gray button gradient.
  await expect(next).not.toHaveCSS("background-image", /224, 224, 224/);
  await expect(next).toHaveCSS("text-shadow", "none");
  await expect(next).toHaveCSS("border-radius", "50%");

  const cta = slider.locator("[data-active] .met-slide__cta");
  await cta.hover();
  await expect(cta).toHaveCSS("text-decoration-line", "none");
});
