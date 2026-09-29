import { expect, test } from "@playwright/test";
import { waitForStableRowLayout } from "./rowLayoutTestUtils";

// Regression test: layout="row" with slotted <met-figure> children plus a
// title/caption - the exact shape that previously collapsed both slotted
// figures to zero width
// (invisible images, a caption stuck at its --met-caption-min-width
// floor). Root cause was two-fold: (1) every ordinary block box between
// each slotted <met-figure>'s own :host and its <img>
// (.met-figure-container, .met-figure, .met-figure__media) was
// width:100% with nothing above it ever providing a definite size to
// resolve that percentage against - a circular dependency the <li>'s own
// flex:0 1 auto (content-based) sizing fed right into; and (2)
// .met-figure-container's container-type:inline-size (for its own
// unrelated @container float/side rules) gave it inline-size
// containment, which defeats width:fit-content outright (containment
// means "size as if this had no content" by definition) - so simply
// switching those widths to fit-content wasn't enough on its own.
const CHART_A =
  "data:image/svg+xml,%3Csvg xmlns=%27http://www.w3.org/2000/svg%27 width=%27960%27 height=%27774%27%3E%3Crect width=%27960%27 height=%27774%27 fill=%27%232f6feb%27/%3E%3C/svg%3E";
const CHART_B =
  "data:image/svg+xml,%3Csvg xmlns=%27http://www.w3.org/2000/svg%27 width=%27816%27 height=%27774%27%3E%3Crect width=%27816%27 height=%27774%27 fill=%27%23e83e3e%27/%3E%3C/svg%3E";

test('layout="row" with slotted children and a caption - images render at their real size, not collapsed to zero width', async ({
  page,
}) => {
  await page.goto("/figure-grid-slotted.html");

  await page.evaluate(
    ({ a, b }) => {
      const grid = document.createElement("met-figure-grid");
      grid.setAttribute("title", "Figure 2");
      grid.setAttribute("caption", "A short caption.");
      grid.setAttribute("layout", "row");

      const fig1 = document.createElement("met-figure");
      fig1.setAttribute("src", a);
      grid.appendChild(fig1);

      const fig2 = document.createElement("met-figure");
      fig2.setAttribute("src", b);
      grid.appendChild(fig2);

      document.querySelector("#host")?.appendChild(grid);
    },
    { a: CHART_A, b: CHART_B },
  );

  await page.waitForFunction(
    () =>
      customElements.get("met-figure") !== undefined &&
      customElements.get("met-figure-grid") !== undefined,
  );
  await waitForStableRowLayout(page, {
    itemSelector: ".met-figure-grid__item--slotted",
  });

  const result = await page.evaluate(() => {
    const slottedFigures = Array.from(document.querySelectorAll("met-figure"));
    return slottedFigures.map((fig) => {
      const figEl = fig as HTMLElement;
      const root = figEl.shadowRoot;
      const img = root?.querySelector("img");
      return {
        hostWidth: figEl.getBoundingClientRect().width,
        imgWidth: img?.getBoundingClientRect().width ?? 0,
      };
    });
  });

  expect(result).toHaveLength(2);
  for (const { hostWidth, imgWidth } of result) {
    expect(hostWidth).toBeGreaterThan(50);
    expect(Math.abs(hostWidth - imgWidth)).toBeLessThan(2);
  }
  // The 2:1-ish and ~1.05:1 aspect ratios (960x774 vs 816x774) at a
  // shared row height must render at genuinely different widths.
  expect(Math.abs(result[0].hostWidth - result[1].hostWidth)).toBeGreaterThan(
    10,
  );
});
