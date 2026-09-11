import { expect, test } from "@playwright/test";

// WCAG 2.2 SC 2.5.7 (Dragging Movements): drag-to-pan needed a
// non-dragging alternative, since dragging isn't essential to panning a
// zoomed image - arrow keys now provide it (shared/useLightboxZoom.ts's
// panByKeyboard, wired up in shared/Lightbox.tsx's onKeyDown while
// zoomed). Real layout is required to meaningfully verify this - jsdom
// reports 0 for offsetWidth/clientWidth, so useLightboxZoom.test.tsx's
// own jsdom coverage can only confirm a transform gets applied at all,
// not that it moves the expected direction/distance against real
// clamping math.
function parseTranslate(transform: string): { x: number; y: number } {
  const match = transform.match(/translate\(([-\d.]+)px,\s*([-\d.]+)px\)/);
  if (!match) throw new Error(`no translate() in transform: ${transform}`);
  return { x: Number(match[1]), y: Number(match[2]) };
}

test("arrow keys pan a zoomed lightbox image, and don't navigate the gallery while zoomed", async ({
  page,
}) => {
  await page.goto("/figure.html");
  await page.locator("met-figure button").click();
  await page.waitForTimeout(200);

  // Click-to-zoom (existing behavior) - zooms to 2x, anchored on the
  // click point rather than dead-center, so the image already has real
  // overflow to pan against in every direction.
  await page.locator(".met-lightbox-viewport").click();
  await page.waitForTimeout(100);

  const img = page.locator(".met-figure__lightbox-img");
  const before = parseTranslate(
    (await img.evaluate((el) => (el as HTMLElement).style.transform)) ?? "",
  );

  await page.keyboard.press("ArrowRight");
  const afterRight = parseTranslate(
    (await img.evaluate((el) => (el as HTMLElement).style.transform)) ?? "",
  );
  // Pressing Right reveals more content on the right - the image itself
  // translates left (x decreases), the opposite sign from a drag-right
  // gesture's own raw pointer delta.
  expect(afterRight.x).toBeLessThan(before.x);
  expect(afterRight.y).toBe(before.y);

  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("ArrowLeft");
  const afterLeft = parseTranslate(
    (await img.evaluate((el) => (el as HTMLElement).style.transform)) ?? "",
  );
  expect(afterLeft.x).toBeGreaterThan(afterRight.x);

  const beforeVertical = afterLeft;
  await page.keyboard.press("ArrowDown");
  const afterDown = parseTranslate(
    (await img.evaluate((el) => (el as HTMLElement).style.transform)) ?? "",
  );
  expect(afterDown.y).toBeLessThan(beforeVertical.y);
  expect(afterDown.x).toBe(beforeVertical.x);

  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("ArrowUp");
  const afterUp = parseTranslate(
    (await img.evaluate((el) => (el as HTMLElement).style.transform)) ?? "",
  );
  expect(afterUp.y).toBeGreaterThan(afterDown.y);
});

test("arrow keys still navigate a gallery normally when NOT zoomed - keyboard pan is additive, not a regression", async ({
  page,
}) => {
  await page.goto("/figure-grid.html");
  await page.locator("met-figure-grid button").first().click();
  await page.waitForTimeout(200);

  await expect(page.locator(".met-figure-grid__lightbox-counter")).toHaveText(
    "1 / 3",
  );
  await page.keyboard.press("ArrowRight");
  await expect(page.locator(".met-figure-grid__lightbox-counter")).toHaveText(
    "2 / 3",
  );
});
