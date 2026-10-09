import { readFileSync } from "node:fs";
import type { Page } from "@playwright/test";
import { expect, test } from "@playwright/test";

const TABLE_CSS = readFileSync(
  "dokuwiki-plugin/metcomponents/inc/table.css",
  "utf8",
);

const letters = ["a", "b", "c", "d", "e", "f"];
const P4 = `<div class="table"><table class="inline">
<tr><th rowspan="2">Scenario</th><th colspan="6">$Q_\\mathrm{peak}$ (m³ s⁻¹)</th><th colspan="6">Relative error (%)</th></tr>
<tr>${[...letters, ...letters].map((l) => `<th>${l}</th>`).join("")}</tr>
${["Sentinel-1 DA", "ESA CCI DA", "ParFlow/CLM-OL"]
  .map(
    (n) =>
      `<tr><th>${n}</th>${Array.from({ length: 12 }, (_, i) => `<td>${100 + i * 7}</td>`).join("")}</tr>`,
  )
  .join("")}
</table></div>`;

async function mount(
  page: Page,
  attrs: Record<string, string> = {},
  html = P4,
) {
  await page.evaluate(
    ({ attrs, html }) => {
      const host = document.getElementById("host") as HTMLElement;
      host.replaceChildren();
      const el = document.createElement("met-table");
      for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
      el.innerHTML = html;
      host.appendChild(el);
    },
    { attrs, html },
  );
  await expect(page.locator("met-table .met-table__frame")).toHaveCount(1);
}

const widths = (page: Page) =>
  page.evaluate(() => {
    const host = document.querySelector("met-table") as HTMLElement;
    const frame = host.querySelector(".met-table__frame") as HTMLElement;
    const caption = host.querySelector(".met-table__caption") as HTMLElement;
    return {
      host: host.getBoundingClientRect().width,
      frame: frame.getBoundingClientRect().width,
      caption: caption.getBoundingClientRect().width,
      frameScroll: frame.scrollWidth,
      frameClient: frame.clientWidth,
      docScroll: document.documentElement.scrollWidth,
      viewport: window.innerWidth,
    };
  });

test.describe("<met-table>", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/table.html");
    await page.addStyleTag({ content: TABLE_CSS });
  });

  for (const viewport of [1280, 360]) {
    for (const position of ["top", "bottom"]) {
      test(`caption and frame share one width at ${viewport}px, caption ${position}`, async ({
        page,
      }) => {
        await page.setViewportSize({ width: viewport, height: 800 });
        await mount(page, {
          caption: "A long caption. ".repeat(12),
          title: "Table 4.",
          "caption-position": position,
        });
        const w = await widths(page);
        expect(w.caption).toBeCloseTo(w.frame, 1);
        expect(w.frame).toBeCloseTo(w.host, 1);
        expect(w.docScroll).toBeLessThanOrEqual(w.viewport);
        if (viewport === 360) {
          expect(w.frameScroll).toBeGreaterThan(w.frameClient);
        }
      });
    }
  }

  test("narrow overflow scrolls inside a focusable, named region", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    await mount(page, { caption: "Peak discharge." });
    const frame = page.locator(".met-table__frame");
    await expect(frame).toHaveAttribute("tabindex", "0");
    await expect(frame).toHaveAttribute("role", "region");
    await expect(frame).toHaveAttribute("aria-labelledby", /met-table-caption/);
  });

  test("caption uses the primary text color, not a muted one", async ({
    page,
  }) => {
    await mount(page, { caption: "Caption" });
    const color = await page
      .locator(".met-table__caption")
      .evaluate((el) => getComputedStyle(el).color);
    expect(color).toBe("rgb(23, 23, 26)");
  });

  test("variants resolve to distinct presets and explicit props still win", async ({
    page,
  }) => {
    const frameStyle = () =>
      page.locator(".met-table__frame").evaluate((el) => {
        const s = getComputedStyle(el);
        return {
          radius: s.borderTopLeftRadius,
          left: s.borderLeftWidth,
          top: s.borderTopWidth,
        };
      });

    await mount(page);
    expect((await frameStyle()).radius).toBe("12px");
    await mount(page, { variant: "academic" });
    expect(await frameStyle()).toEqual({
      radius: "0px",
      left: "0px",
      top: "2px",
    });
    await mount(page, { variant: "grid" });
    expect((await frameStyle()).radius).toBe("4px");
    const cellRule = await page
      .locator("td")
      .first()
      .evaluate((el) => getComputedStyle(el).borderRightWidth);
    expect(cellRule).toBe("1px");

    await mount(page, {
      variant: "academic",
      radius: "9",
      "border-width": "3",
    });
    expect(await frameStyle()).toEqual({
      radius: "9px",
      left: "0px",
      top: "6px",
    });

    await mount(page, { variant: "bands" });
    const stripe = await page
      .locator("tr:has(td)")
      .nth(1)
      .evaluate((el) => getComputedStyle(el).backgroundColor);
    expect(stripe).not.toBe("rgba(0, 0, 0, 0)");
    await mount(page, { variant: "bands", striped: "false" });
    const flat = await page
      .locator("tr:has(td)")
      .nth(1)
      .evaluate((el) => getComputedStyle(el).backgroundColor);
    expect(flat).toBe("rgba(0, 0, 0, 0)");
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
    const w = await widths(page);
    expect(w.caption).toBeCloseTo(w.frame, 1);
  });

  test("typesets math in header cells and caption", async ({ page }) => {
    await mount(page, { caption: "Peak $Q_\\mathrm{peak}$ discharge." });
    await expect(page.locator("th mjx-container").first()).toBeVisible();
    await expect(
      page.locator(".met-table__caption mjx-container"),
    ).toBeVisible();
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

  test("a public custom property outranks the caption-align prop", async ({
    page,
  }) => {
    await mount(page, { caption: "Caption", "caption-align": "center" });
    const align = () =>
      page
        .locator(".met-table__caption")
        .evaluate((el) => getComputedStyle(el).textAlign);
    expect(await align()).toBe("center");
    await page
      .locator("met-table")
      .evaluate((el) =>
        el.style.setProperty("--met-table-caption-align", "right"),
      );
    expect(await align()).toBe("right");
  });

  test("every false spelling of striped turns bands striping off", async ({
    page,
  }) => {
    for (const off of ["false", "no", "0"]) {
      await mount(page, { variant: "bands", striped: off });
      const bg = await page
        .locator("tr:has(td)")
        .nth(1)
        .evaluate((el) => getComputedStyle(el).backgroundColor);
      expect(bg, off).toBe("rgba(0, 0, 0, 0)");
    }
  });
});
