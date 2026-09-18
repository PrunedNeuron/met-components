import { expect, test } from "@playwright/test";

// Regression coverage for the captionMinWidth/media-width conflation bug:
// `captionMinWidth` widening the figure's reading column previously also
// stretched the media itself (the same box that resolved both widths),
// growing a deliberately narrow image toward the caption's floor instead
// of just widening the caption/figure assembly around it. See Figure.css's
// own `.met-figure__media` max-width/margin comment for the fix - the
// media is now capped at `width` independent of however wide the caption
// floor pushes `.met-figure`/`.met-figure-container`, and centered within
// the wider figure rather than stretched to match.
//
// jsdom can't render real CSS layout (min-width vs. max-width resolution,
// percentage widths against a chain of block boxes) - only a real browser
// exercises the actual geometry this bug lived in.

async function appendFigure(
  page: import("@playwright/test").Page,
  attrs: Record<string, string>,
  parentWidthPx?: number,
) {
  return page.evaluate(
    ({ attrs, parentWidthPx }) => {
      const wrapper = document.createElement("div");
      if (parentWidthPx !== undefined) {
        wrapper.style.width = `${parentWidthPx}px`;
        wrapper.style.boxSizing = "border-box";
      }
      const fig = document.createElement("met-figure");
      for (const [key, value] of Object.entries(attrs)) {
        fig.setAttribute(key, value);
      }
      wrapper.appendChild(fig);
      document.querySelector("main")?.appendChild(wrapper);
      return wrapper.getBoundingClientRect().width;
    },
    { attrs, parentWidthPx },
  );
}

async function measure(page: import("@playwright/test").Page) {
  await page.waitForFunction(
    () => customElements.get("met-figure") !== undefined,
  );
  await page.waitForTimeout(300);
  return page.evaluate(() => {
    const figs = Array.from(document.querySelectorAll("met-figure"));
    const fig = figs[figs.length - 1] as HTMLElement;
    const root = fig.shadowRoot;
    if (!root) throw new Error("no shadow root");
    const img = root.querySelector("img");
    const container = root.querySelector(".met-figure-container");
    const caption = root.querySelector(".met-figure__caption");
    if (!img || !container) throw new Error("missing img/container");
    return {
      imgWidth: img.getBoundingClientRect().width,
      containerWidth: container.getBoundingClientRect().width,
      captionWidth: caption?.getBoundingClientRect().width ?? 0,
    };
  });
}

const SRC =
  "data:image/svg+xml,%3Csvg xmlns=%27http://www.w3.org/2000/svg%27 width=%27450%27 height=%27300%27%3E%3Crect width=%27450%27 height=%27300%27 fill=%27%232f6feb%27/%3E%3C/svg%3E";

test("width=450 + captionMinWidth=600 with room to spare: the caption/container widens to 600, the image stays 450", async ({
  page,
}) => {
  await page.goto("/figure.html");
  await appendFigure(page, {
    src: SRC,
    width: "450",
    "caption-min-width": "600",
    title: "Figure (a)",
    caption: "Number concentration per unit volume.",
  });

  const { imgWidth, containerWidth } = await measure(page);
  expect(Math.abs(imgWidth - 450)).toBeLessThan(2);
  expect(Math.abs(containerWidth - 600)).toBeLessThan(2);
});

test("a parent narrower than captionMinWidth: everything shrinks responsively, no horizontal overflow, media never exceeds its own cap", async ({
  page,
}) => {
  await page.goto("/figure.html");
  const parentWidth = await appendFigure(
    page,
    {
      src: SRC,
      width: "450",
      "caption-min-width": "600",
      title: "Figure (a)",
      caption: "Number concentration per unit volume, a longer sentence.",
    },
    300,
  );

  const { imgWidth, containerWidth } = await measure(page);
  expect(containerWidth).toBeLessThanOrEqual(parentWidth + 1);
  expect(imgWidth).toBeLessThanOrEqual(Math.min(450, parentWidth) + 1);

  const overflowsX = await page.evaluate(
    () =>
      document.documentElement.scrollWidth >
      document.documentElement.clientWidth + 1,
  );
  expect(overflowsX).toBe(false);
});

test("captionMinWidth=0 disables the floor: the container tracks the image's own width", async ({
  page,
}) => {
  await page.goto("/figure.html");
  // width=90 - deliberately below the default 320px floor, so this
  // actually exercises the zero-disables-the-floor path: at width=450
  // (above the default), the container would land on ~450px regardless
  // of whether "0" genuinely disabled the floor or silently fell back to
  // the 320px default, since 320 < 450 either way.
  await appendFigure(page, {
    src: SRC,
    width: "90",
    "caption-min-width": "0",
    caption: "A full sentence, still comfortable to read regardless.",
  });

  const { imgWidth, containerWidth } = await measure(page);
  expect(Math.abs(imgWidth - 90)).toBeLessThan(2);
  expect(Math.abs(containerWidth - imgWidth)).toBeLessThan(2);
});

test("default captionMinWidth=320 widens a very narrow figure's caption without stretching its media to 320px", async ({
  page,
}) => {
  await page.goto("/figure.html");
  await appendFigure(page, {
    src: SRC,
    width: "90",
    caption: "A full sentence, still comfortable to read.",
  });

  const { imgWidth, containerWidth } = await measure(page);
  expect(Math.abs(imgWidth - 90)).toBeLessThan(2);
  expect(Math.abs(containerWidth - 320)).toBeLessThan(2);
});

// fit="original" (.met-figure--fit) intentionally renders at the image's
// own true pixel size rather than stretching to fill its box - but that
// size still has to respect the configured `width` cap, the same as
// every other fit mode. Its own .met-figure__media override used a bare
// `max-width: 100%` (relative to .met-figure, not the absolute `width`
// var), so once captionMinWidth pushed .met-figure past `width`, an
// intrinsically-sized image that would normally have been clamped down
// to `width` rendered at its own larger natural size instead - the same
// "captionMinWidth enlarges the media" bug, just reachable through this
// one specific fit mode.
const WIDE_INTRINSIC_SRC =
  "data:image/svg+xml,%3Csvg xmlns=%27http://www.w3.org/2000/svg%27 width=%27140%27 height=%2790%27%3E%3Crect width=%27140%27 height=%2790%27 fill=%27%232f6feb%27/%3E%3C/svg%3E";

test('fit="original" still caps a wider intrinsic image at `width`, even once captionMinWidth widens the figure past it', async ({
  page,
}) => {
  await page.goto("/figure.html");
  await appendFigure(page, {
    src: WIDE_INTRINSIC_SRC,
    width: "90",
    fit: "original",
    "caption-min-width": "320",
    caption: "A full sentence, still comfortable to read.",
  });

  const { imgWidth, containerWidth } = await measure(page);
  expect(imgWidth).toBeLessThanOrEqual(92);
  expect(Math.abs(containerWidth - 320)).toBeLessThan(2);
});
