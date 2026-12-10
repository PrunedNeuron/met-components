import { readFileSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import type { Page, Route, TestInfo } from "@playwright/test";
import { expect, test } from "@playwright/test";

/**
 * The text and links the DokuWiki plugin writes into cards and figures as plain page HTML (component.php fallbackText(),
 * `[data-met-fallback-text]`), on the exact markup the plugin emits (the
 * docs golden, kept in sync with real Mort output by
 * test-docs-fixtures.php) and the real built CSS bundle:
 *
 * - it is in the HTML itself - real headings, text and `<a href>` -
 *   independently of any JavaScript;
 * - with JavaScript it changes nothing on screen: before the upgrade
 *   (chunks held back), after it, and when a chunk fails to load, the
 *   page is pixel-identical to the same markup without it, and it is
 *   never announced twice;
 * - without JavaScript (action.php's `<noscript>` styles) it is shown.
 */
const GOLDEN: Record<string, string> = JSON.parse(
  readFileSync("tests/fixtures/docs/expected/mort.json", "utf8"),
);
const css = (file: string) =>
  readFileSync(`dokuwiki-plugin/metcomponents/inc/${file}`, "utf8").trim();
/** action.php's `<noscript>` head entry. */
const NOSCRIPT = `<style>${css("noscript.css")}\n${css("noscript-content.css")}</style>`;
const IMAGE = "/images/prepep-conference.jpg";

/** The plugin's output for the card and figure fallback-text cases, with a real image. */
const BODY = ["fallback-text-card", "fallback-text-figure"]
  .map((key) => {
    const html = GOLDEN[key];
    if (!html) throw new Error(`missing docs golden "${key}"`);
    return `<section>${html}</section>`;
  })
  .join("\n")
  .replace(/src="[a-z]\.png"/g, `src="${IMAGE}"`)
  // Loaded up front, so every screenshot sees the same decoded images.
  .replace(/loading="lazy"/g, 'loading="eager"');

/** The same markup as the plugin emitted it before fallback text existed. */
const WITHOUT_TEXT = BODY.replace(
  /<(div|p) slot="met-fallback" data-met-fallback-text>.*?<\/\1>/g,
  "",
);

function pageHtml(body: string): string {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Fallback text</title>
<link rel="stylesheet" href="/met-components.css">
<noscript>${NOSCRIPT}</noscript>
<script type="module" src="/met-components.js"></script>
<style>body{margin:0;font:14px/1.5 sans-serif}main{max-width:1000px;margin:0 auto;padding:0 16px}section{margin-block:24px}</style>
</head><body><main>${body}</main></body></html>`;
}

const CHUNKS = /chunks\/met-(card|card-section|figure)-[^/]*\.js$/;

/** Serves `body` and holds (or fails) the card/figure chunks. */
async function open(page: Page, body: string, { fail = false } = {}) {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/fallback-text.html", (route: Route) =>
    route.fulfill({ contentType: "text/html", body: pageHtml(body) }),
  );
  await page.route(CHUNKS, async (route: Route) => {
    if (fail) return route.abort();
    await gate;
    return route.continue();
  });
  await page.goto("/fallback-text.html");
  await page.evaluate(() =>
    Promise.all(
      [...document.images].map((img) => img.decode().catch(() => {})),
    ),
  );
  return release;
}

/** Every component has rendered, and its image reveal/slide fade has run. */
async function upgraded(page: Page) {
  await page.waitForFunction(() =>
    ["met-card", "met-figure"].every((tag) => {
      const el = document.querySelector(tag);
      return (
        customElements.get(tag) &&
        el?.shadowRoot &&
        !el.shadowRoot.querySelector("[data-met-placeholder]")
      );
    }),
  );
  await page.evaluate(() => document.fonts.ready);
  // Settled: no finite animation or transition (image reveals, the
  // slide fade) still running anywhere, shadow trees included.
  await page.waitForFunction(
    () =>
      document
        .getAnimations()
        .every(
          (a) =>
            a.playState !== "running" ||
            a.effect?.getComputedTiming().iterations ===
              Number.POSITIVE_INFINITY,
        ),
    null,
    { polling: 100 },
  );
  await page.waitForTimeout(300);
}

/**
 * Byte-identical screenshots. Compared with Buffer.equals, never
 * `toEqual` (whose diff of a multi-megabyte PNG blocks the worker); both
 * images are attached when they differ.
 */
async function expectSameImage(
  testInfo: TestInfo,
  name: string,
  actual: Buffer,
  expected: Buffer,
) {
  if (actual.equals(expected)) return;
  await testInfo.attach(`${name}-expected.png`, {
    body: expected,
    contentType: "image/png",
  });
  await testInfo.attach(`${name}-actual.png`, {
    body: actual,
    contentType: "image/png",
  });
  expect(false, `${name}: screenshots differ (see attachments)`).toBe(true);
}

/** Every component's border box, in document order. */
const boxes = (page: Page) =>
  page.evaluate(() =>
    [
      ...document.querySelectorAll("met-card, met-card-section, met-figure"),
    ].map((el) => el.getBoundingClientRect().toJSON()),
  );

/** Whether each text block is rendered. */
const fallbackTextIsRendered = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll("[data-met-fallback-text]")].map(
      (el) => el.getClientRects().length > 0 && el.checkVisibility(),
    ),
  );

test("the plugin's HTML itself carries real headings, text and links - no JavaScript involved", async ({
  page,
}) => {
  await page.setContent(`<main>${BODY}</main>`);
  const cardText = page.locator("met-card > [data-met-fallback-text]");
  await expect(cardText.locator("h2 > a")).toHaveAttribute(
    "href",
    "https://example.org/p?a=1&b=2",
  );
  await expect(cardText.locator("h2")).toHaveText("Project <A> & B");
  await expect(
    page.locator('met-figure > [data-met-fallback-text] a[href="/radar"]'),
  ).toHaveText("Figure 1");
  // Plain text only: no authored markup becomes live, no unsafe link, and
  // no link is ever nested in another.
  await expect(page.locator("[data-met-fallback-text] :is(em, b)")).toHaveCount(
    0,
  );
  await expect(page.locator('a[href^="javascript:"]')).toHaveCount(0);
  await expect(page.locator("a a")).toHaveCount(0);
});

for (const width of [1280, 393]) {
  test(`with JavaScript, the page is pixel-identical with and without the fallback text - before, after and around the upgrade (${width}px)`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize({ width, height: 2400 });

    const releaseBare = await open(page, WITHOUT_TEXT);
    const bareBefore = await page.screenshot({ fullPage: true });
    const bareBoxesBefore = await boxes(page);
    releaseBare();
    await upgraded(page);
    const bareAfter = await page.screenshot({
      fullPage: true,
      animations: "disabled",
    });

    await page.unrouteAll({ behavior: "wait" });
    const release = await open(page, BODY);
    // Hidden from the first paint: no layout shift, nothing focusable.
    expect(await fallbackTextIsRendered(page)).not.toContain(true);
    expect(await boxes(page)).toEqual(bareBoxesBefore);
    await expectSameImage(
      testInfo,
      "before-upgrade",
      await page.screenshot({ fullPage: true }),
      bareBefore,
    );
    release();
    await upgraded(page);
    expect(await fallbackTextIsRendered(page)).not.toContain(true);
    await expectSameImage(
      testInfo,
      "after-upgrade",
      await page.screenshot({ fullPage: true, animations: "disabled" }),
      bareAfter,
    );

    // The upgraded components are the only source of each heading/link.
    await expect(
      page.getByRole("heading", { name: "Project <A> & B" }),
    ).toHaveCount(1);
    await expect(
      page.getByRole("link", { name: "Project <A> & B" }),
    ).toHaveCount(1);
  });
}

test("when a component's code cannot load, its text and links stay reachable without moving anything", async ({
  page,
}, testInfo) => {
  await page.setViewportSize({ width: 1280, height: 2400 });
  await open(page, WITHOUT_TEXT, { fail: true });
  const bareBoxes = await boxes(page);
  const bareShot = await page.screenshot({ fullPage: true });
  await page.unrouteAll({ behavior: "wait" });

  // bootstrap.ts gives up after its retries (1s + 5s): a controlled clock
  // runs through them instead of waiting them out.
  await page.clock.install();
  await open(page, BODY, { fail: true });
  const card = page.locator("met-card").first();
  await expect(async () => {
    await page.clock.runFor(1_000);
    await expect(card).toHaveAttribute("data-met-unenhanced", "", {
      timeout: 100,
    });
  }).toPass({ intervals: [50], timeout: 10_000 });
  expect(await boxes(page)).toEqual(bareBoxes);
  await expectSameImage(
    testInfo,
    "failed-load",
    await page.screenshot({ fullPage: true }),
    bareShot,
  );

  // Assistive technology gets the heading and link back...
  await expect(
    page.getByRole("heading", { name: "Project <A> & B" }),
  ).toHaveCount(1);
  // ...and a keyboard user sees the link that has focus.
  const link = page.getByRole("link", { name: "Project <A> & B" });
  await link.focus();
  const rect = await link.evaluate((el) => el.getBoundingClientRect().toJSON());
  expect(rect.width).toBeGreaterThan(20);
  expect(rect.height).toBeGreaterThan(10);
});

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false });

  for (const width of [1280, 393]) {
    test(`cards and figure captions show their text and links (${width}px)`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 2400 });
      await page.route("**/fallback-text.html", (route: Route) =>
        route.fulfill({ contentType: "text/html", body: pageHtml(BODY) }),
      );
      await page.goto("/fallback-text.html");

      const card = page.locator("met-card").first();
      await expect(card.getByRole("heading", { level: 2 })).toBeVisible();
      await expect(
        card.getByRole("link", { name: "Project <A> & B" }),
      ).toBeVisible();
      await expect(card.getByText("2021 - 2024")).toBeVisible();
      // The pre-upgrade header stand-in takes no space next to the real text.
      expect(
        await card.evaluate((el) => getComputedStyle(el, "::after").content),
      ).toBe("none");

      await expect(page.getByRole("link", { name: "Figure 1" })).toBeVisible();
      await expect(page.getByText(": Radar loop")).toBeVisible();
    });
  }
});

test("the no-JavaScript look has no axe violations", async ({ page }) => {
  // axe needs scripts to run, so this renders the same no-JS page with
  // scripting on: no loader (nothing upgrades) and the `<noscript>` styles
  // applied as a plain style.
  await page.route("**/fallback-text.html", (route: Route) =>
    route.fulfill({
      contentType: "text/html",
      body: pageHtml(BODY)
        .replace('<script type="module" src="/met-components.js"></script>', "")
        .replace(`<noscript>${NOSCRIPT}</noscript>`, NOSCRIPT)
        // A real page has its own title heading.
        .replace("<main>", "<main><h1>Fallback text</h1>"),
    }),
  );
  await page.goto("/fallback-text.html");
  const results = await new AxeBuilder({ page }).analyze();
  expect(results.violations).toEqual([]);
});

test.describe("inline citations and cross-references", () => {
  // component.php inlineFallback(): the label is a real fragment link in
  // the HTML, not CSS-generated text search engines cannot index.
  const CITE =
    '<p>Shown before <met-cite ref="ref-a" text="(Kötsche et al., 2026)"><a slot="met-fallback" href="#ref-a">(Kötsche et al., 2026)</a></met-cite>.</p>' +
    '<met-bibliography><met-reference id="ref-a">Kötsche, A., 2026: Snow.</met-reference></met-bibliography>';

  test("without JavaScript the label is one working link, never doubled by the CSS label", async ({
    browser,
  }) => {
    const context = await browser.newContext({ javaScriptEnabled: false });
    const page = await context.newPage();
    try {
      await page.route("**/cite.html", (route: Route) =>
        route.fulfill({ contentType: "text/html", body: pageHtml(CITE) }),
      );
      await page.goto("/cite.html");
      const link = page.locator('met-cite > a[slot="met-fallback"]');
      await expect(link).toBeVisible();
      await expect(link).toHaveAttribute("href", "#ref-a");
      const generated = await page
        .locator("met-cite")
        .evaluate((el) => getComputedStyle(el, "::before").content);
      expect(["none", "normal"]).toContain(generated);
    } finally {
      await context.close();
    }
  });

  test("once upgraded, the component's own link replaces the fallback link", async ({
    page,
  }) => {
    await page.route("**/cite.html", (route: Route) =>
      route.fulfill({ contentType: "text/html", body: pageHtml(CITE) }),
    );
    await page.goto("/cite.html");
    await page.waitForFunction(() => {
      const el = document.querySelector("met-cite");
      return (
        customElements.get("met-cite") && el?.shadowRoot?.querySelector("a")
      );
    });
    await expect(
      page.locator('met-cite > a[slot="met-fallback"]'),
    ).toBeHidden();
  });
});

test.describe("bibliography content-source fallback", () => {
  const bibliography = GOLDEN["example:bibliography:formatting-controls"];
  const styledPage = pageHtml(bibliography).replace(
    "</head>",
    "<style>main a.urlextern { color: #04e; text-decoration: none; }</style></head>",
  );

  test("server HTML selects generated text without JavaScript and keeps authored links", async ({
    browser,
  }) => {
    const context = await browser.newContext({ javaScriptEnabled: false });
    const page = await context.newPage();
    try {
      await page.route("**/bibliography-controls.html", (route: Route) =>
        route.fulfill({
          contentType: "text/html",
          body: styledPage,
        }),
      );
      await page.goto("/bibliography-controls.html");
      const generated = page.locator(
        "#chen-2021 > [data-met-reference-generated]",
      );
      await expect(generated).toBeVisible();
      await expect(generated).toContainText(
        "Chen, J.-Y., S. Trömel, A. Ryzhkov, and C. Simmer, 2021",
      );
      await expect(generated.locator("a")).toHaveAttribute(
        "href",
        "https://doi.org/10.1175/JHM-D-20-0299.1",
      );
      await expect(generated.locator("a")).toHaveCSS(
        "text-decoration-line",
        "none",
      );
      await expect(
        page.locator("#chen-2021 > p:not([data-met-reference-generated])"),
      ).toBeHidden();
      await expect(page.locator("#chen-manual > p")).toBeVisible();
      await expect(page.locator("#chen-manual > p a")).toHaveAttribute(
        "href",
        "https://doi.org/10.1175/JHM-D-20-0299.1",
      );
    } finally {
      await context.close();
    }
  });

  test("upgrade and live style changes retain the selected entry and authored nodes", async ({
    page,
  }) => {
    await page.route("**/bibliography-controls.html", (route: Route) =>
      route.fulfill({ contentType: "text/html", body: styledPage }),
    );
    await page.goto("/bibliography-controls.html");
    const generated = page.locator(
      "#chen-2021 > [data-met-reference-generated]",
    );
    await expect(generated).toBeVisible();
    await expect(generated).toContainText(
      "Chen, J.-Y., S. Trömel, A. Ryzhkov, and C. Simmer, 2021",
    );
    await expect(generated.locator("a")).toHaveCSS("color", "rgb(0, 68, 238)");
    await expect(generated.locator("a")).toHaveCSS(
      "text-decoration-line",
      "none",
    );
    await expect(
      page.locator(
        "#chen-2021 .met-reference__content slot[name=met-generated]",
      ),
    ).toHaveCount(1);
    // The authored body is parked while the generated entry shows (so a
    // selection copies only what is rendered) ...
    const authoredLink = page.locator(
      "#chen-2021 > p:not([data-met-reference-generated]) a",
    );
    await expect(authoredLink).toHaveCount(0);
    await page
      .locator("met-bibliography")
      .evaluate((el) => el.setAttribute("author-style", "initials-first"));
    await expect(generated).toContainText(
      "J.-Y. Chen, S. Trömel, A. Ryzhkov, and C. Simmer, 2021",
    );
    await expect(
      page.locator("#chen-manual .met-reference__content slot"),
    ).toHaveCount(1);
    // ... and restored, the very same nodes, once it is selected again.
    await page
      .locator("#chen-2021")
      .evaluate((el) => el.setAttribute("content-source", "manual"));
    await expect(authoredLink).toHaveAttribute(
      "href",
      "https://doi.org/10.1175/JHM-D-20-0299.1",
    );
    await expect(generated).toHaveCount(0);
  });

  test("a native generated entry uses the page's ordinary link rule", async ({
    page,
  }) => {
    await page.route("**/bibliography-controls.html", (route: Route) =>
      route.fulfill({ contentType: "text/html", body: styledPage }),
    );
    await page.goto("/bibliography-controls.html");
    await page.locator("met-bibliography").evaluate((bibliography) => {
      const reference = document.createElement("met-reference");
      reference.id = "native-generated";
      reference.setAttribute("publication-title", "Native entry");
      reference.setAttribute("doi", "10.1175/JHM-D-20-0299.1");
      bibliography.append(reference);
    });
    const link = page.locator(
      "#native-generated > [data-met-reference-generated] a",
    );
    await expect(link).toBeVisible();
    await expect(link).toHaveCSS("color", "rgb(0, 68, 238)");
    await expect(link).toHaveCSS("text-decoration-line", "none");
  });

  test("comments and issue-only metadata keep an available entry visible after upgrade", async ({
    page,
  }) => {
    const body = styledPage.replace(
      "</met-bibliography>",
      '<met-reference id="comment-only" publication-title="Generated title"><!-- editor note --><p data-met-reference-generated slot="met-generated">Server fallback.</p></met-reference><met-reference id="issue-only" issue="10"><p>Authored entry.</p></met-reference></met-bibliography>',
    );
    await page.route("**/bibliography-controls.html", (route: Route) =>
      route.fulfill({ contentType: "text/html", body }),
    );
    await page.goto("/bibliography-controls.html");
    const generated = page.locator(
      "#comment-only > [data-met-reference-generated]",
    );
    await expect(generated).toBeVisible();
    await expect(generated).toHaveText("Generated title.");
    await expect(
      page.locator(
        "#comment-only .met-reference__content slot[name=met-generated]",
      ),
    ).toHaveCount(1);
    await expect(page.locator("#issue-only > p")).toBeVisible();
    await expect(page.locator("#issue-only > p")).toHaveText("Authored entry.");
    await expect(
      page.locator("#issue-only > [data-met-reference-generated]"),
    ).toHaveCount(0);
  });
});
