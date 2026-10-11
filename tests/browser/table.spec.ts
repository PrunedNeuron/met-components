import { readFileSync } from "node:fs";
import type { Page } from "@playwright/test";
import { expect, test } from "@playwright/test";

const TABLE_CSS = readFileSync(
  "dokuwiki-plugin/metcomponents/inc/table.css",
  "utf8",
);

const letters = ["a", "b", "c", "d", "e", "f"];
/** The 13-column, two-tier P4 table as DokuWiki's own syntax compiles it. */
const P4 = `<div class="table"><table class="inline">
<tr><th rowspan="2">Scenario</th><th colspan="6">$Q_\\mathrm{peak}$ (m³ s⁻¹)</th><th colspan="6">Relative error (%)</th></tr>
<tr>${[...letters, ...letters].map((l) => `<th>(${l})</th>`).join("")}</tr>
${["Sentinel-1 DA", "ESA CCI DA", "ParFlow/CLM-OL"]
  .map(
    (n) =>
      `<tr><th>${n}</th>${Array.from({ length: 12 }, (_, i) => `<td>${100 + i * 7}</td>`).join("")}</tr>`,
  )
  .join("")}
</table></div>`;

/** A one-tier table of `columns` columns (a label column and data). */
const generic = (columns: number) =>
  `<table><tr>${Array.from({ length: columns }, (_, i) => `<th>H${i}</th>`).join("")}</tr>
${[1, 2, 3]
  .map(
    (r) =>
      `<tr><th>Row ${r}</th>${Array.from({ length: columns - 1 }, (_, i) => `<td>${r}${i}</td>`).join("")}</tr>`,
  )
  .join("")}</table>`;

const VARIANTS = ["modern", "academic", "matrix", "contrast"];

async function mount(
  page: Page,
  attrs: Record<string, string> = {},
  html = P4,
  width?: number,
) {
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

const geometry = (page: Page) =>
  page.evaluate(() => {
    const host = document.querySelector("met-table") as HTMLElement;
    const shell = host.querySelector(".met-table__shell") as HTMLElement;
    const wrap = host.querySelector(".met-table__scroll-wrap") as HTMLElement;
    const scroll = host.querySelector(".met-table__scroll") as HTMLElement;
    const caption = host.querySelector(".met-table__caption") as HTMLElement;
    return {
      host: host.getBoundingClientRect().width,
      shell: shell.getBoundingClientRect().width,
      wrap: wrap.getBoundingClientRect().width,
      caption: caption?.getBoundingClientRect().width,
      scrollWidth: scroll.scrollWidth,
      clientWidth: scroll.clientWidth,
      docScroll: document.documentElement.scrollWidth,
      viewport: window.innerWidth,
    };
  });

/** A computed style of the first element matching `selector`. */
const style = (page: Page, selector: string, prop: string) =>
  page
    .locator(selector)
    .first()
    .evaluate(
      (el, p) =>
        getComputedStyle(el).getPropertyValue(p) ||
        (getComputedStyle(el) as unknown as Record<string, string>)[p] ||
        "",
      prop,
    );

/** `border-inline-end` widths of every cell in a row, as "|" (line) / "." (none). */
const lineMask = (page: Page, row: string) =>
  page.evaluate((selector) => {
    const cells = [
      ...document.querySelectorAll(`met-table ${selector} > *`),
    ] as HTMLElement[];
    return cells
      .map((c) =>
        parseFloat(getComputedStyle(c).borderRightWidth) > 0 ? "|" : ".",
      )
      .join("");
  }, row);

test.describe("<met-table>", () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1000, height: 800 });
    await page.goto("/table.html");
    await page.addStyleTag({ content: TABLE_CSS });
  });

  test.describe("one shell: caption inside, only the table scrolls", () => {
    for (const viewport of [1280, 360]) {
      for (const position of ["top", "bottom"]) {
        test(`caption, shell and scroll area share one width at ${viewport}px, caption ${position}`, async ({
          page,
        }) => {
          await page.setViewportSize({ width: viewport, height: 800 });
          await mount(page, {
            caption: "A long caption. ".repeat(12),
            title: "Table 4.",
            "caption-position": position,
          });
          const g = await geometry(page);
          expect(g.caption).toBeCloseTo(g.wrap, 1);
          expect(g.shell).toBeCloseTo(g.host, 1);
          expect(g.docScroll).toBeLessThanOrEqual(g.viewport);
          if (viewport === 360) {
            expect(g.scrollWidth).toBeGreaterThan(g.clientWidth);
          }
          // The caption is a child of the shell, on the requested side.
          const order = await page.evaluate(() =>
            [
              ...(document.querySelector(".met-table__shell") as HTMLElement)
                .children,
            ].map((c) => c.className),
          );
          expect(order).toEqual(
            position === "top"
              ? ["met-table__caption", "met-table__scroll-wrap"]
              : ["met-table__scroll-wrap", "met-table__caption"],
          );
        });
      }
    }

    test("narrow overflow scrolls inside a focusable, named region, with an edge fade on the hidden side", async ({
      page,
    }) => {
      await mount(page, { caption: "Peak discharge." }, P4, 360);
      const scroll = page.locator(".met-table__scroll");
      await expect(scroll).toHaveAttribute("tabindex", "0");
      await expect(scroll).toHaveAttribute("role", "region");
      await expect(scroll).toHaveAttribute(
        "aria-labelledby",
        /met-table-caption/,
      );
      const wrap = page.locator(".met-table__scroll-wrap");
      await expect(wrap).toHaveAttribute("data-left", "false");
      await expect(wrap).toHaveAttribute("data-right", "true");

      await scroll.evaluate((el) => {
        el.scrollLeft = el.scrollWidth;
      });
      await expect(wrap).toHaveAttribute("data-left", "true");
      await expect(wrap).toHaveAttribute("data-right", "false");
      // The page never scrolls sideways with the table.
      expect((await geometry(page)).docScroll).toBeLessThanOrEqual(1000);
    });

    test("a table that fits is not a focusable scroll region", async ({
      page,
    }) => {
      await mount(page, { caption: "Fits." }, P4, 800);
      const scroll = page.locator(".met-table__scroll");
      await expect(scroll).not.toHaveAttribute("tabindex", /.*/);
      await expect(scroll).not.toHaveAttribute("role", /.*/);
      await expect(page.locator(".met-table__scroll-wrap")).toHaveAttribute(
        "data-right",
        "false",
      );
    });
  });

  test.describe("responsive: the 13-column table fits down to 620px", () => {
    for (const variant of VARIANTS) {
      for (const width of [800, 720, 620]) {
        test(`${variant} at ${width}px has no scrollbar and an unwrapped first column`, async ({
          page,
        }) => {
          await mount(page, { variant, caption: "Caption." }, P4, width);
          const g = await geometry(page);
          expect(g.scrollWidth).toBeLessThanOrEqual(g.clientWidth);
          expect(g.docScroll).toBeLessThanOrEqual(g.viewport);
          // Row labels stay on one line (all three body rows equally tall)
          // and keep their width.
          const labels = await page
            .locator("tr:not([data-met-head]) > th")
            .evaluateAll((els) =>
              els.map((e) => ({
                h: e.getBoundingClientRect().height,
                w: e.getBoundingClientRect().width,
              })),
            );
          expect(labels.length).toBe(3);
          expect(new Set(labels.map((l) => Math.round(l.h))).size).toBe(1);
          expect(labels[0]?.w).toBeGreaterThanOrEqual(139);
        });
      }
    }

    for (const width of [520, 420, 320]) {
      test(`at ${width}px the table scrolls inside itself and never the page`, async ({
        page,
      }) => {
        await mount(page, { caption: "Caption." }, P4, width);
        const g = await geometry(page);
        // 520 may still fit; narrower must overflow only the scroller.
        if (width < 520) {
          expect(g.scrollWidth).toBeGreaterThan(g.clientWidth);
        }
        expect(g.docScroll).toBeLessThanOrEqual(g.viewport);
        expect(g.caption).toBeCloseTo(g.wrap, 1);
        // Numbers are never squeezed into wrapping.
        const tall = await page
          .locator("tbody td")
          .evaluateAll((els) =>
            els.some((e) => e.getBoundingClientRect().height > 60),
          );
        expect(tall).toBe(false);
      });
    }
  });

  test("caption uses the primary text color, not a muted one", async ({
    page,
  }) => {
    await mount(page, { caption: "Caption" });
    expect(await style(page, ".met-table__caption", "color")).toBe(
      "rgb(23, 23, 26)",
    );
  });

  test.describe("variants, aliases and explicit props", () => {
    const shell = (page: Page) =>
      page.locator(".met-table__shell").evaluate((el) => {
        const s = getComputedStyle(el);
        return {
          radius: s.borderTopLeftRadius,
          left: s.borderLeftWidth,
          top: s.borderTopWidth,
          shadow: s.boxShadow,
        };
      });

    test("each variant resolves to its own preset", async ({ page }) => {
      await mount(page);
      expect((await shell(page)).radius).toBe("14px");
      expect((await shell(page)).left).toBe("1px");

      await mount(page, { variant: "academic" });
      expect(await shell(page)).toEqual({
        radius: "0px",
        left: "0px",
        // 1.5px, snapped to a device pixel
        top: "1px",
        shadow: "none",
      });

      await mount(page, { variant: "matrix" });
      expect((await shell(page)).radius).toBe("12px");

      await mount(page, { variant: "contrast" });
      expect((await shell(page)).radius).toBe("12px");
      // The header is an ink plane with light text.
      expect(await style(page, "tr[data-met-head]", "background-color")).toBe(
        "rgb(40, 52, 71)",
      );
      expect(await style(page, "tr[data-met-head] > th", "color")).toBe(
        "rgb(247, 249, 254)",
      );
    });

    test("academic is serif by default and font-family is independent of the variant", async ({
      page,
    }) => {
      const family = () => style(page, "td", "font-family");
      await mount(page, { variant: "academic" });
      expect(await family()).toContain("Georgia");
      await mount(page, { variant: "academic", "font-family": "sans" });
      expect(await family()).toContain("Inter");
      await mount(page, { variant: "matrix", "font-family": "serif" });
      expect(await family()).toContain("Georgia");
      await mount(page, { variant: "modern", "font-family": "mono" });
      expect(await family()).toContain("monospace");
      await mount(page, { "font-family": "inherit" });
      expect(await family()).toContain("system-ui");
      await mount(page);
      expect(await family()).toContain("Inter");
      // The caption follows the same family.
      await mount(page, { caption: "c", "font-family": "serif" });
      expect(await style(page, ".met-table__caption", "font-family")).toContain(
        "Georgia",
      );
    });

    test("explicit props outrank the preset, and radius 0 is honored", async ({
      page,
    }) => {
      await mount(page, { variant: "modern", radius: "0" });
      expect((await shell(page)).radius).toBe("0px");
      await mount(page, {
        variant: "academic",
        radius: "9",
        "border-width": "3",
      });
      expect(await shell(page)).toMatchObject({
        radius: "9px",
        left: "0px",
        top: "3px",
      });
      await mount(page, { shadow: "none" });
      expect((await shell(page)).shadow).toMatch(/0px 0px 0px 0px$|^none$/);
      // A public custom property outranks the prop.
      await mount(page, { radius: "9" });
      await page
        .locator("met-table")
        .evaluate((el) => el.style.setProperty("--met-table-radius", "3px"));
      expect((await shell(page)).radius).toBe("3px");
    });

    test("`grid` is an alias of matrix and `bands` of modern with stripes", async ({
      page,
    }) => {
      const row = (n: number) =>
        style(
          page,
          `tr:not([data-met-head]):nth-of-type(${n})`,
          "background-color",
        );
      await mount(page, { variant: "grid" });
      expect((await shell(page)).radius).toBe("12px");
      expect(await lineMask(page, "tr:nth-child(2)")).toBe("|||||||||||.");

      await mount(page, { variant: "bands" });
      expect((await shell(page)).radius).toBe("14px");
      expect(await row(4)).not.toBe("rgba(0, 0, 0, 0)");
      expect(await row(3)).toBe("rgba(0, 0, 0, 0)");
      // An explicit striped="false" wins over the alias default, in every spelling.
      for (const off of ["false", "no", "0"]) {
        await mount(page, { variant: "bands", striped: off });
        expect(await row(4), off).toBe("rgba(0, 0, 0, 0)");
      }
    });

    test("striping alternates over body rows only, whatever the header height", async ({
      page,
    }) => {
      const bg = (n: number) =>
        style(
          page,
          `tr:not([data-met-head]):nth-of-type(${n}), tbody > tr:nth-child(${n})`,
          "background-color",
        );
      // One header row: body rows are tr 2, 3, 4 - the second body row (tr 3) is striped.
      await mount(page, { striped: "" }, generic(4));
      expect(await bg(2)).toBe("rgba(0, 0, 0, 0)");
      expect(await bg(3)).not.toBe("rgba(0, 0, 0, 0)");
      expect(await bg(4)).toBe("rgba(0, 0, 0, 0)");
      // The header row is never striped.
      expect(await bg(1)).toBe(
        await style(page, "tr[data-met-head]", "background-color"),
      );
    });
  });

  test.describe("column lines", () => {
    test("`all` separates every column across both header tiers; never the last", async ({
      page,
    }) => {
      await mount(page, { variant: "matrix" }, P4);
      // tier 1: Scenario | group A | group B(last)
      expect(await lineMask(page, "tr:nth-child(1)")).toBe("||.");
      expect(await lineMask(page, "tr:nth-child(2)")).toBe("|||||||||||.");
      expect(await lineMask(page, "tr:nth-child(3)")).toBe("||||||||||||.");
    });

    test("`groups` draws only the label and group boundaries", async ({
      page,
    }) => {
      await mount(page, { variant: "contrast" }, P4);
      expect(await lineMask(page, "tr:nth-child(2)")).toBe(".....|......");
      expect(await lineMask(page, "tr:nth-child(3)")).toBe("|.....|......");
      await mount(page, { variant: "matrix", "column-lines": "groups" }, P4);
      expect(await lineMask(page, "tr:nth-child(1)")).toBe("||.");
      expect(await lineMask(page, "tr:nth-child(2)")).toBe(".....|......");
    });

    test("`none` removes them everywhere, even where the variant defaults to lines", async ({
      page,
    }) => {
      await mount(page, { variant: "matrix", "column-lines": "none" }, P4);
      for (const row of [
        "tr:nth-child(1)",
        "tr:nth-child(2)",
        "tr:nth-child(3)",
      ]) {
        expect(await lineMask(page, row)).toMatch(/^\.+$/);
      }
      await mount(page, { variant: "modern", "column-lines": "none" }, P4);
      expect(await lineMask(page, "tr:nth-child(3)")).toMatch(/^\.+$/);
      // Modern separates the column groups by default, through both header tiers.
      await mount(page, { variant: "modern" }, P4);
      expect(await lineMask(page, "tr:nth-child(1)")).toBe("||.");
      expect(await lineMask(page, "tr:nth-child(2)")).toBe(".....|......");
      expect(await lineMask(page, "tr:nth-child(3)")).toBe("|.....|......");
    });

    test("a column line is a native cell border at the same x in every row (no gaps, no line through merged cells)", async ({
      page,
    }) => {
      await mount(page, { variant: "matrix" }, P4);
      const edges = await page.evaluate(() => {
        const right = (sel: string) =>
          (
            document.querySelector(`met-table ${sel}`) as HTMLElement
          ).getBoundingClientRect().right;
        return {
          label: [
            right("tr:nth-child(1) > th:nth-child(1)"),
            right("tr:nth-child(3) > th:nth-child(1)"),
          ],
          groupA: [
            right("tr:nth-child(1) > th:nth-child(2)"),
            right("tr:nth-child(2) > th:nth-child(6)"),
            right("tr:nth-child(3) > td:nth-child(7)"),
          ],
          // The merged label cell has no bottom rule through its own span,
          // the group cell above the sub-labels does (the T-junction).
          mergedBottom: getComputedStyle(
            document.querySelector("met-table th[rowspan]") as HTMLElement,
          ).borderBottomWidth,
          groupBottom: getComputedStyle(
            document.querySelector("met-table th[colspan]") as HTMLElement,
          ).borderBottomWidth,
        };
      });
      expect(edges.label[0]).toBeCloseTo(edges.label[1] as number, 1);
      expect(edges.groupA[0]).toBeCloseTo(edges.groupA[1] as number, 1);
      expect(edges.groupA[0]).toBeCloseTo(edges.groupA[2] as number, 1);
      expect(edges.mergedBottom).toBe("0px");
      expect(edges.groupBottom).toBe("1px");
    });

    test("generic 4- and 7-column tables get correct lines with no column-count assumptions", async ({
      page,
    }) => {
      for (const columns of [4, 7]) {
        await mount(
          page,
          { variant: "matrix", caption: "c" },
          generic(columns),
          640,
        );
        const expected = `${"|".repeat(columns - 1)}.`;
        expect(await lineMask(page, "tr:nth-child(1)")).toBe(expected);
        expect(await lineMask(page, "tr:nth-child(3)")).toBe(expected);
        const g = await geometry(page);
        expect(g.scrollWidth).toBeLessThanOrEqual(g.clientWidth);
        // The row labels are left aligned; data is centered.
        expect(await style(page, "tr:nth-child(2) > th", "text-align")).toBe(
          "start",
        );
        expect(await style(page, "tr:nth-child(2) > td", "text-align")).toBe(
          "center",
        );
      }
    });

    test("lines follow the inline direction in right-to-left text", async ({
      page,
    }) => {
      await mount(page, { variant: "matrix", dir: "rtl" }, generic(4), 600);
      const cell = page.locator("tr:nth-child(2) > td").first();
      const b = await cell.evaluate((el) => ({
        left: getComputedStyle(el).borderLeftWidth,
        right: getComputedStyle(el).borderRightWidth,
      }));
      expect(b).toEqual({ left: "1px", right: "0px" });
    });
  });

  test.describe("header tiers, footers and group surfaces", () => {
    test("group headers get alternating surfaces through public tokens; an explicit cell wins", async ({
      page,
    }) => {
      const html = P4.replace(
        '<th colspan="6">Relative error (%)</th>',
        '<th colspan="6" style="background-color:rgb(255, 0, 0);color:rgb(0, 0, 255)">Relative error (%)</th>',
      );
      await mount(page, {}, html);
      const group = (n: number) =>
        page.locator(`tr:nth-child(1) > th:nth-child(${n})`).evaluate((el) => {
          const s = getComputedStyle(el);
          return [s.backgroundColor, s.color];
        });
      const [a] = await group(2);
      expect(a).not.toBe("rgba(0, 0, 0, 0)");
      // An explicit cell color beats the group surface and the text color.
      expect(await group(3)).toEqual(["rgb(255, 0, 0)", "rgb(0, 0, 255)"]);

      await page.locator("met-table").evaluate((el) => {
        el.style.setProperty("--met-table-group-a-surface", "rgb(1, 2, 3)");
        el.style.setProperty("--met-table-group-b-surface", "rgb(4, 5, 6)");
      });
      expect((await group(2))[0]).toBe("rgb(1, 2, 3)");
      // The explicit cell still wins over the public token.
      expect((await group(3))[0]).toBe("rgb(255, 0, 0)");
      // A transparent token removes the surface without breaking the layout.
      await page
        .locator("met-table")
        .evaluate((el) =>
          el.style.setProperty("--met-table-group-a-surface", "transparent"),
        );
      expect((await group(2))[0]).toBe("rgba(0, 0, 0, 0)");
    });

    test("the lower tier is lighter than the group names", async ({ page }) => {
      await mount(page);
      const group = await style(
        page,
        "tr:nth-child(1) > th:nth-child(2)",
        "font-weight",
      );
      const sub = await style(page, "tr:nth-child(2) > th", "font-weight");
      const color = (sel: string) => style(page, sel, "color");
      expect(Number(group)).toBeGreaterThan(Number(sub));
      expect(await color("tr:nth-child(2) > th")).not.toBe(
        await color("tr:nth-child(1) > th:nth-child(2)"),
      );
    });

    test("footer rows get a rule and emphasis, and a merged label does not break the grid", async ({
      page,
    }) => {
      await mount(
        page,
        { variant: "matrix" },
        `<table><thead><tr><th>S</th><th>A</th><th>B</th></tr></thead>
<tbody><tr><th scope="row">r1</th><td>1</td><td>2</td></tr><tr><th scope="row">r2</th><td>3</td><td>4</td></tr></tbody>
<tfoot><tr><th scope="row">Total</th><td>4</td><td>6</td></tr></tfoot></table>`,
      );
      expect(await style(page, "tfoot th", "border-top-width")).toBe("1px");
      expect(
        Number(await style(page, "tfoot td", "font-weight")),
      ).toBeGreaterThanOrEqual(600);
      expect(await lineMask(page, "tfoot > tr")).toBe("||.");
      expect(await lineMask(page, "thead > tr")).toBe("||.");
    });

    test("a rowspan in the body draws no rule through its merged rows", async ({
      page,
    }) => {
      await mount(
        page,
        { variant: "modern" },
        `<table><tr><th>S</th><th>A</th><th>B</th></tr>
<tr><th rowspan="2">g</th><td>1</td><td>2</td></tr><tr><td>3</td><td>4</td></tr><tr><th>h</th><td>5</td><td>6</td></tr></table>`,
      );
      const top = (sel: string) => style(page, sel, "border-top-width");
      // The merged cell has only its own top rule; the row beneath it is crossed by none.
      expect(await top("tr:nth-child(2) > th")).toBe("1px");
      expect(await top("tr:nth-child(3) > td")).toBe("1px");
      expect(
        await style(page, "tr:nth-child(2) > th", "border-bottom-width"),
      ).toBe("0px");
      expect(await top("tr:nth-child(4) > th")).toBe("1px");
    });
  });

  test.describe("explicit cell colors, hover and motion", () => {
    const colored = `<table><tr><th>S</th><th>A</th></tr>
<tr><th>r1</th><td style="background-color:rgb(255, 238, 221);color:rgb(1, 2, 3)">x</td></tr>
<tr><th>r2</th><td>y</td></tr></table>`;

    test("an explicit cell color beats stripes and hover", async ({ page }) => {
      await mount(page, { striped: "", "hover-effect": "row" }, colored);
      const explicit = page.locator("tr:nth-child(2) > td");
      await explicit.hover();
      await page.waitForTimeout(400);
      const s = await explicit.evaluate((el) => ({
        bg: getComputedStyle(el).backgroundColor,
        color: getComputedStyle(el).color,
      }));
      expect(s).toEqual({ bg: "rgb(255, 238, 221)", color: "rgb(1, 2, 3)" });
    });

    test("hover is a light wash: nothing moves or resizes", async ({
      page,
    }) => {
      await mount(page, { "hover-effect": "row" }, P4);
      // The header math changes row geometry as it typesets: wait for it.
      await expect(page.locator("th mjx-container").first()).toBeVisible();
      await page.evaluate(() => document.fonts.ready);
      const row = page.locator("tr:nth-child(4)");
      const box = () =>
        row.evaluate((el) => {
          const r = el.getBoundingClientRect();
          return [r.x, r.y, r.width, r.height, getComputedStyle(el).transform];
        });
      const cell = page.locator("tr:nth-child(4) > td").first();
      const before = await box();
      const bgBefore = await cell.evaluate(
        (el) => getComputedStyle(el).backgroundColor,
      );
      await row.hover();
      await page.waitForTimeout(450);
      expect(await box()).toEqual(before);
      expect(
        await cell.evaluate((el) => getComputedStyle(el).backgroundColor),
      ).not.toBe(bgBefore);
    });

    test("hover transitions use the motion tokens and stop under reduced motion", async ({
      page,
    }) => {
      await mount(page, { "hover-effect": "row" }, P4);
      const timing = () =>
        page
          .locator("td")
          .first()
          .evaluate((el) => {
            const s = getComputedStyle(el);
            return [s.transitionDuration, s.transitionTimingFunction];
          });
      expect((await timing())[0]).toBe("0.26s");
      await page.locator("met-table").evaluate((el) => {
        el.style.setProperty("--met-table-hover-duration", "120ms");
      });
      expect((await timing())[0]).toBe("0.12s");
      await page.emulateMedia({ reducedMotion: "reduce" });
      expect((await timing())[0]).toBe("0s");
    });

    test("entrance animation respects prefers-reduced-motion", async ({
      page,
    }) => {
      await page.emulateMedia({ reducedMotion: "reduce" });
      await mount(page, { "load-animation": "fade-up" });
      await expect(page.locator("met-table")).toHaveCSS("opacity", "1");
    });

    test("entrance animation reveals the table once it scrolls into view", async ({
      page,
    }) => {
      await mount(page, { "load-animation": "fade" });
      await expect
        .poll(() =>
          page
            .locator("met-table")
            .evaluate((el) => getComputedStyle(el).opacity),
        )
        .toBe("1");
    });
  });

  test.describe("theme", () => {
    const ink = (page: Page) => style(page, "td", "color");
    const surface = (page: Page) =>
      style(page, ".met-table__shell", "background-color");
    const groupBg = (page: Page) =>
      style(page, "tr:nth-child(1) > th:nth-child(2)", "background-color");
    const LIGHT_SITE =
      ":root{--met-color-text:#17171a;--met-color-surface-elevated:#ffffff;--met-color-accent:#2f6feb}";

    test("a light-only site stays light under an OS dark preference, tints included", async ({
      page,
    }) => {
      await mount(page);
      const light = [await ink(page), await surface(page), await groupBg(page)];
      expect(light.slice(0, 2)).toEqual([
        "rgb(23, 23, 26)",
        "rgb(255, 255, 255)",
      ]);

      await page.emulateMedia({ colorScheme: "dark" });
      expect([
        await ink(page),
        await surface(page),
        await groupBg(page),
      ]).toEqual(light);

      // The same with the site's own light tokens defined (the reported case).
      await page.addStyleTag({ content: LIGHT_SITE });
      expect([
        await ink(page),
        await surface(page),
        await groupBg(page),
      ]).toEqual(light);
    });

    test("group tints are subtle on a light surface and never blue-gray blocks", async ({
      page,
    }) => {
      await page.emulateMedia({ colorScheme: "dark" });
      await page.addStyleTag({ content: LIGHT_SITE });
      await mount(page);
      const [group, header] = await page.evaluate(() => {
        // Computed colors may be rgb() (0-255) or color(srgb ...) (0-1).
        const rgb = (el: Element) => {
          const c = getComputedStyle(el).backgroundColor;
          const n = (c.match(/[\d.]+/g) ?? []).map(Number).slice(0, 3);
          return c.startsWith("color(") ? n.map((v) => v * 255) : n;
        };
        return [
          rgb(
            document.querySelector(
              "tr:nth-child(1) > th:nth-child(2)",
            ) as Element,
          ),
          rgb(document.querySelector("tr[data-met-head]") as Element),
        ];
      });
      for (let i = 0; i < 3; i++) {
        expect(
          Math.abs((group?.[i] ?? 0) - (header?.[i] ?? 0)),
        ).toBeLessThanOrEqual(14);
        expect(group?.[i]).toBeGreaterThan(225);
      }
    });

    test("a page that declares a dark color scheme gets the dark colors", async ({
      page,
    }) => {
      await page.emulateMedia({ colorScheme: "dark" });
      await page.evaluate(() => {
        document.documentElement.style.colorScheme = "light dark";
      });
      await mount(page);
      expect(await ink(page)).toBe("rgb(233, 238, 246)");
      expect(await surface(page)).toBe("rgb(27, 38, 50)");
      // Tints follow the (light) text color over the dark surface.
      const bg = (await groupBg(page)).match(/[\d.]+/g)?.map(Number) ?? [];
      expect(Math.max(...bg.slice(0, 3))).toBeLessThan(80);
    });

    test("an explicit data-theme wins in both directions", async ({ page }) => {
      await page.emulateMedia({ colorScheme: "dark" });
      await page.evaluate(() => {
        document.documentElement.style.colorScheme = "light dark";
        document.documentElement.dataset.theme = "light";
      });
      await mount(page);
      expect(await ink(page)).toBe("rgb(23, 23, 26)");
      expect(await surface(page)).toBe("rgb(255, 255, 255)");

      await page.emulateMedia({ colorScheme: "light" });
      await page.evaluate(() => {
        document.documentElement.dataset.theme = "dark";
      });
      expect(await ink(page)).toBe("rgb(233, 238, 246)");
      expect(await surface(page)).toBe("rgb(27, 38, 50)");
    });

    test("the site's own --met-color tokens outrank every fallback", async ({
      page,
    }) => {
      await page.emulateMedia({ colorScheme: "dark" });
      await page.evaluate(() => {
        document.documentElement.style.colorScheme = "light dark";
        document.documentElement.style.setProperty(
          "--met-color-text",
          "rgb(1, 2, 3)",
        );
      });
      await mount(page);
      expect(await ink(page)).toBe("rgb(1, 2, 3)");
    });
  });

  test.describe("typography and frame", () => {
    test("body text is about 14px regular; labels are semibold; the caption is readable", async ({
      page,
    }) => {
      await mount(page, { caption: "Caption." }, P4, 800);
      expect(await style(page, "tbody td", "font-size")).toBe("14px");
      expect(await style(page, "tbody td", "font-weight")).toBe("400");
      expect(await style(page, "tbody th", "font-weight")).toBe("600");
      expect(await style(page, ".met-table__caption", "font-size")).toBe(
        "13px",
      );
      // Compaction is gentle, not a different size class.
      await mount(page, { caption: "Caption." }, P4, 620);
      expect(
        parseFloat(await style(page, "tbody td", "font-size")),
      ).toBeGreaterThanOrEqual(13);
    });

    test("the frame is a fine border with clean rounded corners and nothing else around it", async ({
      page,
    }) => {
      await mount(page, { caption: "c" }, P4, 800);
      const frame = await page.evaluate(() => {
        const host = document.querySelector("met-table") as HTMLElement;
        const shell = host.querySelector(".met-table__shell") as HTMLElement;
        const s = getComputedStyle(shell);
        const h = getComputedStyle(host);
        const hb = host.getBoundingClientRect();
        const sb = shell.getBoundingClientRect();
        return {
          border: s.borderTopWidth,
          clip: s.backgroundClip,
          radius: s.borderTopLeftRadius,
          hostPadding: h.paddingTop,
          insetX: sb.left - hb.left,
          insetY: sb.top - hb.top,
        };
      });
      expect(frame).toEqual({
        border: "1px",
        clip: "padding-box",
        radius: "14px",
        hostPadding: "0px",
        insetX: 0,
        insetY: 0,
      });
    });

    test("a page's generic div, table-class and framework rules cannot inflate the frame", async ({
      page,
    }) => {
      await mount(page, { caption: "c" }, P4, 800);
      // Measure only once the math has settled, or the heights differ.
      await expect(page.locator("th mjx-container").first()).toBeVisible();
      await expect(page.locator(".met-table__caption")).toBeVisible();
      await page.evaluate(() => document.fonts.ready);
      const measure = () =>
        page.evaluate(() => {
          const q = (s: string) => document.querySelector(s) as HTMLElement;
          const rect = (e: HTMLElement) => {
            const b = e.getBoundingClientRect();
            return [b.x, b.y, b.width, b.height].map((n) => Math.round(n));
          };
          const cs = (e: HTMLElement) => getComputedStyle(e);
          return {
            shell: rect(q(".met-table__shell")),
            scroll: rect(q(".met-table__scroll")),
            table: rect(q("table")),
            border: cs(q(".met-table__shell")).borderTopWidth,
            scrollBorder: cs(q(".met-table__scroll")).borderTopWidth,
            scrollShadow: cs(q(".met-table__scroll")).boxShadow,
            scrollBg: cs(q(".met-table__scroll")).backgroundColor,
            cellShadow: cs(q("tbody td")).boxShadow,
          };
        });
      const clean = await measure();
      await page.addStyleTag({
        content: `
.hostile div { padding: 10px; border: 10px solid #ccc; box-shadow: 0 0 0 10px #ccc; margin: 10px; background: #ddd; }
.hostile .table { border: 10px double #999; padding: 10px; margin: 20px 0; background: #eee; box-shadow: inset 0 0 0 9999px rgba(0,0,0,.2); }
.hostile .table td, .hostile .table th { box-shadow: inset 0 0 0 9999px rgba(255,0,0,.1); }
.hostile table { border: 10px solid #ccc; box-shadow: 0 0 0 10px #ccc; }`,
      });
      await page.evaluate(() => {
        const host = document.getElementById("host") as HTMLElement;
        host.className = "hostile";
      });
      expect(await measure()).toEqual(clean);
    });
  });

  test("width=fit with align=center shrinks and centers the table", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1000, height: 800 });
    await mount(
      page,
      { width: "fit", align: "center", caption: "Short." },
      "<table><tr><th>A</th><th>B</th></tr><tr><td>1</td><td>2</td></tr></table>",
    );
    const box = await page.locator("met-table").boundingBox();
    expect(box?.width).toBeLessThan(400);
    const left = box?.x ?? 0;
    const right = 1000 - left - (box?.width ?? 0);
    expect(Math.abs(left - right)).toBeLessThanOrEqual(10);
    const g = await geometry(page);
    expect(g.caption).toBeCloseTo(g.wrap, 1);
  });

  test("a public custom property outranks the caption-align prop", async ({
    page,
  }) => {
    await mount(page, { caption: "Caption", "caption-align": "center" });
    const align = () => style(page, ".met-table__caption", "text-align");
    expect(await align()).toBe("center");
    await page
      .locator("met-table")
      .evaluate((el) =>
        el.style.setProperty("--met-table-caption-align", "right"),
      );
    expect(await align()).toBe("right");
  });

  test("printing drops the scroll region, fades and container sizing", async ({
    page,
  }) => {
    await mount(page, { caption: "c" }, P4, 360);
    await page.emulateMedia({ media: "print" });
    expect(await style(page, ".met-table__scroll", "overflow-x")).toBe(
      "visible",
    );
    expect(await style(page, "met-table", "container-type")).toBe("normal");
  });

  test.describe("inside a DokuWiki page template", () => {
    // The rules DokuWiki's default template applies to every table
    // (lib/tpl/dokuwiki/css/basic.less, content.less, design.less).
    const TEMPLATE_CSS = `
table { border-collapse: collapse; empty-cells: show; border-spacing: 0; border: 1px solid #ccc; }
th, td { padding: .3em .5em; margin: 0; vertical-align: top; border: 1px solid #ccc; }
th { font-weight: bold; background-color: #eee; text-align: left; }
.dokuwiki table { margin-bottom: .7em; }
.dokuwiki div.table { overflow-x: auto; margin-bottom: 1.4em; min-width: 50%; }
.dokuwiki div.table table { margin-bottom: 0; }
.dokuwiki table.inline { min-width: 50%; }
.dokuwiki table.inline tr:hover td { background-color: rgb(250, 128, 114); }
.dokuwiki table.inline tr:hover th { background-color: rgb(250, 128, 114); }`;

    const metrics = (page: Page) =>
      page.evaluate(() => {
        const q = (s: string) => document.querySelector(s) as HTMLElement;
        const cs = (s: string) => getComputedStyle(q(s));
        const tableBox = q("table").getBoundingClientRect();
        return {
          width: tableBox.width,
          height: tableBox.height,
          collapse: cs("table").borderCollapse,
          cellBorder: cs("tr:nth-child(4) > td").borderTopWidth,
          cellPadding: cs("tr:nth-child(4) > td").paddingTop,
          headBg: cs("tr:nth-child(1) > th:nth-child(2)").backgroundColor,
          scrollMargin: cs(".met-table__scroll").marginBottom,
        };
      });

    test("the template's table rules, including its row-hover wash, do not leak into the table", async ({
      page,
    }) => {
      await mount(page, { caption: "c" }, P4, 800);
      // Measure only once the math has settled, or the heights differ.
      await expect(page.locator("th mjx-container").first()).toBeVisible();
      await page.evaluate(() => document.fonts.ready);
      const clean = await metrics(page);

      await page.evaluate(() => {
        const host = document.getElementById("host") as HTMLElement;
        const wrapper = document.createElement("div");
        wrapper.className = "dokuwiki";
        host.parentElement?.insertBefore(wrapper, host);
        wrapper.append(host);
      });
      await page.addStyleTag({ content: TEMPLATE_CSS });
      expect(await metrics(page)).toEqual(clean);
      expect(clean.collapse).toBe("separate");

      // Hovering a row does not paint the template's salmon wash on any cell.
      await page.locator("tr:nth-child(4) > td").first().hover();
      await page.waitForTimeout(350);
      const hovered = await page
        .locator("tr:nth-child(4) > *")
        .evaluateAll((els) =>
          els.map((e) => getComputedStyle(e).backgroundColor),
        );
      expect(hovered).not.toContain("rgb(250, 128, 114)");
    });
  });

  test.describe("rich text in cells and captions (real MathJax engine)", () => {
    const copied = (page: Page, selector: string) =>
      page.evaluate((sel) => {
        const node = document.querySelector(sel) as HTMLElement;
        const selection = getSelection() as Selection;
        selection.removeAllRanges();
        const range = document.createRange();
        range.selectNodeContents(node);
        selection.addRange(range);
        const data = new DataTransfer();
        const event = new ClipboardEvent("copy", {
          clipboardData: data,
          bubbles: true,
          cancelable: true,
          composed: true,
        });
        node.dispatchEvent(event);
        return data.getData("text/plain");
      }, selector);

    test("math, links and formatting in header cells, body cells and the caption", async ({
      page,
    }) => {
      await mount(
        page,
        {
          title: "Table 1.",
          caption:
            'Peak $Q_\\mathrm{peak}$ and <a href="https://example.test/x">a link</a>.',
        },
        `<table><tr><th>Name</th><th>$E=mc^2$</th></tr>
<tr><td><a href="https://example.test/a">kept</a> and https://auto.test/link</td><td>$x^{2}$ <sub>sub</sub></td></tr></table>`,
      );
      await expect(page.locator("th mjx-container")).toBeVisible();
      await expect(page.locator("td mjx-container")).toBeVisible();
      await expect(
        page.locator(".met-table__caption mjx-container"),
      ).toBeVisible();
      // The existing link is preserved and the bare URL linked, once each.
      const links = await page
        .locator("tbody td:first-child a")
        .evaluateAll((els) => els.map((a) => a.getAttribute("href")));
      expect(links).toEqual([
        "https://example.test/a",
        "https://auto.test/link",
      ]);
      await expect(
        page.locator('.met-table__caption a[href="https://example.test/x"]'),
      ).toHaveCount(1);
    });

    test("copying typeset math from a cell or the caption yields the original LaTeX", async ({
      page,
    }) => {
      await mount(
        page,
        { caption: "Peak $Q_\\mathrm{peak}$ discharge." },
        `<table><tr><th>$E=mc^2$</th></tr><tr><td>value $x^{2}$</td></tr></table>`,
      );
      await expect(
        page.locator(".met-table__caption mjx-container"),
      ).toBeVisible();
      await expect(page.locator("td mjx-container")).toBeVisible();
      expect(await copied(page, "th")).toBe("$E=mc^2$");
      expect(await copied(page, "td")).toBe("value $x^{2}$");
      expect(await copied(page, ".met-table__caption")).toBe(
        "Peak $Q_\\mathrm{peak}$ discharge.",
      );
    });

    test("typesetting does not change the table's grid markers or loop", async ({
      page,
    }) => {
      await mount(page, {}, P4);
      await expect(page.locator("th mjx-container").first()).toBeVisible();
      const changes = await page.locator("table").evaluate(
        (el) =>
          new Promise<number>((resolve) => {
            let n = 0;
            const mo = new MutationObserver((r) => {
              n += r.length;
            });
            mo.observe(el, {
              childList: true,
              subtree: true,
              attributes: true,
            });
            setTimeout(() => {
              mo.disconnect();
              resolve(n);
            }, 500);
          }),
      );
      expect(changes).toBe(0);
      // Typesetting left the markers alone.
      expect(await lineMask(page, "tr:nth-child(1)")).toBe("||.");
      expect(await page.locator("[data-met-group]").count()).toBe(2);
    });
  });
});
