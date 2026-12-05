import { expect, test } from "@playwright/test";

// Verifies math actually renders (not just that the right internal
// functions were called, which src/components/math/Math.test.tsx already
// mocks and checks) - against whichever engine build.config.yaml's
// math.font currently selects for this build.
test.describe("met-math rendering", () => {
  test("renders inline and display math", async ({ page }) => {
    await page.goto("/math.html");

    const inline = page.locator("met-math#inline");
    await expect(inline).toBeVisible();
    // Neither engine's rendered output should ever contain the raw,
    // unrendered LaTeX source once rendering completes.
    await expect
      .poll(
        async () =>
          (await inline.evaluate(
            (el) => (el as HTMLElement).shadowRoot?.textContent,
          )) ?? "",
      )
      .not.toContain("E = mc^2");

    const display = page.locator("met-math#display");
    await expect
      .poll(
        async () =>
          (await display.evaluate(
            (el) => (el as HTMLElement).shadowRoot?.innerHTML,
          )) ?? "",
      )
      .toContain("met-math--display");
  });

  test("invalid LaTeX always renders a visible error indicator, never a crash or blank space", async ({
    page,
  }) => {
    // Deliberately engine-agnostic: KaTeX mode (build.config.yaml's
    // math.font: null) rejects and shows Math.tsx's own "LaTeX error: ..."
    // UI, firing met-math-error (covered by src/shared/hostEvents.test.ts
    // and src/components/math/Math.test.tsx's jsdom coverage). MathJax
    // mode (the default) does NOT reject for ordinary invalid syntax - it
    // renders its own inline highlighted error node as a *successful*
    // render instead (see Math.tsx's own "asymmetric error handling"
    // comment) - so met-math-error is deliberately not asserted here,
    // only the one thing true under both: something visible renders.
    // Attached before navigation, so it catches an error thrown at any
    // point during the page's initial render, not just after this point.
    let sawPageError = false;
    page.on("pageerror", () => {
      sawPageError = true;
    });

    await page.goto("/math.html");
    const broken = page.locator("met-math#broken");
    await expect
      .poll(
        async () =>
          (await broken.evaluate(
            (el) => (el as HTMLElement).shadowRoot?.textContent?.length,
          )) ?? 0,
      )
      .toBeGreaterThan(0);

    expect(sawPageError).toBe(false);
  });
});

test.describe("met-math accessibility and copy", () => {
  const mountParagraph = async (page: import("@playwright/test").Page) => {
    await page.goto("/math.html");
    await page.evaluate(() => {
      const p = document.createElement("p");
      p.id = "sentence";
      p.innerHTML =
        'Energy <met-math id="e" tex="E = mc^2"></met-math> is conserved.';
      document.querySelector("main")?.appendChild(p);
    });
    await expect
      .poll(() =>
        page
          .locator("met-math#e")
          .evaluate(
            (el) =>
              (el as HTMLElement).shadowRoot?.querySelector("mjx-container") !==
              null,
          ),
      )
      .toBe(true);
  };

  test("copying a sentence containing standalone math yields the original LaTeX", async ({
    page,
  }) => {
    await mountParagraph(page);
    const copied = await page.evaluate(() => {
      const node = document.querySelector("#sentence") as HTMLElement;
      const selection = getSelection() as Selection;
      selection.removeAllRanges();
      const range = document.createRange();
      range.selectNodeContents(node);
      selection.addRange(range);
      const data = new DataTransfer();
      node.dispatchEvent(
        new ClipboardEvent("copy", {
          clipboardData: data,
          bubbles: true,
          cancelable: true,
          composed: true,
        }),
      );
      return data.getData("text/plain");
    });
    expect(copied).toBe("Energy \\(E = mc^2\\) is conserved.");
  });

  test("rendered math exposes a screen-reader MathML alternative and hides the visual glyphs", async ({
    page,
  }) => {
    await mountParagraph(page);
    const info = await page.locator("met-math#e").evaluate((el) => {
      const root = (el as HTMLElement).shadowRoot as ShadowRoot;
      const mml = root.querySelector("math");
      const visual = root.querySelector("mjx-container");
      return {
        hasMathML: mml !== null,
        mmlText: mml?.textContent?.replace(/\s+/g, "") ?? "",
        visualHidden: visual?.closest("[aria-hidden='true']") !== null,
      };
    });
    expect(info.hasMathML).toBe(true);
    expect(info.mmlText).toContain("mc");
    expect(info.visualHidden).toBe(true);
  });
});

test("display math keeps its block and margins from the first paint, before its chunk loads", async ({
  page,
}) => {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(/chunks\/(met|wiki)-math[^/]*\.js$/, async (route) => {
    await gate;
    await route.continue();
  });
  await page.goto("/golden.html?key=example:math:display");
  const box = () =>
    page.locator("met-math").evaluate((el) => {
      const style = getComputedStyle(el);
      return {
        display: style.display,
        marginTop: style.marginTop,
        height: el.getBoundingClientRect().height,
      };
    });
  const before = await box();
  expect(before.display).toBe("block");
  expect(before.marginTop).toBe("20px");
  expect(before.height).toBeGreaterThan(30);
  release();
  await expect(page.locator("met-math mjx-container")).toBeVisible();
});

test.describe("met-math error event, label and alignment", () => {
  test("a TeX syntax mistake fires met-math-error and marks the host", async ({
    page,
  }) => {
    await page.goto("/math.html");
    const message = await page.evaluate(
      () =>
        new Promise<string>((resolve) => {
          const el = document.createElement("met-math");
          el.addEventListener("met-math-error", (e) =>
            resolve((e as CustomEvent).detail.message),
          );
          el.setAttribute("tex", "\\frac{1}{");
          document.body.appendChild(el);
        }),
    );
    expect(message.length).toBeGreaterThan(0);
  });

  test("tag adds an equation label to display math only", async ({ page }) => {
    await page.goto("/math.html");
    await page.evaluate(() => {
      for (const [id, display] of [
        ["t-display", true],
        ["t-inline", false],
      ] as const) {
        const el = document.createElement("met-math");
        el.id = id;
        el.setAttribute("tex", "a=b");
        el.setAttribute("tag", "7");
        if (display) el.setAttribute("display", "");
        document.body.appendChild(el);
      }
    });
    const text = (id: string) =>
      page.waitForFunction((id) => {
        const mml = document
          .getElementById(id)
          ?.shadowRoot?.querySelector(".met-math__mml");
        return mml?.textContent ?? null;
      }, id);
    const display = await (await text("t-display")).jsonValue();
    expect(String(display)).toContain("7");
    const inline = await (await text("t-inline")).jsonValue();
    expect(String(inline)).not.toContain("7");
  });

  test("a label cannot inject TeX", async ({ page }) => {
    await page.goto("/math.html");
    await page.evaluate(() => {
      const el = document.createElement("met-math");
      el.id = "t-evil";
      el.setAttribute("tex", "a");
      el.setAttribute("display", "");
      el.setAttribute("tag", "1}\\href{javascript:alert(1)}{x");
      document.body.appendChild(el);
    });
    await page.waitForFunction(() =>
      document
        .getElementById("t-evil")
        ?.shadowRoot?.querySelector(".met-math__mml"),
    );
    const hasLink = await page.evaluate(
      () =>
        !!document
          .getElementById("t-evil")
          ?.shadowRoot?.querySelector("a,[href]"),
    );
    expect(hasLink).toBe(false);
  });

  test("align moves a display equation", async ({ page }) => {
    await page.goto("/math.html");
    await page.evaluate(() => {
      const el = document.createElement("met-math");
      el.id = "t-align";
      el.setAttribute("tex", "a");
      el.setAttribute("display", "");
      el.setAttribute("align", "end");
      document.body.appendChild(el);
    });
    await page.waitForFunction(() =>
      document
        .getElementById("t-align")
        ?.shadowRoot?.querySelector("[data-align]"),
    );
    const ta = await page.evaluate(() => {
      const n = document
        .getElementById("t-align")
        ?.shadowRoot?.querySelector("[data-align]") as HTMLElement;
      return getComputedStyle(n).textAlign;
    });
    expect(["end", "right"]).toContain(ta);
  });
});
