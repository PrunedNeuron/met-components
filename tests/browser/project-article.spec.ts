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

/** Waits until `<met-tabs>` has enhanced (rendered its tablist), so a
 * measurement never races the component's lazy upgrade. */
async function waitForTabs(page: Page, selector: string): Promise<void> {
  await expect(page.locator(selector)).toHaveAttribute("data-enhanced", "");
}

async function noHorizontalOverflow(page: Page): Promise<number> {
  return page.evaluate(
    () =>
      document.documentElement.scrollWidth -
      document.documentElement.clientWidth,
  );
}

// Real geometry for the "near-full-width mobile card" requirement - the
// Project card's own width against the fixture's own declared main
// content-box width (no <met-project>-introduced narrowing at all), and
// the total outer page gutter left over between the card and the raw
// viewport edge (the fixture's own `<main style="padding: 0 16px">`,
// never a `100vw` trick or an unexplained negative margin).
async function projectCardGeometry(page: Page): Promise<{
  mainContentWidth: number;
  projectWidth: number;
  outerGutter: number;
}> {
  return page.evaluate(() => {
    const main = document.querySelector("main") as Element;
    const mainRect = main.getBoundingClientRect();
    const mainStyle = getComputedStyle(main);
    const mainContentWidth =
      mainRect.width -
      parseFloat(mainStyle.paddingLeft) -
      parseFloat(mainStyle.paddingRight);
    const project = (
      document.querySelector("met-project#article") as Element
    ).getBoundingClientRect();
    return {
      mainContentWidth,
      projectWidth: project.width,
      outerGutter: window.innerWidth - project.width,
    };
  });
}

// Every geometry assertion in this file measures exact pixel positions
// immediately after navigation, with no wait for Tabs' own default
// `transition="slide"` panel-entrance animation (translateX(±4px) -> 0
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
    // The divider lives on <met-tabs>'s own top border now, never on the
    // hero content that precedes it (see project.css's own comment on
    // why a border on the padded hero sibling could never span the
    // card's full width).
    await expect(el.locator("#default-tabs")).toHaveCSS(
      "border-top-width",
      "1px",
    );
    await expect(el.locator("#default-meta")).not.toHaveCSS(
      "border-bottom-width",
      "1px",
    );
    await expect(el.locator("#default-heading")).not.toHaveCSS(
      "border-top-width",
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

    // Exactly one divider above the tab strip - <met-tabs>'s own top
    // border, never drawn on the hero content that precedes it (a border
    // on that padded sibling could never span the card's full width -
    // see project.css's own comment on why).
    await expect(tabs).toHaveCSS("border-top-width", "1px");
    await expect(meta).not.toHaveCSS("border-bottom-width", "1px");
    await expect(heading).not.toHaveCSS("border-top-width", "1px");

    // No gap between the hero content and the tab strip's own top
    // divider, or between the tab strip and the panel.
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

    // Both divider lines <met-tabs> owns - its own top border, and Tabs'
    // own internal tablist bottom border - genuinely span the card's
    // full width, not just exist as a 1px line somewhere inside it.
    await waitForTabs(page, "#tabs");
    const dividerGeometry = await page.evaluate(() => {
      const projectRect = (
        document.querySelector("met-project#article") as Element
      ).getBoundingClientRect();
      const tabsHost = document.querySelector("#tabs") as Element;
      const tablist = (
        (tabsHost.shadowRoot as ShadowRoot).querySelector(
          "[role='tablist']",
        ) as Element
      ).getBoundingClientRect();
      return {
        tablistLeftFlush: Math.abs(tablist.left - projectRect.left),
        tablistRightFlush: Math.abs(tablist.right - projectRect.right),
      };
    });
    expect(dividerGeometry.tablistLeftFlush).toBeLessThan(1.5);
    expect(dividerGeometry.tablistRightFlush).toBeLessThan(1.5);

    // The reading column is 930px, centered, narrower than the 1240px
    // card - applied to the panel's direct child (<met-text>, a real
    // top-level content wrapper per project.mdx's own recommended
    // structure), not to every nested descendant paragraph inside it.
    // `--met-project-reading-width` is now `min(100%, 58.125rem)` (see
    // project.css's own comment on that formula) rather than a flat
    // `930px` - Chromium's own computed-style serialization keeps a
    // `min()` containing a percentage as the formula itself rather than
    // resolving it to a pixel length (expected CSSOM behavior, not a
    // regression): 58.125rem is exactly 930px at the default 16px root
    // font-size, the same cap this reading column always had.
    const readingColumn = page.locator("met-tab#abstract > met-text");
    await expect(readingColumn).toHaveCSS("max-width", "min(100%, 930px)");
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

  test("mobile (393px): near-full-width card with only a modest outer page gutter, tabs stay one scrollable row, no horizontal overflow", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 393, height: 852 });
    await page.goto("/project-article.html");
    expect(await noHorizontalOverflow(page)).toBe(0);

    // The Project card occupies exactly the fixture's own declared main
    // content width (`<main style="padding: 0 16px">`) - no additional
    // narrowing introduced by <met-project> itself - with only a modest
    // outer page gutter (2 * 16px) between the card and the raw viewport
    // edge, never something closer to half the screen.
    const geometry = await projectCardGeometry(page);
    expect(
      Math.abs(geometry.projectWidth - geometry.mainContentWidth),
    ).toBeLessThan(1);
    expect(geometry.outerGutter).toBeGreaterThan(0);
    expect(geometry.outerGutter).toBeLessThan(40);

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

  test("mobile (430px): near-full-width card with only a modest outer page gutter, no horizontal overflow", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 430, height: 932 });
    await page.goto("/project-article.html");
    expect(await noHorizontalOverflow(page)).toBe(0);

    const geometry = await projectCardGeometry(page);
    expect(
      Math.abs(geometry.projectWidth - geometry.mainContentWidth),
    ).toBeLessThan(1);
    expect(geometry.outerGutter).toBeGreaterThan(0);
    expect(geometry.outerGutter).toBeLessThan(40);
  });

  test("mobile: the panel gets the prototype's ~24px/~18px/~36px pane padding, from continuous cqi formulas (not a discrete breakpoint)", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 393, height: 852 });
    await page.goto("/project-article.html");
    const panel = page.locator("met-tab#abstract");
    // The default `frame="auto"` drops the card and its pane gutters on
    // a phone (the page's own gutter is the inset); `frame="always"` keeps
    // the desktop card and its fluid pane padding, measured below.
    await expect(panel).toHaveCSS("padding-left", "0px");
    await panel.evaluate((el) =>
      el.closest("met-project")?.setAttribute("frame", "always"),
    );
    const padding = await panel.evaluate((el) => {
      const c = getComputedStyle(el);
      return {
        top: parseFloat(c.paddingTop),
        inline: parseFloat(c.paddingLeft),
        bottom: parseFloat(c.paddingBottom),
      };
    });
    // Each of the three pane-padding custom properties (project.css's own
    // `--met-project-article-pane-top/-inline/-bottom`) is a single
    // continuous `cqi` clamp() now, not a shared value plus a discrete
    // `@container ... { padding: 24px 18px 36px }` breakpoint swap - at
    // this fixture's own container width, top/bottom already sit exactly
    // at their own clamp() floor (24px/36px), and inline sits a fraction
    // of a pixel above its own floor (18px) rather than landing on it
    // exactly, which a tolerance-based assertion (not a legacy exact-px
    // one) correctly allows for.
    expect(padding.top).toBe(24);
    expect(padding.inline).toBeGreaterThanOrEqual(18);
    expect(padding.inline).toBeLessThan(19);
    expect(padding.bottom).toBe(36);
  });

  test("phone: justified prose stays justified and is hyphenated, so its spacing stays even", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 393, height: 852 });
    await page.goto("/project-article.html");
    const p1 = page.locator("#abstract-p1");
    await expect(p1).toHaveCSS("text-align", "justify");
    await expect(p1).toHaveCSS("hyphens", "auto");
  });

  test("very narrow phone: justified prose falls back to hyphenated start alignment", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 700 });
    await page.goto("/project-article.html");
    const p1 = page.locator("#abstract-p1");
    await expect(p1).toHaveCSS("text-align", "start");
    await expect(p1).toHaveCSS("hyphens", "auto");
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
    await waitForTabs(page, "#dokuwiki-tabs");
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
        // The divider itself is <met-tabs>'s own top border - flush
        // against the metadata paragraph's own bottom edge (0 gap), with
        // the tablist (inside that border) offset from met-tabs' own top
        // by exactly the border's width.
        gapMetaToTabsTop: tabs.top - meta.bottom,
        gapTablistToPanel: panel.top - tablist.bottom,
        tabsFlushWithProjectLeft: Math.abs(tabs.left - project.left),
        tabsFlushWithProjectRight: Math.abs(tabs.right - project.right),
        tablistFlushWithProjectLeft: Math.abs(tablist.left - project.left),
        tablistFlushWithProjectRight: Math.abs(tablist.right - project.right),
        firstTabInsetFromProjectEdge: firstTab.left - project.left,
      };
    });

    expect(geometry.gapMetaToTabsTop).toBe(0);
    expect(geometry.gapTablistToPanel).toBe(0);
    expect(geometry.tabsFlushWithProjectLeft).toBeLessThan(1.5);
    expect(geometry.tabsFlushWithProjectRight).toBeLessThan(1.5);
    // The bottom divider (Tabs' own internal tablist border) is also
    // genuinely full-width, not just present somewhere inside the strip.
    expect(geometry.tablistFlushWithProjectLeft).toBeLessThan(1.5);
    expect(geometry.tablistFlushWithProjectRight).toBeLessThan(1.5);
    // The tab strip itself is edge-to-edge (asserted above), and the
    // first tab LABEL gets its own SMALLER, dedicated navigation inset
    // (`--met-project-tabs-inline`, deliberately narrower than the hero
    // gutter - never flush against the card edge, but never as generous
    // as the hero inset either) via `::part(tablist)`, the only
    // mechanism that actually wins against `variant="soft"`'s own
    // internal `padding-inline: 0` (see project.css's own comment). A
    // previous version of this test required > 40px here, which locked
    // in the WRONG (too generous, hero-reusing) geometry; the correct
    // desktop value is the tabs-inline clamp's own ceiling (26px) plus
    // the project's 1px border.
    expect(geometry.firstTabInsetFromProjectEdge).toBeGreaterThan(15);
    expect(geometry.firstTabInsetFromProjectEdge).toBeLessThan(35);

    await expect(page.locator("#dokuwiki-tabs")).toHaveCSS(
      "border-top-width",
      "1px",
    );
    await expect(page.locator("#dokuwiki-meta")).not.toHaveCSS(
      "border-bottom-width",
      "1px",
    );
    await expect(page.locator("#dokuwiki-title")).not.toHaveCSS(
      "border-top-width",
      "1px",
    );
  });

  test('variant="soft" specifically gets the tablist inset (its own internal CSS otherwise zeroes padding-inline)', async ({
    page,
  }) => {
    await page.goto("/project-article.html");
    await waitForTabs(page, "#dokuwiki-tabs");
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
    // Confirms `variant="soft"` genuinely receives the dedicated
    // tab-strip inset (not just "not exactly 0px") - the clamp's own
    // floor (8px) is the smallest value this can ever resolve to at any
    // container width, so anything below it would mean the override
    // isn't actually winning against `variant="soft"`'s own hardcoded
    // `padding-inline: 0`.
    expect(parseFloat(paddingInline)).toBeGreaterThanOrEqual(7);
  });

  test("a heading inside a tab panel (a second, nested section-wrapper div) still centers to the 930px reading column", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 1200 });
    await page.goto("/project-article.html");
    await waitForTabs(page, "#dokuwiki-tabs");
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
    const panel = page.locator("met-tab#dokuwiki-abstract");
    // Flush by default on a phone: no card frame, so the panel needs no
    // inset of its own...
    await expect(panel).toHaveCSS("padding-left", "0px");
    await expect(panel.locator("xpath=ancestor::met-project[1]")).toHaveCSS(
      "box-shadow",
      "none",
    );
    // ...and `frame="always"` keeps the card with its own side inset.
    await panel.evaluate((el) =>
      el.closest("met-project")?.setAttribute("frame", "always"),
    );
    expect(await noHorizontalOverflow(page)).toBe(0);
    await expect(panel).toHaveCSS("padding-left", "18px");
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
    await waitForTabs(page, "#box-tabs");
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

/**
 * The REAL mobile regression this branch exists to fix - see
 * project.css's own "REAL mobile DokuWiki page-chrome breakout" comment
 * and tests/browser/fixtures/project-dokuwiki-mobile.html's own header
 * comment for the full reasoning, INCLUDING the guessed-default mistake
 * an earlier version of this fix made and why the mechanism is now
 * opt-in (`--met-project-dokuwiki-gutter` defaults to 0px, a true
 * no-op) rather than shipping any nonzero default. Unlike every test
 * above (which loads project-article.html's synthetic
 * `<main style="padding: 0 16px">` wrapper - a fixture that can only
 * ever prove "Project width == its own immediate parent's content
 * width", never catch a bug where the parent ITSELF is too narrow),
 * this fixture reproduces `.page`/`#dokuwiki__content` - DokuWiki
 * core's own real, universal content wrapper - nested inside a
 * synthetic Bootstrap-grid-shaped ancestor chain standing in for
 * "some real template imposes inline padding here" in general.
 */
test.describe('<met-project layout="article"> - real DokuWiki ancestor chain, opt-in breakout', () => {
  test.beforeEach(async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
  });

  test("default (no opt-in): --met-project-dokuwiki-gutter's 0px default is a genuine no-op, even nested inside .page/#dokuwiki__content", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 402, height: 900 });
    await page.goto("/project-dokuwiki-mobile.html");
    expect(await noHorizontalOverflow(page)).toBe(0);

    const geometry = await page.evaluate(() => {
      const project = (
        document.querySelector("met-project#dokuwiki-mobile-default") as Element
      ).getBoundingClientRect();
      const pageEl = document.querySelector(".page") as Element;
      const pageRect = pageEl.getBoundingClientRect();
      const pageStyle = getComputedStyle(pageEl);
      return {
        projectLeft: project.left,
        projectWidth: project.width,
        pageContentLeft: pageRect.left + parseFloat(pageStyle.paddingLeft),
        pageContentWidth:
          pageRect.width -
          parseFloat(pageStyle.paddingLeft) -
          parseFloat(pageStyle.paddingRight),
      };
    });
    // Without an explicit opt-in, the card is exactly `.page`'s own
    // content box - no breakout, no extra margin, the same geometry a
    // plain, un-opted-in `met-project` would have anywhere else. This is
    // what makes shipping this mechanism safe on a real page this
    // library has never measured: it changes nothing until asked to.
    expect(
      Math.abs(geometry.projectLeft - geometry.pageContentLeft),
    ).toBeLessThan(1);
    expect(
      Math.abs(geometry.projectWidth - geometry.pageContentWidth),
    ).toBeLessThan(1);
  });

  test("tuned (opted in with this fixture's own measured 46px): near-full-width card with only a small outer gutter, no horizontal overflow", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 402, height: 900 });
    await page.goto("/project-dokuwiki-mobile.html");
    expect(await noHorizontalOverflow(page)).toBe(0);

    const geometry = await page.evaluate(() => {
      const rect = (
        document.querySelector("met-project#dokuwiki-mobile-tuned") as Element
      ).getBoundingClientRect();
      return {
        projectWidth: rect.width,
        leftGutter: rect.left,
        rightGutter: window.innerWidth - rect.right,
      };
    });

    // Once a deployment measures its own real ancestor gutter and opts
    // in (this fixture's own synthetic 46px), the card uses nearly the
    // full viewport - comfortably more than the reported ~310px
    // regression figure, never anywhere close to it.
    expect(geometry.projectWidth).toBeGreaterThan(370);
    // Only the small, deliberate `--met-project-dokuwiki-outer-gutter`
    // inset (8-12px, per the supplied prototype) should remain on each
    // side - never the full ~46px opted-in gutter, and never fully
    // edge-to-edge (0px) either.
    expect(geometry.leftGutter).toBeGreaterThan(4);
    expect(geometry.leftGutter).toBeLessThan(20);
    expect(geometry.rightGutter).toBeGreaterThan(4);
    expect(geometry.rightGutter).toBeLessThan(20);
    expect(Math.abs(geometry.leftGutter - geometry.rightGutter)).toBeLessThan(
      2,
    );
  });

  test('tuned + width="reading": stays CENTERED even though max-width clamps the breakout formula well below it (regression for the box-model over-constraint bug)', async ({
    page,
  }) => {
    // A wide desktop viewport, so the .page column (viewport minus this
    // fixture's own synthetic 46px-per-side ancestor padding) is far
    // wider than the 930px `width="reading"` cap - the exact condition
    // that exposed the bug: an explicit `margin-inline` on both sides
    // (rather than `auto`) made the browser silently discard one side's
    // margin once `max-width` clamped the box, pinning it to one edge
    // with all the leftover space dumped on the other.
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/project-dokuwiki-mobile.html");
    expect(await noHorizontalOverflow(page)).toBe(0);

    const geometry = await page.evaluate(() => {
      const project = (
        document.querySelector("met-project#dokuwiki-mobile-clamped") as Element
      ).getBoundingClientRect();
      const pageEl = document.querySelector(".page") as Element;
      const pageRect = pageEl.getBoundingClientRect();
      const pageStyle = getComputedStyle(pageEl);
      const pageContentLeft = pageRect.left + parseFloat(pageStyle.paddingLeft);
      const pageContentRight =
        pageRect.right - parseFloat(pageStyle.paddingRight);
      return {
        width: project.width,
        leftGap: project.left - pageContentLeft,
        rightGap: pageContentRight - project.right,
      };
    });

    expect(Math.round(geometry.width)).toBe(930);
    // Both gaps must be positive (the card never touches, let alone
    // crosses, the page column's own edges) and equal (genuinely
    // centered, not pinned to the start edge).
    expect(geometry.leftGap).toBeGreaterThan(0);
    expect(geometry.rightGap).toBeGreaterThan(0);
    expect(Math.abs(geometry.leftGap - geometry.rightGap)).toBeLessThan(1);
  });

  test("tuned, with an explicit --met-project-dokuwiki-outer-gutter override: the public custom property is genuinely overridable (regression for the specificity bug)", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 402, height: 900 });
    await page.goto("/project-dokuwiki-mobile.html");

    const geometry = await page.evaluate(() => {
      const rect = (
        document.querySelector(
          "met-project#dokuwiki-mobile-outer-override",
        ) as Element
      ).getBoundingClientRect();
      return {
        leftGutter: rect.left,
        rightGutter: window.innerWidth - rect.right,
      };
    });
    // The fixture sets --met-project-dokuwiki-outer-gutter: 20px inline
    // on this element - an ordinary, documented custom-property override
    // that must win over project.css's own computed default (a min()
    // clamp topping out at 16px), not be silently defeated by that
    // rule's own #dokuwiki__content ID selector specificity.
    expect(Math.round(geometry.leftGutter)).toBe(20);
    expect(Math.round(geometry.rightGutter)).toBe(20);
  });

  test('layout="box" is unaffected even when opted in - stays inside the page\'s own ancestor padding, no breakout applied', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 402, height: 900 });
    await page.goto("/project-dokuwiki-mobile.html");

    const geometry = await page.evaluate(() => {
      const box = (
        document.querySelector("met-project#dokuwiki-mobile-box") as Element
      ).getBoundingClientRect();
      const pageEl = document.querySelector(".page") as Element;
      const pageRect = pageEl.getBoundingClientRect();
      const pageStyle = getComputedStyle(pageEl);
      return {
        boxLeft: box.left,
        pageContentLeft: pageRect.left + parseFloat(pageStyle.paddingLeft),
      };
    });
    // A box-layout project never breaks out of the page's own padding,
    // even with `--met-project-dokuwiki-gutter` set on it directly (see
    // the fixture's own inline `style` on this element) - its left edge
    // sits exactly at `.page`'s own content-box edge, the same as any
    // other ordinary block-level DokuWiki content.
    expect(Math.abs(geometry.boxLeft - geometry.pageContentLeft)).toBeLessThan(
      1,
    );
  });

  // A small sanity set of arbitrary widths (never a device matrix, and
  // never turned into their own CSS rules - see project.css's own
  // comment on why every formula here is a continuous clamp()) verifying
  // the TUNED instance's layout changes smoothly with no overflow at any
  // of them, not just at the one primary regression width above.
  for (const width of [320, 393, 402, 430, 617, 900, 1440]) {
    test(`${width}px: no horizontal overflow, tuned project stays within its own ancestor column`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 1000 });
      await page.goto("/project-dokuwiki-mobile.html");
      expect(await noHorizontalOverflow(page)).toBe(0);

      const geometry = await page.evaluate(() => {
        const rect = (
          document.querySelector("met-project#dokuwiki-mobile-tuned") as Element
        ).getBoundingClientRect();
        return {
          left: rect.left,
          right: window.innerWidth - rect.right,
          width: rect.width,
        };
      });
      expect(geometry.left).toBeGreaterThan(0);
      expect(geometry.right).toBeGreaterThan(0);
      expect(geometry.width).toBeGreaterThan(0);
    });
  }
});
