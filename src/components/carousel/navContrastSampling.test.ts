import { afterEach, describe, expect, it, vi } from "vitest";
import {
  computeArrowTone,
  computeAverageLuminance,
  mapCoverRectToImageSpace,
  sampleImageLuminance,
  toneForLuminance,
} from "./navContrastSampling";

describe("mapCoverRectToImageSpace - object-fit: cover coordinate mapping", () => {
  it("maps a container-relative rect 1:1 when the image's own aspect ratio already matches the container", () => {
    // 400x200 container, 400x200 natural image - no cropping, scale is 1.
    const mapped = mapCoverRectToImageSpace(400, 200, 400, 200, {
      x: 10,
      y: 20,
      width: 40,
      height: 40,
    });
    expect(mapped).toEqual({ x: 10, y: 20, width: 40, height: 40 });
  });

  it("accounts for a wider-than-container image being cropped left/right (cover scales to container height)", () => {
    // Container 400x200 (2:1). Image 800x200 (4:1, wider) - cover scales
    // to match height (scale=1), image renders 800 wide, centered, with
    // (800-400)/2=200px cropped off each side.
    const mapped = mapCoverRectToImageSpace(400, 200, 800, 200, {
      x: 0,
      y: 0,
      width: 40,
      height: 40,
    });
    // A button at the container's own left edge (x=0) maps to
    // natural image x = (0 + 200offset) / scale(1) = 200.
    expect(mapped).toEqual({ x: 200, y: 0, width: 40, height: 40 });
  });

  it("accounts for a taller-than-container image being cropped top/bottom (cover scales to container width)", () => {
    // Container 200x400 (1:2). Image 200x800 (1:4, taller) - cover
    // scales to match width (scale=1), (800-400)/2=200px cropped top/bottom.
    const mapped = mapCoverRectToImageSpace(200, 400, 200, 800, {
      x: 0,
      y: 0,
      width: 40,
      height: 40,
    });
    expect(mapped).toEqual({ x: 0, y: 200, width: 40, height: 40 });
  });

  it("a right-side button in a cropped-wide image maps near the image's own right edge, not the container's", () => {
    // Same setup as the crop test above - a button near the container's
    // own right edge (x=360, width=40, so it spans 360-400).
    const mapped = mapCoverRectToImageSpace(400, 200, 800, 200, {
      x: 360,
      y: 0,
      width: 40,
      height: 40,
    });
    // natural x = (360 + 200) / 1 = 560 (well past the container's own
    // 400px width, correctly landing near the wider source image's own
    // right-hand content instead).
    expect(mapped).toEqual({ x: 560, y: 0, width: 40, height: 40 });
  });

  it("clamps a rect that would otherwise extend past the image's own natural bounds", () => {
    const mapped = mapCoverRectToImageSpace(400, 200, 400, 200, {
      x: 380,
      y: 0,
      width: 40, // would extend to natural x=420, past the 400-wide image
      height: 40,
    });
    expect(mapped).toEqual({ x: 380, y: 0, width: 20, height: 40 });
  });

  it("returns null for degenerate (zero/negative) container or natural sizes", () => {
    expect(
      mapCoverRectToImageSpace(0, 200, 400, 200, {
        x: 0,
        y: 0,
        width: 10,
        height: 10,
      }),
    ).toBeNull();
    expect(
      mapCoverRectToImageSpace(400, 200, 0, 200, {
        x: 0,
        y: 0,
        width: 10,
        height: 10,
      }),
    ).toBeNull();
  });

  it("returns null when the target rect doesn't overlap the image at all", () => {
    const mapped = mapCoverRectToImageSpace(400, 200, 400, 200, {
      x: 500, // entirely past the container/image's own right edge
      y: 0,
      width: 40,
      height: 40,
    });
    expect(mapped).toBeNull();
  });
});

describe("computeAverageLuminance / toneForLuminance", () => {
  it("computes near-1.0 for solid white pixels", () => {
    const white = new Uint8ClampedArray([
      255, 255, 255, 255, 255, 255, 255, 255,
    ]);
    expect(computeAverageLuminance(white)).toBeCloseTo(1, 2);
  });

  it("computes near-0.0 for solid black pixels", () => {
    const black = new Uint8ClampedArray([0, 0, 0, 255, 0, 0, 0, 255]);
    expect(computeAverageLuminance(black)).toBeCloseTo(0, 2);
  });

  it("a bright sampled region resolves to a dark arrow tone", () => {
    const bright = new Uint8ClampedArray([240, 240, 235, 255]);
    expect(toneForLuminance(computeAverageLuminance(bright))).toBe("dark");
  });

  it("a dark sampled region resolves to a light (white) arrow tone", () => {
    const dark = new Uint8ClampedArray([20, 15, 25, 255]);
    expect(toneForLuminance(computeAverageLuminance(dark))).toBe("light");
  });
});

describe("sampleImageLuminance - CORS/canvas failure fails safe", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("returns null (never throws) when getContext('2d') is unavailable", () => {
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
    const img = new Image();
    expect(() =>
      sampleImageLuminance(img, { x: 0, y: 0, width: 8, height: 8 }),
    ).not.toThrow();
    expect(
      sampleImageLuminance(img, { x: 0, y: 0, width: 8, height: 8 }),
    ).toBeNull();
  });

  it("returns null (never throws) when getImageData throws a SecurityError (a tainted, cross-origin canvas)", () => {
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
      drawImage: vi.fn(),
      getImageData: vi.fn(() => {
        throw new DOMException("tainted canvas", "SecurityError");
      }),
      // biome-ignore lint/suspicious/noExplicitAny: minimal fake CanvasRenderingContext2D for this one test.
    } as any);
    const img = new Image();
    expect(() =>
      sampleImageLuminance(img, { x: 0, y: 0, width: 8, height: 8 }),
    ).not.toThrow();
    expect(
      sampleImageLuminance(img, { x: 0, y: 0, width: 8, height: 8 }),
    ).toBeNull();
  });
});

describe("computeArrowTone - end-to-end composition", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("returns null (leave the default tone) when the CORS/canvas sampling step fails, without throwing", () => {
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
    const img = new Image();
    Object.defineProperty(img, "naturalWidth", { value: 400 });
    Object.defineProperty(img, "naturalHeight", { value: 200 });
    const tone = computeArrowTone(
      img,
      { x: 0, y: 0, width: 400, height: 200 },
      { x: 16, y: 16, width: 44, height: 44 },
    );
    expect(tone).toBeNull();
  });

  it("returns null when the button rect maps entirely outside the image (a degenerate layout moment)", () => {
    const img = new Image();
    Object.defineProperty(img, "naturalWidth", { value: 400 });
    Object.defineProperty(img, "naturalHeight", { value: 200 });
    const tone = computeArrowTone(
      img,
      { x: 0, y: 0, width: 400, height: 200 },
      { x: 1000, y: 0, width: 44, height: 44 },
    );
    expect(tone).toBeNull();
  });
});
