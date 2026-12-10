import { expect, test } from "@playwright/test";

// Regression test: a slotted <met-figure> child composed inside a
// FigureGrid must not keep its standalone .met-figure-container margin
// (2rem auto) - that margin previously stacked on top of the grid's own
// shared-caption margin-top (0.9rem), producing ~2.9rem of unintended
// whitespace above the grid caption in layout="grid"/"justified". A
// standalone (non-composed) <met-figure> must keep its normal margin.
const IMG =
  "data:image/svg+xml,%3Csvg xmlns=%27http://www.w3.org/2000/svg%27 width=%27400%27 height=%27300%27%3E%3Crect width=%27400%27 height=%27300%27 fill=%27%232f6feb%27/%3E%3C/svg%3E";

async function composedMargin(page: import("@playwright/test").Page) {
  return page.evaluate(() => {
    const fig = document.querySelector("met-figure") as HTMLElement;
    const container = fig.shadowRoot?.querySelector(".met-figure-container");
    const style = container ? getComputedStyle(container) : null;
    return {
      marginTop: style?.marginTop ?? null,
      marginBottom: style?.marginBottom ?? null,
    };
  });
}

test('layout="grid" - slotted <met-figure> has no standalone vertical margin', async ({
  page,
}) => {
  await page.goto("/figure-grid-slotted.html");

  await page.evaluate(
    ({ src }) => {
      const grid = document.createElement("met-figure-grid");
      grid.setAttribute("title", "Figure 1");
      grid.setAttribute("caption", "A short caption.");

      const fig = document.createElement("met-figure");
      fig.setAttribute("src", src);
      fig.setAttribute("caption", "Nested figure caption.");
      grid.appendChild(fig);

      document.querySelector("#host")?.appendChild(grid);
    },
    { src: IMG },
  );

  await page.waitForFunction(
    () =>
      customElements.get("met-figure") !== undefined &&
      customElements.get("met-figure-grid") !== undefined,
  );
  await page.waitForTimeout(500);

  const { marginTop, marginBottom } = await composedMargin(page);
  expect(marginTop).toBe("0px");
  expect(marginBottom).toBe("0px");
});

test('layout="justified" - slotted <met-figure> has no standalone vertical margin', async ({
  page,
}) => {
  await page.goto("/figure-grid-slotted.html");

  await page.evaluate(
    ({ src }) => {
      const grid = document.createElement("met-figure-grid");
      grid.setAttribute("title", "Figure 1");
      grid.setAttribute("caption", "A short caption.");
      grid.setAttribute("layout", "justified");

      const fig = document.createElement("met-figure");
      fig.setAttribute("src", src);
      fig.setAttribute("caption", "Nested figure caption.");
      grid.appendChild(fig);

      document.querySelector("#host")?.appendChild(grid);
    },
    { src: IMG },
  );

  await page.waitForFunction(
    () =>
      customElements.get("met-figure") !== undefined &&
      customElements.get("met-figure-grid") !== undefined,
  );
  await page.waitForTimeout(500);

  const { marginTop, marginBottom } = await composedMargin(page);
  expect(marginTop).toBe("0px");
  expect(marginBottom).toBe("0px");
});

test('layout="row" - slotted <met-figure> still has no standalone vertical margin', async ({
  page,
}) => {
  await page.goto("/figure-grid-slotted.html");

  await page.evaluate(
    ({ src }) => {
      const grid = document.createElement("met-figure-grid");
      grid.setAttribute("title", "Figure 1");
      grid.setAttribute("caption", "A short caption.");
      grid.setAttribute("layout", "row");

      const fig = document.createElement("met-figure");
      fig.setAttribute("src", src);
      grid.appendChild(fig);

      document.querySelector("#host")?.appendChild(grid);
    },
    { src: IMG },
  );

  await page.waitForFunction(
    () =>
      customElements.get("met-figure") !== undefined &&
      customElements.get("met-figure-grid") !== undefined,
  );
  await page.waitForTimeout(500);

  const { marginTop, marginBottom } = await composedMargin(page);
  expect(marginTop).toBe("0px");
  expect(marginBottom).toBe("0px");
});

test("standalone <met-figure> (not composed in a grid) keeps its normal 2rem auto margin", async ({
  page,
}) => {
  await page.goto("/figure-grid-slotted.html");

  await page.evaluate(
    ({ src }) => {
      const fig = document.createElement("met-figure");
      fig.setAttribute("src", src);
      fig.setAttribute("caption", "Standalone figure caption.");
      document.querySelector("#host")?.appendChild(fig);
    },
    { src: IMG },
  );

  await page.waitForFunction(
    () => customElements.get("met-figure") !== undefined,
  );
  await page.waitForTimeout(500);

  const { marginTop, marginBottom } = await composedMargin(page);
  // 2rem at the default 16px root font size.
  expect(marginTop).toBe("32px");
  expect(marginBottom).toBe("32px");
});

test('layout="grid" - a slotted <met-figure> narrower than its cell (capped by --met-figure-max-width) still centers horizontally', async ({
  page,
}) => {
  await page.goto("/figure-grid-slotted.html");

  await page.evaluate(
    ({ src }) => {
      const grid = document.createElement("met-figure-grid");
      grid.setAttribute("title", "Figure 1");
      grid.setAttribute("caption", "A short caption.");
      grid.setAttribute("min-item-width", "600");

      const fig = document.createElement("met-figure");
      fig.setAttribute("src", src);
      fig.setAttribute("style", "--met-figure-max-width: 150px");
      grid.appendChild(fig);

      document.querySelector("#host")?.appendChild(grid);
    },
    { src: IMG },
  );

  await page.waitForFunction(
    () =>
      customElements.get("met-figure") !== undefined &&
      customElements.get("met-figure-grid") !== undefined,
  );
  await page.waitForTimeout(500);

  const { marginLeft, marginRight, containerWidth, cellWidth } =
    await page.evaluate(() => {
      const fig = document.querySelector("met-figure") as HTMLElement;
      const container = fig.shadowRoot?.querySelector(
        ".met-figure-container",
      ) as HTMLElement;
      const style = getComputedStyle(container);
      return {
        marginLeft: style.marginLeft,
        marginRight: style.marginRight,
        containerWidth: container.getBoundingClientRect().width,
        cellWidth: fig.getBoundingClientRect().width,
      };
    });

  // Container is capped narrower than the cell it's composed into, so
  // the auto inline margins must still resolve to equal, non-zero values
  // to keep it centered - the vertical-margin fix must not have cleared
  // them via the margin shorthand.
  expect(containerWidth).toBeLessThan(cellWidth - 10);
  expect(marginLeft).toBe(marginRight);
  expect(Number.parseFloat(marginLeft)).toBeGreaterThan(0);
});

test('layout="justified" with a percentage gap packs rows to the grid width', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1000, height: 900 });
  await page.goto("/figure-grid-slotted.html");
  await page.evaluate(
    ({ src }) => {
      const grid = document.createElement("met-figure-grid");
      grid.setAttribute("layout", "justified");
      grid.setAttribute("gap", "6%");
      for (let i = 0; i < 7; i++) {
        const fig = document.createElement("met-figure");
        fig.setAttribute("src", src);
        grid.appendChild(fig);
      }
      document.querySelector("#host")?.appendChild(grid);
    },
    { src: IMG },
  );
  await page.waitForFunction(
    () => customElements.get("met-figure-grid") !== undefined,
  );
  await page.waitForTimeout(600);
  // Every row but the last ends at the grid's end edge: a gap mis-measured
  // as 6px instead of 6% would overfill the row, wrap its last item and
  // leave the row short.
  const rows = await page.evaluate(() => {
    const list = document
      .querySelector("met-figure-grid")
      ?.shadowRoot?.querySelector(".met-figure-grid__items") as HTMLElement;
    const box = list.getBoundingClientRect();
    const ends = new Map<number, number>();
    for (const item of Array.from(list.children)) {
      const r = item.getBoundingClientRect();
      const top = Math.round(r.top);
      ends.set(top, Math.max(ends.get(top) ?? 0, r.right));
    }
    return [...ends.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(([, right]) => box.right - right);
  });
  expect(rows.length).toBeGreaterThan(1);
  for (const shortfall of rows.slice(0, -1)) {
    expect(Math.abs(shortfall)).toBeLessThanOrEqual(2);
  }
});
