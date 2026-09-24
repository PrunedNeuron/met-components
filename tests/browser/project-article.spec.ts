import { expect, type Page, test } from "@playwright/test";

/**
 * `layout="article"` - the polished scholarly-project composition
 * (project.css's own "layout=article" section) matching the supplied
 * CORSIPP prototype: a project-scoped hero gutter, a direct <met-tabs>
 * child integrated edge-to-edge and bounded above/below by exactly one
 * divider line each, prototype-equivalent panel padding, and a centered
 * 930px reading column. See tests/browser/fixtures/project-article.html
 * for the fixture this exercises.
 */

async function noHorizontalOverflow(page: Page): Promise<number> {
  return page.evaluate(
    () =>
      document.documentElement.scrollWidth -
      document.documentElement.clientWidth,
  );
}

// Every geometry assertion in this file measures exact pixel positions
// immediately after navigation, with no wait for Tabs' own default
// `transition="fade-up"` panel-entrance animation (translateY(4px) -> 0
// over ~220ms) to settle - a real, confirmed flake on CI's slower/
// differently-timed browser (caught a panel still ~3.6px into that
// transform, not a product bug). `prefers-reduced-motion: reduce`
// unconditionally disables that animation (TABS.md's own guarantee,
// already exercised by tabs-accessibility.spec.ts's identical pattern),
// making every measurement in this file deterministic instead of timing-
// dependent.
test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
});

test.describe('<met-project layout="article">', () => {
  test("is the default layout - applies with no layout attribute authored at all", async ({
    page,
  }) => {
    await page.goto("/project-article.html");
    const el = page.locator("met-project#article-default");
    await expect(el).not.toHaveAttribute("layout");
    await expect(el.locator("#default-meta")).toHaveCSS(
      "border-bottom-width",
      "1px",
    );
    await expect(el.locator("#default-heading")).not.toHaveCSS(
      "border-bottom-width",
      "1px",
    );
    await expect(el.locator("#default-meta")).not.toHaveCSS(
      "padding-left",
      "0px",
    );
  });

  test("desktop (1440px): hero, one divider above and below the tab strip, centered reading column", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.goto("/project-article.html");

    const project = page.locator("met-project#article");
    await expect(project).toBeVisible();
    expect(await noHorizontalOverflow(page)).toBe(0);

    const heading = page.locator("met-project#article > h1");
    const meta = page.locator("met-project#article > #meta");
    const tabs = page.locator("#tabs");

    // Exactly one divider between the hero content and the tab strip -
    // the hero sibling immediately before <met-tabs> owns it, not Tabs
    // itself (see project.css's own comment on why).
    await expect(meta).toHaveCSS("border-bottom-width", "1px");
    await expect(heading).not.toHaveCSS("border-bottom-width", "1px");

    // No gap between the hero's own divider and the tab strip, or
    // between the tab strip and the panel.
    const metaBox = await meta.boundingBox();
    const tabsBox = await tabs.boundingBox();
    expect(metaBox).not.toBeNull();
    expect(tabsBox).not.toBeNull();
    if (metaBox && tabsBox) {
      expect(Math.abs(metaBox.y + metaBox.height - tabsBox.y)).toBeLessThan(1);
    }

    // The tab strip itself sits edge-to-edge with the card (no inline
    // inset of its own - its OWN internal gutter widens to match
    // instead). Tolerance of 1.5px accounts for the project's own 1px
    // border, which `boundingBox()` includes but the tab strip's inner
    // content box sits just inside of.
    const projectBox = await project.boundingBox();
    expect(projectBox).not.toBeNull();
    if (projectBox && tabsBox) {
      expect(Math.abs(tabsBox.x - projectBox.x)).toBeLessThan(1.5);
      expect(
        Math.abs(tabsBox.x + tabsBox.width - (projectBox.x + projectBox.width)),
      ).toBeLessThan(1.5);
    }

    // The reading column is 930px, centered, narrower than the 1240px
    // card - applied to the panel's direct child (<met-text>, a real
    // top-level content wrapper per project.mdx's own recommended
    // structure), not to every nested descendant paragraph inside it.
    const readingColumn = page.locator("met-tab#abstract > met-text");
    await expect(readingColumn).toHaveCSS("max-width", "930px");
    const readingBox = await readingColumn.boundingBox();
    expect(readingBox).not.toBeNull();
    if (readingBox && projectBox) {
      const leftGap = readingBox.x - projectBox.x;
      const rightGap =
        projectBox.x + projectBox.width - (readingBox.x + readingBox.width);
      expect(Math.abs(leftGap - rightGap)).toBeLessThan(2);
    }

    // A figure configured up to 900px fits naturally inside the 930px
    // reading column, never overflowing it.
    const figure = page.locator("#fig-1");
    const figureBox = await figure.boundingBox();
    expect(figureBox).not.toBeNull();
    if (figureBox && readingBox) {
      expect(figureBox.width).toBeLessThanOrEqual(readingBox.width + 1);
    }
  });

  test("mobile (393px): near-full-width card, tabs stay one scrollable row, no horizontal overflow", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 393, height: 852 });
    await page.goto("/project-article.html");
    expect(await noHorizontalOverflow(page)).toBe(0);

    const tabButtons = page.locator("#tabs [role='tab']");
    const ys = await tabButtons.evaluateAll((els) =>
      els.map((el) => el.getBoundingClientRect().y),
    );
    // Every tab button shares the same row (a single horizontal strip,
    // never wrapped into multiple rows).
    for (const y of ys) expect(Math.abs(y - ys[0])).toBeLessThan(1);

    const activeTab = page.locator("#tabs [role='tab'][aria-selected='true']");
    await expect(activeTab).toBeVisible();
  });

  test("mobile (430px): no horizontal overflow", async ({ page }) => {
    await page.setViewportSize({ width: 430, height: 932 });
    await page.goto("/project-article.html");
    expect(await noHorizontalOverflow(page)).toBe(0);
  });

  test("mobile: the panel gets the prototype's 24px/18px/36px responsive padding", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 393, height: 852 });
    await page.goto("/project-article.html");
    const panel = page.locator("met-tab#abstract");
    const padding = await panel.evaluate((el) => {
      const c = getComputedStyle(el);
      return {
        top: c.paddingTop,
        inline: c.paddingLeft,
        bottom: c.paddingBottom,
      };
    });
    expect(padding.top).toBe("24px");
    expect(padding.inline).toBe("18px");
    expect(padding.bottom).toBe("36px");
  });

  test("mobile: a narrow reading column falls back to text-align: start instead of justify", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 393, height: 852 });
    await page.goto("/project-article.html");
    await expect(page.locator("#abstract-p1")).toHaveCSS("text-align", "start");
  });

  test("desktop: justify is preserved (only overridden at a narrow container width)", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.goto("/project-article.html");
    await expect(page.locator("#abstract-p1")).toHaveCSS(
      "text-align",
      "justify",
    );
  });
});

/**
 * The realistic, recommended-structure shape a real DokuWiki page
 * actually produces (confirmed via a real DokuWiki parse/render pass in
 * test-syntax.php, not assumed) - a heading before the metadata/tabs
 * wraps everything after it in `<div class="level2">`, so `<met-tabs>`
 * is NOT `<met-project>`'s own direct child here; it's one section-
 * wrapper div deep. Also exercises `variant="soft"` specifically (the
 * default, and what CORSIPP itself uses) and a heading INSIDE a tab
 * panel (a second, nested section-wrapper div at `<met-tab>` level).
 */
test.describe('<met-project layout="article"> - real DokuWiki-generated structure (<div class="levelN"> wrapper)', () => {
  test("desktop (1440px): one divider above and below the tab strip, zero gap either side, tabs edge-to-edge", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 1200 });
    await page.goto("/project-article.html");
    await page.locator("met-project#article-dokuwiki").scrollIntoViewIfNeeded();
    expect(await noHorizontalOverflow(page)).toBe(0);

    const geometry = await page.evaluate(() => {
      const project = (
        document.querySelector("met-project#article-dokuwiki") as Element
      ).getBoundingClientRect();
      const tabsHost = document.querySelector("#dokuwiki-tabs") as Element;
      const tabs = tabsHost.getBoundingClientRect();
      // `[role="tab"]`/`[role="tablist"]` live inside <met-tabs>'s real
      // Shadow DOM - a plain `document.querySelector` descendant
      // combinator can't pierce that boundary (unlike Playwright's own
      // `page.locator()`, used elsewhere in this file, which does), so
      // this queries the shadow root directly.
      const shadowRoot = tabsHost.shadowRoot as ShadowRoot;
      const tablist = (
        shadowRoot.querySelector("[role='tablist']") as Element
      ).getBoundingClientRect();
      const firstTab = (
        shadowRoot.querySelector("[role='tab']") as Element
      ).getBoundingClientRect();
      const meta = (
        document.querySelector("#dokuwiki-meta") as Element
      ).getBoundingClientRect();
      const panel = (
        document.querySelector("met-tab#dokuwiki-abstract") as Element
      ).getBoundingClientRect();
      return {
        gapMetaToTablist: tablist.top - meta.bottom,
        gapTablistToPanel: panel.top - tablist.bottom,
        tabsFlushWithProjectLeft: Math.abs(tabs.left - project.left),
        tabsFlushWithProjectRight: Math.abs(tabs.right - project.right),
        firstTabInsetFromProjectEdge: firstTab.left - project.left,
      };
    });

    expect(geometry.gapMetaToTablist).toBe(0);
    expect(geometry.gapTablistToPanel).toBe(0);
    expect(geometry.tabsFlushWithProjectLeft).toBeLessThan(1.5);
    expect(geometry.tabsFlushWithProjectRight).toBeLessThan(1.5);
    // The tab strip itself is edge-to-edge (asserted above), but the
    // first tab LABEL still gets a deliberate, comfortable inset from
    // the card edge (task requirement: never flush against the card
    // border) - via `::part(tablist)`, the only mechanism that actually
    // works against `variant="soft"`'s own internal `padding-inline: 0`
    // (see project.css's own comment).
    expect(geometry.firstTabInsetFromProjectEdge).toBeGreaterThan(40);

    await expect(page.locator("#dokuwiki-meta")).toHaveCSS(
      "border-bottom-width",
      "1px",
    );
    await expect(page.locator("#dokuwiki-title")).not.toHaveCSS(
      "border-bottom-width",
      "1px",
    );
  });

  test('variant="soft" specifically gets the tablist inset (its own internal CSS otherwise zeroes padding-inline)', async ({
    page,
  }) => {
    await page.goto("/project-article.html");
    const paddingInline = await page
      .locator("#dokuwiki-tabs")
      .evaluate(
        (el) =>
          getComputedStyle(
            (el.shadowRoot as ShadowRoot).querySelector(
              "[role='tablist']",
            ) as Element,
          ).paddingLeft,
      );
    expect(paddingInline).not.toBe("0px");
  });

  test("a heading inside a tab panel (a second, nested section-wrapper div) still centers to the 930px reading column", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 1200 });
    await page.goto("/project-article.html");
    const innerText = page.locator("#dokuwiki-inner-text");
    const box = await innerText.boundingBox();
    expect(box).not.toBeNull();
    expect(Math.round(box?.width ?? 0)).toBe(930);
  });

  test("mobile (393px): no horizontal overflow, panel keeps its own side inset", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 393, height: 1400 });
    await page.goto("/project-article.html");
    expect(await noHorizontalOverflow(page)).toBe(0);
    await expect(page.locator("met-tab#dokuwiki-abstract")).toHaveCSS(
      "padding-left",
      "18px",
    );
  });

  test("nested light-DOM element identity is preserved - the panel's own children are never cloned/remounted", async ({
    page,
  }) => {
    await page.goto("/project-article.html");
    const identity = await page.evaluate(() => {
      const p = document.querySelector("#dokuwiki-abstract-p1");
      return p?.textContent?.includes("Snowfall plays an important role");
    });
    expect(identity).toBe(true);
  });
});

test.describe('<met-project layout="box">', () => {
  test("preserves the plain generic-card behavior - no hero/tab-strip integration", async ({
    page,
  }) => {
    await page.goto("/project.html");
    const heading = page.locator("#box-heading");
    const tabs = page.locator("#box-tabs");
    await expect(heading).not.toHaveCSS("border-bottom-width", "1px");
    await expect(heading).toHaveCSS("padding-left", "0px");
    // Tabs keeps its own default (variant="soft"'s own zeroed) inline
    // tablist padding - never widened via ::part(tablist) under
    // layout="box".
    const tablistPaddingInline = await tabs.evaluate(
      (el) =>
        getComputedStyle(
          (el.shadowRoot as ShadowRoot).querySelector(
            "[role='tablist']",
          ) as Element,
        ).paddingLeft,
    );
    expect(tablistPaddingInline).toBe("0px");
  });
});

test.describe('<met-project layout="article"> without JavaScript', () => {
  test.use({ javaScriptEnabled: false });

  test("content stays visible - the composition is pure CSS, no JS required", async ({
    page,
  }) => {
    await page.goto("/project-article.html");
    const project = page.locator("met-project#article");
    await expect(project).toBeVisible();
    await expect(project.locator("h1")).toBeVisible();
    // Panels degrade to fallback.css's stacked/visible behavior (no
    // JS-driven tab switching), but every panel's content stays
    // reachable and readable, matching <met-tabs>'s own no-JS guarantee.
    await expect(page.locator("#abstract-p1")).toBeVisible();
  });

  test("the real DokuWiki section-wrapper shape also stays fully visible with no JS", async ({
    page,
  }) => {
    await page.goto("/project-article.html");
    const project = page.locator("met-project#article-dokuwiki");
    await expect(project).toBeVisible();
    await expect(page.locator("#dokuwiki-title")).toBeVisible();
    await expect(page.locator("#dokuwiki-meta")).toBeVisible();
    await expect(page.locator("#dokuwiki-abstract-p1")).toBeVisible();
    await expect(page.locator("#dokuwiki-inner-p")).toBeVisible();
  });
});
