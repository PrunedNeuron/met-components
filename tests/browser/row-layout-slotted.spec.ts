import { expect, test } from "@playwright/test";
import { waitForStableRowLayout } from "./rowLayoutTestUtils";

// Real-browser coverage for layout="row" slotted composition (a real
// nested <met-figure> child, in its own separate Shadow DOM, not the
// legacy images[] GridItem path that already shares FigureGrid's own
// shadow root) - jsdom has no real image loading/CSS layout, so this is
// the only way to actually confirm shared/useRowBalanceLayout.ts's
// per-item pixel width, applied to each slotted child's own wrapping
// <li>, genuinely reaches across the shadow boundary and sizes each
// child correctly: with neither figure carrying a caption here, the
// balanced-row algorithm's "every item's total rendered height matches"
// reduces to the simple case - every image sharing one common rendered
// height, with width following each child's own real aspect ratio rather
// than every child being stretched to a uniform width (see
// row-layout-balance.spec.ts for the full caption-balancing case).
const WIDE_SVG =
  "data:image/svg+xml,%3Csvg xmlns=%27http://www.w3.org/2000/svg%27 width=%27400%27 height=%27200%27%3E%3Crect width=%27400%27 height=%27200%27 fill=%27%232f6feb%27/%3E%3C/svg%3E";
const TALL_SVG =
  "data:image/svg+xml,%3Csvg xmlns=%27http://www.w3.org/2000/svg%27 width=%27200%27 height=%27400%27%3E%3Crect width=%27200%27 height=%27400%27 fill=%27%23e83e3e%27/%3E%3C/svg%3E";

test('layout="row" gives every slotted child the same rendered height, with width following its own real aspect ratio', async ({
  page,
}) => {
  await page.goto("/figure-grid-slotted.html");

  await page.evaluate(
    ({ wide, tall }) => {
      const grid = document.createElement("met-figure-grid");
      grid.setAttribute("layout", "row");

      const wideFig = document.createElement("met-figure");
      wideFig.setAttribute("src", wide);
      wideFig.setAttribute("alt", "Wide");
      grid.appendChild(wideFig);

      const tallFig = document.createElement("met-figure");
      tallFig.setAttribute("src", tall);
      tallFig.setAttribute("alt", "Tall");
      grid.appendChild(tallFig);

      document.querySelector("#host")?.appendChild(grid);
    },
    { wide: WIDE_SVG, tall: TALL_SVG },
  );

  await page.waitForFunction(
    () =>
      customElements.get("met-figure") !== undefined &&
      customElements.get("met-figure-grid") !== undefined,
  );
  // Wait for both images to actually finish loading (naturalWidth/Height
  // available) before measuring rendered layout boxes.
  await page.waitForFunction(() => {
    const figs = document.querySelectorAll("met-figure");
    return Array.from(figs).every((fig) => {
      const img = (fig as HTMLElement).shadowRoot?.querySelector("img") as
        | HTMLImageElement
        | undefined;
      return !!img && img.complete && img.naturalWidth > 0;
    });
  });
  // Polls actual rendered widths until the balanced-row algorithm
  // (shared/useRowBalanceLayout.ts) reaches a real fixed point, rather
  // than guessing a fixed delay - see rowLayoutTestUtils.ts's own header
  // comment for why a hardcoded wait is unreliable here (this fixture in
  // particular needs a ratio-correction pass, once each slotted child's
  // real aspect ratio is known, on top of the first measure/solve pass).
  await waitForStableRowLayout(page, {
    itemSelector: ".met-figure-grid__item--slotted",
  });

  const boxes = await page.evaluate(() => {
    const figs = Array.from(document.querySelectorAll("met-figure"));
    return figs.map((fig) => {
      const img = (fig as HTMLElement).shadowRoot?.querySelector(
        "img",
      ) as HTMLImageElement;
      const rect = img.getBoundingClientRect();
      return { width: rect.width, height: rect.height };
    });
  });

  expect(boxes).toHaveLength(2);
  const [wideBox, tallBox] = boxes as [
    { width: number; height: number },
    { width: number; height: number },
  ];

  // Both images share the same rendered height - with neither figure
  // carrying a caption, the balanced-row algorithm's "every item's total
  // rendered height matches" reduces to "every image's own height
  // matches" (no per-item pixel value is hardcoded here - the actual
  // solved height depends on the fixture page's own container width).
  expect(Math.abs(wideBox.height - tallBox.height)).toBeLessThan(1.5);
  expect(wideBox.height).toBeGreaterThan(0);

  // Width follows each image's own real aspect ratio at that shared
  // height, not a uniform stretched width - the wide image (2:1) renders
  // noticeably wider than the tall one (1:2) at the same height, and the
  // ratio between the two widths matches the ratio between their own
  // aspect ratios (2:1 vs 1:2 -> a 4x width difference).
  expect(wideBox.width).toBeGreaterThan(tallBox.width);
  expect(wideBox.width / tallBox.width).toBeCloseTo(4, 0);
});
