import { readFileSync } from "node:fs";
import type { Page } from "@playwright/test";
import { expect, test } from "@playwright/test";

const TABLE_CSS = readFileSync(
  "dokuwiki-plugin/metcomponents/inc/table.css",
  "utf8",
);
/** The exact HTML the DokuWiki plugin emits for the composed P4 table. */
const GOLDEN = readFileSync(
  "tests/browser/fixtures/table-composed.golden.html",
  "utf8",
);

async function load(page: Page, html = GOLDEN, javaScript = true) {
  await page.goto("/table-composed.html");
  await page.addStyleTag({ content: TABLE_CSS });
  await page.evaluate((markup) => {
    (document.getElementById("host") as HTMLElement).innerHTML = markup;
  }, html);
  if (javaScript) {
    await expect(page.locator("met-table .met-table__scroll")).toHaveCount(1);
  }
}

test.describe("composed <met table> output in a real browser", () => {
  test("the browser parses the plugin output without repairing it", async ({
    page,
  }) => {
    await load(page);
    const structure = await page.evaluate(() => {
      const table = document.querySelector(
        "met-table table",
      ) as HTMLTableElement;
      return {
        tableChildren: [...table.children].map((c) => c.tagName),
        headRows: table.tHead?.rows.length,
        bodyRows: table.tBodies[0]?.rows.length,
        totalRows: table.rows.length,
        bodyRowCells: [...(table.tBodies[0]?.rows ?? [])].map(
          (r) => r.cells.length,
        ),
        // Any <tr>/<td>/<th>/<p> the parser moved out of place would show
        // up as a different count than the markup contains.
        paragraphsInTable: table.querySelectorAll("p").length,
        orphanCells: document.querySelectorAll(
          "#host > tr, #host > td, #host > th, #host > tbody",
        ).length,
        spans: [...table.querySelectorAll("thead th")].map((th) => [
          (th as HTMLTableCellElement).colSpan,
          (th as HTMLTableCellElement).rowSpan,
          th.getAttribute("scope"),
        ]),
        rowHeaders: [...table.querySelectorAll("tbody th")].map((th) => [
          th.textContent,
          th.getAttribute("scope"),
        ]),
        firstRow: [...(table.tBodies[0]?.rows[0]?.cells ?? [])].map(
          (c) => c.textContent,
        ),
      };
    });
    expect(structure.tableChildren.filter((t) => t !== "COLGROUP")).toEqual([
      "THEAD",
      "TBODY",
    ]);
    expect(structure.headRows).toBe(2);
    expect(structure.bodyRows).toBe(3);
    expect(structure.totalRows).toBe(5);
    expect(structure.bodyRowCells).toEqual([13, 13, 13]);
    expect(structure.paragraphsInTable).toBe(0);
    expect(structure.orphanCells).toBe(0);
    expect(structure.spans.slice(0, 3)).toEqual([
      [1, 2, "col"],
      [6, 1, "colgroup"],
      [6, 1, "colgroup"],
    ]);
    expect(structure.spans).toHaveLength(15);
    expect(structure.rowHeaders).toEqual([
      ["Sentinel-1 DA", "row"],
      ["ESA CCI DA", "row"],
      ["ParFlow/CLM-OL", "row"],
    ]);
    expect(structure.firstRow).toEqual([
      "Sentinel-1 DA",
      "969",
      "122",
      "425",
      "125",
      "420",
      "300",
      "3.1",
      "39",
      "29",
      "8.3",
      "30",
      "43",
    ]);
  });

  test("the enhanced table keeps caption and frame at one width on a phone, and scrolls", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    await load(page);
    const w = await page.evaluate(() => {
      const host = document.querySelector("met-table") as HTMLElement;
      const frame = host.querySelector(".met-table__scroll") as HTMLElement;
      const caption = host.querySelector(".met-table__caption") as HTMLElement;
      return {
        caption: caption.getBoundingClientRect().width,
        frame: frame.getBoundingClientRect().width,
        scroll: frame.scrollWidth,
        client: frame.clientWidth,
        doc: document.documentElement.scrollWidth,
        viewport: window.innerWidth,
        captionText: caption.textContent,
      };
    });
    expect(w.caption).toBeCloseTo(w.frame, 1);
    expect(w.scroll).toBeGreaterThan(w.client);
    expect(w.doc).toBeLessThanOrEqual(w.viewport);
    expect(w.captionText).toContain("Table 1.");
  });

  test("LaTeX in grouped headers is typeset", async ({ page }) => {
    await load(page);
    await expect(
      page.locator("thead th[colspan='6'] mjx-container").first(),
    ).toBeVisible();
  });

  test("the composed P4 table gets the same grid markers and fits at 620px as the legacy one", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1000, height: 800 });
    await load(
      page,
      GOLDEN.replace("<met-table ", '<met-table variant="matrix" '),
    );
    await page.evaluate(() => {
      (document.getElementById("host") as HTMLElement).style.width = "620px";
    });
    // Measure only after the header math has been typeset.
    await expect(page.locator("thead mjx-container").first()).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    const result = await page.evaluate(() => {
      const mask = (sel: string) =>
        [...document.querySelectorAll(`met-table ${sel} > *`)]
          .map((c) => (c.hasAttribute("data-met-group-end") ? "|" : "."))
          .join("");
      const scroll = document.querySelector(
        ".met-table__scroll",
      ) as HTMLElement;
      return {
        head: [...document.querySelectorAll("thead > tr")].map((r) =>
          r.getAttribute("data-met-head"),
        ),
        bodyHead: document.querySelectorAll("tbody > tr[data-met-head]").length,
        groups: [...document.querySelectorAll("[data-met-group]")].map((c) =>
          c.getAttribute("data-met-group"),
        ),
        row1: mask("thead > tr:nth-child(1)"),
        row2: mask("thead > tr:nth-child(2)"),
        body: mask("tbody > tr:nth-child(1)"),
        fits: scroll.scrollWidth <= scroll.clientWidth,
        labels: document.querySelectorAll("tbody th[data-met-label]").length,
      };
    });
    expect(result).toEqual({
      head: ["first", "last"],
      bodyHead: 0,
      groups: ["a", "b"],
      row1: "||.",
      row2: ".....|......",
      body: "|.....|......",
      fits: true,
      labels: 3,
    });
  });

  test("the semantic table is complete without JavaScript", async ({
    browser,
  }) => {
    const context = await browser.newContext({ javaScriptEnabled: false });
    const page = await context.newPage();
    await page.goto("/table-composed.html");
    // JS is off, so the golden markup is inlined by the server-style
    // route instead of by script.
    await page.setContent(`<body><div id="host">${GOLDEN}</div></body>`, {
      waitUntil: "load",
    });
    const rows = await page.locator("table tr").count();
    const cells = await page.locator("table td, table th").count();
    expect(rows).toBe(5);
    expect(cells).toBe(3 + 12 + 3 * 13);
    await context.close();
  });

  test("explicit cell settings beat the table-wide column and stripe defaults", async ({
    page,
  }) => {
    const html = `<met-table variant="bands" column-align="right right" column-widths="10rem -"><div class="table"><table class="inline"><tbody>
<tr><td>a</td><td>b</td></tr>
<tr><td class="leftalign" style="background-color:#ffeedd;vertical-align:top;white-space:nowrap;width:14rem">c</td><td>d</td></tr>
</tbody><tfoot><tr><th scope="row">Total</th><td>e</td></tr></tfoot></table></div></met-table>`;
    await load(page, html);
    const style = (sel: string) =>
      page.locator(sel).evaluate((el) => {
        const s = getComputedStyle(el);
        return {
          align: s.textAlign,
          bg: s.backgroundColor,
          valign: s.verticalAlign,
          wrap: s.whiteSpace,
          weight: s.fontWeight,
        };
      });
    const plain = await style("tbody tr:nth-child(1) td:nth-child(1)");
    const explicit = await style("tbody tr:nth-child(2) td:nth-child(1)");
    expect(plain.align).toBe("right");
    expect(explicit.align).toBe("left");
    expect(explicit.bg).toBe("rgb(255, 238, 221)");
    expect(explicit.valign).toBe("top");
    expect(explicit.wrap).toBe("nowrap");
    const foot = await style("tfoot th");
    expect(Number(foot.weight)).toBeGreaterThanOrEqual(600);
  });

  test("text set on an existing cell is typeset, and the result is stable", async ({
    page,
  }) => {
    await load(page);
    const cell = page.locator("tbody td").first();
    await cell.evaluate((el) => {
      el.textContent = "$x^{2}$";
    });
    await expect(cell.locator("mjx-container")).toBeVisible();

    // MathJax rewrote the cell; that must not retrigger typesetting. Watch
    // the cell for a while and require the DOM to stop changing.
    const changes = await cell.evaluate(
      (el) =>
        new Promise<number>((resolve) => {
          let count = 0;
          const observer = new MutationObserver((records) => {
            count += records.length;
          });
          observer.observe(el, {
            childList: true,
            subtree: true,
            characterData: true,
            attributes: true,
          });
          setTimeout(() => {
            observer.disconnect();
            resolve(count);
          }, 600);
        }),
    );
    expect(changes).toBe(0);
    await expect(cell.locator("mjx-container")).toHaveCount(1);
  });
});
