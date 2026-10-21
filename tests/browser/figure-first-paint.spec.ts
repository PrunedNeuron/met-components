import { readFileSync } from "node:fs";
import type { Page, Route } from "@playwright/test";
import { expect, test } from "@playwright/test";

/**
 * Image components before and across their upgrade, on the exact markup
 * the DokuWiki plugin emits (the docs golden, kept in sync with real
 * Jack Jackrum output by test-docs-fixtures.php) and the real built CSS: the
 * server-rendered `<img slot="met-fallback">` shows the image from the
 * first paint, and the upgraded component takes over without downloading
 * it again or exposing it twice.
 */
const GOLDEN: Record<string, string> = JSON.parse(
  readFileSync("tests/fixtures/docs/expected/jack.json", "utf8"),
);

function pageHtml(body: string): string {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
<link rel="stylesheet" href="/met-components.css">
<script type="module" src="/met-components.js"></script>
<style>body{margin:0;font:14px/1.5 sans-serif}main{max-width:900px;margin:0 auto;padding:16px}</style>
</head><body><main>${body}</main></body></html>`;
}

/** Serves `body`, holding the `held` component chunks (all by default) until released. */
async function open(
  page: Page,
  body: string,
  held = /chunks\/(met|wiki)-[^/]*\.js$/,
) {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/first-paint.html", (route: Route) =>
    route.fulfill({ contentType: "text/html", body: pageHtml(body) }),
  );
  await page.route(held, async (route: Route) => {
    await gate;
    return route.continue();
  });
  const requests: string[] = [];
  page.on("request", (request) => requests.push(request.url()));
  await page.goto("/first-paint.html");
  return { release, requests };
}

const fallbackBoxes = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll('img[slot="met-fallback"]')].map((img) => {
      const r = img.getBoundingClientRect();
      return { width: r.width, height: r.height };
    }),
  );

test("a figure shows its image from the first paint", async ({ page }) => {
  const { release } = await open(
    page,
    GOLDEN["example:figure:quick-start"] ?? "",
  );

  const fallback = page.locator('met-figure > img[slot="met-fallback"]');
  await expect(fallback).toBeVisible();
  await expect(fallback).toHaveAttribute("alt", "Surface analysis chart");
  await expect
    .poll(() => fallback.evaluate((img: HTMLImageElement) => img.complete))
    .toBe(true);
  expect((await fallbackBoxes(page))[0]?.height).toBeGreaterThan(100);

  release();
  await expect(page.locator("met-figure img.met-figure__img")).toBeVisible();
  // Unassigned once upgraded: not displayed, and only one image is exposed.
  await expect(fallback).toBeHidden();
  await expect(
    page.getByRole("img", { name: "Surface analysis chart" }),
  ).toHaveCount(1);
});

test("the upgraded figure reuses the fallback's response instead of downloading the image again", async ({
  page,
}) => {
  // No request interception here: it would disable the HTTP cache.
  await page.goto("/golden.html?key=example:figure:quick-start");
  await expect(page.locator("met-figure img.met-figure__img")).toBeVisible();
  await expect
    .poll(() =>
      page
        .locator("met-figure img.met-figure__img")
        .evaluate((img: HTMLImageElement) => img.complete),
    )
    .toBe(true);
  const downloads = await page.evaluate(
    () =>
      performance
        .getEntriesByType("resource")
        .filter((entry) => entry.name.endsWith("/samples/synoptic-chart.svg"))
        .length,
  );
  expect(downloads).toBe(1);
});

test("a legacy image grid, a carousel and a card grid each show their images before upgrading", async ({
  page,
}) => {
  await open(
    page,
    [
      GOLDEN["example:figure-grid:legacy-images"],
      GOLDEN["example:carousel:highlights"],
      GOLDEN["example:card-grid:quick-start"],
    ].join("\n"),
  );
  await expect
    .poll(
      async () =>
        (await fallbackBoxes(page)).filter((b) => b.height > 0).length,
    )
    .toBeGreaterThan(0);
  // Legacy grid: side by side, not one full-width image per row.
  const grid = await page.evaluate(() =>
    [
      ...document.querySelectorAll(
        'met-figure-grid > img[slot="met-fallback"]',
      ),
    ].map((img) => img.getBoundingClientRect().top),
  );
  expect(new Set(grid).size).toBe(1);
  // Carousel: only the first slide, in the enhanced viewport's 16:9 box.
  const carousel = await page.evaluate(() => {
    const box = document.querySelector("met-carousel")?.getBoundingClientRect();
    const shown = [
      ...document.querySelectorAll(
        'met-carousel-slide > img[slot="met-fallback"]',
      ),
    ].filter((img) => img.getBoundingClientRect().height > 0).length;
    return { ratio: (box?.width ?? 0) / (box?.height ?? 1), shown };
  });
  expect(carousel.shown).toBe(1);
  expect(carousel.ratio).toBeCloseTo(16 / 9, 1);
  // Card: the enhanced media height.
  const cardImage = await page.evaluate(
    () =>
      document
        .querySelector('met-card > img[slot="met-fallback"]')
        ?.getBoundingClientRect().height,
  );
  expect(cardImage).toBe(200);
});

test("a broken image keeps its alt text before upgrading and the component's error state after", async ({
  page,
}) => {
  const { release } = await open(
    page,
    '<met-figure src="/missing.png" alt="Missing chart"><img slot="met-fallback" src="/missing.png" alt="Missing chart" loading="lazy" decoding="async"></met-figure>',
  );
  await expect(page.locator('img[slot="met-fallback"]')).toHaveAttribute(
    "alt",
    "Missing chart",
  );
  release();
  await expect(page.locator("met-figure .met-figure__error")).toBeVisible();
  await expect(page.locator('img[slot="met-fallback"]')).toBeHidden();
});

test("an upgraded figure moved elsewhere keeps its fallback hidden", async ({
  page,
}) => {
  const { release } = await open(
    page,
    `${GOLDEN["example:figure:quick-start"]}<div id="target"></div>`,
  );
  release();
  await expect(page.locator("met-figure img.met-figure__img")).toBeVisible();
  await page.evaluate(() =>
    document
      .getElementById("target")
      ?.append(document.querySelector("met-figure") as Element),
  );
  await expect(
    page.locator("#target met-figure img.met-figure__img"),
  ).toBeVisible();
  await expect(page.locator('img[slot="met-fallback"]')).toBeHidden();
});

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false });
  test("figures are readable images with their alt text", async ({ page }) => {
    await open(page, GOLDEN["example:figure:quick-start"] ?? "");
    const fallback = page.locator('met-figure > img[slot="met-fallback"]');
    await expect(fallback).toBeVisible();
    await expect(
      page.getByRole("img", { name: "Surface analysis chart" }),
    ).toHaveCount(1);
  });
});

test("an upgraded carousel shows each slide's authored caption, never its fallback image", async ({
  page,
}) => {
  await page.goto("/golden.html?key=example:carousel:highlights");
  const caption = page.locator("met-carousel .met-carousel__caption").first();
  await expect(caption).toContainText("00Z surface analysis");
  await expect(
    page.locator("met-carousel .met-carousel__caption img"),
  ).toHaveCount(0);
});

test("a wide carousel hands its fallback image over in place, whichever element upgrades first", async ({
  page,
}) => {
  // Wider than --met-carousel-max-width, so the enhanced frame is centered.
  await page.setViewportSize({ width: 1600, height: 1000 });
  // Only the parent chunk is held: <met-carousel-slide> upgrades first.
  const { release } = await open(
    page,
    GOLDEN["example:carousel:highlights"] ?? "",
    /chunks\/met-carousel-(?!slide-)[^/]*\.js$/,
  );
  await page.addStyleTag({ content: "main{max-width:none}" });
  await page.evaluate(async () => {
    await customElements.whenDefined("met-carousel-slide");
    await new Promise((r) =>
      requestAnimationFrame(() => requestAnimationFrame(r)),
    );
  });
  expect(
    await page.evaluate(() => customElements.get("met-carousel") === undefined),
  ).toBe(true);
  const fallback = page.locator(
    'met-carousel-slide > img[slot="met-fallback"]',
  );
  await expect(fallback.first()).toBeVisible();
  await expect
    .poll(() =>
      fallback.first().evaluate((img: HTMLImageElement) => img.complete),
    )
    .toBe(true);
  expect((await fallbackBoxes(page)).filter((b) => b.height > 0)).toHaveLength(
    1,
  );
  const before = await fallback.first().boundingBox();

  // Every frame until the enhanced image is fully shown, one of the two
  // must be a rendered, loaded image - no blank or fading-in frame.
  await page.evaluate(() => {
    const state = { blank: 0, done: false };
    (window as unknown as { __handoff: typeof state }).__handoff = state;
    const loaded = (img: HTMLImageElement | null | undefined) =>
      !!img &&
      img.getClientRects().length > 0 &&
      img.complete &&
      img.naturalWidth > 0;
    const started = performance.now();
    const sample = () => {
      const host = document.querySelector("met-carousel");
      const enhanced = host?.shadowRoot?.querySelector<HTMLImageElement>(
        ".swiper-slide-active .met-carousel__image",
      );
      const enhancedShown =
        loaded(enhanced) &&
        Number(getComputedStyle(enhanced as Element).opacity) >= 0.99;
      const fallbackShown = loaded(
        host?.querySelector<HTMLImageElement>('img[slot="met-fallback"]'),
      );
      if (!enhancedShown && !fallbackShown) state.blank++;
      if (
        (enhancedShown && !fallbackShown) ||
        performance.now() - started > 5000
      )
        state.done = true;
      else requestAnimationFrame(sample);
    };
    requestAnimationFrame(sample);
  });
  release();
  await page.waitForFunction(
    () =>
      (window as unknown as { __handoff: { done: boolean } }).__handoff.done,
  );
  const handoff = await page.evaluate(
    () => (window as unknown as { __handoff: { blank: number } }).__handoff,
  );
  expect(handoff.blank).toBe(0);

  const viewport = page.locator("met-carousel .met-carousel__viewport");
  await expect(viewport).toBeVisible();
  const after = await viewport.boundingBox();
  // Sub-pixel rounding only.
  for (const key of ["x", "y", "width", "height"] as const) {
    expect(
      Math.abs((after?.[key] ?? 0) - (before?.[key] ?? -100)),
    ).toBeLessThanOrEqual(1);
  }
});
