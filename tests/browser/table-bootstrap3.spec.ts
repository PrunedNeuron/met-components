import { readFileSync } from "node:fs";
import type { Page } from "@playwright/test";
import { expect, test } from "@playwright/test";

/**
 * <met-table> inside the Bootstrap3 DokuWiki template. The HTML transformation
 * and CSS below are the template's own (reproduced from the consuming site's
 * report): `div.table` becomes `div.-responsive`, `table.inline` gains
 * `table table-striped table-condensed`, and Bootstrap's table rules - one of
 * them `!important` - plus the site's own tokens and typography apply.
 */
/** The plugin's real composed output for P4 (it has a <thead>, which DokuWiki's own syntax lacks). */
const COMPOSED = readFileSync(
  "tests/browser/fixtures/table-composed.golden.html",
  "utf8",
)
  .replace(/^<met-table[^>]*>/, "")
  .replace(/<\/met-table>\s*$/, "");

const TABLE_CSS = readFileSync(
  "dokuwiki-plugin/metcomponents/inc/table.css",
  "utf8",
);

const DOKUWIKI_CSS = `
table { border-collapse: collapse; empty-cells: show; border-spacing: 0; border: 1px solid #ccc; }
th, td { padding: .3em .5em; margin: 0; vertical-align: top; border: 1px solid #ccc; }
th { font-weight: bold; background-color: #eee; text-align: left; }
.dokuwiki table { margin-bottom: .7em; }
.dokuwiki div.table { overflow-x: auto; margin-bottom: 1.4em; min-width: 50%; }
.dokuwiki div.table table { margin-bottom: 0; }
.dokuwiki table.inline { min-width: 50%; }
.dokuwiki table.inline tr:hover td { background-color: rgb(250, 128, 114); }
.dokuwiki table.inline tr:hover th { background-color: rgb(250, 128, 114); }
.dokuwiki div.table td, .dokuwiki div.table th { word-wrap: break-word; hyphens: auto; }
.dokuwiki div.section_highlight { margin: 0 -1em; padding: 0 0.5em; border: solid #eee; border-width: 0 0.5em; }`;

const BOOTSTRAP3_CSS = `
.table { width: 100%; max-width: 100%; margin-bottom: 20px; }
.table > tbody > tr > td, .table > tbody > tr > th, .table > tfoot > tr > td, .table > tfoot > tr > th,
.table > thead > tr > td, .table > thead > tr > th { padding: 8px; line-height: 1.42857143; vertical-align: top; border-top: 1px solid #ddd; }
.table > thead > tr > th { vertical-align: bottom; border-bottom: 2px solid #ddd; }
.table-condensed > tbody > tr > td, .table-condensed > tbody > tr > th, .table-condensed > tfoot > tr > td,
.table-condensed > tfoot > tr > th, .table-condensed > thead > tr > td, .table-condensed > thead > tr > th { padding: 5px; }
.table-striped > tbody > tr:nth-of-type(odd) { background-color: #f9f9f9; }
.table-responsive { min-height: 0.01%; overflow-x: auto; }
@media screen and (max-width: 767px) {
  .table-responsive { width: 100%; margin-bottom: 15px; overflow-y: hidden; border: 1px solid #ddd; }
  .table-responsive > .table { margin-bottom: 0; }
  .table-responsive > .table > tbody > tr > td, .table-responsive > .table > tbody > tr > th,
  .table-responsive > .table > thead > tr > td, .table-responsive > .table > thead > tr > th { white-space: nowrap; }
}
.table thead tr th[rowspan] { vertical-align: top !important; }`;

/** The consuming site's own, unprefixed tokens and typography. */
const SITE_TOKENS_CSS = `
:root {
  --font-sans: "Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
  --font-size-base: 1rem; --font-weight-regular: 400; --font-weight-medium: 500; --font-weight-semibold: 600;
  --table-size: 0.9375rem; --table-line-height: 1.45; --caption-size: 0.875rem; --caption-line-height: 1.45;
  --color-primary: #2563eb; --color-text: #22272b; --color-text-muted: #6d737a; --color-surface: #ffffff;
  --color-surface-subtle: #f6f8fa; --color-surface-hover: #f0f3f6; --color-border: #dfe3e7; --color-border-strong: #cbd1d7;
  --radius-lg: 0.75rem; --radius-xl: 0.875rem;
  --motion-duration-fast: 160ms; --motion-duration-normal: 240ms; --motion-ease-standard: cubic-bezier(0.2, 0.8, 0.2, 1);
}
.dokuwiki .page { font-family: var(--font-sans); color: var(--color-text); }
.dokuwiki .page table { font-size: var(--table-size); line-height: var(--table-line-height); font-variant-numeric: lining-nums tabular-nums; }
.dokuwiki .page table th, .dokuwiki .page table td { line-height: var(--table-line-height); }
.dokuwiki .page th { font-weight: var(--font-weight-semibold); }`;

const letters = ["a", "b", "c", "d", "e", "f"];
const P4_CELLS = (label: string) =>
  `<tr><th>${label}</th>${Array.from({ length: 12 }, (_, i) => `<td>${100 + i * 7}</td>`).join("")}</tr>`;
const P4_TABLE = `<tr><th rowspan="2">Scenario</th><th colspan="6">Q<sub>peak</sub> (m³ s⁻¹)</th><th colspan="6">Relative error (%)</th></tr>
<tr>${[...letters, ...letters].map((l) => `<th>(${l})</th>`).join("")}</tr>
${["Sentinel-1 DA", "ESA CCI DA", "ParFlow/CLM-OL", "Fourth", "Fifth"].map(P4_CELLS).join("")}`;

/** What DokuWiki renders for the P4 table. */
const ORIGINAL = `<div class="table"><table class="inline">${P4_TABLE}</table></div>`;

/**
 * The Bootstrap3 template's server-side rewrite (tableStyle:
 * striped,condensed,responsive), ported from its PHP: `div.table` gets
 * `table-responsive`, `table.inline` gains the table classes, then the
 * substring `table` is stripped from every `div.table`'s class (which is how
 * `table-responsive` ends up as `-responsive`). Runs in the page (DOMParser).
 */
const bootstrap3Transform = (html: string): string => {
  const doc = new DOMParser().parseFromString(html, "text/html");
  for (const el of doc.querySelectorAll("div.table")) {
    el.className = "table-responsive";
  }
  for (const el of doc.querySelectorAll("table.inline")) {
    el.className += " table table-striped table-condensed";
  }
  // simple_html_dom matches the class substring, so this also hits
  // the `table-responsive` just assigned.
  for (const el of doc.querySelectorAll('div[class*="table"]')) {
    el.className = el.className.replace("table", "").trim();
  }
  return doc.body.innerHTML;
};
const TRANSFORMED = `<div class="-responsive"><table class="inline table table-striped table-condensed">${P4_TABLE}</table></div>`;

type Options = {
  attrs?: Record<string, string>;
  html?: string;
  width?: number;
  site?: boolean;
};

async function mount(page: Page, options: Options = {}) {
  const { attrs = {}, html = TRANSFORMED, width } = options;
  await page.evaluate(
    ({ attrs, html, width }) => {
      const host = document.getElementById("host") as HTMLElement;
      host.replaceChildren();
      host.style.width = width ? `${width}px` : "";
      const el = document.createElement("met-table");
      for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
      el.innerHTML = html;
      host.appendChild(el);
    },
    { attrs, html, width },
  );
  await expect(page.locator("met-table .met-table__scroll")).toHaveCount(1);
}

const css = (page: Page, selector: string, prop: string) =>
  page
    .locator(selector)
    .first()
    .evaluate((el, p) => getComputedStyle(el).getPropertyValue(p), prop);

const mask = (page: Page, row: string) =>
  page.evaluate((r) => {
    return [...document.querySelectorAll(`met-table ${r} > *`)]
      .map((c) =>
        parseFloat(getComputedStyle(c).borderRightWidth) > 0 ? "|" : ".",
      )
      .join("");
  }, row);

test.describe("<met-table> in the Bootstrap3 DokuWiki template", () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1000, height: 800 });
    await page.goto("/table.html");
    // The structure a DokuWiki page has: .dokuwiki > .page > content.
    await page.evaluate(() => {
      const host = document.getElementById("host") as HTMLElement;
      const outer = document.createElement("div");
      outer.className = "dokuwiki";
      const inner = document.createElement("div");
      inner.className = "page";
      host.parentElement?.insertBefore(outer, host);
      outer.append(inner);
      inner.append(host);
    });
    await page.addStyleTag({ content: DOKUWIKI_CSS });
    await page.addStyleTag({ content: BOOTSTRAP3_CSS });
    await page.addStyleTag({ content: TABLE_CSS });
  });

  test("the fixture markup is what the template's rewrite produces", async ({
    page,
  }) => {
    const classes = await page.evaluate(
      ({ fn, html }) => {
        const out = new Function(`return (${fn})`)()(html) as string;
        const box = document.createElement("div");
        box.innerHTML = out;
        return {
          wrapper: box.firstElementChild?.className,
          table: box.querySelector("table")?.className,
        };
      },
      { fn: bootstrap3Transform.toString(), html: ORIGINAL },
    );
    expect(classes).toEqual({
      wrapper: "-responsive",
      table: "inline table table-striped table-condensed",
    });
  });

  test.describe("wrappers", () => {
    for (const [name, html] of [
      ["original div.table", ORIGINAL],
      ["Bootstrap3-transformed div.-responsive", TRANSFORMED],
      [
        "a bare native table",
        `<table class="inline table table-striped table-condensed">${P4_TABLE}</table>`,
      ],
    ] as const) {
      test(`${name}: exactly one scroll region and one shell, no extra wrapper`, async ({
        page,
      }) => {
        await mount(page, { html, attrs: { caption: "Caption." } });
        const dom = await page.evaluate(() => {
          const host = document.querySelector("met-table") as HTMLElement;
          return {
            scrollers: host.querySelectorAll(".met-table__scroll").length,
            shells: host.querySelectorAll(".met-table__shell").length,
            // scroll-wrap and the one scroll region (shell and caption are figure/figcaption) - nothing else.
            divs: host.querySelectorAll("div").length,
            hostChildren: host.children.length,
            tableParent: (host.querySelector("table") as HTMLElement)
              .parentElement?.className,
          };
        });
        expect(dom.scrollers).toBe(1);
        expect(dom.shells).toBe(1);
        expect(dom.divs).toBe(2);
        expect(dom.hostChildren).toBe(1);
        expect(dom.tableParent).toContain("met-table__scroll");
      });
    }

    test("Bootstrap presentation classes are dropped; DokuWiki's own are kept", async ({
      page,
    }) => {
      await mount(page);
      const classes = await page.evaluate(() => {
        const table = document.querySelector("met-table table") as HTMLElement;
        return {
          table: [...table.classList].sort(),
          wrapper: [...(table.parentElement as HTMLElement).classList].sort(),
        };
      });
      expect(classes.table).toEqual(["inline", "met-table__data"]);
      expect(classes.wrapper).toEqual(["-responsive", "met-table__scroll"]);
    });

    test("a replaced table is normalized and still has one scroll region", async ({
      page,
    }) => {
      await mount(page, { attrs: { caption: "c" } });
      // Swapped through the stable wrapper, as an application might.
      await page.evaluate(() => {
        const scroller = document.querySelector(
          ".met-table__scroll",
        ) as HTMLElement;
        const next = document.createElement("table");
        next.className = "inline table table-striped table-condensed";
        next.innerHTML =
          "<tr><th>X</th><th>Y</th></tr><tr><td>1</td><td>2</td></tr>";
        scroller.replaceChildren(next);
      });
      await expect(page.locator("met-table table th")).toHaveCount(2);
      await expect
        .poll(() =>
          page.evaluate(
            () =>
              (document.querySelector("met-table table") as HTMLElement)
                .className,
          ),
        )
        .toBe("inline met-table__data");
      expect(await page.locator(".met-table__scroll").count()).toBe(1);
      expect(await page.locator(".met-table__shell").count()).toBe(1);
      expect(await page.locator(".met-table__caption").count()).toBe(1);

      // A whole new transformed block inserted later is enhanced once too.
      await page.evaluate((html) => {
        (document.querySelector("met-table") as HTMLElement).innerHTML = html;
      }, TRANSFORMED);
      await expect
        .poll(() =>
          page.evaluate(
            () =>
              document.querySelectorAll("met-table .met-table__scroll").length,
          ),
        )
        .toBe(1);
      expect(await page.locator("met-table th[rowspan]").count()).toBe(1);
    });
  });

  test.describe("the component, not the template, decides the presentation", () => {
    test("no frame or space from Bootstrap or DokuWiki: shell fills the host, nothing around it", async ({
      page,
    }) => {
      for (const viewport of [1000, 700]) {
        // 700 is inside Bootstrap's `max-width: 767px` responsive-table rules.
        await page.setViewportSize({ width: viewport, height: 800 });
        await mount(page, { attrs: { caption: "Caption." } });
        const frame = await page.evaluate(() => {
          const host = document.querySelector("met-table") as HTMLElement;
          const q = (s: string) => host.querySelector(s) as HTMLElement;
          const cs = (e: HTMLElement) => getComputedStyle(e);
          const hb = host.getBoundingClientRect();
          const sb = q(".met-table__shell").getBoundingClientRect();
          const scrollEl = q(".met-table__scroll");
          const wrapEl = q(".met-table__scroll-wrap");
          return {
            sameBox:
              [hb.left, hb.top, hb.width].map(Math.round).join() ===
              [sb.left, sb.top, sb.width].map(Math.round).join(),
            shellBorder: cs(q(".met-table__shell")).borderTopWidth,
            scrollBorder: cs(scrollEl).borderTopWidth,
            scrollMargin: cs(scrollEl).marginBottom,
            scrollPadding: cs(scrollEl).paddingTop,
            tableMargin: cs(q("table")).marginBottom,
            wrapExtra:
              wrapEl.getBoundingClientRect().height -
              scrollEl.getBoundingClientRect().height,
          };
        });
        expect(frame, `${viewport}px`).toEqual({
          sameBox: true,
          shellBorder: "1px",
          scrollBorder: "0px",
          scrollMargin: "0px",
          scrollPadding: "0px",
          tableMargin: "0px",
          wrapExtra: 0,
        });
      }
    });

    test("a section-edit highlight is an ancestor's frame, outside the table's own box", async ({
      page,
    }) => {
      await mount(page, { attrs: { caption: "c" } });
      const baseline = await page.evaluate(() => {
        const s = document.querySelector(".met-table__shell") as HTMLElement;
        return [s.offsetWidth, s.offsetHeight];
      });
      await page.evaluate(() => {
        const host = document.getElementById("host") as HTMLElement;
        const highlight = document.createElement("div");
        highlight.className = "section_highlight";
        host.parentElement?.insertBefore(highlight, host);
        highlight.append(host);
      });
      // The highlight's own border/margin sit on the ancestor; the table's
      // shell keeps its single hairline and its size.
      expect(await css(page, ".met-table__shell", "border-top-width")).toBe(
        "1px",
      );
      expect(
        await css(page, "div.section_highlight", "border-left-width"),
      ).not.toBe("0px");
      const after = await page.evaluate(() => {
        const s = document.querySelector(".met-table__shell") as HTMLElement;
        return [s.offsetWidth, s.offsetHeight];
      });
      expect(after[1]).toBe(baseline[1]);
    });

    test("the merged Scenario header is vertically centered, original and transformed", async ({
      page,
    }) => {
      for (const html of [ORIGINAL, TRANSFORMED]) {
        await mount(page, { html });
        expect(await css(page, "th[rowspan]", "vertical-align")).toBe("middle");
        // ...and visibly so: the text box sits in the middle of the two header rows.
        const offset = await page.evaluate(() => {
          const th = document.querySelector("th[rowspan]") as HTMLElement;
          const range = document.createRange();
          range.selectNodeContents(th);
          const t = range.getBoundingClientRect();
          const b = th.getBoundingClientRect();
          return Math.abs(t.top + t.height / 2 - (b.top + b.height / 2));
        });
        expect(offset).toBeLessThan(2);
      }
    });

    test("the composed table (with a thead) is not touched by `.table thead tr th[rowspan]`", async ({
      page,
    }) => {
      // The template's `!important` rule needs a `.table` ancestor and a
      // <thead>: the plugin's composed output has both once rewritten.
      const html = await page.evaluate(
        ({ fn, html }) => new Function(`return (${fn})`)()(html) as string,
        { fn: bootstrap3Transform.toString(), html: COMPOSED },
      );
      expect(html).toContain("<thead>");
      expect(html).toContain("table-condensed");
      await mount(page, { html });
      expect(await css(page, "th[rowspan]", "vertical-align")).toBe("middle");
      const offset = await page.evaluate(() => {
        const th = document.querySelector("th[rowspan]") as HTMLElement;
        const range = document.createRange();
        range.selectNodeContents(th);
        const t = range.getBoundingClientRect();
        const b = th.getBoundingClientRect();
        return Math.abs(t.top + t.height / 2 - (b.top + b.height / 2));
      });
      expect(offset).toBeLessThan(2);
      expect(
        await css(page, "thead tr:nth-child(2) th", "border-bottom-width"),
      ).toBe("0px");
    });

    test("striped=false stays flat despite table-striped; striped alternates body rows", async ({
      page,
    }) => {
      const row = (n: number) =>
        css(page, `tbody tr:nth-child(${n})`, "background-color");
      // Header rows are tr 1-2; body rows are tr 3..7.
      await mount(page, { attrs: { striped: "false" } });
      for (const n of [3, 4, 5, 6]) {
        expect(await row(n), `row ${n}`).toBe("rgba(0, 0, 0, 0)");
      }
      await mount(page, { attrs: { striped: "" } });
      expect(await row(3)).toBe("rgba(0, 0, 0, 0)");
      expect(await row(4)).not.toBe("rgba(0, 0, 0, 0)");
      expect(await row(5)).toBe("rgba(0, 0, 0, 0)");
      // Without the prop the table is also flat (Bootstrap's `#f9f9f9` never shows).
      await mount(page);
      expect(await row(3)).toBe("rgba(0, 0, 0, 0)");
    });

    test("density, not table-condensed, sets the cell spacing", async ({
      page,
    }) => {
      const pad = async (density?: string) => {
        await mount(page, density ? { attrs: { density } } : {});
        return css(page, "tbody td", "padding-top");
      };
      expect(await pad("compact")).toBe("7px");
      expect(await pad()).toBe("11px");
      expect(await pad("comfortable")).toBe("16px");
      expect(await css(page, "tbody td", "padding-left")).not.toBe("5px");
    });

    test("column lines and header rules are the component's, not Bootstrap's", async ({
      page,
    }) => {
      await mount(page, { attrs: { variant: "matrix" } });
      expect(await mask(page, "tr:nth-child(1)")).toBe("||.");
      expect(await mask(page, "tr:nth-child(2)")).toBe("|||||||||||.");
      expect(await mask(page, "tr:nth-child(3)")).toBe("||||||||||||.");
      await mount(page, { attrs: { variant: "contrast" } });
      expect(await mask(page, "tr:nth-child(2)")).toBe(".....|......");
      await mount(page, { attrs: { "column-lines": "none" } });
      expect(await mask(page, "tr:nth-child(3)")).toMatch(/^\.+$/);
      // One 1px rule under the header (not Bootstrap's 2px thead border,
      // not a rule on every header cell).
      await mount(page);
      expect(await css(page, "tr:nth-child(3) > td", "border-top-width")).toBe(
        "1px",
      );
      expect(
        await css(page, "tr:nth-child(2) > th", "border-bottom-width"),
      ).toBe("0px");
      expect(await css(page, "tr:nth-child(1) > th", "border-top-width")).toBe(
        "0px",
      );
    });

    test("explicit DokuWiki cell styling still wins", async ({ page }) => {
      await mount(page, {
        attrs: { striped: "", "hover-effect": "row" },
        html: `<div class="-responsive"><table class="inline table table-striped table-condensed"><tr><th>A</th><th>B</th></tr>
<tr><td class="rightalign" style="background-color:rgb(255, 238, 221);color:rgb(1, 2, 3)">x</td><td>y</td></tr>
<tr><td>z</td><td>w</td></tr></table></div>`,
      });
      const cell = page.locator("tr:nth-child(2) > td").first();
      await cell.hover();
      await page.waitForTimeout(300);
      expect(
        await cell.evaluate((el) => {
          const s = getComputedStyle(el);
          return [s.backgroundColor, s.color, s.textAlign];
        }),
      ).toEqual(["rgb(255, 238, 221)", "rgb(1, 2, 3)", "right"]);
    });

    test("the tablelayout plugin's hyphenation rule does not reach the table", async ({
      page,
    }) => {
      await mount(page, { html: ORIGINAL });
      expect(await css(page, "tbody td", "hyphens")).toBe("manual");
    });
  });

  test.describe("layout", () => {
    test("caption, shell and scroll area share one width; the P4 table fits from 620px", async ({
      page,
    }) => {
      for (const width of [800, 620]) {
        await mount(page, { attrs: { caption: "Caption." }, width });
        const g = await page.evaluate(() => {
          const q = (s: string) => document.querySelector(s) as HTMLElement;
          const scroll = q(".met-table__scroll");
          return {
            caption: q(".met-table__caption").getBoundingClientRect().width,
            wrap: q(".met-table__scroll-wrap").getBoundingClientRect().width,
            fits: scroll.scrollWidth <= scroll.clientWidth,
            doc: document.documentElement.scrollWidth,
            viewport: window.innerWidth,
          };
        });
        expect(g.caption).toBeCloseTo(g.wrap, 1);
        expect(g.fits, `${width}px`).toBe(true);
        expect(g.doc).toBeLessThanOrEqual(g.viewport);
      }
    });

    test("narrow screens scroll inside the one region, which is keyboard-reachable with a visible focus ring", async ({
      page,
    }) => {
      await page.setViewportSize({ width: 360, height: 800 });
      await mount(page, { attrs: { caption: "Caption." } });
      const scroll = page.locator(".met-table__scroll");
      await expect(scroll).toHaveAttribute("tabindex", "0");
      const g = await page.evaluate(() => {
        const s = document.querySelector(".met-table__scroll") as HTMLElement;
        return {
          overflow: s.scrollWidth > s.clientWidth,
          doc: document.documentElement.scrollWidth,
          viewport: window.innerWidth,
        };
      });
      expect(g.overflow).toBe(true);
      expect(g.doc).toBeLessThanOrEqual(g.viewport);

      await page.keyboard.press("Tab");
      await expect(scroll).toBeFocused();
      expect(await css(page, ".met-table__scroll", "outline-width")).toBe(
        "2px",
      );
      expect(await css(page, ".met-table__scroll", "outline-style")).toBe(
        "solid",
      );
    });
  });

  test.describe("site tokens", () => {
    const get = (page: Page, selector: string, prop: string) =>
      css(page, selector, prop);

    test("without any site tokens the table has its own sensible defaults", async ({
      page,
    }) => {
      await mount(page, { attrs: { caption: "c" } });
      expect(await get(page, "tbody td", "color")).toBe("rgb(34, 39, 43)");
      expect(await get(page, ".met-table__shell", "background-color")).toBe(
        "rgb(255, 255, 255)",
      );
      expect(await get(page, "tbody td", "font-size")).toBe("14px");
      expect(await get(page, "tbody td", "font-family")).toContain("Inter");
      expect(
        await get(page, ".met-table__shell", "border-top-left-radius"),
      ).toBe("14px");
    });

    test("it consumes the site's unprefixed tokens, keeping its own 14px type", async ({
      page,
    }) => {
      await page.addStyleTag({ content: SITE_TOKENS_CSS });
      await mount(page, {
        attrs: { caption: "c", striped: "", "hover-effect": "row" },
      });
      const rgb = (hex: string) => {
        const n = Number.parseInt(hex.slice(1), 16);
        return `rgb(${n >> 16}, ${(n >> 8) & 255}, ${n & 255})`;
      };
      expect(await get(page, "tbody td", "color")).toBe(rgb("#22272b"));
      expect(await get(page, ".met-table__shell", "background-color")).toBe(
        rgb("#ffffff"),
      );
      expect(await get(page, ".met-table__shell", "border-top-color")).toBe(
        rgb("#dfe3e7"),
      );
      // Header surface, stripes and hover come from the subtle/hover surface tokens.
      expect(await get(page, "tr[data-met-head]", "background-color")).toBe(
        rgb("#f6f8fa"),
      );
      expect(await get(page, "tbody tr:nth-child(4)", "background-color")).toBe(
        rgb("#f6f8fa"),
      );
      await page.locator("tr:nth-child(5) > td").first().hover();
      await page.waitForTimeout(300);
      expect(await get(page, "tr:nth-child(5) > td", "background-color")).toBe(
        rgb("#f0f3f6"),
      );
      // Rules: the border token for rows, the strong one under the header.
      expect(await get(page, "tr:nth-child(4) > td", "border-top-color")).toBe(
        rgb("#dfe3e7"),
      );
      expect(await get(page, "tr:nth-child(3) > td", "border-top-color")).toBe(
        rgb("#cbd1d7"),
      );
      expect(
        await get(page, ".met-table__shell", "border-top-left-radius"),
      ).toBe("14px");
      expect(await get(page, "tbody td", "font-weight")).toBe("400");
      expect(await get(page, "tbody th", "font-weight")).toBe("600");
      expect(await get(page, "tbody td", "font-family")).toContain("Roboto");
      // The component's own 14px reference typography, not the site's 15px.
      expect(await get(page, "tbody td", "font-size")).toBe("14px");
      expect(await get(page, ".met-table__caption", "font-size")).toBe("13px");
      // Motion tokens: --motion-duration-fast (160ms).
      expect(await get(page, "tbody td", "transition-duration")).toBe("0.16s");
    });

    test("precedence: public --met-table-* beats --met-*, which beats the site tokens", async ({
      page,
    }) => {
      await page.addStyleTag({ content: SITE_TOKENS_CSS });
      await mount(page);
      expect(await get(page, "tbody td", "color")).toBe("rgb(34, 39, 43)");
      await page.evaluate(() => {
        document.documentElement.style.setProperty(
          "--met-color-text",
          "rgb(1, 2, 3)",
        );
      });
      expect(await get(page, "tbody td", "color")).toBe("rgb(1, 2, 3)");
      await page.locator("met-table").evaluate((el) => {
        el.style.setProperty("--met-table-text-color", "rgb(9, 8, 7)");
      });
      expect(await get(page, "tbody td", "color")).toBe("rgb(9, 8, 7)");
    });
  });

  test.describe("theme", () => {
    const ink = (page: Page) => css(page, "tbody td", "color");
    const header = (page: Page) =>
      css(page, "tr:nth-child(1) > th:nth-child(2)", "background-color");

    test("a light site stays light under an OS dark preference, tints and all", async ({
      page,
    }) => {
      await page.addStyleTag({ content: SITE_TOKENS_CSS });
      await mount(page);
      const light = [await ink(page), await header(page)];
      await page.emulateMedia({ colorScheme: "dark" });
      expect([await ink(page), await header(page)]).toEqual(light);
    });

    test("explicit conventions and a declared color scheme switch it, tokens still win", async ({
      page,
    }) => {
      await page.emulateMedia({ colorScheme: "dark" });
      await mount(page);
      expect(await ink(page)).toBe("rgb(34, 39, 43)");

      await page.evaluate(() => {
        document.documentElement.style.colorScheme = "light dark";
      });
      expect(await ink(page)).toBe("rgb(233, 238, 246)");

      await page.evaluate(() => {
        document.documentElement.style.colorScheme = "";
        document.documentElement.dataset.bsTheme = "dark";
      });
      await page.emulateMedia({ colorScheme: "light" });
      expect(await ink(page)).toBe("rgb(233, 238, 246)");

      // The site's own tokens are used as they are, in either theme.
      await page.addStyleTag({ content: SITE_TOKENS_CSS });
      expect(await ink(page)).toBe("rgb(34, 39, 43)");
    });
  });
});
