import { readFileSync } from "node:fs";
import { expect, type Page, test } from "@playwright/test";

const { mathFont } = JSON.parse(
  readFileSync("src/shared/generated-config.json", "utf8"),
) as { mathFont: string };

// What a page downloads for math: nothing at all without math, and with
// math only the configured font (never the other two MathJax fonts, never
// mhchem's fonts unless \ce/\pu is used).

const MATH_REQUEST = /\/(mathjax-fonts\/|chunks\/engine-)/;

function recordRequests(page: Page): string[] {
  const urls: string[] = [];
  page.on("request", (request) => urls.push(request.url()));
  return urls;
}

for (const fixture of ["slider", "tabs", "table", "text"]) {
  test(`${fixture}.html (no math) loads no math engine or font`, async ({
    page,
  }) => {
    const urls = recordRequests(page);
    await page.goto(`/${fixture}.html`);
    await page.waitForLoadState("networkidle");
    expect(urls.filter((url) => MATH_REQUEST.test(url))).toEqual([]);
  });
}

test("a math page loads only the configured font, and no mhchem font", async ({
  page,
}) => {
  const urls = recordRequests(page);
  await page.goto("/math.html");
  await expect
    .poll(
      async () =>
        await page
          .locator("met-math#inline")
          .evaluate(
            (el) => el.shadowRoot?.querySelector("mjx-container") !== null,
          ),
    )
    .toBe(true);
  await page.waitForLoadState("networkidle");

  const fonts = urls.filter((url) => url.includes("/mathjax-fonts/"));
  expect(fonts.length).toBeGreaterThan(0);
  for (const url of fonts) {
    expect(url).toContain(`/mathjax-fonts/${mathFont}/`);
  }
  expect(urls.some((url) => /mhchem/.test(url))).toBe(false);
});
