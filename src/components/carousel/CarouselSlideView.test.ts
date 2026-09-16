import { describe, expect, it } from "vitest";
import type { CarouselSlideDescriptor } from "../../shared/useCarouselSlides";
import {
  activateCarouselSlideImage,
  createCarouselSlideElement,
  initCarouselSlideCaptionExpand,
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
    href: undefined,
    actionLabel: undefined,
    target: "_blank",
    ...overrides,
  };
}

describe("createCarouselSlideElement", () => {
  it("builds a swiper-slide with the image and caption structure", () => {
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

    expect(el.querySelector(".met-carousel__title")?.textContent).toBe(
      "A Title",
    );
    expect(el.querySelector(".met-carousel__description")?.textContent).toBe(
      "A caption.",
    );
    expect(el.querySelector(".met-carousel__cta")).toBeNull();
    expect(el.querySelector(".met-carousel__chevron-wrap")).toBeTruthy();
  });

  it("marks the initially-active slide with swiper-slide-active", () => {
    const el = createCarouselSlideElement(makeSlide(), {
      isInitiallyActive: true,
      eagerLoad: true,
    });
    expect(el.className).toContain("swiper-slide-active");
  });

  it("renders a call-to-action link only when href is set, with rel pinned for target=_blank", () => {
    const el = createCarouselSlideElement(
      makeSlide({ href: "https://example.com", actionLabel: "Learn more" }),
      { isInitiallyActive: false, eagerLoad: true },
    );
    const cta = el.querySelector<HTMLAnchorElement>(".met-carousel__cta");
    expect(cta).toBeTruthy();
    expect(cta?.getAttribute("href")).toBe("https://example.com");
    expect(cta?.textContent).toBe("Learn more");
    expect(cta?.getAttribute("target")).toBe("_blank");
    expect(cta?.getAttribute("rel")).toBe("noopener noreferrer");
  });

  it("falls back to a default CTA label when actionLabel is omitted", () => {
    const el = createCarouselSlideElement(
      makeSlide({ href: "https://example.com" }),
      { isInitiallyActive: false, eagerLoad: true },
    );
    expect(el.querySelector(".met-carousel__cta")?.textContent).toBe(
      "Learn more",
    );
  });

  it("sanitizes title/caption HTML - a script tag never survives", () => {
    const el = createCarouselSlideElement(
      makeSlide({
        title: '<img src=x onerror="alert(1)">Safe title',
        caption: "<script>alert(1)</script>Safe caption",
      }),
      { isInitiallyActive: false, eagerLoad: true },
    );
    expect(el.querySelector(".met-carousel__title")?.innerHTML).not.toContain(
      "onerror",
    );
    expect(
      el.querySelector(".met-carousel__description")?.innerHTML,
    ).not.toContain("<script>");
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

describe("initCarouselSlideCaptionExpand", () => {
  it("hides the chevron and shows the CTA immediately when the caption text already fits", () => {
    const el = createCarouselSlideElement(
      makeSlide({ href: "https://example.com" }),
      { isInitiallyActive: false, eagerLoad: true },
    );
    document.body.appendChild(el);

    const dispose = initCarouselSlideCaptionExpand(el);

    const chevronWrap = el.querySelector<HTMLElement>(
      ".met-carousel__chevron-wrap",
    );
    expect(chevronWrap?.style.display).toBe("none");
    expect(
      el
        .querySelector(".met-carousel__caption")
        ?.classList.contains("met-carousel__caption--expanded"),
    ).toBe(true);

    dispose();
    document.body.removeChild(el);
  });

  it("returns a working no-op disposer when the slide has no caption structure at all", () => {
    const bareEl = document.createElement("div");
    const dispose = initCarouselSlideCaptionExpand(bareEl);
    expect(() => dispose()).not.toThrow();
  });
});
