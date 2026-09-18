import { afterEach, describe, expect, it, vi } from "vitest";
import { CAROUSEL_INTERMEDIATE_MAX_WIDTH } from "./carouselResponsiveTiers";
import { fitCaptionsToBalancedText } from "./useBalancedCarouselCaptions";

function stubRect(width: number, height: number): DOMRect {
  return {
    width,
    height,
    top: 0,
    left: 0,
    right: width,
    bottom: height,
    x: 0,
    y: 0,
    toJSON() {
      return this;
    },
  } as DOMRect;
}

// jsdom has no real layout engine (every element reports zero width/
// height), so the actual balanced-width arithmetic can only be verified
// against real layout in a browser - see tests/browser/carousel.spec.ts's
// visual regression coverage for that. What IS verifiable here, and
// worth pinning regardless of layout: scoping (a sibling instance's own
// captions are never touched) and the "reset before measuring" step
// (a previous run's own explicit width must not bias this run).
describe("fitCaptionsToBalancedText", () => {
  it("does nothing, without throwing, when root has no .met-carousel__caption descendants", () => {
    const root = document.createElement("div");
    expect(() => fitCaptionsToBalancedText(root)).not.toThrow();
  });

  it("only measures/resets captions inside the given root, never a sibling instance's own", () => {
    const rootA = document.createElement("div");
    const captionA = document.createElement("div");
    captionA.className = "met-carousel__caption";
    captionA.style.width = "123px";
    rootA.appendChild(captionA);

    const rootB = document.createElement("div");
    const captionB = document.createElement("div");
    captionB.className = "met-carousel__caption";
    captionB.style.width = "456px";
    rootB.appendChild(captionB);

    document.body.append(rootA, rootB);
    fitCaptionsToBalancedText(rootA);

    // rootA's own caption was reset (jsdom's zero-layout measurement then
    // leaves it unset, since maxLines/maxContent both resolve to 0).
    expect(captionA.style.width).toBe("");
    // rootB's caption is a completely separate instance - untouched.
    expect(captionB.style.width).toBe("456px");

    rootA.remove();
    rootB.remove();
  });

  describe("the Wide-tier-only gate", () => {
    afterEach(() => {
      vi.restoreAllMocks();
    });

    // Multi-line text is the only case fitCaptionsToBalancedText ever
    // assigns an explicit width for at all (see the `maxLines <= 1` bail
    // above) - so proving the gate actually short-circuits requires
    // content that WOULD otherwise be balanced. jsdom reports zero
    // height/lineHeight for everything by default, so both are stubbed
    // here to simulate a genuinely wrapped, multi-line title.
    function buildWrappedCaption(): {
      root: HTMLElement;
      caption: HTMLElement;
    } {
      const root = document.createElement("div");
      const caption = document.createElement("div");
      caption.className = "met-carousel__caption";
      const title = document.createElement("h3");
      title.textContent = "A long title that wraps across two lines";
      caption.appendChild(title);
      root.appendChild(caption);
      document.body.appendChild(root);

      vi.spyOn(title, "getBoundingClientRect").mockReturnValue(
        stubRect(200, 40),
      );
      const realGetComputedStyle = window.getComputedStyle.bind(window);
      vi.spyOn(window, "getComputedStyle").mockImplementation((el, pseudo) => {
        const real = realGetComputedStyle(el, pseudo);
        if (el === title) {
          return { ...real, lineHeight: "20px" } as CSSStyleDeclaration;
        }
        return real;
      });
      vi.spyOn(title, "scrollWidth", "get").mockReturnValue(400);

      return { root, caption };
    }

    it("assigns a balanced width when root reports a Wide-tier width", () => {
      const { root, caption } = buildWrappedCaption();
      vi.spyOn(root, "getBoundingClientRect").mockReturnValue(
        stubRect(CAROUSEL_INTERMEDIATE_MAX_WIDTH + 1, 300),
      );

      fitCaptionsToBalancedText(root);

      expect(caption.style.width).not.toBe("");
      root.remove();
    });

    it("bails out (leaves width unset) when root reports an Intermediate/Narrow-tier width, even with content that would otherwise be balanced", () => {
      const { root, caption } = buildWrappedCaption();
      vi.spyOn(root, "getBoundingClientRect").mockReturnValue(
        stubRect(CAROUSEL_INTERMEDIATE_MAX_WIDTH, 200),
      );

      fitCaptionsToBalancedText(root);

      expect(caption.style.width).toBe("");
      root.remove();
    });
  });
});
