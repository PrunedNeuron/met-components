import { readFileSync } from "node:fs";
import type { Page, Route } from "@playwright/test";
import { expect, test } from "@playwright/test";

/**
 * `<met-tabs>`' first paint, before and across its upgrade, on the exact
 * markup the DokuWiki plugin emits (the docs golden, kept in sync with
 * real Mort output by test-docs-fixtures.php) and the real built CSS
 * bundle. The Tabs chunk is held back by the network route so the
 * pre-upgrade state can be inspected and compared with the enhanced one.
 */
const GOLDEN: Record<string, string> = JSON.parse(
  readFileSync("tests/fixtures/docs/expected/mort.json", "utf8"),
);
/** action.php's `<noscript>` head entry. */
const NOSCRIPT = `<style>${readFileSync(
  "dokuwiki-plugin/metcomponents/inc/noscript.css",
  "utf8",
).trim()}</style>`;

function pageHtml(body: string, headExtra = ""): string {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="stylesheet" href="/met-components.css">
${headExtra}
<noscript>${NOSCRIPT}</noscript>
<script type="module" src="/met-components.js"></script>
<style>body{margin:0;font:14px/1.5 sans-serif}main{max-width:1000px;margin:0 auto;padding:0 16px}</style>
</head><body><main>${body}</main></body></html>`;
}

/** Serves `html` at /first-paint.html and holds the Tabs chunk until released. */
async function open(
  page: Page,
  body: string,
  { hash = "", headExtra = "", failTabs = false } = {},
) {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/first-paint.html", (route: Route) =>
    route.fulfill({
      contentType: "text/html",
      body: pageHtml(body, headExtra),
    }),
  );
  await page.route(/chunks\/met-tabs-[^/]*\.js$/, async (route: Route) => {
    if (failTabs) return route.abort();
    await gate;
    return route.continue();
  });
  await page.goto(`/first-paint.html${hash}`);
  return release;
}

type Box = { x: number; y: number; width: number; height: number };

const box = (page: Page, selector: string, inShadow = false) =>
  page.evaluate(
    ([sel, shadow]) => {
      const tabs = document.querySelector("met-tabs") as HTMLElement;
      const el = (shadow ? tabs.shadowRoot : document)?.querySelector(
        sel as string,
      ) as HTMLElement;
      const r = el.getBoundingClientRect();
      return { x: r.x, y: r.y, width: r.width, height: r.height };
    },
    [selector, inShadow] as const,
  );

const visiblePanels = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll("met-tab")]
      // An enhanced inactive panel is `hidden="until-found"`, which keeps
      // its padding box.
      .filter(
        (el) =>
          !el.hasAttribute("hidden") && el.getBoundingClientRect().height > 0,
      )
      .map((el) => el.id),
  );

function expectSameBox(a: Box, b: Box) {
  for (const key of ["x", "y", "width", "height"] as const) {
    expect(Math.abs(a[key] - b[key]), key).toBeLessThanOrEqual(0.5);
  }
}

for (const width of [1280, 393]) {
  test(`the pre-upgrade strip has the enhanced strip's exact geometry (${width}px)`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    const release = await open(page, GOLDEN["example:project:article"] ?? "");

    await expect(page.locator("met-tabs")).toBeVisible();
    expect(await visiblePanels(page)).toEqual(["abstract"]);
    await expect(
      page.locator("[data-met-tab-fallback-heading]").first(),
    ).toBeHidden();
    const strip = await box(page, "[data-met-tabs-preview]");
    const labels = await page.evaluate(() =>
      [
        ...document.querySelectorAll("[data-met-tabs-preview] .met-tabs__tab"),
      ].map((s) => s.getBoundingClientRect().toJSON() as Box),
    );
    const panelText = await box(page, "met-tab#abstract met-text");

    release();
    await expect(page.locator("met-tabs[data-enhanced]")).toHaveCount(1);
    await expect(page.locator("met-tabs[data-met-preview]")).toHaveCount(0);
    // Vertically identical. Horizontally the tabs themselves must not move
    // (checked below); the enhanced tablist box itself may reach further,
    // to the screen's edges, on a phone (Tabs.css "edge to edge").
    const tablist = await box(page, ".met-tabs__bar [role=tablist]", true);
    expect(Math.abs(tablist.y - strip.y)).toBeLessThanOrEqual(0.5);
    expect(Math.abs(tablist.height - strip.height)).toBeLessThanOrEqual(0.5);
    const buttons = await page.evaluate(() =>
      [
        ...(document
          .querySelector("met-tabs")
          ?.shadowRoot?.querySelectorAll(".met-tabs__bar [role=tab]") ?? []),
      ].map((b) => b.getBoundingClientRect().toJSON() as Box),
    );
    expect(buttons).toHaveLength(labels.length);
    for (const [i, b] of buttons.entries()) expectSameBox(b, labels[i] as Box);
    expectSameBox(await box(page, "met-tab#abstract met-text"), panelText);
    await expect(page.locator("[data-met-tabs-preview]")).toBeHidden();
  });
}

test("the panel already on screen does not replay an entrance; other panels keep it", async ({
  page,
}) => {
  const release = await open(page, GOLDEN["example:project:article"] ?? "");
  release();
  await expect(page.locator("met-tabs[data-enhanced]")).toHaveCount(1);
  const entrance = (id: string) =>
    page.evaluate(
      (tabId) =>
        getComputedStyle(document.getElementById(tabId) as Element)
          .animationName,
      id,
    );
  await expect(page.locator("met-tab#abstract")).toHaveAttribute(
    "data-met-initial",
    "",
  );
  expect(await entrance("abstract")).toBe("none");
  expect(await entrance("y2025")).toBe("met-tabs-slide-in");
  await page.getByRole("tab", { name: "2025" }).click();
  await expect(page.locator("met-tab#y2025")).toBeVisible();
  // Once left, the first panel is an ordinary panel again.
  await expect(page.locator("met-tab#abstract")).not.toHaveAttribute(
    "data-met-initial",
  );
  expect(await entrance("abstract")).toBe("met-tabs-slide-in");
});

test("a deep link shows its own panel before the upgrade and keeps it after", async ({
  page,
}) => {
  const release = await open(page, GOLDEN["example:project:article"] ?? "", {
    hash: "#y2025",
  });
  await expect(page.locator("met-tab#y2025")).toBeVisible();
  expect(await visiblePanels(page)).toEqual(["y2025"]);
  // The server-marked tab no longer matches the open panel: it is muted
  // rather than shown as the selected one until the upgrade.
  const stale = await page
    .locator("[data-met-tabs-preview] [data-active]")
    .evaluate((el) => getComputedStyle(el).opacity);
  expect(Number(stale)).toBeLessThan(1);

  release();
  await expect(page.locator("met-tabs[data-enhanced]")).toHaveCount(1);
  await expect(page.getByRole("tab", { name: "2025" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  expect(await visiblePanels(page)).toEqual(["y2025"]);
});

test("the strip's labels switch panels before the upgrade, by mouse and keyboard, and the upgrade keeps the choice and the focus", async ({
  page,
}) => {
  const release = await open(page, GOLDEN["example:project:article"] ?? "");
  const strip = page.getByRole("navigation", { name: "CORSIPP report years" });
  await strip.getByRole("link", { name: "2025" }).click();
  expect(await visiblePanels(page)).toEqual(["y2025"]);

  // Keyboard: the labels are ordinary links in the tab order; following
  // one moves the reader's place to its panel, like any fragment link.
  const abstract = strip.getByRole("link", { name: "Abstract" });
  await abstract.focus();
  await page.keyboard.press("Enter");
  expect(await visiblePanels(page)).toEqual(["abstract"]);

  // Focus still in the strip when the component takes over moves to the
  // real selected tab rather than falling back to the page.
  await abstract.focus();
  release();
  await expect(page.locator("met-tabs[data-enhanced]")).toHaveCount(1);
  const tab = page.getByRole("tab", { name: "Abstract" });
  await expect(tab).toHaveAttribute("aria-selected", "true");
  await expect(tab).toBeFocused();
  expect(await visiblePanels(page)).toEqual(["abstract"]);
});

// Every variant, orientation and layout gets a strip before the upgrade,
// drawn by the enhanced strip's own rules (tabs-preview.css, generated from
// Tabs.css): the upgrade must not move a single tab, on a desktop or a phone.
for (const fixture of [
  "example:tabs:corsipp",
  "example:tabs:underline",
  "example:tabs:segmented",
  "example:tabs:glass",
  "example:tabs:enclosed",
  "example:tabs:overline",
  "example:tabs:solid-accent",
  "example:tabs:overflow-wrap",
  "example:tabs:badges",
  "example:tabs:icons",
  "example:tabs:vertical",
]) {
  for (const width of [1280, 393]) {
    test(`${fixture} upgrades without moving its tabs (${width}px)`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 900 });
      // Content above, as on a real page: a sticky strip at the very top
      // of the viewport is offset by its own sticky inset once enhanced.
      const release = await open(
        page,
        `<p style="block-size:240px">Intro</p>${GOLDEN[fixture] ?? ""}`,
      );
      await expect(
        page.locator("[data-met-tabs-preview]").first(),
      ).toBeVisible();
      const before = await page.evaluate(() =>
        [
          ...(document
            .querySelector("met-tabs")
            ?.querySelectorAll(
              ":scope > [data-met-tabs-preview] .met-tabs__tab",
            ) ?? []),
        ].map((el) => el.getBoundingClientRect().toJSON() as Box),
      );
      const panelsBefore = await visiblePanels(page);
      release();
      await expect(
        page.locator("met-tabs[data-enhanced]").first(),
      ).toBeVisible();
      const after = await page.evaluate(() =>
        [
          ...(document
            .querySelector("met-tabs")
            ?.shadowRoot?.querySelectorAll(".met-tabs__bar [role=tab]") ?? []),
        ].map((el) => el.getBoundingClientRect().toJSON() as Box),
      );
      expect(after).toHaveLength(before.length);
      for (const [i, b] of after.entries()) {
        for (const key of ["y", "height"] as const) {
          expect(
            Math.abs(b[key] - (before[i] as Box)[key]),
            `tab ${i} ${key}`,
          ).toBeLessThanOrEqual(1);
        }
      }
      expect(await visiblePanels(page)).toEqual(panelsBefore);
    });
  }
}

test("a Tabs chunk that never loads gives the stacked fallback back by itself", async ({
  page,
}) => {
  await open(page, GOLDEN["example:project:article"] ?? "", {
    failTabs: true,
    headExtra: "<style>met-tabs{--met-tabs-pending-timeout:400ms}</style>",
  });
  await expect
    .poll(() => visiblePanels(page), { timeout: 5000 })
    .toEqual(["abstract", "y2025"]);
  await expect(page.locator("[data-met-tab-fallback-heading]")).toHaveCount(2);
  for (const heading of await page
    .locator("[data-met-tab-fallback-heading]")
    .all()) {
    await expect(heading).toBeVisible();
  }
  await expect(page.locator("[data-met-tabs-preview]")).toBeHidden();
  await expect(page.locator("met-tabs[data-enhanced]")).toHaveCount(0);
});

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false });
  test("every panel is stacked under its heading from the first paint", async ({
    page,
  }) => {
    expect(NOSCRIPT).toContain("animation:none");
    await open(page, GOLDEN["example:project:article"] ?? "");
    expect(await visiblePanels(page)).toEqual(["abstract", "y2025"]);
    for (const heading of await page
      .locator("[data-met-tab-fallback-heading]")
      .all()) {
      await expect(heading).toBeVisible();
    }
    await expect(page.locator("[data-met-tabs-preview]")).toBeHidden();
  });

  test("a vertical tab set stacks at once instead of sitting side by side", async ({
    page,
  }) => {
    await open(page, GOLDEN["example:tabs:vertical"] ?? "");
    const host = page.locator("met-tabs").first();
    // The pending vertical layout (a row-wrapping flex box) is an
    // animation: without JavaScript it must not run at all.
    expect(await host.evaluate((el) => getComputedStyle(el).display)).not.toBe(
      "flex",
    );
    const panels = await page
      .locator("met-tabs > met-tab")
      .evaluateAll((els) => els.map((el) => el.getBoundingClientRect().left));
    expect(new Set(panels.map(Math.round)).size).toBe(1);
  });
});

test("reduced motion does not change the pre-upgrade layout", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const release = await open(page, GOLDEN["example:project:article"] ?? "");
  expect(await visiblePanels(page)).toEqual(["abstract"]);
  await expect(page.locator("[data-met-tabs-preview]")).toBeVisible();
  release();
  await expect(page.locator("met-tabs[data-enhanced]")).toHaveCount(1);
});

test("a tab set the component would reject keeps the plain stacked fallback", async ({
  page,
}) => {
  await open(
    page,
    '<met-tabs><met-tab id="only" label="Only"><h3 data-met-tab-fallback-heading><a href="#only">Only</a></h3><p>x</p></met-tab></met-tabs>',
  );
  await expect(page.locator("[data-met-tabs-preview]")).toHaveCount(0);
  expect(await visiblePanels(page)).toEqual(["only"]);
});
