import { describe, expect, it } from "vitest";
import { fitCaptionsToBalancedText } from "./useBalancedCarouselCaptions";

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
});
