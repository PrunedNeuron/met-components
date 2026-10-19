import { expect, test } from "@playwright/test";

test.describe("met-tabs (URL/deep-link sync)", () => {
  test("direct load with a fragment matching a tab id activates that tab", async ({
    page,
  }) => {
    await page.goto("/tabs.html#final-report-2026");
    const tabs = page.locator("met-tabs#tabs");
    await tabs.locator('[role="tablist"]').waitFor();

    await expect(page.locator("met-tab#final-report-2026")).toBeVisible();
    await expect(page.locator("met-tab#abstract")).toBeHidden();
    await expect(
      tabs.getByRole("tab", { name: "Final Report 2026" }),
    ).toHaveAttribute("aria-selected", "true");
  });

  test("a fragment targeting a descendant inside an inactive panel reveals that panel and leaves the URL untouched", async ({
    page,
  }) => {
    await page.goto("/tabs.html#fig-2026-2");
    const tabs = page.locator("met-tabs#tabs");
    await tabs.locator('[role="tablist"]').waitFor();

    await expect(page.locator("met-tab#final-report-2026")).toBeVisible();
    await expect(
      tabs.getByRole("tab", { name: "Final Report 2026" }),
    ).toHaveAttribute("aria-selected", "true");
    // The URL must stay exactly as the descendant's own fragment - never
    // rewritten to the owning tab's id (TABS.md §10's explicit
    // requirement, since a future citation link must remain shareable).
    await expect(page).toHaveURL(/#fig-2026-2$/);
    await expect(page.locator("#fig-2026-2")).toBeInViewport();
  });

  test("a later hashchange (not just the initial load) also activates/reveals correctly", async ({
    page,
  }) => {
    await page.goto("/tabs.html");
    const tabs = page.locator("met-tabs#tabs");
    await tabs.locator('[role="tablist"]').waitFor();
    await expect(tabs.getByRole("tab", { name: "Abstract" })).toHaveAttribute(
      "aria-selected",
      "true",
    );

    await page.evaluate(() => {
      window.location.hash = "#2025";
    });
    await expect(tabs.getByRole("tab", { name: "2025" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await expect(page.locator("met-tab#abstract")).toBeHidden();
  });

  test('clicking a tab replaces the URL fragment without growing browser history (history="replace", the default)', async ({
    page,
  }) => {
    await page.goto("/tabs.html");
    const tabs = page.locator("met-tabs#tabs");
    await tabs.locator('[role="tablist"]').waitFor();
    const lengthBefore = await page.evaluate(() => window.history.length);

    await tabs.getByRole("tab", { name: "2025" }).click();
    await expect(page).toHaveURL(/#2025$/);
    await tabs.getByRole("tab", { name: "Abstract" }).click();
    await expect(page).toHaveURL(/#abstract$/);

    const lengthAfter = await page.evaluate(() => window.history.length);
    expect(lengthAfter).toBe(lengthBefore);
  });

  test('history="push" makes tab-originated navigation traversable with the browser Back button, and Back genuinely restores the original panel - not just the URL', async ({
    page,
  }) => {
    await page.goto("/tabs.html");
    const tabs = page.locator("met-tabs#push-history-tabs");
    await tabs.locator('[role="tablist"]').waitFor();
    await expect(tabs.getByRole("tab", { name: "A" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await tabs.evaluate((element) => {
      element.addEventListener("met-tabs-change", (event) => {
        (element as HTMLElement).dataset.lastTabsChange = JSON.stringify(
          (event as CustomEvent).detail,
        );
      });
    });

    await tabs.getByRole("tab", { name: "B" }).click();
    await expect(page).toHaveURL(/#ph-b$/);
    await expect(tabs.getByRole("tab", { name: "B" })).toHaveAttribute(
      "aria-selected",
      "true",
    );

    // Back returns past this instance's very first tab-originated history
    // entry to the original, hashless page load - the fragment resolving
    // to empty must reset THIS instance back to its own default (A), not
    // merely leave the URL empty while B stays visibly selected.
    await page.goBack();
    await expect(page).toHaveURL((url) => !url.hash.includes("ph-b"));
    await expect(tabs.getByRole("tab", { name: "A" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await expect(tabs.getByRole("tab", { name: "A" })).toHaveAttribute(
      "tabindex",
      "0",
    );
    await expect(tabs.getByRole("tab", { name: "B" })).toHaveAttribute(
      "aria-selected",
      "false",
    );
    await expect(tabs.getByRole("tab", { name: "B" })).toHaveAttribute(
      "tabindex",
      "-1",
    );
    await expect(page.locator("met-tab#ph-a")).toBeVisible();
    await expect(page.locator("met-tab#ph-b")).toBeHidden();
    await expect
      .poll(() =>
        tabs.evaluate((element) =>
          JSON.parse((element as HTMLElement).dataset.lastTabsChange ?? "null"),
        ),
      )
      .toEqual({ active: "ph-a", previous: "ph-b", source: "url" });
  });

  test('sync-url="false" never writes the URL fragment on tab-originated activation, but the tab itself still activates', async ({
    page,
  }) => {
    await page.goto("/tabs.html");
    const tabs = page.locator("met-tabs#no-sync-tabs");
    await tabs.locator('[role="tablist"]').waitFor();
    const urlBefore = page.url();

    await tabs.getByRole("tab", { name: "B" }).click();
    await expect(tabs.getByRole("tab", { name: "B" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    expect(page.url()).toBe(urlBefore);
  });

  test("multiple independent <met-tabs> instances do not cross-react to a hash relevant only to one of them", async ({
    page,
  }) => {
    await page.goto("/tabs.html#s-y");
    const first = page.locator("met-tabs#tabs");
    const second = page.locator("met-tabs#second-tabs");
    await first.locator('[role="tablist"]').waitFor();
    await second.locator('[role="tablist"]').waitFor();

    // "#s-y" belongs only to the second instance - the first instance's
    // own default (first-enabled) selection must be completely unaffected.
    await expect(first.getByRole("tab", { name: "Abstract" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await expect(second.getByRole("tab", { name: "Y" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
  });
});

test.describe("met-tabs (motion)", () => {
  test("the default fade-up transition animates the newly active panel", async ({
    page,
  }) => {
    await page.goto("/tabs.html");
    const tabs = page.locator("met-tabs#tabs");
    await tabs.locator('[role="tablist"]').waitFor();
    const animationName = (id: string) =>
      page
        .locator(`met-tab#${id}`)
        .evaluate((el) => getComputedStyle(el).animationName);

    // The panel on screen at load is not "appearing" - only one switched to.
    expect(await animationName("abstract")).toBe("none");
    await tabs.getByRole("tab", { name: "Final Report 2026" }).click();
    expect(await animationName("final-report-2026")).not.toBe("none");
  });

  test('transition="none" applies no entrance animation', async ({ page }) => {
    await page.goto("/tabs.html");
    const tabs = page.locator("met-tabs#no-transition-tabs");
    await tabs.locator('[role="tablist"]').waitFor();

    const animationName = await page
      .locator("met-tab#nt-a")
      .evaluate((el) => getComputedStyle(el).animationName);
    expect(animationName).toBe("none");
  });

  test("prefers-reduced-motion disables the entrance animation even for the default transition", async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/tabs.html");
    const tabs = page.locator("met-tabs#tabs");
    await tabs.locator('[role="tablist"]').waitFor();

    const animationName = await page
      .locator("met-tab#abstract")
      .evaluate((el) => getComputedStyle(el).animationName);
    expect(animationName).toBe("none");
  });
});

test.describe('met-tabs (hidden="until-found"/beforematch progressive enhancement)', () => {
  test("an inactive panel is hidden with until-found in a browser that supports it", async ({
    page,
  }) => {
    await page.goto("/tabs.html");
    const tabs = page.locator("met-tabs#tabs");
    await tabs.locator('[role="tablist"]').waitFor();

    await expect(page.locator("met-tab#final-report-2026")).toHaveAttribute(
      "hidden",
      "until-found",
    );
  });

  test("a synthetic beforematch event on a hidden panel reveals it through the normal activation path", async ({
    page,
  }) => {
    await page.goto("/tabs.html");
    const tabs = page.locator("met-tabs#tabs");
    await tabs.locator('[role="tablist"]').waitFor();
    await expect(page.locator("met-tab#final-report-2026")).toBeHidden();

    await page.locator("met-tab#final-report-2026").evaluate((el) => {
      el.dispatchEvent(new Event("beforematch", { bubbles: true }));
    });

    await expect(page.locator("met-tab#final-report-2026")).toBeVisible();
    await expect(
      tabs.getByRole("tab", { name: "Final Report 2026" }),
    ).toHaveAttribute("aria-selected", "true");
  });
});
