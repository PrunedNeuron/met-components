import { expect, test } from "@playwright/test";
import { waitForStableRowLayout } from "./rowLayoutTestUtils";

// The real regression case this component's spec calls out: one wide
// landscape image with a long, multi-sentence caption, next to a tall
// portrait image with a short caption - local/data-URI fixtures (never
// remote URLs, which are flaky in CI) reproducing both the aspect-ratio
// mismatch and the caption-length mismatch at once. Before the balanced-
// row fix, only image height was ever equalized - a caption this much
// longer than its neighbor's would leave the two figures' overall
// rendered heights visibly mismatched, exactly what
// shared/useRowBalanceLayout.ts now solves for.
const WIDE_LANDSCAPE =
  "data:image/svg+xml,%3Csvg xmlns=%27http://www.w3.org/2000/svg%27 width=%271600%27 height=%27600%27%3E%3Crect width=%271600%27 height=%27600%27 fill=%27%232f6feb%27/%3E%3C/svg%3E";
const TALL_PORTRAIT =
  "data:image/svg+xml,%3Csvg xmlns=%27http://www.w3.org/2000/svg%27 width=%27600%27 height=%271000%27%3E%3Crect width=%27600%27 height=%271000%27 fill=%27%23e83e3e%27/%3E%3C/svg%3E";

const LONG_CAPTION =
  "A much longer caption that runs across several sentences describing the wide landscape panel in real detail. It keeps going for a while, the way a real figure caption in a scholarly article often does, so the balanced-row algorithm has real caption-height mismatch to actually solve for.";
const SHORT_CAPTION = "A short caption.";

async function buildSlottedRow(
  page: import("@playwright/test").Page,
  attrs: Record<string, string> = {},
): Promise<void> {
  await page.goto("/figure-grid-slotted.html");

  await page.evaluate(
    ({ wide, tall, longCaption, shortCaption, attrs }) => {
      const grid = document.createElement("met-figure-grid");
      grid.setAttribute("layout", "row");
      for (const [k, v] of Object.entries(attrs)) grid.setAttribute(k, v);
      grid.setAttribute(
        "figure-defaults",
        JSON.stringify({ variant: "outline" }),
      );

      const wideFig = document.createElement("met-figure");
      wideFig.setAttribute("src", wide);
      wideFig.setAttribute("title", "Figure P1-3");
      wideFig.setAttribute("caption", longCaption);
      grid.appendChild(wideFig);

      const tallFig = document.createElement("met-figure");
      tallFig.setAttribute("src", tall);
      tallFig.setAttribute("title", "Figure P1-4");
      tallFig.setAttribute("caption", shortCaption);
      grid.appendChild(tallFig);

      document.querySelector("#host")?.appendChild(grid);
    },
    {
      wide: WIDE_LANDSCAPE,
      tall: TALL_PORTRAIT,
      longCaption: LONG_CAPTION,
      shortCaption: SHORT_CAPTION,
      attrs,
    },
  );

  await page.waitForFunction(
    () =>
      customElements.get("met-figure") !== undefined &&
      customElements.get("met-figure-grid") !== undefined,
  );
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
  // comment for why.
  await waitForStableRowLayout(page, {
    itemSelector: ".met-figure-grid__item--slotted",
  });
}

type ItemLayout = {
  liLeft: number;
  liTop: number;
  liWidth: number;
  liHeight: number;
  imgWidth: number;
  imgHeight: number;
  // The media box's own OUTER (border-box) width - the actual visual
  // "image box" the spec's caption-width rule means, as opposed to
  // imgWidth (the <img> element's own content-box width, which the
  // outline `figure-defaults` variant's border legitimately shrinks by
  // 2px relative to the media box around it - see this file's own
  // caption-width test for why the two aren't the same measurement).
  mediaWidth: number;
  captionWidth: number | null;
};

async function readItemLayouts(
  page: import("@playwright/test").Page,
): Promise<ItemLayout[]> {
  return page.evaluate(() => {
    const grid = document.querySelector("met-figure-grid") as HTMLElement;
    const root = grid.shadowRoot;
    if (!root) throw new Error("no shadow root");
    const items = Array.from(
      root.querySelectorAll(".met-figure-grid__item--slotted"),
    );
    return items.map((li) => {
      const liRect = (li as HTMLElement).getBoundingClientRect();
      const slot = li.querySelector("slot") as HTMLSlotElement;
      const figEl = slot.assignedElements()[0] as HTMLElement;
      const figRoot = figEl.shadowRoot;
      const img = figRoot?.querySelector("img") as HTMLImageElement;
      const media = figRoot?.querySelector(".met-figure__media") as
        | HTMLElement
        | undefined;
      const caption = figRoot?.querySelector(
        ".met-figure__caption, figcaption",
      ) as HTMLElement | null;
      const imgRect = img.getBoundingClientRect();
      const mediaRect = media?.getBoundingClientRect();
      return {
        liLeft: liRect.left,
        liTop: liRect.top,
        mediaWidth: mediaRect?.width ?? imgRect.width,
        liWidth: liRect.width,
        liHeight: liRect.height,
        imgWidth: imgRect.width,
        imgHeight: imgRect.height,
        captionWidth: caption ? caption.getBoundingClientRect().width : null,
      };
    });
  });
}

test('layout="row" - a single unwrapped row at desktop width, with no accidental flex-wrap', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1100, height: 900 });
  await buildSlottedRow(page);

  const items = await readItemLayouts(page);
  expect(items).toHaveLength(2);
  const [wide, tall] = items as [ItemLayout, ItemLayout];

  // Both items sit on the same horizontal line - a genuine single row,
  // not wrapped onto two lines.
  expect(Math.abs(wide.liTop - tall.liTop)).toBeLessThan(2);
  // The second item sits to the right of the first, not below it.
  expect(tall.liLeft).toBeGreaterThan(wide.liLeft + wide.liWidth - 5);

  const flexWrap = await page.evaluate(() => {
    const grid = document.querySelector("met-figure-grid") as HTMLElement;
    const itemsUl = grid.shadowRoot?.querySelector(".met-figure-grid__items");
    return itemsUl ? getComputedStyle(itemsUl).flexWrap : null;
  });
  expect(flexWrap).toBe("nowrap");
});

test('layout="row" - each image preserves its own real aspect ratio (scaled, not distorted or cropped)', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1100, height: 900 });
  await buildSlottedRow(page);

  const items = await readItemLayouts(page);
  const [wide, tall] = items as [ItemLayout, ItemLayout];
  const wideRatio = wide.imgWidth / wide.imgHeight;
  const tallRatio = tall.imgWidth / tall.imgHeight;

  // Source aspect ratios: wide 1600/600 ≈ 2.667, tall 600/1000 = 0.6.
  expect(wideRatio).toBeCloseTo(1600 / 600, 1);
  expect(tallRatio).toBeCloseTo(600 / 1000, 1);
});

test('layout="row" - a long caption stays constrained to exactly its own image\'s width, never widening the figure past it', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1100, height: 900 });
  await buildSlottedRow(page);

  const items = await readItemLayouts(page);
  for (const item of items) {
    expect(item.captionWidth).not.toBeNull();
    expect(Math.abs((item.captionWidth ?? 0) - item.liWidth)).toBeLessThan(2);
    // Compared against the media box's own outer (border-box) width, not
    // the <img> element's content-box width directly - the fixture's
    // `figure-defaults='{"variant":"outline"}'` (the spec's own real
    // regression case) draws a 1px border around the media box, which
    // legitimately shrinks the <img>'s own 100%-of-content-box width by
    // 2px without the visual image/media box itself (what the caption
    // must actually match) being any narrower than the <li>.
    expect(Math.abs(item.liWidth - item.mediaWidth)).toBeLessThan(2);
  }
});

test('layout="row" - a short-caption figure and a long-caption figure finish at the same overall rendered height', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1100, height: 900 });
  await buildSlottedRow(page);

  const items = await readItemLayouts(page);
  const [wide, tall] = items as [ItemLayout, ItemLayout];
  // Real browser text layout/font metrics - a small tolerance for
  // sub-pixel rounding across the two figures' own independent Shadow
  // DOM layout passes.
  expect(Math.abs(wide.liHeight - tall.liHeight)).toBeLessThan(2);

  // Not a trivial pass because neither caption actually took any real
  // height - the long caption must be genuinely taller than the short
  // one's own caption for this to be a meaningful assertion.
  const captionHeights = await page.evaluate(() => {
    const grid = document.querySelector("met-figure-grid") as HTMLElement;
    const root = grid.shadowRoot;
    const items = Array.from(
      root?.querySelectorAll(".met-figure-grid__item--slotted") ?? [],
    );
    return items.map((li) => {
      const slot = li.querySelector("slot") as HTMLSlotElement;
      const figEl = slot.assignedElements()[0] as HTMLElement;
      const caption = figEl.shadowRoot?.querySelector(
        ".met-figure__caption, figcaption",
      ) as HTMLElement | null;
      return caption?.getBoundingClientRect().height ?? 0;
    });
  });
  const [longCaptionHeight, shortCaptionHeight] = captionHeights as [
    number,
    number,
  ];
  expect(longCaptionHeight).toBeGreaterThan(shortCaptionHeight + 10);
});

test('layout="row" - resizing the container recalculates the balanced row', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1100, height: 900 });
  await buildSlottedRow(page);

  const beforeItems = (await readItemLayouts(page)) as [ItemLayout, ItemLayout];
  const wideAtWideViewport = beforeItems[0].liWidth;

  await page.setViewportSize({ width: 700, height: 900 });
  await waitForStableRowLayout(page, {
    itemSelector: ".met-figure-grid__item--slotted",
  });
  const [wideAfter, tallAfter] = (await readItemLayouts(page)) as [
    ItemLayout,
    ItemLayout,
  ];

  expect(wideAfter.liWidth).toBeLessThan(wideAtWideViewport - 20);
  // Still balanced after the resize.
  expect(Math.abs(wideAfter.liHeight - tallAfter.liHeight)).toBeLessThan(2);
});

test('layout="row" responsive="stack" - a genuinely narrow container stacks into one deliberate column instead of wrapping', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 900 });
  await buildSlottedRow(page, { responsive: "stack" });

  const result = await page.evaluate(() => {
    const grid = document.querySelector("met-figure-grid") as HTMLElement;
    const root = grid.shadowRoot;
    const figureEl = root?.querySelector(".met-figure-grid");
    const items = Array.from(
      root?.querySelectorAll(".met-figure-grid__item--slotted") ?? [],
    ) as HTMLElement[];
    return {
      isStacked: figureEl?.classList.contains("met-figure-grid--row-stacked"),
      tops: items.map((li) => li.getBoundingClientRect().top),
    };
  });

  expect(result.isStacked).toBe(true);
  // Each item on its own line, not side by side.
  expect(
    Math.abs((result.tops[1] ?? 0) - (result.tops[0] ?? 0)),
  ).toBeGreaterThan(50);
});

test('layout="row" - by default a narrow container becomes a swipeable gallery', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 900 });
  await buildSlottedRow(page);
  const result = await page.evaluate(() => {
    const root = document.querySelector("met-figure-grid")?.shadowRoot;
    const ul = root?.querySelector(".met-figure-grid__items") as HTMLElement;
    const tops = Array.from(
      root?.querySelectorAll(".met-figure-grid__item--slotted") ?? [],
    ).map((li) => li.getBoundingClientRect().top);
    return {
      scrolling: root
        ?.querySelector(".met-figure-grid")
        ?.classList.contains("met-figure-grid--scrolling"),
      scrollable: ul.scrollWidth > ul.clientWidth + 1,
      sameRow: Math.abs((tops[1] ?? 0) - (tops[0] ?? 0)) < 1,
    };
  });
  expect(result).toEqual({ scrolling: true, scrollable: true, sameRow: true });
});

test('layout="row" - the legacy images[] entries still work, including with the shared gallery lightbox', async ({
  page,
}) => {
  await page.goto("/figure-grid.html");
  await page.setViewportSize({ width: 1100, height: 900 });

  await page.evaluate(
    ({ wide, tall, longCaption, shortCaption }) => {
      const grid = document.createElement("met-figure-grid");
      grid.setAttribute(
        "images",
        JSON.stringify([
          {
            src: wide,
            alt: "Wide",
            title: "Wide",
            caption: longCaption,
            // A legacy images[] entry has no way to report its own
            // loaded natural size back to FigureGrid the way a slotted
            // <met-figure> child does (see FigureGrid.tsx's own
            // figureSpecRatio) - layout="row"/"justified" both need a
            // real ratio up front for this entry to size correctly, the
            // same documented requirement FigureGrid.mdx already states
            // for layout="justified".
            intrinsicWidth: 1600,
            intrinsicHeight: 600,
          },
          {
            src: tall,
            alt: "Tall",
            title: "Tall",
            caption: shortCaption,
            intrinsicWidth: 600,
            intrinsicHeight: 1000,
          },
        ]),
      );
      grid.setAttribute("layout", "row");
      grid.setAttribute("lightbox", "");
      document.querySelector("main")?.appendChild(grid);
    },
    {
      wide: WIDE_LANDSCAPE,
      tall: TALL_PORTRAIT,
      longCaption: LONG_CAPTION,
      shortCaption: SHORT_CAPTION,
    },
  );

  await page.waitForFunction(
    () => customElements.get("met-figure-grid") !== undefined,
  );
  await waitForStableRowLayout(page);

  const heights = await page.evaluate(() => {
    const grids = document.querySelectorAll("met-figure-grid");
    const grid = grids[grids.length - 1] as HTMLElement;
    const items = Array.from(
      grid.shadowRoot?.querySelectorAll(".met-figure-grid__item") ?? [],
    ) as HTMLElement[];
    return items.map((el) => el.getBoundingClientRect().height);
  });
  expect(Math.abs((heights[0] ?? 0) - (heights[1] ?? 0))).toBeLessThan(2);

  // Lightbox interaction still works - opening the first item shows the
  // shared gallery dialog.
  const grid = page.locator("met-figure-grid").last();
  await grid.locator(".met-figure-grid-item__media").first().click();
  await expect(grid.locator(".met-lightbox")).toBeVisible();
});

test('layout="row" - a legacy images[] entry with no ratio/intrinsicWidth/intrinsicHeight still balances, once its own image loads', async ({
  page,
}) => {
  // The minimal, common legacy authoring form - just `src`/`alt` - has no
  // static way to tell FigureGrid its own real aspect ratio up front
  // (figureSpecRatio() returns NaN for it). GridItem's own `onNaturalRatio`
  // (FigureGrid.tsx) closes that gap once the image actually loads, the
  // same way a slotted <met-figure> child already does via its own
  // descriptor - without it, this row would permanently balance against a
  // wrong 1:1 assumption for both these very-non-square images.
  await page.goto("/figure-grid.html");
  await page.setViewportSize({ width: 1100, height: 900 });

  await page.evaluate(
    ({ wide, tall }) => {
      const grid = document.createElement("met-figure-grid");
      grid.setAttribute(
        "images",
        JSON.stringify([
          { src: wide, alt: "Wide" },
          { src: tall, alt: "Tall" },
        ]),
      );
      grid.setAttribute("layout", "row");
      document.querySelector("main")?.appendChild(grid);
    },
    { wide: WIDE_LANDSCAPE, tall: TALL_PORTRAIT },
  );

  await page.waitForFunction(
    () => customElements.get("met-figure-grid") !== undefined,
  );
  await waitForStableRowLayout(page);

  const boxes = await page.evaluate(() => {
    const grids = document.querySelectorAll("met-figure-grid");
    const grid = grids[grids.length - 1] as HTMLElement;
    const imgs = Array.from(
      grid.shadowRoot?.querySelectorAll(".met-figure-grid-item__img") ?? [],
    ) as HTMLImageElement[];
    return imgs.map((img) => img.getBoundingClientRect());
  });
  expect(boxes).toHaveLength(2);
  const [wideBox, tallBox] = boxes as [DOMRect, DOMRect];

  // Balanced (equal total height), not the wrong 1:1-assumed equal WIDTH
  // split a permanently-NaN ratio would produce.
  expect(Math.abs(wideBox.height - tallBox.height)).toBeLessThan(2);
  // Real aspect ratios preserved - the 1600x600 landscape image renders
  // substantially wider than the 600x1000 portrait one at that shared
  // height, not roughly the same width a 1:1 fallback would produce.
  expect(wideBox.width).toBeGreaterThan(tallBox.width * 2);
});
