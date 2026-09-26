import { expect, test } from "@playwright/test";

/**
 * Phase 0 proof-of-concept spike for the met-card-grid/met-card/
 * met-card-section architecture (see the approved implementation plan).
 * Proves, in a real browser, that CSS Grid `subgrid` genuinely aligns
 * corresponding tracks across sibling custom elements through a Shadow
 * DOM boundary - including through a nested subgrid link wrapper (the
 * real Card's media+header-as-one-link structure when `href` is set) -
 * entirely via CSS, with zero JS height measurement. This is a throwaway
 * fixture (`sg-grid`/`sg-card`, not the real met-components), kept only
 * as a standing regression once the real components exist; do not expand
 * it into a parallel component system.
 */

async function rectOf(page: import("@playwright/test").Page, selector: string) {
  return page.evaluate((sel) => {
    const [hostSel, partSel] = sel.split("::part::");
    const host = document.querySelector(hostSel) as HTMLElement;
    const el = partSel
      ? (host.shadowRoot?.querySelector(`[part="${partSel}"]`) as HTMLElement)
      : host;
    const r = el.getBoundingClientRect();
    return { top: r.top, bottom: r.bottom, left: r.left, right: r.right };
  }, selector);
}

test.describe("subgrid + Shadow DOM composition proof", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/subgrid-card-proof.html");
  });

  test("media/header align across a row despite unequal content, through the nested-subgrid link wrapper and for a plain (no-href) sibling alike", async ({
    page,
  }) => {
    const headerA = await rectOf(page, "#a::part::header");
    const headerB = await rectOf(page, "#b::part::header");
    const headerC = await rectOf(page, "#c::part::header");
    // #b has a 3-line header (no href, flat siblings); #a/#c have 1-line
    // headers wrapped in the nested-subgrid <a part="header-link">. All
    // three must still start their header track at the identical offset.
    expect(headerA.top).toBeCloseTo(headerB.top, 0);
    expect(headerA.top).toBeCloseTo(headerC.top, 0);

    const mediaA = await rectOf(page, "#a::part::media");
    const mediaB = await rectOf(page, "#b::part::media");
    expect(mediaA.top).toBeCloseTo(mediaB.top, 0);
  });

  test("the link wrapper inherits exactly its own two tracks (media+header), not the whole row", async ({
    page,
  }) => {
    const linkRect = await rectOf(page, "#a::part::header-link");
    const mediaRect = await rectOf(page, "#a::part::media");
    const headerRect = await rectOf(page, "#a::part::header");
    // The link wrapper's box must start at media's top and end at header's
    // bottom - not extend down into the section tracks below it.
    expect(linkRect.top).toBeCloseTo(mediaRect.top, 0);
    expect(linkRect.bottom).toBeCloseTo(headerRect.bottom, 0);

    const section0Rect = await rectOf(page, "#a::part::section");
    expect(linkRect.bottom).toBeLessThanOrEqual(section0Rect.top + 0.5);
  });

  test("a second visual row (separate <sg-grid>) does not share row 1's tracks", async ({
    page,
  }) => {
    const headerRow1 = await rectOf(page, "#a::part::header");
    const headerRow2 = await rectOf(page, "#d::part::header");
    expect(headerRow2.top).toBeGreaterThan(headerRow1.bottom - 1);
  });

  test("slotted content genuinely participates in track sizing - a long section-0 value grows the whole row's shared track (every card in that row, not just the long one), and does not affect an unrelated row's own track", async ({
    page,
  }) => {
    // #c's section-0 has much longer text than #a's/#b's. Because the
    // section-0 track is genuinely SHARED across the row via subgrid, the
    // whole row's track grows to fit it - meaning #a's and #b's section-0
    // boxes end up the same (larger) height as #c's, not smaller. That
    // shared growth is the proof slotted content is really sized through
    // the shadow boundary, not just visually clipped inside its own card.
    const section0A = await rectOf(page, "#a::part::section");
    const section0B = await rectOf(page, "#b::part::section");
    const section0C = await page.evaluate(() => {
      const host = document.querySelector("#c") as HTMLElement;
      const section = host.shadowRoot?.querySelector('[part="section"]');
      const r = (section as HTMLElement).getBoundingClientRect();
      return { top: r.top, bottom: r.bottom };
    });
    const heightA = section0A.bottom - section0A.top;
    const heightB = section0B.bottom - section0B.top;
    const heightC = section0C.bottom - section0C.top;
    expect(section0A.top).toBeCloseTo(section0C.top, 0);
    expect(heightA).toBeCloseTo(heightC, 0);
    expect(heightB).toBeCloseTo(heightC, 0);

    // Row 2 (#d, a separate <sg-grid>) has short content and must NOT be
    // stretched by row 1's long content - proves per-row scoping extends
    // to slotted-content-driven track sizing too, not just static geometry.
    const section0D = await rectOf(page, "#d::part::section");
    const heightD = section0D.bottom - section0D.top;
    expect(heightD).toBeLessThan(heightC);
  });

  test("a focusable element inside a slotted section is reachable via Tab in DOM order (Shadow DOM/slot composition doesn't disturb focus order)", async ({
    page,
  }) => {
    await page.locator("body").click();
    // Tab forward until the known focusable node inside #a's slotted
    // section-1 content is reached, bounded so a real regression fails
    // fast instead of hanging.
    let reached = false;
    for (let i = 0; i < 20; i++) {
      await page.keyboard.press("Tab");
      const isFocused = await page.evaluate(
        () => document.activeElement?.id === "a-focusable",
      );
      if (isFocused) {
        reached = true;
        break;
      }
    }
    expect(reached).toBe(true);
  });

  test("mismatched section counts (2-track vs 4-track cards in one row) share the same total span and never overlap", async ({
    page,
  }) => {
    const eRect = await rectOf(page, "#e");
    const fRect = await rectOf(page, "#f");
    // Both cards occupy the same overall vertical extent (same grid-row
    // span) even though #f only renders one section wrapper.
    expect(eRect.bottom).toBeCloseTo(fRect.bottom, 0);
    expect(eRect.top).toBeCloseTo(fRect.top, 0);

    // #f truly has no section-1 wrapper in its shadow tree at all - the
    // "no fabricated placeholder" rule, not just an empty one.
    const fSectionCount = await page.evaluate(() => {
      const host = document.querySelector("#f") as HTMLElement;
      return host.shadowRoot?.querySelectorAll('[part="section"]').length;
    });
    expect(fSectionCount).toBe(1);

    // No overlap: card e and card f are grid siblings side by side, not
    // stacked - their row ranges coincide, not their column ranges.
    expect(eRect.right).toBeLessThanOrEqual(fRect.left + 1);
  });

  test("the parent structural grid's row-gap stays zero - no gap leaks between a card's own internal tracks", async ({
    page,
  }) => {
    const headerB = await rectOf(page, "#b::part::header");
    const section0B = await rectOf(page, "#b::part::section");
    // Adjacent internal tracks (header -> section-0) must be contiguous,
    // not separated by the structural grid's row-gap (fixture sets
    // row-gap: 0 on <sg-grid> itself - this asserts that choice is load-
    // bearing, not incidental).
    expect(section0B.top - headerB.bottom).toBeLessThan(1);
  });
});
