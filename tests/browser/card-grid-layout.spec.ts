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

/** getComputedStyle(...).color for a `part` inside a CardGrid host's own
 * shadow root - e.g. the card's own "header"/"subtitle" part. */
async function partColor(page: Page, cardSelector: string, part: string) {
  return page.evaluate(
    ({ cardSelector, part }) => {
      const card = document.querySelector(cardSelector) as HTMLElement;
      const el = card.shadowRoot?.querySelector(
        `[part~="${part}"]`,
      ) as HTMLElement;
      return getComputedStyle(el).color;
    },
    { cardSelector, part },
  );
}

/** getComputedStyle(...).color for a `part` inside a <met-card-section>'s
 * OWN shadow root - a card-section is itself a light-DOM child of a card
 * (or, for the standalone case, of nothing at all), with its own separate
 * shadow root one level deeper than the card's. */
async function sectionPartColor(
  page: Page,
  sectionSelector: string,
  part: string,
) {
  return page.evaluate(
    ({ sectionSelector, part }) => {
      const section = document.querySelector(sectionSelector) as HTMLElement;
      const el = section.shadowRoot?.querySelector(
        `[part~="${part}"]`,
      ) as HTMLElement;
      return getComputedStyle(el).color;
    },
    { sectionSelector, part },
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

  test("no blank row-gap is left below the last row, while rows stay separated by the gap", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 900, height: 900 });
    await mountGrid(
      page,
      { "min-card-width": "260", gap: "28" },
      [0, 1, 2, 3, 4].map((i) => ({
        attrs: { title: `T${i}` },
        sections: [{ html: `s${i}` }],
      })),
    );
    await page.waitForTimeout(300);
    const { trailing, rowSeparation } = await page.evaluate(() => {
      const grid = document.querySelector("met-card-grid") as HTMLElement;
      const cards = Array.from(document.querySelectorAll("met-card")).map((c) =>
        c.getBoundingClientRect(),
      );
      const firstRowBottom = Math.max(
        ...cards.filter((c) => c.top === cards[0]?.top).map((c) => c.bottom),
      );
      const secondRowTop = Math.min(
        ...cards.filter((c) => c.top > (cards[0]?.top ?? 0)).map((c) => c.top),
      );
      return {
        trailing:
          grid.getBoundingClientRect().bottom -
          Math.max(...cards.map((c) => c.bottom)),
        rowSeparation: secondRowTop - firstRowBottom,
      };
    });
    expect(trailing).toBe(0);
    expect(rowSeparation).toBe(28);
  });

  test("all cards in a five-card row share the exact same outer bottom edge, even when the DOM-last card's own title is substantially taller", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1400, height: 900 });
    await mountGrid(page, { columns: "5", "min-card-width": "150" }, [
      { attrs: { title: "A" }, sections: [{ html: "x" }] },
      { attrs: { title: "B" }, sections: [{ html: "y" }] },
      { attrs: { title: "C" }, sections: [{ html: "z" }] },
      { attrs: { title: "D" }, sections: [{ html: "w" }] },
      // The DOM-LAST card, deliberately given a much taller title so its
      // own header track grows - a regression for the exact bug where
      // `align-items: start` let shorter row-mates stop short of the
      // row's true (taller) height, and `:last-child { margin-block-end:
      // 0 }` gave this specific card different row-spacing semantics
      // than its actual row-mates.
      {
        attrs: {
          title:
            "A substantially longer title that wraps across several lines at this column width",
        },
        sections: [{ html: "v" }],
      },
    ]);

    async function cardBottoms(): Promise<number[]> {
      return page.evaluate(() =>
        Array.from(document.querySelectorAll("met-card")).map(
          (card) => card.getBoundingClientRect().bottom,
        ),
      );
    }

    const bottoms = await cardBottoms();
    expect(bottoms).toHaveLength(5);
    for (const bottom of bottoms) {
      expect(bottom).toBeCloseTo(bottoms[0], 0);
    }

    // Narrow the same grid so it wraps to fewer columns - cards sharing
    // whichever new row still normalize to equal bottom edges.
    await page.setViewportSize({ width: 700, height: 900 });
    await page.waitForTimeout(50);
    const narrowedBottoms = await cardBottoms();
    // At this width with a 150px floor, the first two cards ("A"/"B")
    // still share row 1 - the tall-titled card is now in a later row on
    // its own and isn't part of this specific alignment claim.
    const header0 = await partRect(page, "met-card:nth-of-type(1)", "header");
    const header1 = await partRect(page, "met-card:nth-of-type(2)", "header");
    if (Math.abs(header0.left - header1.left) < 1) {
      // Wrapped to a single column - no shared-row claim to make here.
    } else {
      expect(narrowedBottoms[0]).toBeCloseTo(narrowedBottoms[1], 0);
    }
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

test.describe("Card host CSS variable ownership (P1: descendant vars cannot flow up to :host)", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/card-grid.html");
  });

  test("a 5-track card (media + header + 3 sections) receives the matching --met-card-row-span and grid-row span on the HOST itself", async ({
    page,
  }) => {
    await mountGrid(page, {}, [
      {
        attrs: { image: IMG, title: "Five tracks" },
        sections: [{ html: "a" }, { html: "b" }, { html: "c" }],
      },
    ]);
    // The custom property must be readable directly off the HOST's own
    // inline style (card.style, not a descendant's) - this is exactly
    // the P1 bug: a var set on a shadow-tree descendant can never flow
    // back up to :host at all, so this assertion alone would fail
    // outright against the old (buggy) code, regardless of any geometry
    // check.
    const rowSpanVar = await page.evaluate(() => {
      const card = document.querySelector("met-card") as HTMLElement;
      return card.style.getPropertyValue("--met-card-row-span");
    });
    // media(1) + header(1) + 3 sections = 5.
    expect(rowSpanVar).toBe("5");

    // Geometry confirms :host's own `grid-row: span var(--met-card-row-span)`
    // rule actually consumed that value: all 5 tracks (media, header,
    // section a/b/c) are laid out top-to-bottom inside the card with no
    // overlap, in that order.
    const tops = await page.evaluate(() => {
      const card = document.querySelector("met-card") as HTMLElement;
      const parts = ["media", "header", "section"];
      return parts.flatMap((part) =>
        Array.from(
          card.shadowRoot?.querySelectorAll(`[part~="${part}"]`) ?? [],
        ).map((el) => (el as HTMLElement).getBoundingClientRect().top),
      );
    });
    expect(tops.length).toBe(5);
    for (let i = 1; i < tops.length; i++) {
      expect(tops[i]).toBeGreaterThan(tops[i - 1] - 1);
    }
  });

  test("an explicit background/radius/shadow/padding override the plain variant's own base values on the host", async ({
    page,
  }) => {
    await mountGrid(page, {}, [
      {
        attrs: {
          variant: "plain",
          background: "#123456",
          radius: "22",
          shadow: "strong",
          padding: "31",
          title: "Plain override",
        },
        sections: [{ html: "x" }],
      },
    ]);
    const computed = await page.evaluate(() => {
      const card = document.querySelector("met-card") as HTMLElement;
      const style = getComputedStyle(card);
      return {
        background: style.backgroundColor,
        radius: style.borderRadius,
        padding: style.paddingTop,
      };
    });
    expect(computed.background).toBe("rgb(18, 52, 86)");
    expect(computed.radius).toBe("22px");
    expect(computed.padding).toBe("31px");
  });

  test("an explicit background/radius override the flush PRESET's own defaults on the host, not just plain's", async ({
    page,
  }) => {
    await mountGrid(page, {}, [
      {
        attrs: {
          variant: "flush",
          background: "#654321",
          radius: "3",
          title: "Flush override",
        },
        sections: [{ html: "x" }],
      },
    ]);
    const computed = await page.evaluate(() => {
      const card = document.querySelector("met-card") as HTMLElement;
      const style = getComputedStyle(card);
      return { background: style.backgroundColor, radius: style.borderRadius };
    });
    // flush's own built-in defaults are a gray gradient / 14px - the
    // explicit values above must win over BOTH the plain base AND this
    // preset's own literal defaults.
    expect(computed.background).toBe("rgb(101, 67, 33)");
    expect(computed.radius).toBe("3px");
  });

  test("with no explicit override, the flush preset's own literal default background/radius apply", async ({
    page,
  }) => {
    await mountGrid(page, {}, [
      {
        attrs: { variant: "flush", title: "Flush default" },
        sections: [{ html: "x" }],
      },
    ]);
    const computed = await page.evaluate(() => {
      const card = document.querySelector("met-card") as HTMLElement;
      const style = getComputedStyle(card);
      return {
        backgroundImage: style.backgroundImage,
        radius: style.borderRadius,
      };
    });
    // The flush preset's default surface is a restrained diagonal
    // gradient (matching the original Research Stays page design), not a
    // flat color - see Card.css's own --met-card-flush-bg-default.
    expect(computed.backgroundImage).toContain("linear-gradient");
    expect(computed.backgroundImage).toContain("145deg");
    expect(computed.radius).toBe("14px");
  });

  test("the flush preset's content padding reaches real sections, not just the header - .met-card__sections itself is display:contents and never paints a box", async ({
    page,
  }) => {
    await mountGrid(page, {}, [
      {
        attrs: { variant: "flush", title: "Flush padding" },
        sections: [{ html: "Section content" }],
      },
    ]);
    const paddings = await page.evaluate(() => {
      const card = document.querySelector("met-card") as HTMLElement;
      const root = card.shadowRoot as ShadowRoot;
      const header = root.querySelector(".met-card__header") as HTMLElement;
      const section = root.querySelector(".met-card__section") as HTMLElement;
      return {
        header: getComputedStyle(header).paddingInlineStart,
        section: getComputedStyle(section).paddingInlineStart,
      };
    });
    // Both must use the flush preset's 1.25rem (20px), not the generic
    // 1rem (16px) default - a mismatch here is exactly the horizontal
    // misalignment this regression guards against.
    expect(paddings.header).toBe("20px");
    expect(paddings.section).toBe("20px");
  });
});

test.describe("Card text/muted color: Tier-1 defaults, explicit override reaching CardSection, standalone fallback", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/card-grid.html");
  });

  // Tier-1 defaults from src/shared/generated-config.json's theme.colors.
  const TIER1_TEXT = "rgb(34, 39, 43)"; // #22272b
  const TIER1_MUTED = "rgb(69, 76, 83)"; // #454c53

  test("an ordinary card with no explicit textColor/mutedColor gets the Tier-1 default colors", async ({
    page,
  }) => {
    await mountGrid(page, {}, [
      {
        attrs: { title: "A", subtitle: "Sub" },
        sections: [{ html: "x" }],
      },
    ]);
    expect(await partColor(page, "met-card:nth-of-type(1)", "title")).toBe(
      TIER1_TEXT,
    );
    expect(await partColor(page, "met-card:nth-of-type(1)", "subtitle")).toBe(
      TIER1_MUTED,
    );
  });

  test("explicit text-color/muted-color on a card reach a nested default-variant CardSection's own shadow content", async ({
    page,
  }) => {
    await mountGrid(page, {}, [
      {
        attrs: { title: "A", "text-color": "rgb(1, 2, 3)" },
        sections: [{ html: "section text" }],
      },
    ]);
    const sectionColor = await sectionPartColor(
      page,
      "met-card met-card-section",
      "value",
    );
    expect(sectionColor).toBe("rgb(1, 2, 3)");
  });

  test("a metadata CardSection's own label picks up the parent Card's explicit muted-color override", async ({
    page,
  }) => {
    await mountGrid(page, {}, [
      {
        attrs: { title: "A", "muted-color": "rgb(9, 8, 7)" },
        sections: [
          { attrs: { variant: "metadata", label: "Place" }, html: "Bonn" },
        ],
      },
    ]);
    const labelColor = await sectionPartColor(
      page,
      "met-card met-card-section",
      "label",
    );
    expect(labelColor).toBe("rgb(9, 8, 7)");
  });

  test("a standalone CardSection with no Card ancestor still falls back to the Tier-1 defaults, never an invalid/unset color", async ({
    page,
  }) => {
    await page.evaluate(() => {
      const section = document.createElement("met-card-section");
      section.id = "standalone";
      section.innerHTML = "standalone text";
      document.querySelector("#host")?.appendChild(section);
    });
    await page.waitForFunction(
      () => customElements.get("met-card-section") !== undefined,
    );
    await page.waitForTimeout(50);
    const color = await sectionPartColor(page, "#standalone", "value");
    expect(color).toBe(TIER1_TEXT);
  });
});

test.describe("header-link structural span (media track presence)", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/card-grid.html");
  });

  test("an href card in an all-text (no-media) grid spans only the header track, not media+header", async ({
    page,
  }) => {
    await mountGrid(page, {}, [
      {
        attrs: { title: "A", href: "https://example.com/a" },
        sections: [{ html: "s0" }],
      },
      {
        attrs: { title: "B", href: "https://example.com/b" },
        sections: [{ html: "s0" }],
      },
    ]);
    // The --met-card-header-link-span var itself is 1 (no media track
    // reserved) - the direct, host-scoped analogue of the P1 host-CSS-var
    // assertions above, checked for the LINK wrapper's own span input.
    const spanVar = await page.evaluate(() => {
      const card = document.querySelector("met-card") as HTMLElement;
      return card.style.getPropertyValue("--met-card-header-link-span");
    });
    expect(spanVar).toBe("1");

    // Geometry: the header (inside the link) still starts at the very
    // top of the card - no empty media track was reserved above it.
    const cardTop = await page
      .locator("met-card")
      .first()
      .evaluate((card) => card.getBoundingClientRect().top);
    const headerTop = (
      await partRect(page, "met-card:nth-of-type(1)", "header")
    ).top;
    expect(headerTop - cardTop).toBeLessThan(5);
  });

  test("an href card spans media+header (2 tracks) when the grid reserves a media track", async ({
    page,
  }) => {
    await mountGrid(page, {}, [
      {
        attrs: { title: "A", image: IMG, href: "https://example.com/a" },
        sections: [{ html: "s0" }],
      },
    ]);
    const spanVar = await page.evaluate(() => {
      const card = document.querySelector("met-card") as HTMLElement;
      return card.style.getPropertyValue("--met-card-header-link-span");
    });
    expect(spanVar).toBe("2");

    // Geometry: the header sits below the media box, not overlapping it.
    const media = await partRect(page, "met-card:nth-of-type(1)", "media");
    const header = await partRect(page, "met-card:nth-of-type(1)", "header");
    expect(header.top).toBeGreaterThanOrEqual(media.bottom - 1);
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

  test("media-track live attribute changes recompute the grid-wide broadcast reactively", async ({
    page,
  }) => {
    await mountGrid(page, { id: "g" }, [
      { attrs: { title: "A" }, sections: [{ html: "x" }] },
    ]);
    // No image anywhere, default "auto" - no media track, header at top.
    let cardTop = await page
      .locator("met-card")
      .first()
      .evaluate((card) => card.getBoundingClientRect().top);
    let headerTop = (await partRect(page, "met-card:nth-of-type(1)", "header"))
      .top;
    expect(headerTop - cardTop).toBeLessThan(5);

    await page.evaluate(() => {
      document.querySelector("#g")?.setAttribute("media-track", "always");
    });
    await page.waitForTimeout(50);
    cardTop = await page
      .locator("met-card")
      .first()
      .evaluate((card) => card.getBoundingClientRect().top);
    headerTop = (await partRect(page, "met-card:nth-of-type(1)", "header")).top;
    // Now a media track is reserved - the header is pushed down below it.
    expect(headerTop - cardTop).toBeGreaterThan(20);
  });

  test("a card's own real image is never suppressed by the grid's media-track broadcast", async ({
    page,
  }) => {
    await mountGrid(page, {}, [
      { attrs: { title: "Has image", image: IMG }, sections: [{ html: "x" }] },
    ]);
    const status = await page.evaluate(() => {
      const card = document.querySelector("met-card") as HTMLElement;
      const media = card.shadowRoot?.querySelector('[part~="media"]');
      return media?.getAttribute("data-status");
    });
    // The card's own <img> genuinely rendered and is loading/loaded, not
    // suppressed by any grid-level broadcast value.
    expect(status).not.toBeNull();
    expect(["loading", "loaded"]).toContain(status);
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

    // Keyboard order: Tab through the header-links, in DOM order. Clicks a
    // fixed top-left corner rather than body's bounding-box center so the
    // click can never land on a card and navigate away before any Tab press.
    await page.locator("body").click({ position: { x: 2, y: 2 } });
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

  test("resorting preserves keyboard focus on the same underlying focusable node through a same-parent physical move", async ({
    page,
  }) => {
    await page.evaluate(() => {
      const grid = document.createElement("met-card-grid");
      grid.setAttribute("sort", "none");
      grid.id = "g3";
      for (const [title, priority] of [
        ["A", "1"],
        ["B", "2"],
      ]) {
        const card = document.createElement("met-card");
        card.setAttribute("title", title);
        card.setAttribute("href", `https://example.com/${title}`);
        card.setAttribute("data-priority", priority);
        grid.appendChild(card);
      }
      document.querySelector("#host")?.appendChild(grid);
    });
    await page.waitForFunction(
      () => customElements.get("met-card") !== undefined,
    );
    await page.waitForTimeout(50);

    // Focus card "A"'s own header-link inside its shadow root.
    await page.evaluate(() => {
      const card = document.querySelector('met-card[title="A"]') as HTMLElement;
      const link = card.shadowRoot?.querySelector(
        '[part~="header-link"]',
      ) as HTMLElement;
      link.focus();
    });
    const focusedBefore = await page.evaluate(() => {
      const card = document.querySelector('met-card[title="A"]') as HTMLElement;
      const link = card.shadowRoot?.querySelector('[part~="header-link"]');
      return (
        document.activeElement === card &&
        card.shadowRoot?.activeElement === link
      );
    });
    expect(focusedBefore).toBe(true);

    // Resort (asc -> desc), physically moving card "A" from first to last
    // within the SAME parent grid - the scenario the move-safety
    // mechanism exists for.
    await page.evaluate(() => {
      const grid = document.querySelector("#g3") as HTMLElement;
      grid.setAttribute("sort", "desc");
      grid.setAttribute("sort-by", "priority");
      grid.setAttribute("sort-type", "number");
    });
    await page.waitForTimeout(100);

    const focusedAfter = await page.evaluate(() => {
      const card = document.querySelector('met-card[title="A"]') as HTMLElement;
      const link = card.shadowRoot?.querySelector('[part~="header-link"]');
      return (
        document.activeElement === card &&
        card.shadowRoot?.activeElement === link
      );
    });
    expect(focusedAfter).toBe(true);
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

  test("prefers-reduced-motion bypasses the entrance animation entirely - the host is immediately fully visible", async ({
    page,
  }) => {
    await mountGrid(page, {}, [
      { attrs: { title: "A", "load-animation": "fade-up" } },
    ]);
    const opacity = await page.evaluate(() => {
      const c = document.querySelector("met-card") as HTMLElement;
      return c.style.opacity;
    });
    expect(opacity === "" || opacity === "1").toBe(true);
  });
});

test.describe("entrance animation (fade-up reveal + stagger)", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/card-grid.html");
  });

  test("a card with load-animation=fade-up starts hidden and transitions to fully visible on its own host element", async ({
    page,
  }) => {
    await mountGrid(page, {}, [
      { attrs: { title: "A", "load-animation": "fade-up" } },
    ]);
    // Caught early, before the reveal completes: the host itself (not
    // some inner display:contents wrapper, which has no rendered box at
    // all to animate) starts at opacity 0.
    const initialOpacity = await page.evaluate(() => {
      const c = document.querySelector("met-card") as HTMLElement;
      return Number(c.style.opacity || getComputedStyle(c).opacity);
    });
    expect(initialOpacity).toBeLessThan(1);

    await expect
      .poll(async () =>
        page.evaluate(() => {
          const c = document.querySelector("met-card") as HTMLElement;
          return Number(getComputedStyle(c).opacity);
        }),
      )
      .toBeGreaterThan(0.95);
  });

  test("stagger delay follows the FINAL sorted order, not authored order", async ({
    page,
  }) => {
    await mountGrid(
      page,
      {
        columns: "1",
        sort: "asc",
        "sort-by": "priority",
        "sort-type": "number",
      },
      [
        {
          attrs: {
            title: "LastVisually",
            "data-priority": "2",
            "load-animation": "fade-up",
          },
        },
        {
          attrs: {
            title: "FirstVisually",
            "data-priority": "1",
            "load-animation": "fade-up",
          },
        },
      ],
    );
    // After the asc sort, "FirstVisually" (priority 1) is DOM/visual index
    // 0, and must therefore finish revealing no later than "LastVisually"
    // (index 1, stagger delay one step further out).
    const revealedAt = await page.evaluate(
      async (): Promise<{
        firstDone: number | null;
        lastDone: number | null;
      }> => {
        function opacityOf(title: string): number {
          const c = document.querySelector(
            `met-card[title="${title}"]`,
          ) as HTMLElement;
          return Number(getComputedStyle(c).opacity);
        }
        const start = performance.now();
        let firstDone: number | null = null;
        let lastDone: number | null = null;
        await new Promise<void>((resolve) => {
          const check = () => {
            if (firstDone === null && opacityOf("FirstVisually") > 0.95) {
              firstDone = performance.now() - start;
            }
            if (lastDone === null && opacityOf("LastVisually") > 0.95) {
              lastDone = performance.now() - start;
            }
            if (firstDone !== null && lastDone !== null) {
              resolve();
            } else if (performance.now() - start > 2000) {
              resolve();
            } else {
              requestAnimationFrame(check);
            }
          };
          requestAnimationFrame(check);
        });
        return { firstDone, lastDone };
      },
    );
    expect(revealedAt.firstDone).not.toBeNull();
    expect(revealedAt.lastDone).not.toBeNull();
    expect(revealedAt.firstDone as number).toBeLessThan(
      revealedAt.lastDone as number,
    );
  });

  test("a resort that swaps two already-revealed cards' DOM indices never re-hides or replays their entrance animation", async ({
    page,
  }) => {
    await page.evaluate(() => {
      const grid = document.createElement("met-card-grid");
      grid.setAttribute("sort", "none");
      grid.id = "g-replay";
      for (const [title, priority] of [
        ["A", "1"],
        ["B", "2"],
      ]) {
        const card = document.createElement("met-card");
        card.setAttribute("title", title);
        card.setAttribute("load-animation", "fade-up");
        card.setAttribute("data-priority", priority);
        grid.appendChild(card);
      }
      document.querySelector("#host")?.appendChild(grid);
    });
    await page.waitForFunction(
      () => customElements.get("met-card") !== undefined,
    );

    async function opacities() {
      return page.evaluate(() =>
        Array.from(document.querySelectorAll("met-card")).map((c) =>
          Number(getComputedStyle(c as HTMLElement).opacity),
        ),
      );
    }

    await expect
      .poll(async () => {
        const values = await opacities();
        return values.every((v) => v > 0.95);
      })
      .toBe(true);

    // Resort (asc -> desc), physically swapping both cards' DOM order -
    // this changes both cards' own stagger delay via
    // useCardGridCoordination, which must NOT replay their already-
    // completed entrance animation.
    await page.evaluate(() => {
      const grid = document.querySelector("#g-replay") as HTMLElement;
      grid.setAttribute("sort", "desc");
      grid.setAttribute("sort-by", "priority");
      grid.setAttribute("sort-type", "number");
    });

    // Sample repeatedly across a window that would easily catch a replay
    // (which re-applies opacity 0 synchronously, then re-animates over
    // ~0.5s) - opacity must never dip below the fully-revealed threshold.
    for (let i = 0; i < 10; i++) {
      const values = await opacities();
      for (const v of values) {
        expect(v).toBeGreaterThan(0.95);
      }
      await page.waitForTimeout(30);
    }
  });

  test("Motion's own animation and its inline opacity/transform are both released once the entrance reveal completes, leaving nothing to fight a later CSS :hover rule over the same properties", async ({
    page,
  }) => {
    await mountGrid(page, {}, [
      {
        attrs: {
          title: "A",
          "load-animation": "fade-up",
          "hover-effect": "lift",
        },
      },
    ]);
    await expect
      .poll(async () =>
        page.evaluate(() => {
          const c = document.querySelector("met-card") as HTMLElement;
          return Number(getComputedStyle(c).opacity);
        }),
      )
      .toBeGreaterThan(0.95);
    // Give the `.finished` promise's own cleanup a moment to run, and
    // any ordinary CSS *transition* the cleanup's own removeProperty()
    // calls may separately trigger (`:host`'s own `transition: transform
    // ..., box-shadow ...` rule - a normal, harmless, self-terminating
    // CSSTransition, unrelated to the WAAPI reveal animation this test
    // actually cares about) time to finish and remove itself too.
    await page.waitForTimeout(400);

    const state = await page.evaluate(() => {
      const c = document.querySelector("met-card") as HTMLElement;
      return {
        liveAnimationCount: c.getAnimations().length,
        inlineStyle: c.getAttribute("style") ?? "",
      };
    });
    expect(state.liveAnimationCount).toBe(0);
    expect(state.inlineStyle).not.toContain("opacity");
    expect(state.inlineStyle).not.toContain("transform");
  });

  test("hover-effect=lift genuinely moves the card once a fade-up entrance has fully completed, and returns to baseline once the mouse leaves", async ({
    page,
  }) => {
    // Root-caused (real-browser investigation, not assumed) rather than
    // accepted as an environment limitation: Card.css used to gate this
    // effect with a compound selector combining `:host()`, an attribute
    // selector, AND `:hover` together
    // (`:host([data-resolved-hover-effect~="lift"]):hover`) - confirmed,
    // via a minimal custom element carrying none of this project's own
    // CSS, that this exact compound shape never matches in this engine
    // regardless of ordering, even though `:host(:hover)` alone and a
    // plain `[attr]:hover` both work correctly on their own. Card.css now
    // decouples the attribute check (a separate, `:hover`-free
    // `:host([attr])` rule setting a `--met-card-hover-*-enabled` custom
    // property) from the actual `:hover`-conditioned rule (a plain
    // `:host(:hover)` multiplying by that property) - see that file's
    // own comment for the full mechanism. This test proves the actual
    // visible behavior end to end, not a proxy for it.
    await mountGrid(page, {}, [
      {
        attrs: {
          title: "A",
          "load-animation": "fade-up",
          "hover-effect": "lift",
        },
      },
    ]);
    const card = page.locator("met-card").first();

    // Wait for the entrance reveal AND Motion's own cleanup to fully
    // finish (same "ready" gate as the Motion-cleanup test above) before
    // ever touching hover - a still-live WAAPI animation would otherwise
    // outrank the CSS :hover rule this test cares about.
    await expect
      .poll(async () =>
        card.evaluate((c) => Number(getComputedStyle(c).opacity)),
      )
      .toBeGreaterThan(0.95);
    await expect
      .poll(async () => card.evaluate((c) => c.getAnimations().length))
      .toBe(0);

    // The card's vertical offset in px: the last value of its computed
    // matrix (translateY(-4px) is matrix(1, 0, 0, 1, 0, -4)), 0 for "none".
    // Compared as a number, never as the transform string: the moment a
    // transition starts from "none", the computed value already reads
    // "matrix(1, 0, 0, 1, 0, 0)" - different text, still no lift.
    const offsetY = () =>
      card.evaluate((c) => {
        const t = getComputedStyle(c).transform;
        return t === "none" ? 0 : new DOMMatrixReadOnly(t).m42;
      });
    const baseline = await card.evaluate((c) => getComputedStyle(c).transform);
    expect(["none", "matrix(1, 0, 0, 1, 0, 0)"]).toContain(baseline);
    expect(await offsetY()).toBeCloseTo(0, 3);

    await card.hover();
    await expect.poll(offsetY).toBeLessThan(0);

    await page.mouse.move(0, 0);
    await expect.poll(offsetY).toBeCloseTo(0, 3);
  });

  test("hover-effect=zoom genuinely scales the card's own image on hover, and reverts once the mouse leaves", async ({
    page,
  }) => {
    await mountGrid(page, {}, [
      { attrs: { title: "A", image: IMG, "hover-effect": "zoom" } },
    ]);

    async function imageTransform(): Promise<string> {
      return page.evaluate(() => {
        const card = document.querySelector("met-card") as HTMLElement;
        const image = card.shadowRoot?.querySelector(
          '[part~="image"]',
        ) as HTMLElement;
        return getComputedStyle(image).transform;
      });
    }

    const baseline = await imageTransform();

    await page.locator("met-card").first().hover();
    await expect.poll(imageTransform).not.toBe(baseline);

    await page.mouse.move(0, 0);
    await expect.poll(imageTransform).toBe(baseline);
  });

  async function cardBoxShadow(page: Page): Promise<string> {
    return page.evaluate(() => {
      const card = document.querySelector("met-card") as HTMLElement;
      return getComputedStyle(card).boxShadow;
    });
  }

  /**
   * `:host`'s own `transition: ..., box-shadow ...` means a box-shadow
   * read taken too soon after mount (or too soon after a real style
   * change) can land mid-CSS-transition, not the settled value - `poll`
   * here waits for two consecutive reads to agree, proving the
   * transition has actually finished, rather than a fixed guessed delay.
   */
  async function stableCardBoxShadow(page: Page): Promise<string> {
    // Let the hover transition run out (finite animations only - shadow
    // trees included), then confirm the value holds.
    await page.evaluate(() =>
      Promise.all(
        document
          .getAnimations()
          .filter((a) => a.effect?.getComputedTiming().endTime !== Infinity)
          .map((a) => a.finished.catch(() => undefined)),
      ),
    );
    let previous: string | null = null;
    await expect
      .poll(
        async () => {
          const current = await cardBoxShadow(page);
          const stable = current === previous;
          previous = current;
          return stable;
        },
        { intervals: [50] },
      )
      .toBe(true);
    return cardBoxShadow(page);
  }

  test("a flush-variant card with hover-effect=lift keeps its own preset shadow while hovered, not just the hover glow ring", async ({
    page,
  }) => {
    await mountGrid(page, {}, [
      { attrs: { title: "A", variant: "flush", "hover-effect": "lift" } },
    ]);
    // Flush's own preset shadow default (Card.css) has a distinctive
    // "8px 24px" blur/spread pair - present before hover, and must
    // remain present (composed, not replaced) while hovering.
    const before = await stableCardBoxShadow(page);
    expect(before).toContain("8px 24px");

    await page.locator("met-card").first().hover();
    const during = await stableCardBoxShadow(page);
    expect(during).toContain("8px 24px");
  });

  test("an inset-variant card with hover-effect=lift keeps its own preset shadow while hovered", async ({
    page,
  }) => {
    await mountGrid(page, {}, [
      { attrs: { title: "A", variant: "inset", "hover-effect": "lift" } },
    ]);
    // Inset's own preset shadow default has a distinctive "4px 12px"
    // blur/spread pair.
    const before = await stableCardBoxShadow(page);
    expect(before).toContain("4px 12px");

    await page.locator("met-card").first().hover();
    const during = await stableCardBoxShadow(page);
    expect(during).toContain("4px 12px");
  });

  test("an explicit shadow=strong survives lift+zoom hover unreplaced", async ({
    page,
  }) => {
    await mountGrid(page, {}, [
      {
        attrs: {
          title: "A",
          shadow: "strong",
          "hover-effect": "lift zoom",
        },
      },
    ]);
    // shared/shadowPresets.ts's own "strong" preset has a distinctive
    // "16px 40px" blur/spread pair.
    const before = await stableCardBoxShadow(page);
    expect(before).toContain("16px 40px");

    await page.locator("met-card").first().hover();
    const during = await stableCardBoxShadow(page);
    expect(during).toContain("16px 40px");
  });

  test("a card with a preset shadow but no hover-effect at all is not touched by hovering", async ({
    page,
  }) => {
    await mountGrid(page, {}, [{ attrs: { title: "A", variant: "flush" } }]);
    const before = await stableCardBoxShadow(page);
    expect(before).toContain("8px 24px");

    await page.locator("met-card").first().hover();
    const during = await stableCardBoxShadow(page);
    expect(during).toContain("8px 24px");
  });

  test("hover-effect=glow composes its ring with the existing shadow instead of replacing it", async ({
    page,
  }) => {
    await mountGrid(page, {}, [
      { attrs: { title: "A", variant: "flush", "hover-effect": "glow" } },
    ]);
    const before = await stableCardBoxShadow(page);
    expect(before).toContain("8px 24px");
    // The glow ring itself is inert (0 spread, fully transparent) until
    // hovered.
    expect(before).not.toContain("3px");

    await page.locator("met-card").first().hover();
    const during = await stableCardBoxShadow(page);
    // The flush preset shadow is still present (composed, not replaced)...
    expect(during).toContain("8px 24px");
    // ...AND the glow ring's own 3px spread is now also present.
    expect(during).toContain("3px");
  });
});

test.describe("CardSection real-browser fixes (::slotted, unlabeled metadata, empty heading)", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/card-grid.html");
  });

  test("a metadata section with no label lets its value use the full row width, not just the label column", async ({
    page,
  }) => {
    await mountGrid(page, {}, [
      {
        attrs: { title: "A" },
        sections: [
          {
            attrs: { variant: "metadata" },
            html: "A long value with no label at all.",
          },
        ],
      },
    ]);
    const widths = await page.evaluate(() => {
      const section = document.querySelector("met-card-section") as HTMLElement;
      const sectionRect = section.shadowRoot
        ?.querySelector('[part="section"]')
        ?.getBoundingClientRect();
      const valueRect = section.shadowRoot
        ?.querySelector('[part="value"]')
        ?.getBoundingClientRect();
      return { section: sectionRect?.width, value: valueRect?.width };
    });
    // The value column must use (approximately) the section's own full
    // width - not be squeezed into just the 90px label column, which is
    // what a stray two-column grid-template-columns would otherwise do
    // once the label element itself is genuinely absent (no label prop).
    expect(widths.value).toBeGreaterThan(200);
    expect(widths.value).toBeCloseTo(widths.section ?? 0, 0);
  });

  test("a labeled metadata section still keeps its narrow label column (unaffected by the unlabeled fix)", async ({
    page,
  }) => {
    await mountGrid(page, {}, [
      {
        attrs: { title: "A" },
        sections: [
          {
            attrs: { variant: "metadata", label: "Place" },
            html: "Some value",
          },
        ],
      },
    ]);
    const widths = await page.evaluate(() => {
      const section = document.querySelector("met-card-section") as HTMLElement;
      const labelRect = section.shadowRoot
        ?.querySelector('[part="label"]')
        ?.getBoundingClientRect();
      return labelRect?.width;
    });
    // Still the ~90px default label column - well under the full section
    // width.
    expect(widths).toBeLessThan(150);
  });

  test("a real DokuWiki-shaped slotted <p> metadata value inherits the compact metadata font-size, not the page's own competing global paragraph style", async ({
    page,
  }) => {
    // Mimics a real DokuWiki page's own global typography (injected by
    // action.php independently of this component), which declares an
    // explicit font-size directly on `p` - exactly the kind of rule that
    // beats plain shadow-DOM inheritance for a slotted light-DOM element.
    await page.addStyleTag({ content: "p { font-size: 1rem; }" });
    await mountGrid(page, {}, [
      {
        attrs: { title: "A" },
        sections: [
          {
            attrs: { variant: "metadata", label: "Place" },
            html: "<p>University of Oklahoma, USA</p>",
          },
        ],
      },
    ]);
    const fontSizes = await page.evaluate(() => {
      const section = document.querySelector("met-card-section") as HTMLElement;
      const label = section.shadowRoot?.querySelector(
        '[part="label"]',
      ) as HTMLElement;
      const p = section.querySelector("p") as HTMLElement;
      return {
        label: getComputedStyle(label).fontSize,
        value: getComputedStyle(p).fontSize,
      };
    });
    // 0.875rem at the default 16px root font-size - the metadata
    // section's own compact scale, not the page's competing 1rem
    // paragraph style - and the label/value use the identical size.
    expect(fontSizes.value).toBe("14px");
    expect(fontSizes.value).toBe(fontSizes.label);
  });

  test("slotted flow content's first/last child margins are collapsed via ::slotted, and lists get their intended indent", async ({
    page,
  }) => {
    await mountGrid(page, {}, [
      {
        attrs: { title: "A" },
        sections: [
          {
            html: "<p>First.</p><ul><li>One</li></ul><p>Last.</p>",
          },
        ],
      },
    ]);
    const info = await page.evaluate(() => {
      const section = document.querySelector("met-card-section") as HTMLElement;
      const firstP = section.querySelector("p") as HTMLElement;
      const ps = section.querySelectorAll("p");
      const lastP = ps[ps.length - 1] as HTMLElement;
      const ul = section.querySelector("ul") as HTMLElement;
      return {
        firstMarginTop: getComputedStyle(firstP).marginTop,
        lastMarginBottom: getComputedStyle(lastP).marginBottom,
        ulPaddingInlineStart: getComputedStyle(ul).paddingInlineStart,
      };
    });
    // Before the ::slotted() fix, these plain descendant selectors never
    // matched slotted light-DOM content at all - margins/list styling
    // silently depended entirely on page-global CSS instead.
    expect(info.firstMarginTop).toBe("0px");
    expect(info.lastMarginBottom).toBe("0px");
    expect(info.ulPaddingInlineStart).not.toBe("0px");
  });

  test("a card with no title at all renders no empty heading element, but the header track still exists for alignment", async ({
    page,
  }) => {
    await mountGrid(page, {}, [
      { attrs: {}, sections: [{ html: "Section only, no title." }] },
      { attrs: { title: "Has a title" }, sections: [{ html: "x" }] },
    ]);
    const info = await page.evaluate(() => {
      const cards = Array.from(document.querySelectorAll("met-card"));
      return cards.map((c) => {
        const header = c.shadowRoot?.querySelector('[part="header"]');
        const heading = header?.querySelector(
          "h1, h2, h3, h4, h5, h6",
        ) as HTMLElement | null;
        return {
          headerExists: !!header,
          headingExists: !!heading,
          headingText: heading?.textContent ?? null,
        };
      });
    });
    expect(info[0].headerExists).toBe(true);
    expect(info[0].headingExists).toBe(false);
    expect(info[1].headingExists).toBe(true);
    expect(info[1].headingText).toBe("Has a title");
  });

  test("a Card nested inside a CardSection's own flow content (not a direct grid child) does not bind to the outer grid's media-track broadcast", async ({
    page,
  }) => {
    // The outer grid's own only DIRECT card has an image, so its
    // hasMedia broadcast is true - but the INNER card, nested inside the
    // outer card's own CardSection flow content, is not one of the outer
    // grid's direct items at all (CardGrid.element.ts's #directCards()
    // only ever counts Array.from(this.children)) and must not receive
    // that outer broadcast merely because host.closest("met-card-grid")
    // would otherwise find it several levels up.
    await mountGrid(page, {}, [
      {
        attrs: { title: "Outer", image: IMG },
        sections: [
          {
            html: '<met-card title="Inner"><met-card-section>nested</met-card-section></met-card>',
          },
        ],
      },
    ]);
    await page.waitForFunction(() =>
      Array.from(document.querySelectorAll("met-card")).every(
        (c) => c.shadowRoot?.querySelector('[part="header"]') != null,
      ),
    );
    const innerHasMediaPlaceholder = await page.evaluate(() => {
      const inner = document.querySelector(
        'met-card[title="Inner"]',
      ) as HTMLElement;
      return inner.shadowRoot?.querySelector('[part="media"]') != null;
    });
    expect(innerHasMediaPlaceholder).toBe(false);
  });
});

test.describe("CardSection variant cascade correctness against competing page-global typography", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/card-grid.html");
  });

  test("emphasis: a real slotted <p> reaches the emphasis semibold weight even against a competing page p{font-weight:400} rule", async ({
    page,
  }) => {
    // Mimics a real DokuWiki page's own global typography, which commonly
    // declares an explicit font-weight directly on `p` - exactly the kind
    // of rule that would otherwise beat plain shadow-DOM inheritance for
    // a slotted light-DOM element (same class of bug as the metadata
    // font-size fix).
    await page.addStyleTag({ content: "p { font-weight: 400; }" });
    await mountGrid(page, {}, [
      {
        attrs: { title: "A" },
        sections: [
          {
            attrs: { variant: "emphasis" },
            html: "<p>Core Objectives:</p>",
          },
        ],
      },
    ]);
    const weight = await page.evaluate(() => {
      const section = document.querySelector("met-card-section") as HTMLElement;
      const p = section.querySelector("p") as HTMLElement;
      return getComputedStyle(p).fontWeight;
    });
    expect(weight).toBe("600");
  });

  test("default: the same competing page CSS leaves an ordinary CardSection's slotted <p> at its own regular weight, never emphasized", async ({
    page,
  }) => {
    await page.addStyleTag({ content: "p { font-weight: 400; }" });
    await mountGrid(page, {}, [
      {
        attrs: { title: "A" },
        sections: [{ html: "<p>Ordinary prose.</p>" }],
      },
    ]);
    const weight = await page.evaluate(() => {
      const section = document.querySelector("met-card-section") as HTMLElement;
      const p = section.querySelector("p") as HTMLElement;
      return getComputedStyle(p).fontWeight;
    });
    expect(weight).toBe("400");
  });

  test("outer first/last margin normalization survives a competing page p{margin} rule, without wiping margins BETWEEN multiple slotted children", async ({
    page,
  }) => {
    await page.addStyleTag({ content: "p { margin: 1em 0; }" });
    await mountGrid(page, {}, [
      {
        attrs: { title: "A" },
        sections: [{ html: "<p>First.</p><p>Middle.</p><p>Last.</p>" }],
      },
    ]);
    const margins = await page.evaluate(() => {
      const section = document.querySelector("met-card-section") as HTMLElement;
      return Array.from(section.querySelectorAll("p")).map((p) => ({
        top: getComputedStyle(p).marginTop,
        bottom: getComputedStyle(p).marginBottom,
      }));
    });
    // Only the OUTER edges are normalized...
    expect(margins[0].top).toBe("0px");
    expect(margins[2].bottom).toBe("0px");
    // ...every other edge - including the spacing BETWEEN the three
    // paragraphs - is left exactly as the page's own competing CSS
    // renders it (1em = 16px at the default root font-size), never
    // wiped out as a side effect of the outer-edge fix.
    expect(margins[0].bottom).toBe("16px");
    expect(margins[1].top).toBe("16px");
    expect(margins[1].bottom).toBe("16px");
    expect(margins[2].top).toBe("16px");
  });
});

test.describe("Card header-link accessible name (grid-reserved media / decorative images)", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/card-grid.html");
  });

  test("href + title -> link exists and has the expected accessible name", async ({
    page,
  }) => {
    await mountGrid(page, {}, [
      { attrs: { href: "https://example.com/", title: "A Card" } },
    ]);
    await expect(page.getByRole("link", { name: "A Card" })).toHaveCount(1);
  });

  test("href + non-decorative image with meaningful alt, no title/subtitle -> link exists and is named by the image", async ({
    page,
  }) => {
    await mountGrid(page, {}, [
      {
        attrs: {
          href: "https://example.com/",
          image: IMG,
          alt: "A meaningful description",
        },
      },
    ]);
    await expect(
      page.getByRole("link", { name: "A meaningful description" }),
    ).toHaveCount(1);
  });

  test("href + no title/subtitle/image -> no empty header link", async ({
    page,
  }) => {
    await mountGrid(page, {}, [
      {
        attrs: { href: "https://example.com/" },
        sections: [{ html: "<p>Just a section.</p>" }],
      },
    ]);
    await expect(page.getByRole("link")).toHaveCount(0);
  });

  test("href + media track reserved only because another grid card has an image -> no empty header link", async ({
    page,
  }) => {
    // The first card's own real image makes the grid broadcast
    // hasMedia=true - the second card (no image of its own) receives an
    // empty, reserved media placeholder purely for row alignment. That
    // placeholder must never count as accessible link content for the
    // second card's own href.
    await mountGrid(page, {}, [
      { attrs: { title: "Has image", image: IMG, alt: "x" } },
      {
        attrs: { href: "https://example.com/" },
        sections: [{ html: "<p>No media of its own.</p>" }],
      },
    ]);
    await expect(page.getByRole("link")).toHaveCount(0);
  });

  test("href + decorative image + no title/subtitle -> no unnamed header link", async ({
    page,
  }) => {
    await mountGrid(page, {}, [
      {
        attrs: { href: "https://example.com/", image: IMG, decorative: "" },
        sections: [{ html: "<p>Section only.</p>" }],
      },
    ]);
    await expect(page.getByRole("link")).toHaveCount(0);
  });

  test("href + decorative image + title -> link exists and is named by the title", async ({
    page,
  }) => {
    await mountGrid(page, {}, [
      {
        attrs: {
          href: "https://example.com/",
          image: IMG,
          decorative: "",
          title: "Titled Card",
        },
      },
    ]);
    await expect(page.getByRole("link", { name: "Titled Card" })).toHaveCount(
      1,
    );
  });
});

test.describe("Card title-size (generic CSS font-size passthrough)", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/card-grid.html");
  });

  async function titleFontSize(page: Page): Promise<string> {
    return page.evaluate(() => {
      const card = document.querySelector("met-card") as HTMLElement;
      const title = card.shadowRoot?.querySelector(
        ".met-card__title",
      ) as HTMLElement;
      return getComputedStyle(title).fontSize;
    });
  }

  test("default Card title still uses the existing 1.0625rem default (17px at the default root size) - unchanged by this feature", async ({
    page,
  }) => {
    await mountGrid(page, {}, [{ attrs: { title: "A" } }]);
    expect(await titleFontSize(page)).toBe("17px");
  });

  test('title-size="1.25rem" works', async ({ page }) => {
    await mountGrid(page, {}, [
      { attrs: { title: "A", "title-size": "1.25rem" } },
    ]);
    expect(await titleFontSize(page)).toBe("20px");
  });

  test('another valid unit such as title-size="20px" works', async ({
    page,
  }) => {
    await mountGrid(page, {}, [
      { attrs: { title: "A", "title-size": "20px" } },
    ]);
    expect(await titleFontSize(page)).toBe("20px");
  });

  test('card-defaults=\'{"titleSize":"1.25rem"}\' applies to child Cards', async ({
    page,
  }) => {
    await mountGrid(
      page,
      { "card-defaults": JSON.stringify({ titleSize: "1.25rem" }) },
      [{ attrs: { title: "A" } }],
    );
    expect(await titleFontSize(page)).toBe("20px");
  });

  test("an explicit child title-size overrides the grid's card-defaults", async ({
    page,
  }) => {
    await mountGrid(
      page,
      { "card-defaults": JSON.stringify({ titleSize: "1.25rem" }) },
      [{ attrs: { title: "A", "title-size": "16px" } }],
    );
    expect(await titleFontSize(page)).toBe("16px");
  });
});

test.describe("CardGrid fill-width (auto-fit vs auto-fill unused-track behavior)", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/card-grid.html");
  });

  async function cardWidths(page: Page): Promise<number[]> {
    return page.evaluate(() =>
      Array.from(document.querySelectorAll("met-card")).map(
        (card) => card.getBoundingClientRect().width,
      ),
    );
  }

  async function hostWidth(page: Page): Promise<number> {
    return page.evaluate(
      () =>
        (document.getElementById("host") as HTMLElement).getBoundingClientRect()
          .width,
    );
  }

  test("default/omitted fill-width still expands two cards in a 3-column-capable grid (unchanged existing behavior)", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1400, height: 900 });
    await mountGrid(
      page,
      { columns: "3", "min-card-width": "300", gap: "20" },
      [{ attrs: { title: "A" } }, { attrs: { title: "B" } }],
    );
    const widths = await cardWidths(page);
    const host = await hostWidth(page);
    // No fill-width attribute at all - the empty third track collapses
    // (auto-fit) and the two present cards expand to roughly half the
    // available width each.
    const expectedHalf = (host - 20) / 2;
    expect(Math.abs(widths[0] - expectedHalf)).toBeLessThan(2);
    expect(Math.abs(widths[1] - expectedHalf)).toBeLessThan(2);
  });

  test('fill-width="false" preserves the unused third track - real leftover horizontal space remains instead of the two cards stretching wider', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1400, height: 900 });
    await mountGrid(
      page,
      {
        columns: "3",
        "min-card-width": "300",
        gap: "20",
        "fill-width": "false",
      },
      [{ attrs: { title: "A" } }, { attrs: { title: "B" } }],
    );
    const widths = await cardWidths(page);
    const host = await hostWidth(page);
    const expectedThird = (host - 2 * 20) / 3;
    // The two rendered cards plus the gap between them leave roughly a
    // whole extra column-width of genuinely unused space - not absorbed
    // by either card.
    const usedWidth = widths[0] + 20 + widths[1];
    expect(host - usedWidth).toBeGreaterThan(expectedThird - 5);
  });

  test('fill-width="false" keeps the two cards at approximately one-third width each, not stretched to half', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1400, height: 900 });
    await mountGrid(
      page,
      {
        columns: "3",
        "min-card-width": "300",
        gap: "20",
        "fill-width": "false",
      },
      [{ attrs: { title: "A" } }, { attrs: { title: "B" } }],
    );
    const widths = await cardWidths(page);
    const host = await hostWidth(page);
    const expectedThird = (host - 2 * 20) / 3;
    expect(Math.abs(widths[0] - expectedThird)).toBeLessThan(2);
    expect(Math.abs(widths[1] - expectedThird)).toBeLessThan(2);
  });

  test("narrowing the grid still reduces the effective column count responsively, even with fill-width=false", async ({
    page,
  }) => {
    await mountGrid(
      page,
      {
        columns: "3",
        "min-card-width": "300",
        gap: "20",
        "fill-width": "false",
      },
      [
        { attrs: { title: "A" } },
        { attrs: { title: "B" } },
        { attrs: { title: "C" } },
      ],
    );

    await page.setViewportSize({ width: 1400, height: 900 });
    await page.waitForTimeout(50);
    const wideTops = await page.evaluate(() =>
      Array.from(document.querySelectorAll("met-card")).map(
        (c) => c.getBoundingClientRect().top,
      ),
    );
    expect(Math.abs(wideTops[0] - wideTops[1])).toBeLessThan(2);
    expect(Math.abs(wideTops[1] - wideTops[2])).toBeLessThan(2);

    // At 500px with a 300px floor, at most one column fits - every card
    // must stack into its own row, still responsively, despite
    // fill-width=false's unused-track preservation at the wider size
    // above.
    await page.setViewportSize({ width: 500, height: 900 });
    await page.waitForTimeout(50);
    const narrowTops = await page.evaluate(() =>
      Array.from(document.querySelectorAll("met-card")).map(
        (c) => c.getBoundingClientRect().top,
      ),
    );
    expect(narrowTops[1]).toBeGreaterThan(narrowTops[0]);
    expect(narrowTops[2]).toBeGreaterThan(narrowTops[1]);
  });

  test('explicitly setting fill-width="true" matches the existing default behavior', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1400, height: 900 });
    await mountGrid(
      page,
      {
        columns: "3",
        "min-card-width": "300",
        gap: "20",
        "fill-width": "true",
      },
      [{ attrs: { title: "A" } }, { attrs: { title: "B" } }],
    );
    const widths = await cardWidths(page);
    const host = await hostWidth(page);
    const expectedHalf = (host - 20) / 2;
    expect(Math.abs(widths[0] - expectedHalf)).toBeLessThan(2);
    expect(Math.abs(widths[1] - expectedHalf)).toBeLessThan(2);
  });
});
