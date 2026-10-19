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
