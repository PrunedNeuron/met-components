import { expect, test } from "@playwright/test";

// Two images of different aspect ratios, both wide enough that their
// combined rendered width at a real row-height genuinely differs from the
// grid's own available container width - if the shared caption (or the
// row itself) were pulled wider than the images, a short caption text
// alone wouldn't reveal it (see this test's own regression history: the
// legacy images[] GridItem's own <figure> wrapper - introduced when the
// legacy path converged onto Figure's shared resolution logic - never
// reset the browser's UA-stylesheet default `figure { margin: 1em 40px }`,
// which silently added 80px of phantom width to every item in
// layout="row" specifically, where each item is sized from its own
// content rather than a fixed column share).
const CHART_A =
  "data:image/svg+xml,%3Csvg xmlns=%27http://www.w3.org/2000/svg%27 width=%27960%27 height=%27774%27%3E%3Crect width=%27960%27 height=%27774%27 fill=%27%232f6feb%27/%3E%3C/svg%3E";
const CHART_B =
  "data:image/svg+xml,%3Csvg xmlns=%27http://www.w3.org/2000/svg%27 width=%27816%27 height=%27774%27%3E%3Crect width=%27816%27 height=%27774%27 fill=%27%23e83e3e%27/%3E%3C/svg%3E";

test("layout=row's shared caption and row width both track the images' own rendered size, not a phantom <figure> margin (images[] leaf form)", async ({
  page,
}) => {
  await page.goto("/figure-grid.html");

  await page.evaluate(
    ({ a, b }) => {
      const grid = document.createElement("met-figure-grid");
      grid.setAttribute("images", JSON.stringify([{ src: a }, { src: b }]));
      grid.setAttribute("caption", "A short caption.");
      grid.setAttribute("columns", "2");
      grid.setAttribute("layout", "row");
      grid.setAttribute("row-height", "400");
      grid.setAttribute("zoomable", "");
      grid.setAttribute("lightbox", "");
      document.querySelector("main")?.appendChild(grid);
    },
    { a: CHART_A, b: CHART_B },
  );

  await page.waitForFunction(
    () => customElements.get("met-figure-grid") !== undefined,
  );
  await page.waitForTimeout(500);

  const result = await page.evaluate(() => {
    const grids = document.querySelectorAll("met-figure-grid");
    const grid = grids[grids.length - 1] as HTMLElement;
    const root = grid.shadowRoot;
    if (!root) throw new Error("no shadow root");
    const itemsUl = root.querySelector(".met-figure-grid__items");
    const caption = root.querySelector(".met-figure-grid__caption");
    if (!itemsUl || !caption) throw new Error("missing items/caption element");
    const items = root.querySelectorAll(".met-figure-grid__item");
    const images = Array.from(
      root.querySelectorAll(".met-figure-grid-item__img"),
    ).map((img) => img.getBoundingClientRect().width);
    return {
      itemsWidth: itemsUl.getBoundingClientRect().width,
      captionWidth: caption.getBoundingClientRect().width,
      itemWidths: Array.from(items).map(
        (el) => el.getBoundingClientRect().width,
      ),
      imageWidths: images,
    };
  });

  // The row shrink-wraps to its own content - the shared caption
  // (`.met-fill-width`) must match that exactly, not the phantom-inflated
  // width the unreset <figure> margin used to produce.
  expect(Math.abs(result.captionWidth - result.itemsWidth)).toBeLessThan(2);

  // Each <li> should hug its own image - not the image plus 80px of
  // invisible UA-stylesheet <figure> margin on either side.
  for (let i = 0; i < result.itemWidths.length; i++) {
    expect(Math.abs(result.itemWidths[i] - result.imageWidths[i])).toBeLessThan(
      2,
    );
  }
});
