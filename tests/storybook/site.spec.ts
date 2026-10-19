import AxeBuilder from "@axe-core/playwright";
import {
  type APIRequestContext,
  type BrowserContext,
  expect,
  type Page,
  test,
} from "@playwright/test";
import {
  batches,
  type IndexEntry,
  openDocs,
  openStory,
  settle,
  slice,
  storybookIndex,
  trackErrors,
} from "./helpers";

/**
 * Whole-site checks over the built Storybook, driven by its own
 * index.json so a new page or story is covered automatically: no runtime
 * errors, no axe violations (WCAG 2.x A/AA), no horizontal overflow at a
 * phone width, and a docs manifest that lists every page.
 *
 * The per-page checks are split into fixed sets of small tests (see
 * `slice`), each taking every n-th entry, so they run in parallel and
 * across CI shards instead of as one serial walk of the whole site. Each
 * entry is its own step, on its own page, and a failure names the entry.
 */

// Audit settled rendering, like the production a11y specs: mid-animation
// frames (a figure fading in) are not what readers are left looking at.
test.use({ contextOptions: { reducedMotion: "reduce" } });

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

type ShadowPath = string[];

/**
 * WCAG A/AA audit of the whole page in one axe run, then each exemption
 * applied to exactly its rule on exactly its elements: a finding is
 * dropped only when its rule is an exempted rule and its element lies in
 * (or in the shadow tree of) an element the exemption's selector matches -
 * the same pairs the suite has always exempted, with every other rule
 * still checked everywhere, exempted elements included.
 */
async function axe(page: Page) {
  const { violations } = await new AxeBuilder({ page })
    .withTags(AXE_TAGS)
    .analyze();
  const exempt = await page.evaluate(
    ({ exemptions, findings }) => {
      // An axe target: a selector, or a path of selectors into shadow roots.
      const resolve = (path: string[]) => {
        let el: Element | null | undefined = document.querySelector(path[0]);
        for (const sel of path.slice(1))
          el = el?.shadowRoot?.querySelector(sel);
        return el ?? null;
      };
      // Is `host` exactly an element `path` selects?
      const selected = (host: Element, path: string[]): boolean => {
        const root = host.getRootNode();
        if (path.length === 1) {
          return root === document && host.matches(path[0]);
        }
        return (
          root instanceof ShadowRoot &&
          host.matches(path[path.length - 1]) &&
          selected(root.host, path.slice(0, -1))
        );
      };
      // Is `node` an element `path` selects, or inside one (shadow trees too)?
      const within = (node: Element, path: string[]): boolean => {
        let n: Element = node;
        for (;;) {
          const root = n.getRootNode();
          if (path.length === 1 && root === document) {
            return !!n.closest(path[0]);
          }
          if (!(root instanceof ShadowRoot)) return false;
          if (
            path.length > 1 &&
            n.closest(path[path.length - 1]) &&
            selected(root.host, path.slice(0, -1))
          ) {
            return true;
          }
          n = root.host;
        }
      };
      return findings.map(({ rule, targets }) =>
        targets.map((target) => {
          const el = resolve(target);
          if (!el) return false;
          return exemptions.some((x) => x.rule === rule && within(el, x.path));
        }),
      );
    },
    {
      exemptions: PRODUCTION_EXEMPTIONS.map(({ rule, selector }) => ({
        rule,
        path: (Array.isArray(selector) ? selector : [selector]) as ShadowPath,
      })),
      findings: violations.map((v) => ({
        rule: v.id,
        targets: v.nodes.map((n) => {
          const last = n.target[n.target.length - 1];
          return (Array.isArray(last) ? last : [last]) as ShadowPath;
        }),
      })),
    },
  );
  return violations.flatMap((v, i) => {
    const nodes = v.nodes.filter((_, j) => !exempt[i][j]);
    if (!nodes.length) return [];
    return [
      `${v.id}: ${v.help} (${nodes
        .slice(0, 3)
        .map((n) => n.target.join(" "))
        .join(", ")})`,
    ];
  });
}

const DOCS_BATCHES = 24;
const STORY_BATCHES = 17;
const OVERFLOW_BATCHES = 4;

// Read by each test itself (a small local request), not in a beforeAll:
// a file's tests that share an all-hook are scheduled and sharded together
// in a few large chunks, which is the serial walk this file avoids.
type Api = { request: APIRequestContext };
const docsPages = async (api: Api) =>
  (await storybookIndex(api)).filter((e) => e.type === "docs");
const stories = async (api: Api) =>
  (await storybookIndex(api)).filter((e) => e.type === "story");

test("the index lists the docs pages and stories the audits cover", async ({
  request,
}) => {
  expect((await docsPages({ request })).length).toBeGreaterThanOrEqual(24);
  expect((await stories({ request })).length).toBeGreaterThan(50);
});

/** Opens one entry on a fresh page, settled, and reports what is wrong with it. */
async function audit(
  context: BrowserContext,
  entry: IndexEntry,
  check: (page: Page) => Promise<string[]>,
) {
  await test.step(entry.id, async () => {
    const page = await context.newPage();
    try {
      const errors = trackErrors(page);
      if (entry.type === "docs") await openDocs(page, entry.id);
      else await openStory(page, entry.id);
      await settle(page, entry.type === "docs" ? "body" : "#storybook-root");
      const problems = await check(page);
      expect.soft([...problems, ...errors], entry.id).toEqual([]);
    } finally {
      await page.close();
    }
  });
}

// Docs and story batches alternate, so CI's contiguous shards each get a mix.
for (const k of batches(Math.max(DOCS_BATCHES, STORY_BATCHES))) {
  if (k < DOCS_BATCHES) {
    test(`docs pages render without errors or axe violations (${k + 1}/${DOCS_BATCHES})`, async ({
      context,
      request,
    }) => {
      for (const entry of slice(
        await docsPages({ request }),
        k,
        DOCS_BATCHES,
      )) {
        await audit(context, entry, axe);
      }
    });
  }
  if (k < STORY_BATCHES) {
    test(`stories render without errors or axe violations (${k + 1}/${STORY_BATCHES})`, async ({
      context,
      request,
    }) => {
      for (const entry of slice(await stories({ request }), k, STORY_BATCHES)) {
        await audit(context, entry, axe);
      }
    });
  }
}

test.describe("phone width (390px)", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  for (const k of batches(OVERFLOW_BATCHES)) {
    test(`no docs page scrolls horizontally (${k + 1}/${OVERFLOW_BATCHES})`, async ({
      context,
      request,
    }) => {
      for (const entry of slice(
        await docsPages({ request }),
        k,
        OVERFLOW_BATCHES,
      )) {
        await audit(context, entry, async (page) => {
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
            return {
              scroll: root.scrollWidth,
              client: root.clientWidth,
              culprit,
            };
          });
          return scroll > client + 1
            ? [`${scroll}px > ${client}px (${culprit})`]
            : [];
        });
      }
    });
  }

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
  for (const entry of await docsPages(page)) {
    const doc = all[entry.id];
    expect(doc, entry.id).toBeDefined();
    expect(doc?.title).toBe(entry.title);
    expect(doc?.content.length ?? 0).toBeGreaterThan(100);
  }
});
