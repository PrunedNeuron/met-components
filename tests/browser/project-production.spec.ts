import { expect, type Page, test } from "@playwright/test";

/**
 * Responsive prose on real production project pages
 * (fixtures/project-production*.html - genuine DokuWiki output of the
 * CORSIPP page, as authored today and migrated to the project sections).
 *
 * Desktop: running paragraphs stay justified exactly as authored, while
 * lists, headings and the reference list are start-aligned and an explicit
 * caption-align="justify" stays justified. Phone: everything falls back to
 * start alignment and nothing overflows the screen.
 */

const PAGES = [
  "/project-production.html",
  "/project-production-migrated.html",
] as const;

function alignOf(page: Page, selector: string) {
  return page
    .locator(selector)
    .first()
    .evaluate((el) => getComputedStyle(el).textAlign);
}

function captionAlign(page: Page) {
  return page
    .locator("met-figure")
    .first()
    .evaluate((el) => {
      const caption = el.shadowRoot?.querySelector(".met-figure__caption");
      return caption ? getComputedStyle(caption).textAlign : null;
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

for (const url of PAGES) {
  test.describe(url, () => {
    test("desktop: paragraphs justified, lists/headings/references not, explicit caption justify kept", async ({
      page,
    }) => {
      await page.setViewportSize({ width: 1280, height: 900 });
      await ready(page, url);
      const tab = "met-tab#abstract";
      expect(await alignOf(page, `${tab} p`)).toBe("justify");
      expect(await alignOf(page, `${tab} ol`)).toBe("start");
      expect(await alignOf(page, `${tab} h4`)).toBe("start");
      expect(await captionAlign(page)).toBe("justify");
    });

    test("phone: everything falls back to start alignment, nothing overflows", async ({
      page,
    }) => {
      await page.setViewportSize({ width: 375, height: 800 });
      await ready(page, url);
      const tab = "met-tab#abstract";
      expect(await alignOf(page, `${tab} p`)).toBe("start");
      expect(await alignOf(page, `${tab} ol li`)).toBe("start");
      expect(await captionAlign(page)).toBe("start");
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      );
      expect(overflow).toBeLessThanOrEqual(0);
    });
  });
}

test.describe("project sections", () => {
  test("references: a plain list and a <met-bibliography> are styled identically", async ({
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
          return {
            fontSize: cs.fontSize,
            lineHeight: cs.lineHeight,
            textAlign: cs.textAlign,
            overflowWrap: cs.overflowWrap,
            indent: Math.round(
              entry.getBoundingClientRect().left -
                root.getBoundingClientRect().left,
            ),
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
    expect(bib).toEqual(list);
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
});
