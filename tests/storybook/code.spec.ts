import { expect, type Page, test } from "@playwright/test";
import {
  batches,
  openDocs,
  preview,
  slice,
  storybookIndex,
  trackErrors,
} from "./helpers";

/**
 * The code tabs as readers use them: what Copy puts on the clipboard is
 * exactly the tab's code, and the HTML tab's code works when pasted into
 * a plain page that loads the real production bundle - the same custom
 * elements, with the same authored attributes, as the docs preview.
 * (The React tab is executed by tests/browser/react-snippets.spec.ts; the
 * DokuWiki tab is verified against the real PHP renderer by
 * dokuwiki-plugin/metcomponents/test-docs-fixtures.php.)
 */

const FIXTURE_PAGE = "http://localhost:4322/docs-html.html";

// These docs pages compile to native server HTML (or intentionally empty
// metadata) rather than client custom elements, so they are not covered by
// the custom-element bundle parity assertions below.
const SERVER_RENDERED_ONLY: Record<string, RegExp | null> = {
  "components-layout-content-homepage-hero--docs":
    /<header\b[^>]*class="met-hero"[\s\S]*<h1\b[^>]*class="met-hero__title"/,
  "components-layout-content-page-section--docs":
    /<section\b[^>]*class="met-section"[\s\S]*<h[2-6]\b/,
  "components-layout-content-logo-grid--docs":
    /<ul\b[^>]*class="met-logo-grid"[^>]*role="list"[\s\S]*<li class="met-logo"><(?:a\b[^>]*><)?img\b/,
  "components-layout-content-page-seo-metadata--docs": null,
};

type Snapshot = { tag: string; attrs: Record<string, string> }[];

/**
 * Order-insensitive: a component may reorder its own children at runtime
 * (CardGrid's `sort`), which is behavior, not a difference in the code.
 */
const sorted = (s: Snapshot) => s.map((n) => JSON.stringify(n)).sort();

/**
 * Server-rendered attributes that exist only until the element upgrades and
 * that the component itself removes then - `<met-tabs>` drops
 * `data-met-preview` once enhanced (fallback.css's pre-upgrade strip).
 */
const PRE_UPGRADE_ONLY = ["data-met-preview"];

/** Every met-* element under `root`, in document order, with the attributes the HTML authored. */
function snapshot(page: Page, rootSelector: string, html: string) {
  return page.evaluate(
    ({ rootSelector, html, preUpgradeOnly }) => {
      const authored = new DOMParser().parseFromString(
        `<body>${html}</body>`,
        "text/html",
      );
      for (const name of preUpgradeOnly) {
        for (const el of authored.querySelectorAll(`[${name}]`)) {
          el.removeAttribute(name);
        }
      }
      const expected = [...authored.body.querySelectorAll("*")].filter((el) =>
        el.localName.startsWith("met-"),
      );
      const root = document.querySelector(rootSelector);
      const actual = [...(root?.querySelectorAll("*") ?? [])].filter((el) =>
        el.localName.startsWith("met-"),
      );
      return {
        defined: actual.every((el) => el.matches(":defined")),
        // Each rendered element with the attribute names of the authored
        // element of the same tag and (for repeated tags) matching values.
        nodes: actual.map((el) => {
          // Most specific first: an authored element without attributes
          // would otherwise match anything.
          const candidates = [...expected].sort(
            (a, b) => b.attributes.length - a.attributes.length,
          );
          const match =
            candidates.find(
              (x) =>
                x.localName === el.localName &&
                [...x.attributes].every(
                  (a) => el.getAttribute(a.name) === a.value,
                ),
            ) ?? expected.find((x) => x.localName === el.localName);
          return {
            tag: el.localName,
            attrs: Object.fromEntries(
              [...(match?.attributes ?? [])].map((a) => [
                a.name,
                el.getAttribute(a.name) ?? "<missing>",
              ]),
            ),
          };
        }),
        expected: expected.map((el) => ({
          tag: el.localName,
          attrs: Object.fromEntries(
            [...el.attributes].map((a) => [a.name, a.value]),
          ),
        })),
      };
    },
    { rootSelector, html, preUpgradeOnly: PRE_UPGRADE_ONLY },
  ) as Promise<{ defined: boolean; nodes: Snapshot; expected: Snapshot }>;
}

test("Copy puts exactly the active tab's code on the clipboard, for all three tabs", async ({
  page,
}) => {
  const errors = trackErrors(page);
  await openDocs(page, "components-media-figure--docs");
  const b = page.getByRole("region", { name: "Figure playground" });
  await b
    .locator('[data-prop="title"] textarea, [data-prop="title"] input')
    .fill("Copied");
  for (const [tab, id] of [
    ["DokuWiki", "dokuwiki"],
    ["HTML", "html"],
    ["React", "react"],
  ] as const) {
    await b.getByRole("tab", { name: tab, exact: true }).click();
    // The panel's own Copy (Storybook's Source block has another).
    await b
      .locator(".mcb-tabs")
      .getByRole("button", { name: "Copy", exact: true })
      .click();
    await expect(b.getByRole("status")).toHaveText(`${tab} code copied`);
    const clipboard = await page.evaluate(() => navigator.clipboard.readText());
    const shown = await b.getByTestId(`mcb-code-${id}`).textContent();
    expect(clipboard).toBe(shown);
    expect(clipboard).toContain("Copied");
  }
  expect(errors).toEqual([]);
});

// Split like site.spec.ts's audits: each test takes every n-th component
// page (see `slice`), so the pages are checked in parallel, not in one walk.
const CODE_BATCHES = 4;

for (const k of batches(CODE_BATCHES)) {
  test(`the HTML tab of every component page renders the same elements on a plain page with the real bundle (${k + 1}/${CODE_BATCHES})`, async ({
    page,
    browser,
  }) => {
    const components = (await storybookIndex(page)).filter(
      (e) => e.type === "docs" && e.id.startsWith("components-"),
    );
    expect(components.length).toBeGreaterThanOrEqual(17);
    const pages = slice(components, k, CODE_BATCHES);
    const plain = await browser.newPage();
    const plainErrors = trackErrors(plain);
    for (const entry of pages) {
      await openDocs(page, entry.id);
      const b = page.getByRole("region", { name: / playground$/ }).first();
      await b.getByRole("tab", { name: "HTML", exact: true }).click();
      const html = (await b.getByTestId("mcb-code-html").textContent()) ?? "";
      const expectedNativeHtml = SERVER_RENDERED_ONLY[entry.id];
      if (expectedNativeHtml !== undefined) {
        if (expectedNativeHtml === null) {
          expect(html.trim(), entry.id).toBe("");
        } else {
          expect(html, entry.id).toMatch(expectedNativeHtml);
        }
        continue;
      }
      expect(html, entry.id).toMatch(/<met-/);
      const previewSelector = `[aria-label="${await b.getAttribute("aria-label")}"] [data-testid="mcb-preview"]`;
      // The preview's components load on demand, like the plain page's.
      await page.waitForFunction(
        (selector) =>
          [...(document.querySelector(selector)?.querySelectorAll("*") ?? [])]
            .filter((el) => el.localName.startsWith("met-"))
            .every((el) => el.matches(":defined")),
        previewSelector,
      );
      const inDocs = await snapshot(page, previewSelector, html);

      await plain.goto(FIXTURE_PAGE);
      await plain.evaluate((code) => {
        // Test-only: the code under test is our own compiler's output.
        (document.getElementById("host") as HTMLElement).innerHTML = code;
      }, html);
      await plain.waitForFunction(() =>
        [...document.querySelectorAll("#host *")]
          .filter((el) => el.localName.startsWith("met-"))
          .every((el) => el.matches(":defined")),
      );
      const onPage = await snapshot(plain, "#host", html);

      expect(onPage.defined, entry.id).toBe(true);
      expect(inDocs.defined, entry.id).toBe(true);
      expect(sorted(onPage.nodes), `${entry.id}: plain page`).toEqual(
        sorted(onPage.expected),
      );
      expect(sorted(inDocs.nodes), `${entry.id}: docs preview`).toEqual(
        sorted(inDocs.expected),
      );
    }
    expect(plainErrors).toEqual([]);
    await expect(preview(page.locator("body"))).not.toHaveCount(0);
  });
}
