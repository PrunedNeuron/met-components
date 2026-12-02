import { readFileSync } from "node:fs";
import type { Page } from "@playwright/test";
import { expect, test } from "@playwright/test";

// The responsive modes, semantics and new presentation props of
// <met-table> (responsive, stack-below, column-priority, sticky-*,
// description, numeric-align, the figure/figcaption shell).

const TABLE_CSS = readFileSync(
  "dokuwiki-plugin/metcomponents/inc/table.css",
  "utf8",
);

const SIMPLE = `<div class="table"><table class="inline">
<tr><th>Station</th><th>Band</th><th>Range (km)</th><th>Since</th></tr>
<tr><th>Bonn</th><td>X</td><td>100</td><td>2010</td></tr>
<tr><th>Essen</th><td>C</td><td>180</td><td>2015</td></tr>
</table></div>`;

const GROUPED = `<div class="table"><table class="inline">
<tr><th rowspan="2">Scenario</th><th colspan="2">Peak</th><th colspan="2">Error (%)</th></tr>
<tr><th>(a)</th><th>(b)</th><th>(a)</th><th>(b)</th></tr>
<tr><th>Run 1</th><td>1.0</td><td>2.0</td><td>3.0</td><td>4.0</td></tr>
<tr><th>Run 2</th><td>5.0</td><td>6.0</td><td>7.0</td><td>8.0</td></tr>
</table></div>`;

async function mount(
  page: Page,
  attrs: Record<string, string>,
  html: string,
  width: number,
) {
  await page.evaluate(
    ({ attrs, html, width }) => {
      const host = document.getElementById("host") as HTMLElement;
      host.replaceChildren();
      host.style.width = `${width}px`;
      const el = document.createElement("met-table");
      for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
      el.innerHTML = html;
      host.appendChild(el);
    },
    { attrs, html, width },
  );
  await expect(page.locator("met-table .met-table__scroll")).toHaveCount(1);
}

const display = (page: Page, selector: string) =>
  page
    .locator(selector)
    .first()
    .evaluate((el) => getComputedStyle(el).display);

test.beforeEach(async ({ page }) => {
  await page.goto("/table.html");
  await page.addStyleTag({ content: TABLE_CSS });
});

test.describe("responsive (default auto)", () => {
  test("a simple table stacks below the breakpoint and stays a table above it", async ({
    page,
  }) => {
    await mount(page, {}, SIMPLE, 360);
    const host = page.locator("met-table");
    await expect(host).toHaveAttribute("data-met-responsive", "stack");
    await expect(host).toHaveAttribute("data-met-narrow", "");
    expect(await display(page, "tbody tr:nth-child(2)")).toBe("block");
    // Each value is labelled with its column header, the label column
    // itself is the row's title.
    await expect(page.locator("tr:nth-child(2) > td").first()).toHaveAttribute(
      "data-label",
      "Band",
    );
    await expect(
      page.locator("tr:nth-child(2) > th[data-met-label]"),
    ).not.toHaveAttribute("data-label", /./);
    const label = await page
      .locator("tr:nth-child(2) > td")
      .first()
      .evaluate((el) => getComputedStyle(el, "::before").content);
    expect(label).toBe('"Band"');
    // No sideways scrolling once stacked.
    const overflow = await page
      .locator(".met-table__scroll")
      .evaluate((el) => el.scrollWidth - el.clientWidth);
    expect(overflow).toBeLessThanOrEqual(1);
    // ARIA roles keep it a table for assistive technology.
    await expect(page.locator("table")).toHaveAttribute("role", "table");
    await expect(page.locator("tr:nth-child(2) > td").first()).toHaveAttribute(
      "role",
      "cell",
    );

    await mount(page, {}, SIMPLE, 900);
    await expect(page.locator("met-table")).not.toHaveAttribute(
      "data-met-narrow",
      "",
    );
    expect(await display(page, "tbody tr:nth-child(2)")).toBe("table-row");
    // Wide: plain, unannotated table markup (no roles, no labels).
    await expect(page.locator("table")).not.toHaveAttribute("role", /./);
    await expect(page.locator("[data-label]")).toHaveCount(0);
  });

  test("a grouped table keeps scrolling", async ({ page }) => {
    await mount(page, {}, GROUPED, 360);
    await expect(page.locator("met-table")).toHaveAttribute(
      "data-met-responsive",
      "scroll",
    );
    expect(await display(page, "tbody tr:nth-child(3)")).toBe("table-row");
    await expect(page.locator("table")).not.toHaveAttribute("role", /./);
  });

  test("stack-below moves the breakpoint", async ({ page }) => {
    await mount(page, { "stack-below": "sm" }, SIMPLE, 560);
    await expect(page.locator("met-table")).not.toHaveAttribute(
      "data-met-narrow",
      "",
    );
    await mount(page, { "stack-below": "lg" }, SIMPLE, 700);
    await expect(page.locator("met-table")).toHaveAttribute(
      "data-met-narrow",
      "",
    );
  });

  test("stacked labels join every header tier", async ({ page }) => {
    await mount(page, { responsive: "stack" }, GROUPED, 360);
    await expect(page.locator("tr:nth-child(3) > td").nth(2)).toHaveAttribute(
      "data-label",
      "Error (%) / (a)",
    );
  });
});

test("cards: every row is its own surface", async ({ page }) => {
  await mount(page, { responsive: "cards" }, SIMPLE, 360);
  const row = page.locator("tbody tr:nth-child(2)");
  const s = await row.evaluate((el) => {
    const cs = getComputedStyle(el);
    return { radius: cs.borderTopLeftRadius, border: cs.borderTopWidth };
  });
  expect(Number.parseFloat(s.radius)).toBeGreaterThan(0);
  expect(Number.parseFloat(s.border)).toBeGreaterThan(0);
});

test.describe("priority", () => {
  test("hides low-ranked columns with a toggle that brings them back", async ({
    page,
  }) => {
    await mount(
      page,
      { responsive: "priority", "column-priority": "1 1 2 2" },
      SIMPLE,
      360,
    );
    const lastCell = page.locator("tbody tr:nth-child(2) > td").last();
    await expect(lastCell).toBeHidden();
    const toggle = page.locator(".met-table__toggle");
    await expect(toggle).toBeVisible();
    await expect(toggle).toHaveAttribute("aria-pressed", "false");
    await toggle.click();
    await expect(lastCell).toBeVisible();
    await expect(toggle).toHaveAttribute("aria-pressed", "true");
  });

  test("a spanning group header narrows to its visible columns, and is restored", async ({
    page,
  }) => {
    await mount(
      page,
      { responsive: "priority", "column-priority": "1 1 2 1 1" },
      GROUPED,
      360,
    );
    const peak = page.locator("tr:first-child > th").nth(1);
    await expect(peak).toHaveAttribute("colspan", "1");
    await page.locator(".met-table__toggle").click();
    await expect(peak).toHaveAttribute("colspan", "2");
  });
});

test("sticky-column keeps the label column in place while scrolling", async ({
  page,
}) => {
  await mount(
    page,
    { responsive: "scroll", "sticky-column": "" },
    GROUPED.replaceAll("<td>", '<td style="min-width:120px">'),
    360,
  );
  const label = page.locator("tbody tr:nth-child(3) > th");
  const before = (await label.boundingBox())?.x ?? 0;
  await page
    .locator(".met-table__scroll")
    .evaluate((el) => el.scrollBy({ left: 200 }));
  await expect
    .poll(async () => (await label.boundingBox())?.x ?? 0)
    .toBeCloseTo(before, 0);
});

test("sticky-header keeps the header in view inside max-height", async ({
  page,
}) => {
  const rows = Array.from(
    { length: 30 },
    (_, i) => `<tr><th>R${i}</th><td>X</td><td>${i}</td><td>2010</td></tr>`,
  ).join("");
  await mount(
    page,
    { responsive: "scroll", "sticky-header": "", "max-height": "200" },
    SIMPLE.replace("</table>", `${rows}</table>`),
    800,
  );
  const scroller = page.locator(".met-table__scroll");
  expect(await scroller.evaluate((el) => el.clientHeight)).toBeLessThan(205);
  const head = page.locator("tr:first-child > th").first();
  const top = (await head.boundingBox())?.y ?? 0;
  await scroller.evaluate((el) => el.scrollBy({ top: 300 }));
  await expect
    .poll(async () => (await head.boundingBox())?.y ?? 0)
    .toBeCloseTo(top, 0);
});

test("semantics: figure, figcaption, description, inferred scope", async ({
  page,
}) => {
  await mount(
    page,
    {
      caption: "Radars.",
      description: "Four radars with band, range and year.",
    },
    SIMPLE,
    800,
  );
  await expect(page.locator("figure.met-table__shell")).toHaveCount(1);
  const caption = page.locator("figcaption.met-table__caption");
  await expect(caption).toHaveText("Radars.");
  const table = page.locator("table");
  await expect(table).toHaveAttribute(
    "aria-labelledby",
    (await caption.getAttribute("id")) as string,
  );
  const describedBy = (await table.getAttribute("aria-describedby")) as string;
  await expect(page.locator(`#${describedBy}`)).toHaveText(
    "Four radars with band, range and year.",
  );
  await expect(page.locator(`#${describedBy}`)).not.toBeInViewport();
  await expect(page.locator("tr:first-child > th").first()).toHaveAttribute(
    "scope",
    "col",
  );
  await expect(page.locator("tr:nth-child(2) > th")).toHaveAttribute(
    "scope",
    "row",
  );
  // The caption is the table's own, not a template's figcaption style.
  expect(await caption.evaluate((el) => getComputedStyle(el).marginTop)).toBe(
    "0px",
  );
});

test("numeric columns right-align unless turned off or set explicitly", async ({
  page,
}) => {
  await mount(page, { responsive: "scroll" }, SIMPLE, 800);
  const align = (i: number) =>
    page
      .locator("tr:nth-child(2) > td")
      .nth(i)
      .evaluate((el) => getComputedStyle(el).textAlign);
  expect(await align(0)).toBe("center"); // "X": text
  expect(await align(1)).toBe("right"); // numbers
  await mount(
    page,
    { responsive: "scroll", "numeric-align": "false" },
    SIMPLE,
    800,
  );
  expect(await align(1)).toBe("center");
  await mount(
    page,
    { responsive: "scroll", "column-align": "- - left" },
    SIMPLE,
    800,
  );
  expect(await align(1)).toBe("left");
});

test("a stacked cell keeps its rich content in one inline flow", async ({
  page,
}) => {
  await mount(
    page,
    { responsive: "stack" },
    SIMPLE.replace(
      "<td>X</td><td>100</td>",
      '<td>See <a href="https://example.org">details</a> now</td><td>100</td>',
    ),
    360,
  );
  const cell = page.locator("tbody tr:nth-child(2) > td").first();
  const link = cell.locator("a");
  const [cellBox, linkBox] = await Promise.all([
    cell.boundingBox(),
    link.boundingBox(),
  ]);
  // The link sits in the value column beside the label, on the same line as
  // the text around it - not pushed back into the label column.
  expect((linkBox?.x ?? 0) - (cellBox?.x ?? 0)).toBeGreaterThan(80);
  const lines = await cell.evaluate((el) => {
    const range = document.createRange();
    range.selectNodeContents(el);
    return new Set([...range.getClientRects()].map((r) => Math.round(r.top)))
      .size;
  });
  expect(lines).toBe(1);
});

test("auto keeps a table with row spans scrolling", async ({ page }) => {
  await mount(
    page,
    {},
    SIMPLE.replace("<th>Bonn</th>", '<th rowspan="2">Bonn</th>').replace(
      "<tr><th>Essen</th>",
      "<tr>",
    ),
    360,
  );
  await expect(page.locator("met-table")).toHaveAttribute(
    "data-met-responsive",
    "scroll",
  );
});

test("printing shows every row and every column", async ({ page }) => {
  const rows = Array.from(
    { length: 30 },
    (_, i) => `<tr><th>R${i}</th><td>X</td><td>${i}</td><td>2010</td></tr>`,
  ).join("");
  await mount(
    page,
    {
      responsive: "priority",
      "column-priority": "1 1 2 2",
      "max-height": "120",
    },
    SIMPLE.replace("</table>", `${rows}</table>`),
    360,
  );
  await expect(page.locator("tbody tr:nth-child(2) > td").last()).toBeHidden();
  await page.emulateMedia({ media: "print" });
  await page.evaluate(() => window.dispatchEvent(new Event("beforeprint")));
  await expect(page.locator("tbody tr:nth-child(2) > td").last()).toBeVisible();
  await expect(page.locator(".met-table__toggle")).toBeHidden();
  const clipped = await page
    .locator(".met-table__scroll")
    .evaluate((el) => el.scrollHeight - el.clientHeight);
  expect(clipped).toBeLessThanOrEqual(1);
  await page.evaluate(() => window.dispatchEvent(new Event("afterprint")));
  await page.emulateMedia({ media: "screen" });
  await expect(page.locator("tbody tr:nth-child(2) > td").last()).toBeHidden();
});

test("defaults: fitted and centered, sticky first column, content inset from the frame", async ({
  page,
}) => {
  await mount(page, { responsive: "scroll" }, SIMPLE, 900);
  const g = await page.evaluate(() => {
    const host = document.querySelector("met-table") as HTMLElement;
    const shell = host.querySelector(".met-table__shell") as HTMLElement;
    const last = host.querySelector(
      "tr:nth-child(2) > td:last-child",
    ) as HTMLElement;
    const first = host.querySelector("tr:nth-child(2) > th") as HTMLElement;
    const parent = (host.parentElement as HTMLElement).getBoundingClientRect();
    const box = host.getBoundingClientRect();
    return {
      narrower: box.width < parent.width - 50,
      centered:
        Math.abs(box.left - parent.left - (parent.right - box.right)) < 2,
      endInset: Number.parseFloat(getComputedStyle(last).paddingInlineEnd),
      startInset: Number.parseFloat(getComputedStyle(first).paddingInlineStart),
      sticky: getComputedStyle(first).position,
      shellRight: shell.getBoundingClientRect().right,
    };
  });
  expect(g.narrower).toBe(true);
  expect(g.centered).toBe(true);
  expect(g.endInset).toBeGreaterThanOrEqual(14);
  expect(g.startInset).toBeGreaterThanOrEqual(14);
  expect(g.sticky).toBe("sticky");

  // `padding` sets that inset; width="full" and align="left" opt out.
  await mount(
    page,
    {
      responsive: "scroll",
      padding: "lg",
      width: "full",
      align: "left",
      "sticky-column": "false",
    },
    SIMPLE,
    900,
  );
  const h = await page.evaluate(() => {
    const host = document.querySelector("met-table") as HTMLElement;
    const last = host.querySelector(
      "tr:nth-child(2) > td:last-child",
    ) as HTMLElement;
    const first = host.querySelector("tr:nth-child(2) > th") as HTMLElement;
    const parent = (host.parentElement as HTMLElement).getBoundingClientRect();
    return {
      full: Math.abs(host.getBoundingClientRect().width - parent.width) < 2,
      endInset: Number.parseFloat(getComputedStyle(last).paddingInlineEnd),
      sticky: getComputedStyle(first).position,
    };
  });
  expect(h).toEqual({ full: true, endInset: 24, sticky: "static" });
});
