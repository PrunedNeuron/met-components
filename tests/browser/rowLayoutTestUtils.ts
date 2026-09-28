import type { Page } from "@playwright/test";

/**
 * Waits for `layout="row"`'s balanced-row algorithm
 * (`shared/useRowBalanceLayout.ts`) to actually reach its fixed point,
 * instead of a fixed `page.waitForTimeout(...)`.
 *
 * A fixed timeout is a real source of test flakiness here: the algorithm's
 * first pass (before any item has been measured) starts from a plain
 * aspect-ratio split, which is usually wrong once a caption or a real
 * slotted-child ratio update lands - correcting that takes one or more
 * further measure/solve passes, each round-tripping through a `<li>`'s
 * `ResizeObserver` (crossing into a slotted `<met-figure>` child's own
 * separate Shadow DOM for the slotted-composition case) and a React
 * re-render. That round trip's actual wall-clock cost varies with machine
 * load in a way a single hardcoded millisecond guess can't reliably cover.
 *
 * Plain "rendered widths stopped changing for N frames" is not a safe
 * settle signal on its own: before a slotted child's real ratio is known
 * (still `NaN`, several frames wide - each one a real render this test can
 * observe), `useRowBalanceLayout.ts` solves a first pass from its
 * `DEFAULT_RATIO` fallback, producing an even, WRONG, but perfectly
 * *stable-looking* split - N unchanged frames in a row - well before the
 * real ratio lands and corrects it. Waiting on plain width-stability alone
 * reads that false plateau as "done" and returns stale (visibly wrong)
 * layout.
 *
 * This instead polls for the same real invariant the algorithm is
 * actually solving for - the balanced-row spec's own "every item's total
 * rendered height matches" (or, in the genuinely-narrow fallback, the
 * deliberate one-column stack) - and only then requires that to hold
 * steady for a few consecutive frames. The false equal-width plateau
 * above has grossly UNEQUAL heights (the whole reason it's wrong), so it
 * can never satisfy this condition by accident the way a pure
 * width-stability check can.
 *
 * `frameStability` is generous (default 6 consecutive frames meeting the
 * invariant) - cheap in wall-clock time once genuinely settled, and
 * tolerant of a stray extra ResizeObserver/re-render pass firing one
 * frame apart during real convergence. `maxFrames` is a hard cap (best-
 * effort bailout, not a silent pass) so a genuine non-convergence bug still
 * surfaces as a real assertion failure against whatever the last-read
 * layout was, rather than hanging the test indefinitely.
 */
export async function waitForStableRowLayout(
  page: Page,
  options: {
    /** CSS selector for each row item, evaluated inside the (possibly last) `<met-figure-grid>`'s own shadow root. */
    itemSelector?: string;
    /** Which `<met-figure-grid>` on the page to watch, when more than one is present - defaults to the most recently added. */
    gridIndex?: number;
    /** Max allowed spread between item heights to count as "balanced" (px) - matches this component's own real-browser-layout tolerance elsewhere in this suite. */
    heightTolerancePx?: number;
    frameStability?: number;
    maxFrames?: number;
  } = {},
): Promise<void> {
  const {
    itemSelector = ".met-figure-grid__item",
    gridIndex = -1,
    heightTolerancePx = 2,
    frameStability = 6,
    maxFrames = 300,
  } = options;

  await page.evaluate(
    ({
      itemSelector,
      gridIndex,
      heightTolerancePx,
      frameStability,
      maxFrames,
    }) => {
      return new Promise<void>((resolve) => {
        const grids = document.querySelectorAll("met-figure-grid");
        const grid = grids[
          gridIndex < 0 ? grids.length + gridIndex : gridIndex
        ] as HTMLElement | undefined;
        const root = grid?.shadowRoot;

        let stableFrames = 0;
        let lastSignature = "";
        let frame = 0;

        function check() {
          const gridEl = root?.querySelector(".met-figure-grid");
          const isStacked =
            gridEl?.classList.contains("met-figure-grid--row-stacked") ?? false;
          const items = Array.from(
            root?.querySelectorAll(itemSelector) ?? [],
          ) as HTMLElement[];
          const rects = items.map((el) => el.getBoundingClientRect());

          // The actual invariant `useRowBalanceLayout.ts` solves for -
          // every item's total rendered height matches (or, in the
          // deliberate narrow-container fallback, a one-column stack,
          // which carries no such constraint) - not just "nothing moved
          // this frame" (see this function's own header comment for why
          // that alone isn't safe here).
          const heights = rects.map((r) => r.height);
          const isBalanced =
            items.length === 0 ||
            isStacked ||
            Math.max(...heights) - Math.min(...heights) <= heightTolerancePx;

          // Rounded to a tenth of a pixel - real sub-pixel float noise
          // between otherwise-identical passes shouldn't reset the
          // stability counter.
          const signature = rects
            .map(
              (r) => `${Math.round(r.width * 10)}x${Math.round(r.height * 10)}`,
            )
            .join(",");

          if (isBalanced && signature !== "" && signature === lastSignature) {
            stableFrames++;
          } else {
            stableFrames = 0;
          }
          lastSignature = signature;
          frame++;

          if (stableFrames >= frameStability || frame >= maxFrames) {
            resolve();
            return;
          }
          requestAnimationFrame(check);
        }
        requestAnimationFrame(check);
      });
    },
    { itemSelector, gridIndex, heightTolerancePx, frameStability, maxFrames },
  );
}
