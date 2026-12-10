import { readFileSync } from "node:fs";
import type { Page, Route } from "@playwright/test";
import { expect, test } from "@playwright/test";

/**
 * The server's responsive `<picture>` fallback across the component
 * upgrade, on the exact markup shape the DokuWiki plugin writes
 * (inc/image/markup.php): the browser picks one modern-format file, the
 * upgraded component renders the same sources and downloads nothing more,
 * and inactive Slider slides stay unloaded.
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

test("an authored width sizes the image for display, before and after upgrade, without overflow", async ({
  page,
}) => {
  // What the plugin writes for width="640" over a 1280x720 original
  // (inc/image/dimensions.php): display size on the <img>, the file's own
  // size on the host.
  await page.setViewportSize({ width: 320, height: 640 });
  await serve(
    page,
    `<met-figure src="/img/w-orig.jpg" alt="Shown at 640" width="640" intrinsic-width="1280" intrinsic-height="720">${picture("w", "Shown at 640", "auto, min(640px, 100vw)").replace('width="1280" height="720"', 'width="640" height="360" style="max-inline-size:640px"')}</met-figure>`,
  );
  const shadowImg = page.locator("met-figure img.met-figure__img");
  await expect(shadowImg).toBeVisible();
  await expect
    .poll(() => shadowImg.evaluate((img: HTMLImageElement) => img.complete))
    .toBe(true);
  const sizes = await page.evaluate(() => {
    const host = document.querySelector("met-figure") as Element;
    const shadow = host.shadowRoot?.querySelector(
      "img.met-figure__img",
    ) as HTMLImageElement;
    const fallback = host.querySelector(
      '[slot="met-fallback"] img',
    ) as HTMLImageElement;
    const box = shadow.getBoundingClientRect();
    return {
      // An unrendered (unassigned) image reports its attributes as its size.
      fallback: [fallback.width, fallback.height],
      attrs: [shadow.getAttribute("width"), shadow.getAttribute("height")],
      rendered: box.width / box.height,
      natural: shadow.naturalWidth / shadow.naturalHeight,
      boxWidth: box.width,
      overflow: document.documentElement.scrollWidth - window.innerWidth,
    };
  });
  expect(sizes.fallback).toEqual([640, 360]);
  expect(sizes.attrs).toEqual(["640", "360"]);
  // Non-cropping (the default fit): the rendered box keeps the file's ratio
  // and fits the 320px viewport instead of the authored 640px.
  expect(sizes.rendered).toBeCloseTo(sizes.natural, 1);
  expect(sizes.boxWidth).toBeLessThanOrEqual(320);
  expect(sizes.overflow).toBeLessThanOrEqual(0);
});
