import { expect, type Locator, type Page } from "@playwright/test";

/**
 * Helpers for the built Storybook (storybook-static, served by
 * playwright.config.ts's second web server). Docs pages and stories are
 * loaded through iframe.html directly - the same document the Storybook
 * manager embeds - so tests see exactly what a reader sees, without the
 * manager UI around it.
 */

export type IndexEntry = {
  id: string;
  title: string;
  name: string;
  type: "docs" | "story";
  tags?: string[];
};

export async function storybookIndex(page: Page): Promise<IndexEntry[]> {
  const response = await page.request.get("/index.json");
  expect(response.ok()).toBe(true);
  const json = (await response.json()) as {
    entries: Record<string, IndexEntry>;
  };
  return Object.values(json.entries);
}

/** The one deliberately missing file - image-error examples point at it. */
const INTENTIONAL_404 = /\/samples\/does-not-exist\.svg$/;

/**
 * Collects uncaught page errors, console errors and failed requests while
 * a test runs. A failed request is reported by URL (the browser's own
 * console message for it carries none), so the deliberate broken image
 * of the image-error examples can be told apart from a real one.
 */
export function trackErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
  page.on("console", (msg) => {
    if (msg.type() !== "error") return;
    if (msg.text().startsWith("Failed to load resource")) return;
    errors.push(`console: ${msg.text()}`);
  });
  page.on("response", (r) => {
    if (r.status() >= 400 && !INTENTIONAL_404.test(r.url())) {
      errors.push(`${r.status()}: ${r.url()}`);
    }
  });
  return errors;
}

export async function openDocs(page: Page, id: string): Promise<void> {
  await page.goto(`/iframe.html?id=${id}&viewMode=docs`);
  await page.locator(".sbdocs-content").first().waitFor();
}

export async function openStory(page: Page, id: string): Promise<void> {
  await page.goto(`/iframe.html?id=${id}&viewMode=story`);
  await page.locator("#storybook-root").waitFor({ state: "attached" });
}

/** A component page's Playground (the full builder). */
export function builder(page: Page, title: string): Locator {
  return page.getByRole("region", { name: `${title} playground` });
}

/** The builder's live preview - the real, registered custom elements. */
export function preview(scope: Locator): Locator {
  return scope.getByTestId("mcb-preview");
}

/** The current text of one code tab (the builder's own unstyled copy). */
export async function codeOf(
  scope: Locator,
  tab: "DokuWiki" | "HTML" | "React",
): Promise<string> {
  await scope.getByRole("tab", { name: tab, exact: true }).click();
  const id = { DokuWiki: "dokuwiki", HTML: "html", React: "react" }[tab];
  return (await scope.getByTestId(`mcb-code-${id}`).textContent()) ?? "";
}

/** The inspector field for one attribute of the selected node. */
export function field(scope: Locator, attribute: string): Locator {
  return scope.locator(`[data-inspector] [data-prop="${attribute}"]`);
}
