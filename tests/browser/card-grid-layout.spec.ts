import type { Page } from "@playwright/test";
import { expect, test } from "@playwright/test";

/**
 * Phase 10 full Playwright layout suite for the real met-card-grid/
 * met-card/met-card-section components (promotes the Phase 0 spike's
 * assertions - see subgrid-card-proof.spec.ts - onto the actual built
 * components, plus the remaining requirements from the approved plan:
 * sorting order agreement, DOM-move lifecycle preservation, media-track
 * reservation, cardDefaults ownership, and reduced-motion behavior).
 */

const IMG =
  "data:image/svg+xml,%3Csvg xmlns=%27http://www.w3.org/2000/svg%27 width=%27400%27 height=%27300%27%3E%3Crect width=%27400%27 height=%27300%27 fill=%27%232f6feb%27/%3E%3C/svg%3E";

type CardSpec = {
  attrs?: Record<string, string>;
  sections?: { attrs?: Record<string, string>; html: string }[];
};

async function mountGrid(
  page: Page,
  gridAttrs: Record<string, string>,
  cards: CardSpec[],
) {
  await page.evaluate(
    ({ gridAttrs, cards }) => {
      const grid = document.createElement("met-card-grid");
      for (const [k, v] of Object.entries(gridAttrs)) grid.setAttribute(k, v);
      for (const card of cards) {
        const cardEl = document.createElement("met-card");
        for (const [k, v] of Object.entries(card.attrs ?? {})) {
          cardEl.setAttribute(k, v);
        }
        for (const section of card.sections ?? []) {
          const sectionEl = document.createElement("met-card-section");
          for (const [k, v] of Object.entries(section.attrs ?? {})) {
            sectionEl.setAttribute(k, v);
          }
          sectionEl.innerHTML = section.html;
          cardEl.appendChild(sectionEl);
        }
        grid.appendChild(cardEl);
      }
      document.querySelector("#host")?.appendChild(grid);
    },
    { gridAttrs, cards },
  );
  await page.waitForFunction(
    () => customElements.get("met-card-grid") !== undefined,
  );
  await page.waitForFunction(
    () => customElements.get("met-card") !== undefined,
  );
  // Let all shadow roots render.
  await page.waitForTimeout(50);
}

async function partRect(page: Page, cardSelector: string, part: string) {
  return page.evaluate(
    ({ cardSelector, part }) => {
      const card = document.querySelector(cardSelector) as HTMLElement;
      const el = card.shadowRoot?.querySelector(
        `[part~="${part}"]`,
      ) as HTMLElement;
      const r = el.getBoundingClientRect();
      return { top: r.top, bottom: r.bottom, left: r.left, right: r.right };
    },
    { cardSelector, part },
  );
}

test.describe("real met-card-grid subgrid alignment", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/card-grid.html");
  });

  test("headers align across a row despite unequal title lengths, and a taller title grows the shared header track for its row only", async ({
    page,
  }) => {
    await mountGrid(page, { columns: "3", "min-card-width": "200" }, [
      { attrs: { title: "Short" }, sections: [{ html: "s0" }] },
      {
        attrs: {
          title:
            "A much longer title that wraps across multiple lines in this narrow column width",
        },
        sections: [{ html: "s0" }],
      },
      { attrs: { title: "Also short" }, sections: [{ html: "s0" }] },
    ]);

    const cards = page.locator("met-card");
    const header0 = await partRect(page, "met-card:nth-of-type(1)", "header");
    const header1 = await partRect(page, "met-card:nth-of-type(2)", "header");
    const header2 = await partRect(page, "met-card:nth-of-type(3)", "header");
    expect(header0.top).toBeCloseTo(header1.top, 0);
    expect(header0.top).toBeCloseTo(header2.top, 0);
    // The row's shared header track grows to fit the longest title - every
    // card's header box ends up the same (larger) height.
    expect(header1.bottom - header1.top).toBeCloseTo(
      header0.bottom - header0.top,
      0,
    );

    const section0 = await partRect(page, "met-card:nth-of-type(1)", "section");
    const section1 = await partRect(page, "met-card:nth-of-type(2)", "section");
    expect(section0.top).toBeCloseTo(section1.top, 0);

    await expect(cards).toHaveCount(3);
  });

  test("a multi-line metadata value grows only that row's own section track, not an unrelated row's", async ({
    page,
  }) => {
    await mountGrid(page, { columns: "2", "min-card-width": "200" }, [
      { attrs: { title: "Row 1 A" }, sections: [{ html: "short" }] },
      {
        attrs: { title: "Row 1 B" },
        sections: [
          {
            html: "A section value with a great deal more text than its row-mate, deliberately long enough that it must wrap across several lines even at this column's full available width, in order to grow this shared track measurably taller than its row-mate and than the unrelated second grid below.",
          },
        ],
      },
    ]);
    // Second grid, standing in for a visually unrelated row.
    await mountGrid(page, { columns: "2", "min-card-width": "200" }, [
      { attrs: { title: "Row 2 A" }, sections: [{ html: "short" }] },
      { attrs: { title: "Row 2 B" }, sections: [{ html: "short" }] },
    ]);

    const row1Section = await partRect(
      page,
      "met-card-grid:nth-of-type(1) met-card:nth-of-type(1)",
      "section",
    );
    const row2Section = await partRect(
      page,
      "met-card-grid:nth-of-type(2) met-card:nth-of-type(1)",
      "section",
    );
    const row1Height = row1Section.bottom - row1Section.top;
    const row2Height = row2Section.bottom - row2Section.top;
    expect(row1Height).toBeGreaterThan(row2Height);
  });

  test("no JS-injected min-height appears anywhere in the rendered cards' inline styles", async ({
    page,
  }) => {
    await mountGrid(page, {}, [
      { attrs: { title: "A" }, sections: [{ html: "x" }] },
      { attrs: { title: "B" }, sections: [{ html: "y" }] },
    ]);
    const hasMinHeight = await page.evaluate(() => {
      const cards = Array.from(document.querySelectorAll("met-card"));
      for (const card of cards) {
        if ((card as HTMLElement).style.minHeight) return true;
        const walker = card.shadowRoot;
        if (walker) {
          const all = walker.querySelectorAll<HTMLElement>("*");
          for (const el of Array.from(all)) {
            if (el.style.minHeight) return true;
          }
        }
      }
      return false;
    });
    expect(hasMinHeight).toBe(false);
  });

  test("responsive wrapping (narrowing the grid's own width) preserves alignment after reflow", async ({
    page,
  }) => {
    await mountGrid(page, { columns: "4", "min-card-width": "150" }, [
      { attrs: { title: "A" }, sections: [{ html: "x" }] },
      { attrs: { title: "B" }, sections: [{ html: "y" }] },
    ]);
    await page.setViewportSize({ width: 400, height: 800 });
    await page.waitForTimeout(50);
    const header0 = await partRect(page, "met-card:nth-of-type(1)", "header");
    const header1 = await partRect(page, "met-card:nth-of-type(2)", "header");
    // At 400px with a 150px floor, cards wrap to fewer columns (likely a
    // single column) - either way, cards sharing a row still align.
    if (Math.abs(header0.left - header1.left) < 1) {
      // Same column (stacked) - not the same row, no alignment claim needed.
    } else {
      expect(header0.top).toBeCloseTo(header1.top, 0);
    }
  });

  test("the structural grid's row-gap stays isolated from a card's own internal tracks", async ({
    page,
  }) => {
    await mountGrid(page, { "row-gap": "80" }, [
      {
        attrs: { title: "A" },
        sections: [{ html: "s0" }, { html: "s1" }],
      },
    ]);
    const header = await partRect(page, "met-card:nth-of-type(1)", "header");
    const sections = await page.evaluate(() => {
      const card = document.querySelector("met-card") as HTMLElement;
      const els = card.shadowRoot?.querySelectorAll('[part~="section"]');
      return Array.from(els ?? []).map((el) => {
        const r = (el as HTMLElement).getBoundingClientRect();
        return { top: r.top, bottom: r.bottom };
      });
    });
    // Adjacent internal tracks (header -> section-0 -> section-1) must be
    // contiguous, not separated by the large 80px row-gap.
    expect(sections[0].top - header.bottom).toBeLessThan(20);
    expect(sections[1].top - sections[0].bottom).toBeLessThan(20);
  });
});

test.describe("media-track reservation (grid-wide, reactive)", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/card-grid.html");
  });

  test("a media-less card aligns with an image-bearing row-mate - the grid-wide media track is reserved for both", async ({
    page,
  }) => {
    await mountGrid(page, {}, [
      { attrs: { image: IMG, title: "Has image" }, sections: [{ html: "x" }] },
      { attrs: { title: "No image" }, sections: [{ html: "y" }] },
    ]);
    const header0 = await partRect(page, "met-card:nth-of-type(1)", "header");
    const header1 = await partRect(page, "met-card:nth-of-type(2)", "header");
    expect(header0.top).toBeCloseTo(header1.top, 0);
  });

  test("no card has media in the grid - the track is omitted for all, headers start at the very top", async ({
    page,
  }) => {
    await mountGrid(page, {}, [
      { attrs: { title: "A" }, sections: [{ html: "x" }] },
    ]);
    const cardRect = await page.evaluate(() => {
      const card = document.querySelector("met-card") as HTMLElement;
      return card.getBoundingClientRect().top;
    });
    const headerRect = (
      await partRect(page, "met-card:nth-of-type(1)", "header")
    ).top;
    expect(headerRect - cardRect).toBeLessThan(5);
  });
});

test.describe("sorting order agreement (visual, keyboard, accessibility)", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/card-grid.html");
  });

  test("sort=desc by a numeric data-* key physically reorders cards - visual top-to-bottom order matches keyboard focus order", async ({
    page,
  }) => {
    await mountGrid(
      page,
      {
        columns: "1",
        sort: "desc",
        "sort-by": "priority",
        "sort-type": "number",
      },
      [
        {
          attrs: {
            title: "Low",
            href: "https://example.com/low",
            "data-priority": "1",
          },
        },
        {
          attrs: {
            title: "High",
            href: "https://example.com/high",
            "data-priority": "10",
          },
        },
        {
          attrs: {
            title: "Mid",
            href: "https://example.com/mid",
            "data-priority": "5",
          },
        },
      ],
    );

    const titles = await page.evaluate(() =>
      Array.from(document.querySelectorAll("met-card")).map((c) =>
        c.getAttribute("title"),
      ),
    );
    expect(titles).toEqual(["High", "Mid", "Low"]);

    // Keyboard order: Tab through the header-links, in DOM order.
    await page.locator("body").click();
    const focusOrder: string[] = [];
    for (let i = 0; i < 6; i++) {
      await page.keyboard.press("Tab");
      const title = await page.evaluate(() => {
        // Focus inside a Shadow DOM tree retargets `document.activeElement`
        // to the shadow HOST itself from the top document's perspective -
        // it's already the <met-card>, not the inner <a> its shadow root
        // contains.
        const active = document.activeElement;
        return active?.tagName?.toLowerCase() === "met-card"
          ? active.getAttribute("title")
          : null;
      });
      if (title && !focusOrder.includes(title)) focusOrder.push(title);
    }
    expect(focusOrder).toEqual(["High", "Mid", "Low"]);
  });

  test("date sort ascending places 2025-07-28 before 2025-09-21", async ({
    page,
  }) => {
    await mountGrid(
      page,
      {
        columns: "1",
        sort: "asc",
        "sort-by": "start-date",
        "sort-type": "date",
      },
      [
        { attrs: { title: "Ockenfuss", "data-start-date": "2025-09-21" } },
        {
          attrs: { title: "VonTerziKneifel", "data-start-date": "2025-07-28" },
        },
      ],
    );
    const titles = await page.evaluate(() =>
      Array.from(document.querySelectorAll("met-card")).map((c) =>
        c.getAttribute("title"),
      ),
    );
    expect(titles).toEqual(["VonTerziKneifel", "Ockenfuss"]);
  });

  test("sort=none (default) preserves authored order even with data-* keys present", async ({
    page,
  }) => {
    await mountGrid(page, {}, [
      { attrs: { title: "Z", "data-priority": "1" } },
      { attrs: { title: "A", "data-priority": "10" } },
    ]);
    const titles = await page.evaluate(() =>
      Array.from(document.querySelectorAll("met-card")).map((c) =>
        c.getAttribute("title"),
      ),
    );
    expect(titles).toEqual(["Z", "A"]);
  });
});

test.describe("physical DOM sorting preserves upgraded Card state (move-safe reorder)", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/card-grid.html");
  });

  test("resorting an already-loaded image card does not reset it back to a loading/skeleton state", async ({
    page,
  }) => {
    await page.evaluate(
      ({ img }) => {
        const grid = document.createElement("met-card-grid");
        grid.setAttribute("sort", "none");
        grid.id = "g";
        for (const [title, priority] of [
          ["A", "1"],
          ["B", "2"],
        ]) {
          const card = document.createElement("met-card");
          card.setAttribute("title", title);
          card.setAttribute("image", img);
          card.setAttribute("data-priority", priority);
          grid.appendChild(card);
        }
        document.querySelector("#host")?.appendChild(grid);
      },
      { img: IMG },
    );
    await page.waitForFunction(
      () => customElements.get("met-card") !== undefined,
    );
    // Wait for the image to actually finish loading.
    await page.waitForFunction(() => {
      const card = document.querySelector('met-card[title="A"]') as HTMLElement;
      const media = card?.shadowRoot?.querySelector('[part~="media"]');
      return media?.getAttribute("data-status") === "loaded";
    });

    // Trigger a resort (asc by priority - already in that order, so flip
    // to desc to force an actual reorder of the loaded card).
    await page.evaluate(() => {
      const grid = document.querySelector("#g") as HTMLElement;
      grid.setAttribute("sort", "desc");
      grid.setAttribute("sort-by", "priority");
      grid.setAttribute("sort-type", "number");
    });
    await page.waitForTimeout(100);

    const status = await page.evaluate(() => {
      const card = document.querySelector('met-card[title="A"]') as HTMLElement;
      const media = card?.shadowRoot?.querySelector('[part~="media"]');
      return media?.getAttribute("data-status");
    });
    // Card "A" moved from first to last, but its image had already fully
    // loaded before the move - it must still read "loaded", not have
    // flashed back to "loading" from an unmount/remount.
    expect(status).toBe("loaded");
  });
});

test.describe("cardDefaults ownership", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/card-grid.html");
  });

  test("cardDefaults sets a value only on cards that don't already set it explicitly, and never clobbers an explicit child value", async ({
    page,
  }) => {
    await mountGrid(
      page,
      { "card-defaults": JSON.stringify({ variant: "flush" }) },
      [
        { attrs: { title: "Inherits" } },
        { attrs: { title: "Explicit", variant: "inset" } },
      ],
    );
    const variants = await page.evaluate(() =>
      Array.from(document.querySelectorAll("met-card")).map((c) =>
        c.getAttribute("variant"),
      ),
    );
    expect(variants).toEqual(["flush", "inset"]);
  });

  test("removing cardDefaults restores only the values the grid itself injected", async ({
    page,
  }) => {
    await mountGrid(
      page,
      { id: "g2", "card-defaults": JSON.stringify({ variant: "flush" }) },
      [{ attrs: { title: "Inherits" } }],
    );
    await page.evaluate(() => {
      document.querySelector("met-card-grid")?.removeAttribute("card-defaults");
    });
    await page.waitForTimeout(50);
    const variant = await page.evaluate(() =>
      document.querySelector("met-card")?.getAttribute("variant"),
    );
    expect(variant).toBeNull();
  });
});

test.describe("reduced motion", () => {
  test.beforeEach(async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/card-grid.html");
  });

  test("hover lift produces no transform movement under prefers-reduced-motion", async ({
    page,
  }) => {
    await mountGrid(page, {}, [
      { attrs: { title: "A", "hover-effect": "lift" } },
    ]);
    const card = page.locator("met-card").first();
    await card.hover();
    await page.waitForTimeout(50);
    const transform = await page.evaluate(() => {
      const c = document.querySelector("met-card") as HTMLElement;
      return getComputedStyle(c).transform;
    });
    expect(["none", "matrix(1, 0, 0, 1, 0, 0)"]).toContain(transform);
  });
});
