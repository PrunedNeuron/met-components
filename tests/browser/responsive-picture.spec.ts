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

const picture = (name: string, alt: string, sizes = "100vw") => `
<picture slot="met-fallback">
  <source type="image/avif" srcset="/img/${name}-avif-320.jpg 320w, /img/${name}-avif-640.jpg 640w" sizes="${sizes}">
  <source type="image/webp" srcset="/img/${name}-webp-320.jpg 320w, /img/${name}-webp-640.jpg 640w" sizes="${sizes}">
  <img src="/img/${name}-orig.jpg" srcset="/img/${name}-orig-320.jpg 320w, /img/${name}-orig.jpg 1280w" sizes="${sizes}" alt="${alt}" width="1280" height="720" loading="lazy" decoding="async">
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

test("a lazy figure with no authored size keeps the server's box and sizes=auto", async ({
  page,
}) => {
  // The markup PHP writes for a later (lazy) figure without `width`.
  const images = await serve(
    page,
    `<met-figure src="/img/g-orig.jpg" alt="Lazy">${picture("g", "Lazy", "auto, min(1200px, 100vw)")}</met-figure>`,
  );
  const shadowImg = page.locator("met-figure img.met-figure__img");
  await expect(shadowImg).toBeAttached();
  // The server-measured size reaches the upgraded image: its box is
  // reserved from the start (no layout shift) and `auto` stays valid.
  await expect(shadowImg).toHaveAttribute("width", "1280");
  await expect(shadowImg).toHaveAttribute("height", "720");
  await expect(shadowImg).toHaveAttribute("sizes", "auto, min(1200px, 100vw)");
  await expect
    .poll(() => shadowImg.evaluate((img: HTMLImageElement) => img.complete))
    .toBe(true);
  const box = await shadowImg.boundingBox();
  expect(box?.height ?? 0).toBeGreaterThan(100);
  // One modern-format file for the whole upgrade.
  expect(new Set(images).size).toBe(images.length);
  expect(images.every((path) => !path.endsWith("-orig.jpg"))).toBe(true);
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

test("a figure whose server candidates fail falls back to its plain src instead of the error state", async ({
  page,
}) => {
  // Every candidate (AVIF/WebP sources and resized copies) answers with
  // bytes the browser cannot decode - what iOS WebKit does with a 4:4:4
  // AVIF - while the plain src (what the lightbox opens) is fine.
  const requested: string[] = [];
  await page.route("**/img/**", (route: Route) => {
    const path = new URL(route.request().url()).pathname;
    requested.push(path);
    return path.endsWith("/b-orig.jpg")
      ? route.fulfill({ contentType: "image/jpeg", body: JPEG })
      : route.fulfill({ contentType: "image/avif", body: "not an image" });
  });
  await page.route("**/broken.html", (route: Route) =>
    route.fulfill({
      contentType: "text/html",
      body: `<!doctype html><html lang="en"><head><meta charset="utf-8">
<link rel="stylesheet" href="/met-components.css">
<script type="module" src="/met-components.js"></script></head>
<body><main><met-figure src="/img/b-orig.jpg" alt="Broken candidates" lightbox intrinsic-width="1280" intrinsic-height="720"><picture slot="met-fallback">
  <source type="image/avif" srcset="/img/b-avif-320.jpg 320w, /img/b-avif-640.jpg 640w" sizes="100vw">
  <source type="image/webp" srcset="/img/b-webp-320.jpg 320w, /img/b-webp-640.jpg 640w" sizes="100vw">
  <img src="/img/b-orig.jpg" srcset="/img/b-orig-320.jpg 320w, /img/b-orig-640.jpg 640w" sizes="100vw" alt="Broken candidates" width="1280" height="720" loading="lazy" decoding="async">
</picture></met-figure></main></body></html>`,
    }),
  );
  await page.goto("/broken.html");

  const shadowImg = page.locator("met-figure img.met-figure__img");
  await expect
    .poll(() => shadowImg.evaluate((img: HTMLImageElement) => img.naturalWidth))
    .toBeGreaterThan(0);
  await expect(page.locator("met-figure .met-figure__error")).toHaveCount(0);
  await expect(page.locator("met-figure picture.met-picture")).toHaveCount(0);
  expect(await shadowImg.getAttribute("srcset")).toBeNull();
  expect(requested).toContain("/img/b-orig.jpg");
});
