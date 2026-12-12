import { expect, type Page, test } from "@playwright/test";

/**
 * Responsive prose on real production project pages
 * (fixtures/project-production*.html - genuine DokuWiki output of the
 * CORSIPP and P1 pages as authored today, and of CORSIPP migrated to the
 * project sections).
 *
 * Typesetting policy: justified prose and justified captions are also
 * hyphenated, and stay justified down to an ordinary phone (375px);
 * only a very narrow column (a 320px phone) falls back to hyphenated
 * start alignment. Lists and headings are never justified, long bare
 * URLs get break opportunities, and nothing overflows the screen.
 */

const PAGES = [
  { url: "/project-production.html", hasList: true },
  { url: "/project-production-p1.html", hasList: false },
  { url: "/project-production-migrated.html", hasList: true },
] as const;

function styleOf(page: Page, selector: string) {
  return page
    .locator(selector)
    .first()
    .evaluate((el) => {
      const cs = getComputedStyle(el);
      return `${cs.textAlign}/${cs.hyphens}`;
    });
}

function captionStyle(page: Page) {
  return page
    .locator("met-figure")
    .first()
    .evaluate((el) => {
      const caption = el.shadowRoot?.querySelector(".met-figure__caption");
      if (!caption) return null;
      const cs = getComputedStyle(caption);
      return `${cs.textAlign}/${cs.hyphens}`;
    });
}

async function ready(page: Page, url: string) {
  await page.goto(url);
  await expect
    .poll(() =>
      page
        .locator("met-figure")
        .first()
        .evaluate((el) =>
          Boolean(el.shadowRoot?.querySelector(".met-figure__caption")),
        ),
    )
    .toBe(true);
}

async function noOverflow(page: Page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
}

const TAB = "met-tab#abstract";

for (const { url, hasList } of PAGES) {
  test.describe(url, () => {
    for (const width of [1280, 375]) {
      test(`${width}px: prose and justified captions are justified and hyphenated; lists and headings are not justified`, async ({
        page,
      }) => {
        await page.setViewportSize({ width, height: 900 });
        await ready(page, url);
        expect(await styleOf(page, `${TAB} p`)).toBe("justify/auto");
        expect(await captionStyle(page)).toBe("justify/auto");
        if (hasList) {
          expect(await styleOf(page, `${TAB} ol`)).toMatch(/^start\//);
          expect(await styleOf(page, `${TAB} h4`)).toMatch(/^start\//);
        }
        await noOverflow(page);
      });
    }

    test("320px: a very narrow column falls back to hyphenated start alignment", async ({
      page,
    }) => {
      await page.setViewportSize({ width: 320, height: 800 });
      await ready(page, url);
      expect(await styleOf(page, `${TAB} p`)).toBe("start/auto");
      expect(await captionStyle(page)).toBe("start/auto");
      await noOverflow(page);
    });
  });
}

test("long bare-URL links get invisible break opportunities; link text and href are unchanged", async ({
  page,
}) => {
  await page.goto("/project-production.html");
  const link = page.locator(
    'met-tab#abstract a[href="https://unileipzig.pageflow.io/dem-schnee-auf-der-spur"]',
  );
  await expect(link).toHaveAttribute("data-met-url-breaks");
  expect(await link.locator("wbr").count()).toBeGreaterThan(3);
  await expect(link).toHaveText(
    "https://unileipzig.pageflow.io/dem-schnee-auf-der-spur",
  );
});

test.describe("project sections", () => {
  test("references: a plain list and a <met-bibliography> share typography and indent", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto("/project-production-migrated.html");
    const activate = async (id: string) => {
      await page
        .locator("met-tabs")
        .evaluate((el, tab) => el.setAttribute("active", tab), id);
      await expect(page.locator(`met-tab[id="${id}"]`)).toBeVisible();
    };

    // The first entry's typography and its indent from the wrapper's own
    // edge - the plain list's `<li>` content, or the reference's content
    // inside its shadow root.
    const measure = (id: string) =>
      page
        .locator(`met-tab[id="${id}"] met-project-references`)
        .evaluate((root) => {
          const entry =
            root.querySelector("li") ?? root.querySelector("met-reference");
          const text =
            root.querySelector("li .li") ??
            root
              .querySelector("met-reference")
              ?.shadowRoot?.querySelector(".met-reference__content");
          if (!entry || !text) return null;
          const cs = getComputedStyle(text);
          // Vertical rhythm too: the space between the first and second
          // entries (DokuWiki's `<p>` margins inside references used to
          // inflate it) and from the wrapper's top to the first entry.
          const entries = root.querySelectorAll(
            ":scope li, :scope met-reference",
          );
          const second = entries[1];
          return {
            fontSize: cs.fontSize,
            lineHeight: cs.lineHeight,
            textAlign: cs.textAlign,
            overflowWrap: cs.overflowWrap,
            indent: Math.round(
              entry.getBoundingClientRect().left -
                root.getBoundingClientRect().left,
            ),
            top: Math.round(
              entry.getBoundingClientRect().top -
                root.getBoundingClientRect().top,
            ),
            gap: second
              ? Math.round(
                  second.getBoundingClientRect().top -
                    entry.getBoundingClientRect().bottom,
                )
              : null,
          };
        });

    await activate("2026");
    const list = await measure("2026");

    await activate("bib");
    await expect
      .poll(() =>
        page
          .locator('met-tab[id="bib"] met-reference')
          .first()
          .evaluate((el) => Boolean(el.shadowRoot?.childElementCount)),
      )
      .toBe(true);
    const bib = await measure("bib");

    expect(list).not.toBeNull();
    expect(list?.textAlign).toBe("start");
    // Same typography, indent and top as the plain list; only the entry
    // gap differs, because a legacy bibliography defaults to density="comfortable".
    expect({ ...bib, gap: undefined }).toEqual({ ...list, gap: undefined });
    expect(bib?.gap ?? 0).toBeGreaterThan(list?.gap ?? 0);
  });

  test("header is never justified, even inside a justified project", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto("/project-production-migrated.html");
    const header = page.locator("met-project-header");
    await header.evaluate((el) =>
      el.closest("met-project")?.setAttribute("justify", "true"),
    );
    expect(
      await header
        .locator("p")
        .last()
        .evaluate((el) => getComputedStyle(el).textAlign),
    ).toBe("start");
  });

  test("a centered header stays centered inside a justified project", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto("/project-production-migrated.html");
    const header = page.locator("met-project-header");
    await header.evaluate((el) => {
      el.closest("met-project")?.setAttribute("justify", "true");
      el.setAttribute("align", "center");
    });
    expect(
      await header
        .locator("h2")
        .evaluate((el) => getComputedStyle(el).textAlign),
    ).toBe("center");
  });
});
