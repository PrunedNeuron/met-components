import { expect, test } from "@playwright/test";
import {
  fixturePage,
  fixtureToHtml,
  PRODUCTION_FIXTURES,
  type ProductionFixtureName,
  readFixture,
} from "../helpers/productionFixtures";

/**
 * Compatibility oracle for the card-family overhaul: the geometry of every
 * card/section in the real PROM and RealPEP pages, at three widths. Any
 * unintended layout change in <met-card-grid>, <met-card> or
 * <met-card-section> shows up as a snapshot diff. Regenerate deliberately
 * with `--update-snapshots` and justify each delta in the PR.
 */
const VIEWPORTS = [1280, 768, 360] as const;

for (const name of Object.keys(
  PRODUCTION_FIXTURES,
) as ProductionFixtureName[]) {
  test.describe(`production fixture ${name}`, () => {
    for (const width of VIEWPORTS) {
      test(`geometry at ${width}px`, async ({ page }) => {
        await page.setViewportSize({ width, height: 900 });
        await page.route("**/fixture.html", (route) =>
          route.fulfill({
            contentType: "text/html",
            body: fixturePage(fixtureToHtml(readFixture(name))),
          }),
        );
        // Before load, so entrance animations never start.
        await page.emulateMedia({ reducedMotion: "reduce" });
        await page.goto("/fixture.html");
        await page.waitForFunction(
          () =>
            customElements.get("met-card") !== undefined &&
            customElements.get("met-card-grid") !== undefined &&
            customElements.get("met-card-section") !== undefined,
        );
        // Every card and section rendered (chunked first renders included),
        // every image settled, then two frames for the last layout.
        await page.waitForFunction(() =>
          [...document.querySelectorAll("met-card, met-card-section")].every(
            (el) => (el.shadowRoot?.childElementCount ?? 0) > 0,
          ),
        );
        await page.evaluate(async () => {
          const images = [...document.querySelectorAll("met-card")].flatMap(
            (card) => [...(card.shadowRoot?.querySelectorAll("img") ?? [])],
          );
          // A lazy image off screen never loads; only wait for started ones.
          await Promise.all(
            images
              .filter((img) => img.loading !== "lazy" || img.complete)
              .map((img) => img.decode().catch(() => {})),
          );
          await new Promise((r) =>
            requestAnimationFrame(() => requestAnimationFrame(r)),
          );
        });

        const geometry = await page.evaluate(() => {
          const round = (n: number) => Math.round(n * 10) / 10;
          const rect = (el: Element, origin: DOMRect) => {
            const r = el.getBoundingClientRect();
            return [
              round(r.left - origin.left),
              round(r.top - origin.top),
              round(r.width),
              round(r.height),
            ];
          };
          const grids = [...document.querySelectorAll("met-card-grid")];
          return grids.map((grid) => {
            const origin = grid.getBoundingClientRect();
            return {
              grid: rect(grid, origin),
              overflowX:
                document.documentElement.scrollWidth -
                document.documentElement.clientWidth,
              cards: [...grid.querySelectorAll(":scope > met-card")].map(
                (card) => ({
                  title: card.getAttribute("title"),
                  box: rect(card, origin),
                  variant: card.getAttribute("data-resolved-variant"),
                  sections: [
                    ...card.querySelectorAll(":scope > met-card-section"),
                  ].map((s) => rect(s, origin)),
                  parts: ["media", "header", "header-link"].map((part) => {
                    const el = card.shadowRoot?.querySelector(
                      `[part="${part}"]`,
                    );
                    return el ? rect(el, origin) : null;
                  }),
                }),
              ),
            };
          });
        });

        expect(geometry.length).toBeGreaterThan(0);
        for (const g of geometry) expect(g.overflowX).toBeLessThanOrEqual(0);
        expect(`${JSON.stringify(geometry, null, 1)}\n`).toMatchSnapshot(
          `${name}-${width}.json`,
        );
      });
    }
  });
}
