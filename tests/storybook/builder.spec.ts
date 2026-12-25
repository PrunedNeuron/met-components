import { expect, type Locator, test } from "@playwright/test";
import {
  builder,
  codeOf,
  field,
  openDocs,
  openStory,
  preview,
  trackErrors,
} from "./helpers";

/**
 * The builder as a functional system, in the built Storybook: changing a
 * control must change the real, registered custom elements in the
 * preview (including nested ones and their shadow DOM), and the code tabs
 * must follow. Each test also fails on any page or console error.
 */

let errors: string[] = [];
test.beforeEach(({ page }) => {
  errors = trackErrors(page);
});
test.afterEach(() => {
  expect(errors).toEqual([]);
});

test("Figure: a control edits the real element; its lightbox opens, zooms and closes with Escape", async ({
  page,
}) => {
  await openDocs(page, "components-media-figure--docs");
  const b = builder(page, "Figure");
  const figure = preview(b).locator("met-figure");
  // The component's own image - not the plugin's server-rendered fallback
  // <img slot="met-fallback">, which is (correctly) hidden once upgraded.
  const image = figure.locator("img.met-figure__img");
  await expect(image).toBeVisible();

  await field(b, "title").getByRole("textbox").fill("Figure 7");
  await expect(figure).toHaveAttribute("title", "Figure 7");
  // The upgraded element renders the new title in its shadow DOM (its
  // caption - not the plugin's hidden server-rendered fallback text).
  await expect(
    figure.locator("figcaption").getByText("Figure 7"),
  ).toBeVisible();
  expect(await codeOf(b, "React")).toContain('title="Figure 7"');

  await b.getByRole("button", { name: "Lightbox + zoom" }).click();
  await expect(figure).toHaveAttribute("lightbox", "true");
  await image.click();
  const dialog = figure.locator("dialog[open]");
  await expect(dialog).toBeVisible();
  const img = figure.locator(".met-figure__lightbox-img");
  const before = await img.boundingBox();
  await figure.locator(".met-lightbox-viewport").click();
  await expect
    .poll(async () => (await img.boundingBox())?.width ?? 0)
    .toBeGreaterThan(before?.width ?? 0);
  // A real key press - native <dialog> cancel only reacts to trusted input.
  await page.keyboard.press("Escape");
  await expect(figure.locator("dialog[open]")).toHaveCount(0);
});

test("FigureGrid: nested figures - add one, then navigate the gallery lightbox", async ({
  page,
}) => {
  await openDocs(page, "components-media-figure-grid--docs");
  const b = builder(page, "Figure grid");
  await b.getByRole("button", { name: "Lightbox gallery" }).click();
  const grid = preview(b).locator("met-figure-grid");
  const before = await grid.locator(":scope > met-figure").count();
  await b
    .getByRole("list", { name: "Components in this example" })
    .getByRole("button", { name: /^Figure grid/ })
    .click();
  await b.getByRole("button", { name: "Add figure" }).click();
  await expect(grid.locator(":scope > met-figure")).toHaveCount(before + 1);
  expect((await codeOf(b, "DokuWiki")).match(/<met figure /g)).toHaveLength(
    before + 1,
  );

  await grid.locator("met-figure img.met-figure__img").first().click();
  const counter = grid.locator(".met-figure-grid__lightbox-counter");
  await expect(counter).toHaveText(new RegExp(`^1\\D+${before + 1}$`));
  await page.keyboard.press("ArrowRight");
  await expect(counter).toHaveText(new RegExp(`^2\\D+${before + 1}$`));
  await page.keyboard.press("Escape");
  await expect(grid.locator("dialog[open]")).toHaveCount(0);
});

test("Tabs: rename and disable a tab, then switch by click and keyboard", async ({
  page,
}) => {
  await openDocs(page, "components-layout-content-tabs--docs");
  const b = builder(page, "Tabs");
  const tabs = preview(b).locator("met-tabs");
  await b
    .getByRole("list", { name: "Components in this example" })
    .getByRole("button", { name: /^Tab / })
    .nth(1)
    .click();
  await field(b, "label").getByRole("textbox").fill("Report");
  await expect(tabs.getByRole("tab", { name: "Report" })).toBeVisible();
  expect(await codeOf(b, "HTML")).toContain(
    '<h3 data-met-tab-fallback-heading><a href="#final-report-2026">Report</a></h3>',
  );

  await tabs.getByRole("tab", { name: "Report" }).click();
  await expect(tabs.getByRole("tab", { name: "Report" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await page.keyboard.press("ArrowLeft");
  await expect(tabs.getByRole("tab").first()).toHaveAttribute(
    "aria-selected",
    "true",
  );

  await b
    .getByRole("list", { name: "Components in this example" })
    .getByRole("button", { name: /^Tab / })
    .nth(2)
    .click();
  await field(b, "disabled").getByRole("button", { name: "On" }).click();
  await expect(tabs.getByRole("tab").nth(2)).toBeDisabled();
});

/** Scrolls the framed preview to its end and back a little: the reader is past the tab strip, still in the panels. */
async function scrollFrame(tabs: Locator): Promise<void> {
  await tabs.evaluate((host) => {
    const strip = host.shadowRoot?.querySelector("[role=tablist]");
    const bottom = strip?.getBoundingClientRect().bottom ?? 0;
    window.scrollTo(0, window.scrollY + bottom + 40);
  });
}

test("Tabs: the sticky stories have a page to scroll, and the bar docks", async ({
  page,
}) => {
  const story = "components-layout-content-tabs";
  await openStory(page, `${story}--sticky-navigation`);
  const tabs = page.frameLocator(".mcb-window iframe").locator("met-tabs");
  await expect(tabs.getByRole("tab").first()).toBeVisible();
  await expect(tabs).not.toHaveAttribute("data-docked");
  await scrollFrame(tabs);
  await expect(tabs).toHaveAttribute("data-docked");

  await openStory(page, `${story}--not-sticky`);
  await expect(tabs.getByRole("tab").first()).toBeVisible();
  await scrollFrame(tabs);
  expect(await tabs.evaluate(() => window.scrollY)).toBeGreaterThan(0);
  await expect(tabs).not.toHaveAttribute("data-docked");
});

test("Tabs: the sticky control leads to an example that scrolls", async ({
  page,
}) => {
  await openDocs(page, "components-layout-content-tabs--docs");
  const b = builder(page, "Tabs");
  await field(b, "sticky")
    .getByRole("button", { name: "Open a scrolling example" })
    .click();
  const tabs = b.frameLocator(".mcb-window iframe").locator("met-tabs");
  await expect(tabs.getByRole("tab").first()).toBeVisible();
  await scrollFrame(tabs);
  await expect(tabs).toHaveAttribute("data-docked");
  await field(b, "sticky").getByRole("button", { name: "none" }).click();
  await scrollFrame(tabs);
  await expect(tabs).not.toHaveAttribute("data-docked");
});

test("Tabs: Play scroll moves the framed page, then hands the button back", async ({
  page,
}) => {
  await openStory(page, "components-layout-content-tabs--sticky-navigation");
  const play = page.getByRole("button", { name: "Play scroll" });
  const tabs = page.frameLocator(".mcb-window iframe").locator("met-tabs");
  await play.click();
  await expect(page.getByRole("button", { name: "Playing…" })).toBeDisabled();
  await expect(tabs).toHaveAttribute("data-docked");
  // The reader taking over ends the playback.
  await tabs.evaluate(() => window.dispatchEvent(new WheelEvent("wheel")));
  await expect(play).toBeEnabled();
});

test("CardGrid: add a card, add a section to it, edit a nested prop", async ({
  page,
}) => {
  await openDocs(page, "components-layout-content-card-grid--docs");
  const b = builder(page, "Card grid");
  const tree = b.getByRole("list", { name: "Components in this example" });
  const cards = preview(b).locator("met-card-grid > met-card");
  const count = await cards.count();
  await tree.getByRole("button", { name: /^Card grid/ }).click();
  await b.getByRole("button", { name: "Add card" }).click();
  await expect(cards).toHaveCount(count + 1);

  await tree
    .getByRole("button", { name: /^Card (?!section|grid)/ })
    .last()
    .click();
  await field(b, "title").getByRole("textbox").fill("Added card");
  await expect(cards.last()).toHaveAttribute("title", "Added card");
  // The card's own heading - not the plugin's hidden fallback copy.
  await expect(
    cards.last().getByRole("heading", { name: "Added card" }),
  ).toBeVisible();

  const sections = cards.last().locator("met-card-section");
  const sectionCount = await sections.count();
  await b.getByRole("button", { name: "Add card section" }).click();
  await expect(sections).toHaveCount(sectionCount + 1);
  await tree
    .getByRole("button", { name: /^Card section/ })
    .last()
    .click();
  await field(b, "label").getByRole("textbox").fill("Period");
  await expect(sections.last()).toHaveAttribute("label", "Period");
  expect(await codeOf(b, "DokuWiki")).toMatch(
    /title="Added card"[\s\S]*<met card-section[^>]*label="Period"/,
  );
});

test("Table: rows, columns and cell props become native table structure in the preview and all code tabs", async ({
  page,
}) => {
  await openDocs(page, "components-layout-content-table--docs");
  const b = builder(page, "Table");
  await b.getByRole("button", { name: "Simple", exact: true }).click();
  const table = preview(b).locator("met-table table");
  const rows = await table.locator("tbody > tr").count();
  const cols = await table
    .locator("tbody > tr")
    .first()
    .locator("th, td")
    .count();

  await b.getByRole("button", { name: "Add a row to the table body" }).click();
  await expect(table.locator("tbody > tr")).toHaveCount(rows + 1);
  await b.getByRole("button", { name: "Add column" }).click();
  await expect(
    table.locator("tbody > tr").first().locator("th, td"),
  ).toHaveCount(cols + 1);

  await b.getByRole("button", { name: /^Cell 1\.1 \(body\)/ }).click();
  await field(b, "header").getByRole("button", { name: "On" }).click();
  await field(b, "scope")
    .getByRole("button", { name: "row", exact: true })
    .click();
  await field(b, "colspan").getByRole("spinbutton").first().fill("2");
  const first = table.locator("tbody > tr").first().locator("th, td").first();
  await expect(first).toHaveJSProperty("tagName", "TH");
  await expect(first).toHaveAttribute("scope", "row");
  await expect(first).toHaveAttribute("colspan", "2");
  await expect(
    table.locator("thead > tr > th[scope='col']").first(),
  ).toBeAttached();

  expect(await codeOf(b, "HTML")).toMatch(
    /<tbody>\s*<tr>\s*<th scope="row" colspan="2">/,
  );
  const react = await codeOf(b, "React");
  expect(react).toContain("<tbody>");
  expect(react).toMatch(/<th scope="row" colSpan=\{2\}>/);
  expect(await codeOf(b, "DokuWiki")).toMatch(
    /<met table-cell header scope="row" colspan="2">/,
  );
});

test("source editing: valid input updates controls and preview; invalid input keeps the last valid state", async ({
  page,
}) => {
  await openDocs(page, "components-media-figure--docs");
  const b = builder(page, "Figure");
  await b.getByRole("tab", { name: "DokuWiki", exact: true }).click();
  await b.getByRole("button", { name: "Edit source" }).click();
  const editor = b.getByRole("textbox", { name: "DokuWiki source" });
  await editor.fill(
    '<met figure src="samples/radar-2.svg" alt="Radar" title="From source">',
  );
  const figure = preview(b).locator("met-figure");
  await expect(figure).toHaveAttribute("title", "From source");
  await expect(field(b, "title").getByRole("textbox")).toHaveValue(
    "From source",
  );

  await editor.fill('<met figure-grid>\n<met figure src="x.png">');
  await expect(b.getByText(/Missing closing <\/met>/)).toBeVisible();
  await expect(editor).toHaveValue(/figure-grid/);
  await expect(figure).toHaveAttribute("title", "From source");
  expect(
    await b.getByTestId("mcb-preview").locator("met-figure-grid").count(),
  ).toBe(0);
});
