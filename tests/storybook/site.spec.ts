import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import {
  type IndexEntry,
  openDocs,
  openStory,
  storybookIndex,
  trackErrors,
} from "./helpers";

/**
 * Whole-site checks over the built Storybook, driven by its own
 * index.json so a new page or story is covered automatically: no runtime
 * errors, no axe violations (WCAG 2.x A/AA), no horizontal overflow at a
 * phone width, and a docs manifest that lists every page.
 */

// Audit settled rendering, like the production a11y specs: mid-animation
// frames (a figure fading in) are not what readers are left looking at.
test.use({ contextOptions: { reducedMotion: "reduce" } });

let entries: IndexEntry[] = [];
test.beforeAll(async ({ browser }) => {
  const page = await browser.newPage();
  entries = await storybookIndex(page);
  await page.close();
});

const AXE_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"];

/**
 * Findings inside production components that this docs suite reports but
 * does not fix (production colors and behavior are outside the docs
 * overhaul; see the PR summary). Each entry is one rule on one selector,
 * never a whole component or page:
 * - The selected-tab blue (tests/browser/tabs-accessibility.spec.ts makes
 *   the same exemption: the palette is intentional and sits just under
 *   the AA threshold), and the same accent on the tinted backgrounds of
 *   an open citation preview and an emphasis card section.
 * - A figure attribution's link (the accent at reduced opacity, 3:1).
 * - An overflowing display equation scrolls without being focusable.
 * A selector given as an array is a path into shadow roots.
 */
const PRODUCTION_EXEMPTIONS: {
  rule: string;
  selector: string | [string, string, ...string[]];
}[] = [
  { rule: "color-contrast", selector: "met-tabs" },
  { rule: "color-contrast", selector: "met-cite" },
  { rule: "color-contrast", selector: "met-card-section .urlextern" },
  {
    rule: "color-contrast",
    selector: ["met-figure", ".met-figure__attribution a"],
  },
  { rule: "scrollable-region-focusable", selector: "met-math" },
];

const axeSelector = (selector: string | [string, string, ...string[]]) =>
  Array.isArray(selector) ? { fromShadowDom: selector } : selector;

/**
 * Pages are audited once settled: lazily registered elements defined,
 * images and fonts loaded (network idle).
 */
async function settle(page: import("@playwright/test").Page, scope: string) {
  await page.waitForFunction(
    (root) =>
      [...document.querySelectorAll(`${root} *`)]
        .filter((el) => el.localName.startsWith("met-"))
        .every((el) => el.matches(":defined")),
    scope,
  );
  await page.waitForLoadState("networkidle");
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(150);
}

/**
 * WCAG A/AA audit of the whole page: one full run with the exempted
 * selectors excluded, then each exempted selector audited with every
 * rule except its own. Storybook's a11y addon may be auditing the same
 * document; axe allows one run at a time, so a busy run is retried.
 */
async function axe(page: import("@playwright/test").Page) {
  const run = async (builder: () => AxeBuilder) => {
    for (let attempt = 0; ; attempt++) {
      try {
        return (await builder().analyze()).violations;
      } catch (error) {
        if (attempt > 20 || !/Axe is already running/.test(String(error))) {
          throw error;
        }
        await page.waitForTimeout(250);
      }
    }
  };
  const violations = await run(() =>
    PRODUCTION_EXEMPTIONS.reduce(
      (b, { selector }) => b.exclude(axeSelector(selector)),
      new AxeBuilder({ page }).withTags(AXE_TAGS),
    ),
  );
  for (const { rule, selector } of PRODUCTION_EXEMPTIONS) {
    const css = Array.isArray(selector) ? selector.join(" ") : selector;
    if (!(await page.locator(css).count())) continue;
    violations.push(
      ...(await run(() =>
        new AxeBuilder({ page })
          .withTags(AXE_TAGS)
          .include(axeSelector(selector))
          .disableRules([rule]),
      )),
    );
  }
  return violations.map(
    (v) =>
      `${v.id}: ${v.help} (${v.nodes
        .slice(0, 3)
        .map((n) => n.target.join(" "))
        .join(", ")})`,
  );
}

test("every docs page renders without errors or axe violations", async ({
  page,
}) => {
  test.setTimeout(300_000);
  const docs = entries.filter((e) => e.type === "docs");
  expect(docs.length).toBeGreaterThanOrEqual(24);
  const problems: string[] = [];
  for (const entry of docs) {
    const errors = trackErrors(page);
    await openDocs(page, entry.id);
    await settle(page, "body");
    for (const v of await axe(page)) problems.push(`${entry.id}: ${v}`);
    for (const e of errors) problems.push(`${entry.id}: ${e}`);
    page.removeAllListeners("pageerror");
    page.removeAllListeners("console");
    page.removeAllListeners("response");
  }
  expect(problems).toEqual([]);
});

test("every story renders without errors or axe violations", async ({
  page,
}) => {
  test.setTimeout(300_000);
  const stories = entries.filter((e) => e.type === "story");
  expect(stories.length).toBeGreaterThan(50);
  const problems: string[] = [];
  for (const entry of stories) {
    const errors = trackErrors(page);
    await openStory(page, entry.id);
    await settle(page, "#storybook-root");
    for (const v of await axe(page)) problems.push(`${entry.id}: ${v}`);
    for (const e of errors) problems.push(`${entry.id}: ${e}`);
    page.removeAllListeners("pageerror");
    page.removeAllListeners("console");
    page.removeAllListeners("response");
  }
  expect(problems).toEqual([]);
});

test.describe("phone width (390px)", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("no docs page scrolls horizontally", async ({ page }) => {
    test.setTimeout(300_000);
    const overflowing: string[] = [];
    for (const entry of entries.filter((e) => e.type === "docs")) {
      await openDocs(page, entry.id);
      await page.waitForTimeout(300);
      const { scroll, client, culprit } = await page.evaluate(() => {
        const root = document.scrollingElement as HTMLElement;
        // The widest element that sticks out, to make a failure actionable.
        let culprit = "";
        let widest = root.clientWidth;
        for (const el of document.querySelectorAll<HTMLElement>("body *")) {
          const right = el.getBoundingClientRect().right;
          if (right > widest + 1) {
            widest = right;
            culprit = `${el.localName}.${[...el.classList].join(".")}`;
          }
        }
        return { scroll: root.scrollWidth, client: root.clientWidth, culprit };
      });
      if (scroll > client + 1) {
        overflowing.push(`${entry.id}: ${scroll}px > ${client}px (${culprit})`);
      }
    }
    expect(overflowing).toEqual([]);
  });

  test("the builder stacks into one column and stays usable", async ({
    page,
  }) => {
    await openDocs(page, "components-media-figure--docs");
    const b = page.getByRole("region", { name: "Figure playground" });
    const preview = b.getByTestId("mcb-preview");
    const box = await preview.boundingBox();
    expect(box?.width ?? 0).toBeLessThanOrEqual(390);
    await b
      .locator('[data-prop="title"] textarea, [data-prop="title"] input')
      .fill("Narrow");
    await expect(preview.locator("met-figure")).toHaveAttribute(
      "title",
      "Narrow",
    );
  });
});

test("the docs manifests carry every docs page with its source", async ({
  page,
}) => {
  // Standalone MDX pages are in docs.json; pages attached to a component's
  // stories (<Meta of={...}>) are filed under that component in
  // components.json. Component prop data is not taken from this manifest:
  // it comes from custom-elements.json and met-components.d.ts (docgen
  // cannot describe custom elements; see .storybook/main.ts).
  type Doc = { id: string; title: string; content: string };
  const docs = (
    (await (await page.request.get("/manifests/docs.json")).json()) as {
      docs: Record<string, Doc>;
    }
  ).docs;
  const components = (
    (await (await page.request.get("/manifests/components.json")).json()) as {
      components: Record<string, { docs?: Record<string, Doc> }>;
    }
  ).components;
  const all: Record<string, Doc> = { ...docs };
  for (const c of Object.values(components)) Object.assign(all, c.docs ?? {});
  for (const entry of entries.filter((e) => e.type === "docs")) {
    const doc = all[entry.id];
    expect(doc, entry.id).toBeDefined();
    expect(doc?.title).toBe(entry.title);
    expect(doc?.content.length ?? 0).toBeGreaterThan(100);
  }
});
