import { expect, test } from "@playwright/test";

const texs = (page: import("@playwright/test").Page, scope: string) =>
  page
    .locator(`${scope} met-math`)
    .evaluateAll((elements) =>
      elements.map((el) => [
        el.getAttribute("tex"),
        el.hasAttribute("display"),
      ]),
    );

test.describe("delimited math in component content", () => {
  test("renders $…$, $$…$$ and \\(…\\) in text, card sections and tabs as <met-math>", async ({
    page,
  }) => {
    await page.goto("/math-delimiters.html");
    await expect
      .poll(() => texs(page, "#text"))
      .toEqual([
        ["E = mc^2", false],
        ["\\int_0^1 x\\,dx", true],
      ]);
    await expect.poll(() => texs(page, "#card")).toEqual([["\\alpha", false]]);
    await expect.poll(() => texs(page, "#tabs")).toEqual([["a + b", false]]);
    await expect(page.locator("#text")).toContainText(
      "prices $5 and $10 stay text",
    );
    await expect(page.locator("#text code")).toHaveText("$code$");
    await expect(page.locator("#text [data-no-math]")).toHaveText(
      "$opted-out$",
    );
    // Each one is typeset by the math engine (copy-as-LaTeX source set).
    await expect(page.locator("#text met-math").first()).toHaveAttribute(
      "data-tex",
      "\\(E = mc^2\\)",
    );
  });

  test("text added later is rendered too", async ({ page }) => {
    await page.goto("/math-delimiters.html");
    await expect.poll(() => texs(page, "#text")).toHaveLength(2);
    await page.evaluate(() => {
      const p = document.createElement("p");
      p.textContent = "Later $y^2$.";
      document.querySelector("#text")?.append(p);
    });
    await expect.poll(() => texs(page, "#text")).toHaveLength(3);
  });

  test("a page whose dollars are prices loads neither the scanner nor the math engine", async ({
    page,
  }) => {
    const requested: string[] = [];
    page.on("request", (request) => requested.push(request.url()));
    await page.goto("/math-delimiters-none.html");
    await page.waitForLoadState("networkidle");
    await expect(page.locator("met-text met-math")).toHaveCount(0);
    expect(
      requested.filter((url) =>
        /delimiterMathScan|engine-|chtml-|met-math-/.test(url),
      ),
    ).toEqual([]);
  });
});
