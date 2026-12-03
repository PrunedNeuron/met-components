import { expect, test } from "@playwright/test";

/**
 * Regression coverage for the PR #35 review-fix round: the 10 real bot
 * review comments, the user's own 10 code-review issues, and the 3
 * "strengthen the tests" asks. Each test below is annotated with which
 * issue it covers. See the plan file's "Round 2" section for the full
 * cross-reference to file/line and rationale.
 */

test.describe("met-tabs (RTL overflow navigation - User#7)", () => {
  test("edge controls enable/disable correctly and scroll in the right direction under dir=rtl", async ({
    page,
  }) => {
    await page.goto("/tabs.html");
    const tabs = page.locator("met-tabs#rtl-overflow-tabs");
    await tabs.locator('[role="tablist"]').waitFor();

    // At rest: scrolled to the strip's own visual start (RTL's negative-
    // scrollLeft model puts that at scrollLeft === 0) - the start control
    // is entirely ABSENT (nothing to scroll toward), the end control
    // (more content toward the visual left) is present.
    await expect(tabs.locator('[part~="scroll-start"]')).toHaveCount(0);
    await expect(tabs.locator('[part~="scroll-end"]')).toBeVisible();

    await tabs.locator('[part~="scroll-end"]').click();
    // In the negative-scrollLeft RTL model, scrolling "end" makes
    // scrollLeft MORE negative - the opposite sign from the LTR case.
    await expect
      .poll(async () =>
        tabs.evaluate(
          (el) =>
            (el.shadowRoot?.querySelector(".met-tabs__scroller") as HTMLElement)
              ?.scrollLeft,
        ),
      )
      .toBeLessThan(0);

    await expect(tabs.locator('[part~="scroll-start"]')).toBeVisible();
  });
});

test.describe("met-tabs (authored active off-screen on load - PR#3)", () => {
  test("an authored `active` selecting an off-screen tab in an overflowing strip is scrolled into view on load", async ({
    page,
  }) => {
    await page.goto("/tabs.html");
    const tabs = page.locator("met-tabs#overflow-active-last-tabs");
    await tabs.locator('[role="tablist"]').waitFor();

    await expect(tabs.getByRole("tab", { name: "August" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    // Checked within the tablist's own scroller bounds, NOT page-level
    // `toBeInViewport()` - the fix deliberately scrolls only the tab
    // strip's own scroller, never the surrounding page (a component that
    // itself sits below the fold must not hijack the whole page's scroll
    // position just because its own authored `active` tab needed
    // revealing within its own strip).
    const isWithinScroller = await tabs.evaluate((el) => {
      const scroller = el.shadowRoot?.querySelector(".met-tabs__scroller");
      const button = Array.from(
        el.shadowRoot?.querySelectorAll('[role="tab"]') ?? [],
      ).find((b) => b.textContent === "August");
      if (!scroller || !button) return false;
      const scrollerRect = scroller.getBoundingClientRect();
      const buttonRect = button.getBoundingClientRect();
      // A 1px tolerance for sub-pixel layout rounding at the scroller's
      // own maximum scroll position - the button can legitimately end up
      // a fraction of a pixel past the exact edge there.
      const tolerance = 1;
      return (
        buttonRect.left >= scrollerRect.left - tolerance &&
        buttonRect.right <= scrollerRect.right + tolerance
      );
    });
    expect(isWithinScroller).toBe(true);
  });
});

test.describe("met-tabs (tablist content-growth overflow detection - PR#4)", () => {
  test("adding a tab that grows the tablist's own content (without changing the scroller's box) still triggers a re-measure", async ({
    page,
  }) => {
    await page.goto("/tabs.html");
    const tabs = page.locator("met-tabs#tight-fit-tabs");
    await tabs.locator('[role="tablist"]').waitFor();
    await expect(tabs.locator('[part~="scroll-end"]')).toHaveCount(0);

    await page.evaluate(() => {
      const host = document.querySelector("met-tabs#tight-fit-tabs");
      const tab = document.createElement("met-tab");
      tab.id = "tf-long";
      tab.setAttribute(
        "label",
        "A much longer label that forces the strip to overflow",
      );
      tab.innerHTML = "<h3 data-met-tab-fallback-heading>Long</h3><p>Long.</p>";
      host?.appendChild(tab);
    });

    await expect(tabs.locator('[part~="scroll-end"]')).toBeVisible();
  });
});

test.describe("met-tabs (nested tab systems deep link - PR#7)", () => {
  test("a fragment targeting content two tab systems deep reveals every containing ancestor panel", async ({
    page,
  }) => {
    await page.goto("/tabs.html#nested-deep-target");
    const outer = page.locator("met-tabs#nested-outer-tabs");
    const inner = page.locator("met-tabs#nested-inner-tabs");
    // A plain `[role="tablist"]` locator scoped to `outer` also matches the
    // INNER instance's own tablist (a light-DOM descendant of `outer`,
    // even though its shadow-rendered tablist lives one shadow root
    // deeper) - disambiguate by accessible name instead.
    await page.getByRole("tablist", { name: "Nested outer test" }).waitFor();
    await page.getByRole("tablist", { name: "Nested inner test" }).waitFor();

    await expect(page.locator("met-tab#nested-outer-a")).toBeVisible();
    await expect(outer.getByRole("tab", { name: "Outer A" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await expect(page.locator("met-tab#nested-inner-a")).toBeVisible();
    await expect(inner.getByRole("tab", { name: "Inner A" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    // Descendant reveal never rewrites the URL, at any nesting depth.
    await expect(page).toHaveURL(/#nested-deep-target$/);
    await expect(page.locator("#nested-deep-target")).toBeInViewport();
  });
});

test.describe("met-tabs (dynamic reprocessing - PR#8)", () => {
  test("a tab added after initial load matching the current fragment is revealed without a hashchange", async ({
    page,
  }) => {
    await page.goto("/tabs.html#dynamic-target-in-c");
    const tabs = page.locator("met-tabs#dynamic-reprocess-tabs");
    await tabs.locator('[role="tablist"]').waitFor();
    // The fragment matches nothing yet - both existing tabs stay as the
    // ordinary default resolution (A active).
    await expect(tabs.getByRole("tab", { name: "A" })).toHaveAttribute(
      "aria-selected",
      "true",
    );

    await page.evaluate(() => {
      const host = document.querySelector("met-tabs#dynamic-reprocess-tabs");
      const tab = document.createElement("met-tab");
      tab.id = "drt-c";
      tab.setAttribute("label", "C");
      tab.innerHTML =
        '<h3 data-met-tab-fallback-heading>C</h3><p id="dynamic-target-in-c">C content.</p>';
      host?.appendChild(tab);
    });

    await expect(tabs.getByRole("tab", { name: "C" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await expect(page.locator("#dynamic-target-in-c")).toBeInViewport();
    // Still never rewrites the URL for a reveal.
    await expect(page).toHaveURL(/#dynamic-target-in-c$/);
  });
});

// Strengthen-test (b): duplicate page-global tab ids across two
// independent <met-tabs> instances must never cross-react.
test.describe("met-tabs (duplicate page-global tab ids - strengthen-test b)", () => {
  test("activating one instance's tab never affects another instance's own tab sharing the same id", async ({
    page,
  }) => {
    await page.goto("/tabs.html");
    const first = page.locator("met-tabs#dup-id-tabs-1");
    const second = page.locator("met-tabs#dup-id-tabs-2");
    await first.locator('[role="tablist"]').waitFor();
    await second.locator('[role="tablist"]').waitFor();

    // Both start on their own "Overview" tab (each instance's own first
    // enabled tab), despite sharing the literal id "overview".
    await expect(first.getByRole("tab", { name: "Overview" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await expect(second.getByRole("tab", { name: "Overview" })).toHaveAttribute(
      "aria-selected",
      "true",
    );

    await first.getByRole("tab", { name: "Details" }).click();
    await expect(first.getByRole("tab", { name: "Details" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    // The second instance's own "overview" tab is completely unaffected.
    await expect(second.getByRole("tab", { name: "Overview" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await expect(page.locator("met-tab#dup2-details")).toBeHidden();

    // A hash matching the shared id activates only the instance whose
    // fragment write put it there (URL sync writes the LAST-changed
    // instance's own hash) - clicking first's Details just now wrote
    // "#dup1-details", not "overview", so re-navigating to "#overview"
    // exercises both instances' own independent, scoped direct-id match.
    await page.evaluate(() => {
      window.location.hash = "#overview";
    });
    await expect(first.getByRole("tab", { name: "Overview" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await expect(second.getByRole("tab", { name: "Overview" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
  });
});

// Strengthen-test (c): the explicit plain-hidden (no `beforematch`
// support) fallback path - forces the "unsupported browser" branch and
// confirms ordinary tab-switching still works exactly as on the supported
// path, with the correct hidden/inert attributes for that path.
test.describe("met-tabs (plain-hidden fallback path - strengthen-test c)", () => {
  test("without beforematch support, inactive panels get plain hidden+inert, and ordinary tab-switching still works", async ({
    page,
  }) => {
    await page.addInitScript(() => {
      // Must be genuinely absent, not merely undefined, so
      // `"onbeforematch" in document.body` reports false.
      delete (HTMLElement.prototype as unknown as Record<string, unknown>)
        .onbeforematch;
    });
    await page.goto("/tabs.html");
    const tabs = page.locator("met-tabs#tabs");
    await tabs.locator('[role="tablist"]').waitFor();

    const inactivePanel = page.locator("met-tab#final-report-2026");
    await expect(inactivePanel).toHaveAttribute("hidden", "");
    await expect(inactivePanel).toHaveAttribute("inert", "");

    await tabs.getByRole("tab", { name: "Final Report 2026" }).click();
    await expect(inactivePanel).toBeVisible();
    await expect(inactivePanel).not.toHaveAttribute("inert", "");
    await expect(page.locator("met-tab#abstract")).toHaveAttribute(
      "hidden",
      "",
    );
    await expect(page.locator("met-tab#abstract")).toHaveAttribute("inert", "");
  });
});

test.describe("met-tabs (CSS custom property overridability - User#8)", () => {
  test("--met-tabs-tab-padding-inline set from a page-level stylesheet is honored regardless of density", async ({
    page,
  }) => {
    await page.goto("/tabs.html");
    await page.addStyleTag({
      content: "met-tabs#tabs { --met-tabs-tab-padding-inline: 40px; }",
    });
    const tabs = page.locator("met-tabs#tabs");
    await tabs.locator('[role="tablist"]').waitFor();

    const activeTab = tabs.getByRole("tab", { name: "Abstract" });
    const paddingInline = await activeTab.evaluate(
      (el) => getComputedStyle(el).paddingInlineStart,
    );
    expect(paddingInline).toBe("40px");
  });

  test("--met-tabs-transition-duration set from a page-level stylesheet is honored when transition-duration is left at its default", async ({
    page,
  }) => {
    await page.goto("/tabs.html");
    await page.addStyleTag({
      content: "met-tabs#tabs { --met-tabs-transition-duration: 999ms; }",
    });
    const tabs = page.locator("met-tabs#tabs");
    await tabs.locator('[role="tablist"]').waitFor();

    const duration = await page
      .locator("met-tab#abstract")
      .evaluate((el) => getComputedStyle(el).animationDuration);
    expect(duration).toBe("0.999s");
  });
});
