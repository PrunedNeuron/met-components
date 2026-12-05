import { describe, expect, it } from "vitest";
import { carouselSlideContract } from "../../contracts/carousel-slide.contract";
import type { CarouselSlideDescriptor } from "../../shared/useCarouselSlides";
import {
  activateCarouselSlideImage,
  createCarouselSlideElement,
} from "./CarouselSlideView";

function makeSlide(
  overrides: Partial<CarouselSlideDescriptor> = {},
): CarouselSlideDescriptor {
  return {
    element: document.createElement("met-carousel-slide"),
    src: "a.png",
    alt: "A photo",
    title: "A Title",
    caption: "A caption.",
    srcset: undefined,
    sizes: undefined,
    sources: [],
    href: undefined,
    actionLabel: carouselSlideContract.props.actionLabel.default,
    target: "_blank",
    ...overrides,
  };
}

describe("createCarouselSlideElement", () => {
  it("builds a swiper-slide with just the image - no caption of its own", () => {
    const el = createCarouselSlideElement(makeSlide(), {
      isInitiallyActive: false,
      eagerLoad: true,
    });
    expect(el.className).toContain("swiper-slide");
    expect(el.className).toContain("met-carousel__slide");
    expect(el.className).not.toContain("swiper-slide-active");

    const img = el.querySelector("img.met-carousel__image");
    expect(img).toBeTruthy();
    expect(img?.getAttribute("src")).toBe("a.png");
    expect(img?.getAttribute("alt")).toBe("A photo");

    // Regression guard for the structural fix this replaced: the glass
    // caption used to live inside every slide (only the active one
    // visible via CSS); it now lives entirely outside `.swiper-wrapper`
    // as a single overlay Carousel.tsx renders itself (see
    // `Carousel.test.tsx`'s own `CarouselCaption` coverage, and this
    // file's own header comment on why). A slide built here must never
    // contain one again.
    expect(el.querySelector(".met-carousel__caption")).toBeNull();
    expect(el.querySelector(".met-carousel__title")).toBeNull();
    expect(el.querySelector(".met-carousel__description")).toBeNull();
    expect(el.querySelector(".met-carousel__cta")).toBeNull();
  });

  it("marks the initially-active slide with swiper-slide-active", () => {
    const el = createCarouselSlideElement(makeSlide(), {
      isInitiallyActive: true,
      eagerLoad: true,
    });
    expect(el.className).toContain("swiper-slide-active");
  });

  it("eagerLoad: true sets the image src immediately", () => {
    const el = createCarouselSlideElement(makeSlide(), {
      isInitiallyActive: false,
      eagerLoad: true,
    });
    const img = el.querySelector<HTMLImageElement>("img.met-carousel__image");
    expect(img?.getAttribute("src")).toBe("a.png");
    expect(img?.dataset.pendingSrc).toBeUndefined();
  });

  it("eagerLoad: false defers the image src to a data attribute instead of fetching it", () => {
    const el = createCarouselSlideElement(makeSlide(), {
      isInitiallyActive: false,
      eagerLoad: false,
    });
    const img = el.querySelector<HTMLImageElement>("img.met-carousel__image");
    expect(img?.getAttribute("src")).toBeNull();
    expect(img?.dataset.pendingSrc).toBe("a.png");
  });
});

describe("activateCarouselSlideImage", () => {
  it("promotes a deferred image's pending src to a real fetch", () => {
    const el = createCarouselSlideElement(
      makeSlide({ srcset: "a-2x.png 2x" }),
      {
        isInitiallyActive: false,
        eagerLoad: false,
      },
    );
    const img = el.querySelector<HTMLImageElement>("img.met-carousel__image");
    expect(img?.getAttribute("src")).toBeNull();

    activateCarouselSlideImage(el);

    expect(img?.getAttribute("src")).toBe("a.png");
    expect(img?.getAttribute("srcset")).toBe("a-2x.png 2x");
    expect(img?.dataset.pendingSrc).toBeUndefined();
  });

  it("is a no-op for a slide already carrying a real src", () => {
    const el = createCarouselSlideElement(makeSlide(), {
      isInitiallyActive: false,
      eagerLoad: true,
    });
    expect(() => activateCarouselSlideImage(el)).not.toThrow();
    expect(
      el
        .querySelector<HTMLImageElement>("img.met-carousel__image")
        ?.getAttribute("src"),
    ).toBe("a.png");
  });
});

describe("createCarouselSlideElement with server sources", () => {
  const sources = [
    { type: "image/avif", srcset: "a.avif 320w, a2.avif 640w" },
    { type: "image/webp", srcset: "a.webp 320w, a2.webp 640w" },
  ];

  it("wraps the image in a <picture> with the sources in order", () => {
    const slide = createCarouselSlideElement(
      makeSlide({ sources, sizes: "auto, 100vw" }),
      { isInitiallyActive: true, eagerLoad: true },
    );
    const picture = slide.querySelector("picture");
    expect(picture).not.toBeNull();
    const els = [...(picture?.querySelectorAll("source") ?? [])];
    expect(els.map((el) => el.type)).toEqual(["image/avif", "image/webp"]);
    expect(els[0]?.srcset).toContain("a.avif");
    // Script-driven lazy loading: `auto` is never valid here.
    expect(els[0]?.sizes).toBe("100vw");
    expect(picture?.querySelector("img.met-carousel__image")).not.toBeNull();
  });

  it("keeps a lazy slide's sources inert until it is activated", () => {
    const slide = createCarouselSlideElement(makeSlide({ sources }), {
      isInitiallyActive: false,
      eagerLoad: false,
    });
    const first = slide.querySelector("source");
    expect(first?.getAttribute("srcset")).toBeNull();
    activateCarouselSlideImage(slide);
    expect(first?.srcset).toContain("a.avif");
    expect(slide.querySelector("img")?.getAttribute("src")).toBe("a.png");
  });
});
