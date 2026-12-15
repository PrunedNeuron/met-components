import { expect, test } from "@playwright/test";

test("Thompson preview wraps independently of a nowrap table", async ({
  page,
}) => {
  await page.goto("/scholar-math.html");
  const link = page.locator("#plain .met-scholar-link");
  await expect(link).toBeVisible();
  const widths = () =>
    page.evaluate(() => [
      document.querySelector("table")?.offsetWidth,
      document.querySelector("td")?.offsetWidth,
      document.documentElement.scrollWidth,
    ]);
  const before = await widths();
  await link.hover();
  const card = page.locator("#plain .met-scholar-preview");
  await expect(card).toHaveAttribute("data-open", "true");
  await expect(card).toHaveCSS("white-space", "normal");
  const title = card.locator(".met-scholar-preview__title");
  await expect(title).toContainText("New Snow Parameterization");
  expect(
    await title.evaluate(
      (n) => n.clientHeight > 2 * parseFloat(getComputedStyle(n).lineHeight),
    ),
  ).toBe(true);
  expect(
    await card.evaluate(
      (n) =>
        n.scrollWidth <= n.clientWidth &&
        n.clientWidth > 220 &&
        n.getBoundingClientRect().right <= innerWidth &&
        n.matches(":popover-open"),
    ),
  ).toBe(true);
  expect(await widths()).toEqual(before);
});
