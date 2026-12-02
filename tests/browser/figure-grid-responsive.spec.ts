import type { Page } from "@playwright/test";
import { expect, test } from "@playwright/test";

// A figure grid narrower than `scroll-below` becomes a horizontal,
// snap-scrolling gallery with a pager (responsive="scroll", the default);
// responsive="stack" keeps the one-column stack.

const svg = (fill: string) =>
  `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="600" height="420"><rect width="600" height="420" fill="${fill}"/></svg>`)}`;
const figures = (n: number) =>
  Array.from(
    { length: n },
    (_, i) =>
      `<met-figure src="${svg(i % 2 ? "#0f766e" : "#2563eb")}" alt="Panel ${i + 1}"></met-figure>`,
  ).join("");

async function mount(page: Page, attrs: string, width: number) {
  await page.evaluate(
    ({ attrs, html, width }) => {
      const host = document.getElementById("host") as HTMLElement;
      host.style.width = `${width}px`;
      host.innerHTML = `<met-figure-grid ${attrs}>${html}</met-figure-grid>`;
    },
    { attrs, html: figures(6), width },
  );
  await expect(page.locator("met-figure-grid").locator("li")).toHaveCount(6);
}

const items = (page: Page) =>
  page.locator("met-figure-grid").evaluate((g) => {
    const ul = g.shadowRoot?.querySelector("ul") as HTMLElement;
    const lis = [...ul.querySelectorAll("li")].map((li) =>
      li.getBoundingClientRect(),
    );
    return {
      scrollable: ul.scrollWidth > ul.clientWidth + 1,
      sameRow: lis.every((r) => Math.abs(r.top - (lis[0]?.top ?? 0)) < 1),
      firstWidth: lis[0]?.width ?? 0,
      gridWidth: ul.clientWidth,
      focusable: ul.tabIndex === 0,
      label: ul.getAttribute("aria-label"),
    };
  });

test.beforeEach(async ({ page }) => {
  await page.goto("/table.html");
});

test("a narrow grid is a swipeable gallery of large panels with a pager", async ({
  page,
}) => {
  await mount(page, 'columns="6" title="Figure 3"', 360);
  const s = await items(page);
  expect(s.scrollable).toBe(true);
  expect(s.sameRow).toBe(true);
  expect(s.firstWidth).toBeGreaterThan(s.gridWidth * 0.7);
  expect(s.focusable).toBe(true);
  expect(s.label).toBe("Figure 3");
  const dots = page.locator("met-figure-grid").locator(".met-figure-grid__dot");
  await expect(dots).toHaveCount(6);
  await expect(dots.first()).toHaveAttribute("aria-current", "true");
  await dots.nth(3).click();
  await expect(dots.nth(3)).toHaveAttribute("aria-current", "true");
});

test("a wide grid keeps its columns; stack opts out", async ({ page }) => {
  await mount(page, 'columns="3"', 900);
  const wide = await items(page);
  expect(wide.scrollable).toBe(false);
  await expect(
    page.locator("met-figure-grid").locator(".met-figure-grid__pager"),
  ).toHaveCount(0);

  await mount(page, 'columns="3" responsive="stack"', 360);
  const stacked = await items(page);
  expect(stacked.scrollable).toBe(false);
  expect(stacked.sameRow).toBe(false);
});
