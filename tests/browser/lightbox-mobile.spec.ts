import { expect, type Page, test } from "@playwright/test";

/**
 * The lightbox on phones (figure-base.css's compact media block,
 * FigureGrid.css's bottom-row prev/next, useLightboxSwipe.ts).
 *
 * The figure fixtures have no viewport meta, so a mobile context would lay
 * them out at 980px; they are served with the production template's own
 * (`width=device-width,initial-scale=1`), unchanged otherwise.
 */
test.use({ hasTouch: true, isMobile: true, reducedMotion: "reduce" });

async function openFixture(page: Page, fixture: string, mediaSelector: string) {
  await page.route(`**/${fixture}`, async (route) => {
    const response = await route.fetch();
    const body = (await response.text()).replace(
      "<head>",
      '<head><meta name="viewport" content="width=device-width,initial-scale=1">',
    );
    await route.fulfill({ response, body });
  });
  await page.goto(`/${fixture}`);
  const media = page.locator(mediaSelector).first();
  await media.scrollIntoViewIfNeeded();
  await media.click();
  await expect(page.locator("dialog[open]")).toBeVisible();
}

function box(page: Page, selector: string) {
  return page.locator(`dialog[open] ${selector}`).first().boundingBox();
}

test("a phone held sideways shows the image at its full natural size, not squeezed by desktop chrome", async ({
  page,
}) => {
  await page.setViewportSize({ width: 667, height: 375 });
  await openFixture(page, "figure.html", "met-figure button.met-figure__media");
  const img = await box(page, "img");
  // The fixture image is 400x300; the desktop chrome held it to ~191px.
  expect(img?.height ?? 0).toBeGreaterThanOrEqual(290);
});

test("on a phone, gallery prev/next sit below the image, never over it, as 44px targets", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 667 });
  await openFixture(
    page,
    "figure-grid.html",
    "met-figure-grid button.met-figure-grid-item__media",
  );
  const img = await box(page, "img");
  for (const selector of [
    ".met-figure-grid__lightbox-prev",
    ".met-figure-grid__lightbox-next",
  ]) {
    const button = await box(page, selector);
    expect(button?.width).toBeGreaterThanOrEqual(44);
    expect(button?.height).toBeGreaterThanOrEqual(44);
    expect(button?.y ?? 0).toBeGreaterThanOrEqual(
      (img?.y ?? 0) + (img?.height ?? 0),
    );
    expect((button?.y ?? 0) + (button?.height ?? 0)).toBeLessThanOrEqual(667);
  }
});

test("swiping across the image moves through the gallery", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 });
  await openFixture(
    page,
    "figure-grid.html",
    "met-figure-grid button.met-figure-grid-item__media",
  );
  const counter = page.locator(
    "dialog[open] .met-figure-grid__lightbox-counter",
  );
  await expect(counter).toHaveText(/^1 \//);
  const img = await box(page, "img");
  const y = (img?.y ?? 0) + (img?.height ?? 0) / 2;
  const x = (img?.x ?? 0) + (img?.width ?? 0) / 2;
  const cdp = await page.context().newCDPSession(page);
  const touch = (type: "touchStart" | "touchMove" | "touchEnd", px: number) =>
    cdp.send("Input.dispatchTouchEvent", {
      type,
      touchPoints: type === "touchEnd" ? [] : [{ x: px, y }],
    });
  await touch("touchStart", x + 80);
  for (const step of [40, 0, -40, -80]) await touch("touchMove", x + step);
  await touch("touchEnd", x - 80);
  await expect(counter).toHaveText(/^2 \//);
});

test("desktop is unchanged: the full chrome and side-anchored prev/next stay as they were", async ({
  browser,
}) => {
  const context = await browser.newContext({
    viewport: { width: 1280, height: 800 },
    reducedMotion: "reduce",
  });
  const page = await context.newPage();
  try {
    await openFixture(
      page,
      "figure-grid.html",
      "met-figure-grid button.met-figure-grid-item__media",
    );
    const padding = await page
      .locator("dialog[open]")
      .evaluate((d) => getComputedStyle(d).paddingTop);
    expect(padding).toBe("32px");
    const prev = await box(page, ".met-figure-grid__lightbox-prev");
    // Vertically centered on the screen, as before.
    expect(
      Math.abs((prev?.y ?? 0) + (prev?.height ?? 0) / 2 - 400),
    ).toBeLessThan(2);
  } finally {
    await context.close();
  }
});
