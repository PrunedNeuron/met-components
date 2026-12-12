import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

const citationLink = (page: import("@playwright/test").Page, host: string) =>
  page.locator(`${host} .met-scholar-link`);
const preview = (page: import("@playwright/test").Page, host: string) =>
  page.locator(`${host} .met-scholar-preview`);

const trackScrollBehavior = (page: import("@playwright/test").Page) =>
  page.addInitScript(() => {
    window.scrollTo = new Proxy(window.scrollTo, {
      apply(scrollTo, receiver, args) {
        const [options] = args;
        if (typeof options === "object" && options?.behavior) {
          document.documentElement.dataset.scrollBehavior = options.behavior;
        }
        return Reflect.apply(scrollTo, receiver, args);
      },
    });
  });

test.describe("scholarly citations and previews", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/scholarly.html");
    await page.locator("met-cite#cite-kotsche .met-scholar-link").waitFor();
  });

  test("formats generated modes, preserves overrides, and keeps a missing target readable", async ({
    page,
  }) => {
    await expect(citationLink(page, "#cite-kotsche")).toHaveText(
      "(Kötsche et al., 2026)",
    );
    await expect(citationLink(page, "#cite-narrative")).toHaveText(
      "Kötsche et al. (2026)",
    );
    await expect(citationLink(page, "#cite-override")).toHaveText(
      "the ACP study",
    );
    await expect(citationLink(page, "#cite-missing")).toHaveText(
      "(Missing, 2099)",
    );
    // No reference, no preview: none is even loaded.
    await expect(
      page.locator(`#cite-missing .met-scholar-preview[aria-hidden="false"]`),
    ).toHaveCount(0);
  });

  for (const width of [1280, 390]) {
    test(`a short preview has no scrollbar at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      const link = citationLink(page, "#cite-kotsche");
      const card = preview(page, "#cite-kotsche");
      await link.hover();
      await expect(card).toHaveAttribute("aria-hidden", "false");
      const box = await card.evaluate((el) => ({
        sh: el.scrollHeight,
        ch: el.clientHeight,
        sw: el.scrollWidth,
        cw: el.clientWidth,
      }));
      expect(box.sh).toBeLessThanOrEqual(box.ch);
      expect(box.sw).toBeLessThanOrEqual(box.cw);
    });
  }

  test("hover and keyboard focus open the preview; Escape closes it", async ({
    page,
  }) => {
    const link = citationLink(page, "#cite-kotsche");
    const card = preview(page, "#cite-kotsche");

    await link.hover();
    await expect(card).toHaveAttribute("aria-hidden", "false");
    await expect(card).toContainText(
      "Snow microphysical processes in orographic turbulence",
    );
    // Minimal actions: open DOI, copy DOI, copy citation, go to entry.
    await expect(card.locator(".met-scholar-preview__action")).toHaveCount(4);

    await page.keyboard.press("Escape");
    await expect(card).toHaveAttribute("aria-hidden", "true");

    await link.focus();
    await expect(card).toHaveAttribute("aria-hidden", "false");
    await page.keyboard.press("Escape");
    await expect(card).toHaveAttribute("aria-hidden", "true");
  });

  test("the preview exposes its resolved Floating UI side and stays within the viewport at narrow widths", async ({
    page,
  }) => {
    const link = citationLink(page, "#cite-kotsche");
    const card = preview(page, "#cite-kotsche");

    await link.hover();
    await expect(card).toHaveAttribute("data-side", /top|bottom|left|right/);
    let box = await card.boundingBox();
    expect(box).not.toBeNull();
    expect(box?.x).toBeGreaterThanOrEqual(0);
    expect(box?.y).toBeGreaterThanOrEqual(0);
    expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(
      page.viewportSize()?.width ?? Number.POSITIVE_INFINITY,
    );

    for (const size of [
      { width: 320, height: 700 },
      { width: 360, height: 700 },
      { width: 390, height: 800 },
    ]) {
      await page.setViewportSize(size);
      await page.mouse.move(0, 0);
      await page.waitForTimeout(230);
      await link.hover();
      await expect(card).toHaveAttribute("aria-hidden", "false");
      // Measured once the enter transition has settled (the small-screen
      // sheet slides up from a few pixels below its resting place).
      await expect
        .poll(async () => {
          const settled = await card.boundingBox();
          return (settled?.y ?? 0) + (settled?.height ?? 0);
        })
        .toBeLessThanOrEqual(size.height);
      box = await card.boundingBox();
      expect(box).not.toBeNull();
      expect(box?.x).toBeGreaterThanOrEqual(0);
      expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(size.width);
    }
  });

  test("crossing from citation to preview does not flicker, preview text is selectable, and delayed close uses a grace period", async ({
    page,
  }) => {
    const link = citationLink(page, "#cite-kotsche");
    const card = preview(page, "#cite-kotsche");
    await link.hover();
    await expect(card).toHaveAttribute("aria-hidden", "false");

    const box = await card.boundingBox();
    expect(box).not.toBeNull();
    await page.mouse.move((box?.x ?? 0) + 20, (box?.y ?? 0) + 20);
    await page.waitForTimeout(230);
    await expect(card).toHaveAttribute("aria-hidden", "false");

    const selected = await card
      .locator(".met-scholar-preview__title")
      .evaluate((element) => {
        const range = document.createRange();
        range.selectNodeContents(element);
        const selection = window.getSelection();
        selection?.removeAllRanges();
        selection?.addRange(range);
        return selection?.toString() ?? "";
      });
    expect(selected).toContain("Snow microphysical processes");

    await page.mouse.move(2, 2);
    await page.waitForTimeout(100);
    await expect(card).toHaveAttribute("aria-hidden", "false");
    await page.evaluate(() => window.getSelection()?.removeAllRanges());
    await page.waitForTimeout(230);
    await expect(card).toHaveAttribute("aria-hidden", "true");
  });

  test("the preview surface is elevated (white) while the general surface token is unaffected", async ({
    page,
  }) => {
    const link = citationLink(page, "#cite-kotsche");
    const card = preview(page, "#cite-kotsche");
    await link.hover();
    await expect(card).toHaveAttribute("aria-hidden", "false");
    await expect(card).toHaveCSS("background-color", "rgb(255, 255, 255)");

    const actionSurface = await page
      .locator("#ref-2026-kotsche-2026 .met-reference__action")
      .first()
      .evaluate((element) => getComputedStyle(element).backgroundColor);
    expect(actionSurface).not.toBe("rgb(255, 255, 255)");
  });

  test("the scholarly surface has no automated accessibility violations", async ({
    page,
  }) => {
    // Keep full contrast coverage for the scholarly surface itself. Only the
    // embedded report tabs inherit the intentionally fixed tab palette, whose
    // selected-state blue/tint combination is explicitly contrast-exempt.
    // All non-contrast axe rules still run against those tabs.
    const pageResults = await new AxeBuilder({ page })
      .exclude("met-tabs#report-tabs")
      .analyze();
    const tabResults = await new AxeBuilder({ page })
      .include("met-tabs#report-tabs")
      .disableRules(["color-contrast"])
      .analyze();

    expect([...pageResults.violations, ...tabResults.violations]).toEqual([]);
  });

  test("a long preview never exceeds the viewport height and scrolls internally instead", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 800, height: 400 });
    const link = citationLink(page, "#cite-kotsche");
    const card = preview(page, "#cite-kotsche");
    await link.hover();
    await expect(card).toHaveAttribute("aria-hidden", "false");
    const box = await card.boundingBox();
    expect(box).not.toBeNull();
    expect(box?.height ?? 0).toBeLessThanOrEqual(400);
    await expect(card).toHaveCSS("overflow-y", "auto");
  });
});

test.describe("scholarly navigation, tabs, and actions", () => {
  test("same-panel navigation updates the real fragment and highlights the target", async ({
    page,
  }) => {
    await page.goto("/scholarly.html");
    await citationLink(page, "#cite-same-tab").click();
    await expect(page).toHaveURL(/#ref-same-tab$/);
    await expect(page.locator("#ref-same-tab")).toHaveAttribute(
      "data-met-target-highlight",
      "",
    );
  });

  test("authored navigation defaults can disable smooth scrolling and target highlighting", async ({
    page,
  }) => {
    await trackScrollBehavior(page);
    await page.goto("/scholarly.html");
    await page.evaluate(() => {
      const citation = document.querySelector("#cite-same-tab");
      citation?.setAttribute("smooth", "false");
      citation?.setAttribute("highlight", "false");
    });
    await expect
      .poll(() =>
        page.locator("#cite-same-tab").evaluate((element) => ({
          smooth: (element as HTMLElement & { smooth?: boolean }).smooth,
          highlight: (element as HTMLElement & { highlight?: boolean })
            .highlight,
        })),
      )
      .toEqual({ smooth: false, highlight: false });

    await citationLink(page, "#cite-same-tab").click();
    await expect(page.locator("html")).toHaveAttribute(
      "data-scroll-behavior",
      "auto",
    );
    await expect(page.locator("#ref-same-tab")).not.toHaveAttribute(
      "data-met-target-highlight",
      /.*/,
    );
  });

  test("citation navigation activates an inactive tab without moving focus to its tab button", async ({
    page,
  }) => {
    await page.goto("/scholarly.html");
    const tabs = page.locator("#report-tabs");
    await tabs.locator('[role="tablist"]').waitFor();
    await expect(page.locator("#final-report-2026")).toBeHidden();

    await citationLink(page, "#cite-kotsche").click();
    await expect(page.locator("#final-report-2026")).toBeVisible();
    await expect(
      tabs.getByRole("tab", { name: "Final Report 2026" }),
    ).toHaveAttribute("aria-selected", "true");
    await expect(page).toHaveURL(/#ref-2026-kotsche-2026$/);
    await expect(page.locator("#ref-2026-kotsche-2026")).toHaveAttribute(
      "data-met-target-highlight",
      "",
    );
    await expect(citationLink(page, "#cite-kotsche")).toBeFocused();
  });

  test("an initial deep link to a reference inside an inactive tab reveals it, highlighting only after the panel is visible", async ({
    page,
  }) => {
    await page.goto("/scholarly.html#ref-2026-kotsche-2026");
    const tabs = page.locator("#report-tabs");
    const target = page.locator("#ref-2026-kotsche-2026");
    await tabs.locator('[role="tablist"]').waitFor();
    await expect(page.locator("#final-report-2026")).toBeVisible();
    await expect(
      tabs.getByRole("tab", { name: "Final Report 2026" }),
    ).toHaveAttribute("aria-selected", "true");
    await expect(page).toHaveURL(/#ref-2026-kotsche-2026$/);
    // The highlight only ever means anything once the target is actually
    // visible - asserting both together catches a highlight applied while
    // still hidden inside an inactive panel (a race with Tabs' own reveal).
    await expect(target).toBeVisible();
    await expect(target).toHaveAttribute("data-met-target-highlight", "");
  });

  test("reduced motion uses instant scrolling and disables preview movement", async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await trackScrollBehavior(page);
    await page.goto("/scholarly.html");
    await citationLink(page, "#cite-kotsche").click();
    await expect(page.locator("html")).toHaveAttribute(
      "data-scroll-behavior",
      "auto",
    );
    await citationLink(page, "#cite-kotsche").hover();
    const card = preview(page, "#cite-kotsche");
    await expect(card).toHaveCSS("transition-duration", "0s");
    await expect(card).toHaveCSS("transform", "none");
  });

  test("citation counts backlink predictably and DOI/BibTeX actions copy normalized values", async ({
    page,
    context,
  }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await page.goto("/scholarly.html#ref-2026-kotsche-2026");
    const reference = page.locator("#ref-2026-kotsche-2026");
    const actions = reference.locator(".met-reference__actions");
    // Every action names its entry, so repeated buttons are distinguishable.
    await expect(
      actions.getByRole("link", {
        name: "DOI for Kötsche et al., 2026 (opens in a new tab)",
      }),
    ).toHaveAttribute("href", "https://doi.org/10.5194/acp-26-3277-2026");
    const backlink = actions.getByRole("link", {
      name: "Cited 3 times for Kötsche et al., 2026 - go to citation 1 of 3",
    });
    await expect(backlink).toHaveText("Cited 3×");

    await actions.getByRole("button", { name: "Copy DOI" }).click();
    await expect(actions.getByRole("status")).toHaveText("DOI copied");
    await expect
      .poll(() => page.evaluate(() => navigator.clipboard.readText()))
      .toBe("10.5194/acp-26-3277-2026");

    await actions.getByRole("button", { name: "Copy BibTeX" }).click();
    await expect(actions.getByRole("status")).toHaveText("BibTeX copied");
    await expect
      .poll(() => page.evaluate(() => navigator.clipboard.readText()))
      .toContain("@article{Kotsche2026");

    await backlink.click();
    await expect(page).toHaveURL(/#cite-kotsche$/);
    await expect(citationLink(page, "#cite-kotsche")).toBeFocused();
  });

  test("figure xrefs use the descriptor preview and the same inactive-tab navigation", async ({
    page,
  }) => {
    await page.goto("/scholarly.html");
    const link = citationLink(page, "#xref-turbulence");
    const card = preview(page, "#xref-turbulence");
    await link.hover();
    await expect(card).toHaveAttribute("aria-hidden", "false");
    await expect(card).toContainText("Figure 2");
    await expect(card).toContainText("Conceptual diagram of turbulence");
    await expect(card.locator("img")).toHaveCount(1);

    await link.click();
    await expect(page.locator("#final-report-2026")).toBeVisible();
    await expect(page).toHaveURL(/#fig-2026-turbulence$/);
    await expect(page.locator("#fig-2026-turbulence")).toHaveAttribute(
      "data-met-target-highlight",
      "",
    );
  });

  test("DokuWiki-style live DOM additions register and removals leave readable links without stale previews", async ({
    page,
  }) => {
    await page.goto("/scholarly.html");
    await page.evaluate(() => {
      const zone = document.querySelector("#live-preview-zone");
      if (!zone) return;
      zone.innerHTML = `
        <p>Dynamic <met-cite id="cite-dynamic" ref="ref-dynamic" text="(Dynamic, 2027)"></met-cite>.</p>
        <met-reference id="ref-dynamic" content-source="manual" author-short="Dynamic" year="2027" title="A dynamically inserted reference">
          Dynamic, A., 2027: A dynamically inserted reference.
        </met-reference>`;
    });
    const link = citationLink(page, "#cite-dynamic");
    await expect(link).toHaveText("(Dynamic, 2027)");
    await link.hover();
    await expect(preview(page, "#cite-dynamic")).toContainText(
      "A dynamically inserted reference",
    );

    await page.locator("#ref-dynamic").evaluate((element) => element.remove());
    await expect(link).toHaveText("(Dynamic, 2027)");
    await page.mouse.move(2, 2);
    await page.waitForTimeout(220);
    await link.hover();
    // No reference, no preview: none is even loaded.
    await expect(
      page.locator(`#cite-dynamic .met-scholar-preview[aria-hidden="false"]`),
    ).toHaveCount(0);
  });

  test("reference actions are hidden in print", async ({ page }) => {
    await page.goto("/scholarly.html#ref-2026-kotsche-2026");
    await page.emulateMedia({ media: "print" });
    await expect(
      page.locator("#ref-2026-kotsche-2026 .met-reference__actions"),
    ).toHaveCSS("display", "none");
  });

  test("heading-level renders the requested semantic tag AND visibly scales its size - not just a same-looking tag swap", async ({
    page,
  }) => {
    await page.goto("/scholarly.html");
    // `#refs-legacy` (not `#refs-2026`, which sits inside an inactive tab
    // panel by default) is already visible outside any tabs.
    const bibliography = page.locator("#refs-legacy");
    await bibliography.locator('[part="list"]').waitFor();

    const sizeFor = async (level: string) => {
      await bibliography.evaluate(
        (el, l) => el.setAttribute("heading-level", l),
        level,
      );
      const heading = bibliography.locator(
        `h${level}.met-bibliography__heading`,
      );
      await expect(heading).toBeVisible();
      return Number.parseFloat(
        await heading.evaluate((el) => getComputedStyle(el).fontSize),
      );
    };

    const h2Size = await sizeFor("2");
    const h6Size = await sizeFor("6");
    expect(h2Size).toBeGreaterThan(h6Size);
  });

  test("legacy variant with heading-level=none renders no internal heading (the page's own heading names it) and shows bullet references with the comfortable gap, no cards or actions", async ({
    page,
  }) => {
    await page.goto("/scholarly.html");
    const bibliography = page.locator("#refs-legacy");
    await expect(
      bibliography.locator(".met-bibliography__legacy-label"),
    ).toHaveCount(0);
    await expect(
      bibliography.locator(".met-bibliography__heading"),
    ).toHaveCount(0);
    await expect(bibliography.locator("h2, h3, h4, h5, h6")).toHaveCount(0);
    await expect(bibliography.locator(".met-bibliography")).toHaveAttribute(
      "aria-label",
      "References",
    );

    const first = page.locator("#ref-legacy-one");
    const second = page.locator("#ref-legacy-two");
    await expect(first.locator(".met-reference__actions")).toHaveCount(0);
    await expect(first.locator(".met-reference__number")).toHaveCount(0);

    const firstBox = await first.boundingBox();
    const secondBox = await second.boundingBox();
    expect(firstBox).not.toBeNull();
    expect(secondBox).not.toBeNull();
    const gap =
      (secondBox?.y ?? 0) - ((firstBox?.y ?? 0) + (firstBox?.height ?? 0));
    // No per-item padding; legacy's default density="comfortable" adds a 0.5em
    // gap between bullet items (compact keeps them tight).
    expect(gap).toBeGreaterThan(4);
    expect(gap).toBeLessThan(12);
  });
});

test.describe("scholarly references without JavaScript", () => {
  test.use({ javaScriptEnabled: false });

  test("authored references remain normal flow content and text overrides provide inline fallback", async ({
    page,
  }) => {
    await page.goto("/scholarly.html");
    await expect(page.locator("#ref-2026-kotsche-2026")).toContainText(
      "Snow microphysical processes in orographic turbulence",
    );
    await expect(page.locator("#ref-2026-kotsche-2026")).toBeVisible();
    await expect(page.locator("#final-report-2026")).toBeVisible();
    await expect(page.locator("#cite-kotsche")).toHaveCSS("display", "inline");
    expect(
      await page
        .locator("#cite-kotsche")
        .evaluate((element) =>
          getComputedStyle(element, "::before").content.replaceAll('"', ""),
        ),
    ).toBe("(Kötsche et al., 2026)");
    await expect(page.locator("#cite-kotsche a")).toHaveCount(0);
  });

  test("a citation without a text override falls back to its raw ref identifier", async ({
    page,
  }) => {
    await page.goto("/scholarly.html");
    expect(
      await page
        .locator("#cite-no-text")
        .evaluate((element) =>
          getComputedStyle(element, "::before").content.replaceAll('"', ""),
        ),
    ).toBe("ref-same-tab");
  });

  test("legacy references show a bullet-list look before upgrade, not the modern padded/bordered default", async ({
    page,
  }) => {
    await page.goto("/scholarly.html");
    const legacyReference = page.locator("#ref-legacy-one");
    await expect(legacyReference).toBeVisible();
    await expect(legacyReference).toHaveCSS("display", "list-item");
    await expect(legacyReference).toHaveCSS("border-bottom-style", "none");
    await expect(legacyReference).toHaveCSS("padding-top", "0px");
    await expect(legacyReference).toHaveCSS("padding-bottom", "0px");

    // The modern (non-legacy) default still gets its row padding (its
    // hairline separators sit between entries only, never after the last).
    const modernReference = page.locator("#ref-2026-kotsche-2026");
    await expect(modernReference).not.toHaveCSS("padding-top", "0px");
  });
});

test.describe("scholarly references on touch", () => {
  test.use({ hasTouch: true });

  test("a first tap opens the preview, a second tap follows the citation", async ({
    page,
  }) => {
    await page.goto("/scholarly.html");
    const link = citationLink(page, "#cite-kotsche");
    const card = preview(page, "#cite-kotsche");
    await link.tap();
    await expect(card).toHaveAttribute("aria-hidden", "false");
    await expect(page).not.toHaveURL(/#ref-2026-kotsche-2026$/);
    await link.tap();
    await expect(page).toHaveURL(/#ref-2026-kotsche-2026$/);
    await expect(page.locator("#final-report-2026")).toBeVisible();
    await expect(card).toHaveAttribute("aria-hidden", "true");
  });

  test("on a phone the preview is a bottom sheet inside the visible viewport", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 640 });
    await page.goto("/scholarly.html");
    const card = preview(page, "#cite-kotsche");
    await citationLink(page, "#cite-kotsche").tap();
    await expect(card).toHaveAttribute("data-layout", "sheet");
    await expect(card).toHaveAttribute("aria-hidden", "false");
    const box = await card.boundingBox();
    expect(box?.x ?? -1).toBeGreaterThanOrEqual(0);
    expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(360);
    expect((box?.y ?? 0) + (box?.height ?? 0)).toBeLessThanOrEqual(640);
    await card.getByRole("button", { name: "Close preview" }).tap();
    await expect(card).toHaveAttribute("aria-hidden", "true");
  });
});

test.describe("references read from their authored text", () => {
  const CHEN =
    "Chen, J.-Y., S. Trömel, A. Ryzhkov, and C. Simmer, 2021: Assessing the benefits of specific attenuation for quantitative precipitation estimation with a C-band radar network. Journal of Hydrometeorology, 22, 2617–2631, https://doi.org/10.1175/JHM-D-20-0299.1.";

  const mount = (
    page: import("@playwright/test").Page,
    body: string,
    attributes = "",
  ) =>
    page.evaluate(
      ([text, attrs]) => {
        const host = document.createElement("div");
        host.id = "extraction-host";
        host.innerHTML = `<met-bibliography extract="auto"><met-reference id="ref-read" ${attrs}><p>${text}</p></met-reference></met-bibliography>`;
        document.body.append(host);
      },
      [body, attributes] as const,
    );
  const generated = (page: import("@playwright/test").Page) =>
    page.locator("#ref-read [data-met-reference-generated]");

  test.beforeEach(async ({ page }) => {
    await page.goto("/scholarly.html");
    await page.locator("met-cite#cite-kotsche .met-scholar-link").waitFor();
  });

  test("an ordinary reference string becomes a formatted entry with an italic journal", async ({
    page,
  }) => {
    await mount(page, CHEN);
    await expect(generated(page)).toBeVisible();
    await expect(generated(page).locator("em, i").first()).toHaveText(
      "Journal of Hydrometeorology",
    );
    await expect(generated(page)).toContainText("22, 2617–2631");
  });

  test("an attribute edit re-resolves without re-reading the text, and the body edit re-reads it", async ({
    page,
  }) => {
    await mount(page, CHEN);
    await expect(generated(page)).toContainText("2021:");
    await page.evaluate(() =>
      document.querySelector("#ref-read")?.setAttribute("volume", "23"),
    );
    await expect(generated(page)).toContainText("23, 2617–2631");
    await page.evaluate(() =>
      document.querySelector("#ref-read")?.removeAttribute("volume"),
    );
    // Removing the correction restores the extracted value, never an empty field.
    await expect(generated(page)).toContainText("22, 2617–2631");
  });

  test("authored content no field holds is carried into the formatted entry", async ({
    page,
  }) => {
    await mount(
      page,
      `${CHEN.slice(0, -1)}. Data: <a href="https://example.org/data">archive</a>.`,
    );
    // Wait for extraction to settle (checking for a hidden entry earlier
    // passed only while extraction had not run yet): nothing authored is
    // lost - the extra text and its link travel with the formatted entry.
    await expect(generated(page)).toContainText("Data: archive");
    await expect(generated(page)).toContainText("https://example.org/data");
    await expect(generated(page).locator("i")).toHaveText(
      "Journal of Hydrometeorology",
    );
  });
});
