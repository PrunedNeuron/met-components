import {
  type APIRequestContext,
  expect,
  type Locator,
  type Page,
} from "@playwright/test";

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

/** Every docs page and story, from the built Storybook's own index.json. */
export async function storybookIndex(from: {
  request: APIRequestContext;
}): Promise<IndexEntry[]> {
  const response = await from.request.get("/index.json");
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

/**
 * `a11y.manual` stops the a11y addon's own axe run after each story render
 * (its afterEach only runs in story view mode). That run reports to the
 * addon panel, never to the page, and would race the suite's own audit
 * (axe allows one run per document at a time); site.spec.ts's audit, with
 * the same WCAG tags, is the one that fails CI.
 */
export async function openStory(page: Page, id: string): Promise<void> {
  await page.goto(
    `/iframe.html?id=${id}&viewMode=story&globals=a11y.manual:!true`,
  );
  await page.locator("#storybook-root").waitFor({ state: "attached" });
}

/**
 * Renders another story (or docs page) in a page `openStory()` or
 * `openDocs()` already opened, through Storybook's own channel - what the
 * manager does when a reader picks an entry in the sidebar - instead of
 * reloading iframe.html and booting the whole preview bundle again.
 * Resolves once it rendered; an entry that fails to render (or is
 * missing) rejects, naming the reason.
 */
async function switchEntry(
  page: Page,
  id: string,
  viewMode: "story" | "docs",
): Promise<void> {
  const failure = await page.evaluate(
    ([storyId, mode]) =>
      new Promise<string | null>((resolve) => {
        type Channel = {
          on(event: string, fn: (arg?: unknown) => void): void;
          off(event: string, fn: (arg?: unknown) => void): void;
          emit(event: string, arg: unknown): void;
        };
        const channel = (
          window as unknown as { __STORYBOOK_ADDONS_CHANNEL__: Channel }
        ).__STORYBOOK_ADDONS_CHANNEL__;
        const outcomes: Record<string, (arg?: unknown) => string | null> = {
          [mode === "docs" ? "docsRendered" : "storyRendered"]: () => null,
          storyErrored: (e) =>
            `story errored: ${(e as { title?: string })?.title ?? ""}`,
          storyThrewException: (e) =>
            `story threw: ${(e as { message?: string })?.message ?? ""}`,
          storyMissing: () => "story missing",
        };
        const handlers = Object.entries(outcomes).map(
          ([event, outcome]) =>
            [
              event,
              (arg?: unknown) => {
                for (const [e, h] of handlers) channel.off(e, h);
                resolve(outcome(arg));
              },
            ] as const,
        );
        for (const [event, handler] of handlers) channel.on(event, handler);
        channel.emit("setCurrentStory", { storyId, viewMode: mode });
      }),
    [id, viewMode] as const,
  );
  if (failure) throw new Error(`${id}: ${failure}`);
}

/** Another story, in a page a story or docs page was opened in. */
export const switchStory = (page: Page, id: string) =>
  switchEntry(page, id, "story");

/** Another docs page, in a page a story or docs page was opened in. */
export async function switchDocs(page: Page, id: string): Promise<void> {
  await switchEntry(page, id, "docs");
  await page.locator(".sbdocs-content").first().waitFor();
}

/**
 * The entries one test of a fixed set of `of` tests takes: every `of`-th
 * entry of the index, starting at `k`. The tests together cover every
 * entry exactly once, so a page or story added later is audited without
 * any change here, and no one test loops over the whole site.
 */
export function slice<T>(entries: T[], k: number, of: number): T[] {
  return entries.filter((_, i) => i % of === k);
}

/** Numbers 0..n-1, to declare a fixed set of batch tests. */
export const batches = (n: number) => [...Array(n).keys()];

/**
 * Waits for a page to settle without a fixed delay or network-idle window:
 * the docs or story rendered (Storybook drops its "preparing" body class),
 * every met-* element under `scope` upgraded, web fonts loaded, and every
 * image from the site itself that the reader sees finished - eager ones, and
 * lazy ones in view (a broken image counts: the deliberate 404 settles too),
 * then one more frame so layout reflects them.
 * Images are searched in open shadow roots as well, where components render
 * their own. Images on other hosts (the university server some examples
 * show, README badges) are not waited for: whether a remote server answers
 * a CI runner is not what the suite tests, and it must not hang an audit.
 */
export async function settle(page: Page, scope: string): Promise<void> {
  // What the page is still waiting for - empty once settled. Polled rather
  // than waited on blind, so a page that never settles fails naming why.
  const pending = () =>
    page.evaluate(async (root) => {
      const waiting: string[] = [];
      const preparing = document.body.className.match(
        /\bsb-show-preparing-\S+/,
      );
      if (preparing) waiting.push(`storybook: ${preparing[0]}`);
      const all = (node: ParentNode): Element[] =>
        [...node.querySelectorAll("*")].flatMap((el) =>
          el.shadowRoot ? [el, ...all(el.shadowRoot)] : [el],
        );
      const undefinedElements = [...document.querySelectorAll(root)]
        .flatMap((el) => [el, ...all(el)])
        .filter(
          (el) => el.localName.startsWith("met-") && !el.matches(":defined"),
        );
      for (const el of new Set(undefinedElements.map((el) => el.localName))) {
        waiting.push(`not upgraded: <${el}>`);
      }
      for (const font of document.fonts) {
        if (font.status === "loading") {
          waiting.push(`font: ${font.family} ${font.weight} ${font.style}`);
        }
      }
      const images = all(document).filter(
        (el): el is HTMLImageElement =>
          el instanceof HTMLImageElement &&
          !el.complete &&
          new URL(el.currentSrc || el.src, location.href).origin ===
            location.origin,
      );
      // A lazy image is loaded only once it nears the viewport, so one off
      // screen (or clipped away, like a Slider's off-screen slides) is not
      // waited for; one actually visible is - asked of the browser itself,
      // as Chromium builds differ in whether a deferred one has a currentSrc.
      const visible = await new Promise<Set<Element>>((resolve) => {
        const lazy = images.filter((img) => img.loading === "lazy");
        if (!lazy.length) return resolve(new Set());
        const observer = new IntersectionObserver((entries) => {
          observer.disconnect();
          resolve(
            new Set(
              entries.filter((e) => e.isIntersecting).map((e) => e.target),
            ),
          );
        });
        for (const img of lazy) observer.observe(img);
      });
      for (const img of images) {
        if (img.loading === "lazy" && !visible.has(img)) continue;
        waiting.push(`image: ${img.currentSrc || img.src}`);
      }
      return waiting;
    }, scope);
  await expect
    .poll(pending, {
      message: "the page settles",
      intervals: [50, 100, 250],
      timeout: 20_000,
    })
    .toEqual([]);
  await page.evaluate(
    () =>
      new Promise((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(resolve)),
      ),
  );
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
