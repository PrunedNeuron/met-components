import { expect, type Page, test } from "@playwright/test";

/** The text assistive technology gets: the MathML alternative, or the
 * visual layer itself for an expression holding a link (`\eqref`). */
const shadowText = (page: Page, id: string) =>
  page.locator(`met-math#${id}`).evaluate((el) => {
    const root = (el as HTMLElement).shadowRoot;
    const layer =
      root?.querySelector(".met-math__mml") ??
      root?.querySelector(".met-math__visual:not([aria-hidden])");
    return layer?.textContent?.replace(/\s+/g, "") ?? "";
  });

/** The equation numbers the MathML alternative shows, in order. */
const tags = (page: Page, id: string) =>
  page
    .locator(`met-math#${id}`)
    .evaluate((el) =>
      [
        ...((el as HTMLElement).shadowRoot?.querySelectorAll(
          ".met-math__mml mlabeledtr > mtd:first-child",
        ) ?? []),
      ].map((td) => td.textContent?.replace(/\s+/g, "") ?? ""),
    );

test.describe("equation numbering", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/math-numbering.html");
    await expect.poll(() => shadowText(page, "ref-forward")).toBe("(5)");
  });

  test("a reference is a real, focusable link exposed once to assistive technology", async ({
    page,
  }) => {
    const ref = page.locator("met-math#ref-forward");
    await expect(ref).toMatchAriaSnapshot(
      `- link "( 5 )":\n  - /url: "#eq-energy"`,
    );
    const layers = await ref.evaluate((el) => {
      const root = (el as HTMLElement).shadowRoot;
      return {
        hidden: root
          ?.querySelector(".met-math__visual")
          ?.getAttribute("aria-hidden"),
        mml: root?.querySelectorAll(".met-math__mml").length,
      };
    });
    expect(layers).toEqual({ hidden: null, mml: 0 });
    // An expression without a link keeps the MathML alternative.
    const plain = await page
      .locator("met-math#first")
      .evaluate((el) =>
        (el as HTMLElement).shadowRoot
          ?.querySelector(".met-math__visual")
          ?.getAttribute("aria-hidden"),
      );
    expect(plain).toBe("true");
  });

  test("numbers equations page-wide in document order", async ({ page }) => {
    expect(await tags(page, "first")).toEqual(["(1)"]);
    expect(await tags(page, "unnumbered")).toEqual([]);
    expect(await tags(page, "aligned")).toEqual(["(2)", "(3)"]);
    expect(await tags(page, "starred")).toEqual([]);
    expect(await tags(page, "opt-out")).toEqual([]);
    expect(await tags(page, "opt-in")).toEqual(["(4)"]);
    expect(await tags(page, "energy-host")).toEqual(["(5)"]);
  });

  test("resolves forward, backward and per-row references", async ({
    page,
  }) => {
    expect(await shadowText(page, "ref-back")).toBe("(1)");
    expect(await shadowText(page, "ref-row")).toBe("3");
  });
});

test.describe("equation numbering: anchors, links and errors", () => {
  test("hosts get eq- ids, references link to them, xref labels them", async ({
    page,
  }) => {
    await page.goto("/math-numbering.html");
    await expect(page.locator("met-math#ref-forward")).toHaveAttribute(
      "data-tex",
      /eqref/,
    );
    // An author id is kept; the number is still exposed.
    await expect(page.locator("met-math#first")).toHaveAttribute(
      "data-equation-number",
      "1",
    );
    await expect(page.locator("met-math#energy-host")).toHaveAttribute(
      "data-equation-number",
      "5",
    );
    const xref = page.locator("met-xref#xref");
    await expect
      .poll(() =>
        xref.evaluate(
          (el) => (el as HTMLElement).shadowRoot?.textContent?.trim() ?? "",
        ),
      )
      .toBe("Eq. (5)");
  });

  test("clicking an \\eqref scrolls to its equation and updates the URL", async ({
    page,
  }) => {
    await page.goto("/math-numbering.html");
    const link = page.locator("met-math#ref-back a");
    await expect(link).toHaveAttribute("href", "#eq-first");
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    const before = await page.evaluate(() => history.length);
    await link.click();
    await expect(page).toHaveURL(/#eq-first$/);
    await expect(page.locator("met-math#first")).toBeInViewport();
    // One history entry, even though the host's own id ("first") differs
    // from the fragment the link asked for: Back returns to the page as it was.
    expect(await page.evaluate(() => history.length)).toBe(before + 1);
    await page.goBack();
    await expect(page).toHaveURL(/math-numbering\.html$/);
  });

  test("a label used twice reports a duplicate-label error", async ({
    page,
  }) => {
    const errors: unknown[] = [];
    await page.exposeFunction("recordError", (detail: unknown) =>
      errors.push(detail),
    );
    await page.addInitScript(() => {
      document.addEventListener("met-math-error", (event) =>
        // biome-ignore lint/suspicious/noExplicitAny: test bridge
        (window as any).recordError((event as CustomEvent).detail),
      );
    });
    await page.goto("/math-numbering.html");
    await expect
      .poll(() => errors)
      .toContainEqual(expect.objectContaining({ kind: "duplicate-label" }));
  });

  test("inserting an equation renumbers the ones after it", async ({
    page,
  }) => {
    await page.goto("/math-numbering.html");
    await expect.poll(() => tags(page, "energy-host")).toEqual(["(5)"]);
    await page.evaluate(() => {
      const math = document.createElement("met-math");
      math.setAttribute("display", "");
      math.setAttribute("tex", "\\begin{equation}z\\end{equation}");
      document.querySelector("#first")?.after(math);
    });
    await expect.poll(() => tags(page, "energy-host")).toEqual(["(6)"]);
    await expect.poll(() => shadowText(page, "ref-forward")).toBe("(6)");
    expect(await tags(page, "first")).toEqual(["(1)"]);
  });
});

test.describe("optional TeX packages load only when used", () => {
  test("a page without chemistry never requests mhchem; one with it does", async ({
    page,
  }) => {
    const requested: string[] = [];
    page.on("request", (request) => requested.push(request.url()));
    await page.goto("/math-packages.html");
    await expect
      .poll(() =>
        page
          .locator("met-math#plain")
          .evaluate((el) => (el as HTMLElement).getAttribute("data-tex") ?? ""),
      )
      .not.toBe("");
    const optional =
      /engine-(mhchem|physics|cancel|color|gensymb|boldsymbol)|numbering-|mathjax-mhchem/;
    expect(requested.filter((url) => optional.test(url))).toEqual([]);

    await page.evaluate(() => {
      const math = document.createElement("met-math");
      math.id = "chem";
      math.setAttribute("tex", "\\ce{CO2 + C -> 2 CO}");
      document.querySelector("#chem-slot")?.append(math);
    });
    const chem = page.locator("met-math#chem");
    await expect
      .poll(() =>
        chem.evaluate(
          (el) =>
            (el as HTMLElement).shadowRoot?.querySelector(".met-math__mml")
              ?.innerHTML ?? "",
        ),
      )
      .toContain("<msub");
    await expect(chem).not.toHaveAttribute("data-error", /.*/);
    expect(requested.some((url) => /engine-mhchem-[\w-]+\.js/.test(url))).toBe(
      true,
    );
    expect(requested.some((url) => /engine-physics/.test(url))).toBe(false);
    // The arrow glyph comes from the mhchem font extension.
    await expect
      .poll(() => requested.some((url) => /mathjax-mhchem\/woff2\//.test(url)))
      .toBe(true);
  });

  test("an undefined command reports an error but still renders", async ({
    page,
  }) => {
    await page.goto("/math-packages.html");
    const detail = await page.evaluate(
      () =>
        new Promise<unknown>((resolve) => {
          const math = document.createElement("met-math");
          math.setAttribute("tex", "\\nosuch x");
          math.addEventListener("met-math-error", (event) =>
            resolve((event as CustomEvent).detail),
          );
          document.body.append(math);
        }),
    );
    expect(detail).toEqual({
      message: "Undefined control sequence \\nosuch",
    });
  });
});
