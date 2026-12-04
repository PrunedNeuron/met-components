import { readFileSync } from "node:fs";
import type { Page, Route } from "@playwright/test";
import { expect, test } from "@playwright/test";

/**
 * The server's responsive `<picture>` fallback across the component
 * upgrade, on the exact markup shape the DokuWiki plugin writes
 * (inc/image/markup.php): the browser picks one modern-format file, the
 * upgraded component renders the same sources and downloads nothing more,
 * and inactive carousel slides stay unloaded.
 */
const JPEG = readFileSync(
  "tests/browser/fixtures/images/prepep-conference.jpg",
);

const picture = (name: string, alt: string) => `
<picture slot="met-fallback">
  <source type="image/avif" srcset="/img/${name}-avif-320.jpg 320w, /img/${name}-avif-640.jpg 640w" sizes="100vw">
  <source type="image/webp" srcset="/img/${name}-webp-320.jpg 320w, /img/${name}-webp-640.jpg 640w" sizes="100vw">
  <img src="/img/${name}-orig.jpg" srcset="/img/${name}-orig-320.jpg 320w, /img/${name}-orig.jpg 1280w" sizes="100vw" alt="${alt}" width="1280" height="720" loading="lazy" decoding="async">
</picture>`;

async function serve(page: Page, body: string): Promise<string[]> {
  const images: string[] = [];
  await page.route("**/img/**", (route: Route) => {
    images.push(new URL(route.request().url()).pathname);
    return route.fulfill({ contentType: "image/jpeg", body: JPEG });
  });
  await page.route("**/picture.html", (route: Route) =>
    route.fulfill({
      contentType: "text/html",
      body: `<!doctype html><html lang="en"><head><meta charset="utf-8">
<link rel="stylesheet" href="/met-components.css">
<script type="module" src="/met-components.js"></script>
<style>body{margin:0}main{max-width:900px;margin:0 auto}</style></head>
<body><main>${body}</main></body></html>`,
    }),
  );
  await page.goto("/picture.html");
  return images;
}

test("an upgraded figure keeps the file the server's <picture> already chose", async ({
  page,
}) => {
  const images = await serve(
    page,
    `<met-figure src="/img/f-orig.jpg" alt="A figure" intrinsic-width="1280" intrinsic-height="720">${picture("f", "A figure")}</met-figure>`,
  );
  const shadowImg = page.locator("met-figure img.met-figure__img");
  await expect(shadowImg).toBeVisible();
  await expect
    .poll(() => shadowImg.evaluate((img: HTMLImageElement) => img.complete))
    .toBe(true);
  // The upgraded figure renders the same <picture> sources...
  await expect(
    page.locator("met-figure picture.met-picture source"),
  ).toHaveCount(2);
  await expect(page.locator("met-figure picture.met-picture")).toHaveCSS(
    "display",
    "contents",
  );
  // ...so the browser downloaded exactly one file, a modern-format one.
  const loaded = images.filter((path) => !path.endsWith("-orig.jpg"));
  expect(new Set(images).size).toBe(images.length);
  expect(loaded.length).toBe(images.length);
  expect(
    images.some((path) => path.includes("-avif-") || path.includes("-webp-")),
  ).toBe(true);
  expect(images.length).toBeLessThanOrEqual(1);
});

test("a carousel loads only its active slide's sources", async ({ page }) => {
  const images = await serve(
    page,
    `<met-carousel label="Slides">
      <met-carousel-slide src="/img/a-orig.jpg" alt="First" title="First">${picture("a", "First")}</met-carousel-slide>
      <met-carousel-slide src="/img/b-orig.jpg" alt="Second" title="Second">${picture("b", "Second")}</met-carousel-slide>
      <met-carousel-slide src="/img/c-orig.jpg" alt="Third" title="Third">${picture("c", "Third")}</met-carousel-slide>
      <met-carousel-slide src="/img/d-orig.jpg" alt="Fourth" title="Fourth">${picture("d", "Fourth")}</met-carousel-slide>
      <met-carousel-slide src="/img/e-orig.jpg" alt="Fifth" title="Fifth">${picture("e", "Fifth")}</met-carousel-slide>
    </met-carousel>`,
  );
  await expect(
    page.locator("met-carousel .met-carousel__image").first(),
  ).toBeVisible();
  await expect
    .poll(() =>
      page
        .locator("met-carousel .met-carousel__image")
        .first()
        .evaluate((img: HTMLImageElement) => img.complete),
    )
    .toBe(true);
  expect(images.some((path) => path.includes("/a-"))).toBe(true);
  // Slides three and four are neither the active slide nor its neighbours
  // (the carousel loops): none of their files were requested.
  expect(images.filter((path) => /\/[cd]-/.test(path))).toEqual([]);
  // The slide's own sources are in place for when it is shown.
  await expect(
    page
      .locator("met-carousel .met-carousel__slide picture.met-picture")
      .first(),
  ).toBeAttached();
});
