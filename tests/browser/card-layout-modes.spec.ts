import type { Page } from "@playwright/test";
import { expect, test } from "@playwright/test";

const IMG =
  "data:image/svg+xml,%3Csvg xmlns=%27http://www.w3.org/2000/svg%27 width=%27400%27 height=%27300%27%3E%3Crect width=%27400%27 height=%27300%27 fill=%27%232f6feb%27/%3E%3C/svg%3E";

type Spec = { id: string; attrs: Record<string, string>; sections?: number };

async function mount(
  page: Page,
  gridAttrs: Record<string, string>,
  cards: Spec[],
  width?: number,
) {
  await page.evaluate(
    ({ gridAttrs, cards, width }) => {
      const grid = document.createElement("met-card-grid");
      for (const [k, v] of Object.entries(gridAttrs)) grid.setAttribute(k, v);
      if (width) grid.style.width = `${width}px`;
      for (const c of cards) {
        const card = document.createElement("met-card");
        card.id = c.id;
        for (const [k, v] of Object.entries(c.attrs)) card.setAttribute(k, v);
        for (let i = 0; i < (c.sections ?? 1); i++) {
          const s = document.createElement("met-card-section");
          s.textContent = `section ${i}`;
          card.appendChild(s);
        }
        grid.appendChild(card);
      }
      document.querySelector("#host")?.appendChild(grid);
    },
    { gridAttrs, cards, width },
  );
  await page.waitForFunction(() => customElements.get("met-card"));
  await page.waitForTimeout(120);
}

const rect = (page: Page, id: string, sel: string) =>
  page.evaluate(
    ({ id, sel }) => {
      const card = document.getElementById(id) as HTMLElement;
      const el = card.shadowRoot?.querySelector(sel) as HTMLElement;
      const r = el.getBoundingClientRect();
      return {
        l: r.left,
        t: r.top,
        r: r.right,
        b: r.bottom,
        w: r.width,
        h: r.height,
      };
    },
    { id, sel },
  );

const hostRect = (page: Page, id: string) =>
  page.evaluate((id) => {
    const r = (
      document.getElementById(id) as HTMLElement
    ).getBoundingClientRect();
    return {
      l: r.left,
      t: r.top,
      r: r.right,
      b: r.bottom,
      w: r.width,
      h: r.height,
    };
  }, id);

const base = { title: "Title", image: IMG, alt: "x" };

test.describe("met-card layout / media-position", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/card-grid.html");
  });

  test("media-position=bottom puts the media below header and sections", async ({
    page,
  }) => {
    await mount(page, { columns: "1" }, [
      { id: "a", attrs: { ...base, "media-position": "bottom" } },
    ]);
    const m = await rect(page, "a", ".met-card__media");
    const h = await rect(page, "a", ".met-card__header");
    const s = await rect(page, "a", ".met-card__section");
    expect(m.t).toBeGreaterThanOrEqual(h.b - 1);
    expect(m.t).toBeGreaterThanOrEqual(s.b - 1);
  });

  test("media-position=start/end puts media beside the text, filling the height", async ({
    page,
  }) => {
    await mount(page, { columns: "1" }, [
      { id: "s", attrs: { ...base, "media-position": "start" }, sections: 2 },
      { id: "e", attrs: { ...base, "media-position": "end" }, sections: 2 },
    ]);
    for (const [id, side] of [
      ["s", "start"],
      ["e", "end"],
    ] as const) {
      const m = await rect(page, id, ".met-card__media");
      const h = await rect(page, id, ".met-card__header");
      const host = await hostRect(page, id);
      if (side === "start") expect(m.r).toBeLessThanOrEqual(h.l + 1);
      else expect(m.l).toBeGreaterThanOrEqual(h.r - 1);
      expect(m.h).toBeGreaterThanOrEqual(host.h - 4);
      expect(m.w / host.w).toBeCloseTo(0.38, 1);
    }
  });

  test("media-width sets the media column; unsafe values are ignored", async ({
    page,
  }) => {
    await mount(page, { columns: "1" }, [
      {
        id: "a",
        attrs: { ...base, "media-position": "start", "media-width": "50%" },
      },
      {
        id: "b",
        attrs: {
          ...base,
          "media-position": "start",
          "media-width": "1px;color:red",
        },
      },
    ]);
    const a = await rect(page, "a", ".met-card__media");
    const ha = await hostRect(page, "a");
    expect(a.w / ha.w).toBeCloseTo(0.5, 1);
    const b = await rect(page, "b", ".met-card__media");
    const hb = await hostRect(page, "b");
    expect(b.w / hb.w).toBeCloseTo(0.38, 1);
  });

  test("layout=auto follows the card's own width", async ({ page }) => {
    await mount(
      page,
      { columns: "1" },
      [{ id: "a", attrs: { ...base, layout: "auto" } }],
      700,
    );
    let m = await rect(page, "a", ".met-card__media");
    let h = await rect(page, "a", ".met-card__header");
    expect(m.r).toBeLessThanOrEqual(h.l + 1); // wide: beside
    await page.evaluate(() => {
      (document.querySelector("met-card-grid") as HTMLElement).style.width =
        "320px";
    });
    await page.waitForTimeout(150);
    m = await rect(page, "a", ".met-card__media");
    h = await rect(page, "a", ".met-card__header");
    expect(m.b).toBeLessThanOrEqual(h.t + 1); // narrow: above
  });

  test("cards in one row stay equal height and mixed modes do not inflate the rows-mode cards", async ({
    page,
  }) => {
    await mount(page, { columns: "2" }, [
      { id: "v", attrs: { ...base }, sections: 1 },
      { id: "h", attrs: { ...base, layout: "horizontal" }, sections: 5 },
    ]);
    const v = await hostRect(page, "v");
    const h = await hostRect(page, "h");
    expect(Math.abs(v.h - h.h)).toBeLessThan(1);
    const span = await page.evaluate(() =>
      getComputedStyle(
        document.getElementById("v") as HTMLElement,
      ).getPropertyValue("--met-card-row-span"),
    );
    // 1 media + 1 header + 1 section: the 5-section stretch card is ignored.
    expect(span.trim()).toBe("3");
  });

  test("overlay keeps a real image, covers the card and lights the text", async ({
    page,
  }) => {
    await mount(page, { columns: "1" }, [
      { id: "o", attrs: { ...base, "media-position": "overlay" } },
    ]);
    const m = await rect(page, "o", ".met-card__media");
    const host = await hostRect(page, "o");
    expect(m.h).toBeGreaterThanOrEqual(host.h - 2);
    expect(m.w).toBeGreaterThanOrEqual(host.w - 2);
    const info = await page.evaluate(() => {
      const c = document.getElementById("o") as HTMLElement;
      const title = c.shadowRoot?.querySelector(
        ".met-card__title",
      ) as HTMLElement;
      return {
        img: !!c.shadowRoot?.querySelector("img[alt]"),
        color: getComputedStyle(title).color,
      };
    });
    expect(info.img).toBe(true);
    expect(info.color).toBe("rgb(255, 255, 255)");
  });

  for (const position of ["overlay", "background"]) {
    test(`${position} without an image keeps normal text and the stacked layout`, async ({
      page,
    }) => {
      await mount(page, { columns: "1" }, [
        { id: "n", attrs: { title: "Title", "media-position": position } },
      ]);
      const info = await page.evaluate(() => {
        const c = document.getElementById("n") as HTMLElement;
        const title = c.shadowRoot?.querySelector(
          ".met-card__title",
        ) as HTMLElement;
        return {
          color: getComputedStyle(title).color,
          hasMedia: c.getAttribute("data-has-media"),
        };
      });
      expect(info.hasMedia).not.toBe("true");
      expect(info.color).not.toBe("rgb(255, 255, 255)");
    });
  }

  test("the linked header keeps media and header in their areas", async ({
    page,
  }) => {
    await mount(page, { columns: "1" }, [
      {
        id: "l",
        attrs: { ...base, href: "/x", "media-position": "start" },
        sections: 2,
      },
    ]);
    const m = await rect(page, "l", ".met-card__media");
    const h = await rect(page, "l", ".met-card__header");
    expect(m.r).toBeLessThanOrEqual(h.l + 1);
    expect(
      await page.evaluate(
        () =>
          document.getElementById("l")?.shadowRoot?.querySelectorAll("a")
            .length,
      ),
    ).toBe(1);
  });

  test("changing a card to a stretch layout updates the grid aggregate", async ({
    page,
  }) => {
    await mount(page, { columns: "2" }, [
      { id: "a", attrs: { ...base }, sections: 1 },
      { id: "b", attrs: { ...base }, sections: 4 },
    ]);
    const span = () =>
      page.evaluate(() =>
        getComputedStyle(document.getElementById("a") as HTMLElement)
          .getPropertyValue("--met-card-row-span")
          .trim(),
      );
    expect(await span()).toBe("6");
    await page.evaluate(() =>
      document.getElementById("b")?.setAttribute("layout", "horizontal"),
    );
    await page.waitForTimeout(150);
    expect(await span()).toBe("3");
  });

  test("a default card is not in stretch mode", async ({ page }) => {
    await mount(page, { columns: "1" }, [{ id: "d", attrs: { ...base } }]);
    const r = await page.evaluate(() => {
      const c = document.getElementById("d") as HTMLElement;
      const inner = c.shadowRoot?.querySelector(".met-card") as HTMLElement;
      return {
        stretch: c.hasAttribute("data-stretch"),
        orient: inner.hasAttribute("data-orient"),
        display: getComputedStyle(inner).display,
      };
    });
    expect(r).toEqual({ stretch: false, orient: false, display: "contents" });
  });
});

test.describe("met-card-grid layouts", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/card-grid.html");
  });

  const three: Spec[] = ["a", "b", "c"].map((id) => ({
    id,
    attrs: { title: id },
  }));

  test("layout=list is one column", async ({ page }) => {
    await mount(page, { layout: "list" }, three, 900);
    const [a, b] = [await hostRect(page, "a"), await hostRect(page, "b")];
    expect(a.l).toBe(b.l);
    expect(b.t).toBeGreaterThan(a.b);
  });

  test("editorial spans the first card two columns only when wide", async ({
    page,
  }) => {
    await mount(
      page,
      { layout: "editorial", "min-card-width": "200" },
      three,
      1000,
    );
    let [a, b] = [await hostRect(page, "a"), await hostRect(page, "b")];
    expect(a.w).toBeGreaterThan(b.w * 1.8);
    await page.evaluate(() => {
      (document.querySelector("met-card-grid") as HTMLElement).style.width =
        "400px";
    });
    await page.waitForTimeout(150);
    [a, b] = [await hostRect(page, "a"), await hostRect(page, "b")];
    expect(a.w).toBeLessThanOrEqual(b.w + 1);
    const overflow = await page.evaluate(() => {
      const g = document.querySelector("met-card-grid") as HTMLElement;
      return g.scrollWidth - g.clientWidth;
    });
    expect(overflow).toBeLessThanOrEqual(0);
  });

  test("an explicit span wins and never creates an implicit column when narrow", async ({
    page,
  }) => {
    await mount(
      page,
      { "min-card-width": "200" },
      [
        { id: "a", attrs: { title: "a", span: "3" } },
        { id: "b", attrs: { title: "b" } },
      ],
      300,
    );
    const overflow = await page.evaluate(() => {
      const g = document.querySelector("met-card-grid") as HTMLElement;
      return g.scrollWidth - g.clientWidth;
    });
    expect(overflow).toBeLessThanOrEqual(0);
  });

  const overflowOf = (page: Page) =>
    page.evaluate(() => {
      const g = document.querySelector("met-card-grid") as HTMLElement;
      return {
        overflow: g.scrollWidth - g.clientWidth,
        tracks: getComputedStyle(g).gridTemplateColumns.split(" ").length,
      };
    });

  test("a span is clamped to the columns the grid has, never an implicit one", async ({
    page,
  }) => {
    await mount(
      page,
      { columns: "2", "min-card-width": "200" },
      [
        { id: "a", attrs: { title: "a", span: "3" } },
        { id: "b", attrs: { title: "b" } },
      ],
      1000,
    );
    const a = await hostRect(page, "a");
    const b = await hostRect(page, "b");
    expect(await overflowOf(page)).toEqual({ overflow: 0, tracks: 2 });
    // a spans both columns, so b starts the next row
    expect(a.w).toBeGreaterThan(900);
    expect(b.t).toBeGreaterThan(a.b);
  });

  test("editorial with a wide min-card-width keeps one column when only one fits", async ({
    page,
  }) => {
    await mount(
      page,
      { layout: "editorial", "min-card-width": "320" },
      three,
      576,
    );
    expect(await overflowOf(page)).toEqual({ overflow: 0, tracks: 1 });
  });

  test("shrinking the grid re-clamps a span without leaving an implicit column", async ({
    page,
  }) => {
    await mount(
      page,
      { "min-card-width": "200" },
      [
        { id: "a", attrs: { title: "a", span: "3" } },
        { id: "b", attrs: { title: "b" } },
        { id: "c", attrs: { title: "c" } },
      ],
      1000,
    );
    let a = await hostRect(page, "a");
    let b = await hostRect(page, "b");
    expect(a.w).toBeGreaterThan(b.w * 2.5);
    await page.evaluate(() => {
      (document.querySelector("met-card-grid") as HTMLElement).style.width =
        "450px";
    });
    await expect.poll(async () => (await overflowOf(page)).tracks).toBe(2);
    expect((await overflowOf(page)).overflow).toBeLessThanOrEqual(0);
    a = await hostRect(page, "a");
    b = await hostRect(page, "b");
    expect(Math.abs(a.w - 450)).toBeLessThan(2);
  });

  test("layout=list ignores span", async ({ page }) => {
    await mount(
      page,
      { layout: "list" },
      [
        { id: "a", attrs: { title: "a", span: "2" } },
        { id: "b", attrs: { title: "b" } },
      ],
      900,
    );
    const [a, b] = [await hostRect(page, "a"), await hostRect(page, "b")];
    expect(a.w).toBe(b.w);
    expect(await overflowOf(page)).toEqual({ overflow: 0, tracks: 1 });
    const v = await page.evaluate(() =>
      document.getElementById("a")?.style.getPropertyValue("--met-card-span"),
    );
    expect(v).toBe("");
  });

  test("max-card-width caps column width and centres the columns", async ({
    page,
  }) => {
    await mount(
      page,
      { "max-card-width": "260", "min-card-width": "200" },
      three,
      1000,
    );
    const a = await hostRect(page, "a");
    expect(a.w).toBeLessThanOrEqual(260.5);
    const gridLeft = await page.evaluate(
      () =>
        (
          document.querySelector("met-card-grid") as HTMLElement
        ).getBoundingClientRect().left,
    );
    expect(a.l - gridLeft).toBeGreaterThan(50);
  });
});
