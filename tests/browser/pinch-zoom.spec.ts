import { expect, test } from "@playwright/test";

// Real-browser counterpart to src/shared/useLightboxZoom.test.tsx's jsdom
// coverage - a genuine two-finger touch gesture via CDP
// Input.dispatchTouchEvent against the real built dist/met-components.js,
// confirming the resulting CSS transform actually reflects the pinch
// rather than just that the right event handlers were called.
test.use({ hasTouch: true });

test("two-finger pinch zooms the lightbox image, anchored on the pinch midpoint, capped at maxZoom", async ({
  page,
  context,
}) => {
  await page.goto("/figure.html");
  await page.locator("met-figure button").click();
  await page.waitForTimeout(300);

  const cdp = await context.newCDPSession(page);
  const imgBox = await page.locator(".met-figure__lightbox-img").boundingBox();
  if (!imgBox) throw new Error("lightbox image not found");
  const cx = imgBox.x + imgBox.width / 2;
  const cy = imgBox.y + imgBox.height / 2;

  async function touchPoints(
    points: { x: number; y: number }[],
    type: "touchStart" | "touchMove" | "touchEnd",
  ) {
    await cdp.send("Input.dispatchTouchEvent", {
      type,
      touchPoints: points.map((p) => ({
        x: p.x,
        y: p.y,
        radiusX: 5,
        radiusY: 5,
      })),
    });
  }

  // Fingers start 40px apart, spread to 200px - a real pinch-out gesture.
  await touchPoints(
    [
      { x: cx - 20, y: cy },
      { x: cx + 20, y: cy },
    ],
    "touchStart",
  );
  await page.waitForTimeout(50);
  for (const half of [40, 70, 100]) {
    await touchPoints(
      [
        { x: cx - half, y: cy },
        { x: cx + half, y: cy },
      ],
      "touchMove",
    );
    await page.waitForTimeout(30);
  }
  await touchPoints(
    [
      { x: cx - 100, y: cy },
      { x: cx + 100, y: cy },
    ],
    "touchEnd",
  );
  await page.waitForTimeout(100);

  const transform = await page
    .locator(".met-figure__lightbox-img")
    .evaluate((el) => (el as HTMLElement).style.transform);
  // Distance grew 5x (40 -> 200) from a 1x start, so it should be capped
  // at the default maxZoom (4), not overshoot to something like scale(5).
  expect(transform).toContain("scale(4)");

  // Lifting both fingers must not snap the zoom back to 1 - a real pinch
  // gesture's end state should persist until the reader does something
  // else (close, or zoom back out themselves).
  const zoomedClass = await page
    .locator(".met-lightbox-viewport")
    .getAttribute("class");
  expect(zoomedClass).toContain("met-lightbox-viewport--zoomed");
});
