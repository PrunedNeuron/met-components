import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { carouselSlideContract } from "../../contracts/carousel-slide.contract";
import type { CarouselSlideDescriptor } from "../../shared/useCarouselSlides";
import { CarouselCaption } from "./Carousel";

// Unit coverage for the single caption overlay's own render logic -
// title/description/CTA content, sanitization, and the CTA's conditional
// rendering/rel-pinning. This used to live in CarouselSlideView.test.ts,
// back when the caption was built by hand as part of every slide's own
// DOM (see CarouselSlideView.ts's own header comment on why it moved:
// the caption is now a single overlay OUTSIDE `.swiper-wrapper`, ordinary
// React JSX Carousel.tsx renders itself, driven by the active slide's
// descriptor - not something Swiper Core needs to directly own).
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

describe("CarouselCaption", () => {
  it("renders nothing when there is no active slide yet", () => {
    const { container } = render(
      <CarouselCaption slide={undefined} activeIndex={0} />,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it("renders the title and description as direct children - no wrapper div, matching carousel_glass.txt's own .slide-caption > h3, p structure", () => {
    const { container } = render(
      <CarouselCaption slide={makeSlide()} activeIndex={0} />,
    );
    const caption = container.querySelector(".met-carousel__caption");
    expect(
      caption?.querySelector(".met-carousel__caption-content")?.children,
    ).toHaveLength(2);
    expect(container.querySelector(".met-carousel__title")?.textContent).toBe(
      "A Title",
    );
    expect(
      container.querySelector(".met-carousel__description")?.textContent,
    ).toBe("A caption.");
    expect(container.querySelector(".met-carousel__cta")).toBeNull();
  });

  it("renders a call-to-action link only when href is set, with rel pinned for target=_blank", () => {
    const { container } = render(
      <CarouselCaption
        slide={makeSlide({
          href: "https://example.com",
          actionLabel: "Learn more",
        })}
        activeIndex={0}
      />,
    );
    const cta =
      container.querySelector<HTMLAnchorElement>(".met-carousel__cta");
    expect(cta).toBeTruthy();
    expect(cta?.getAttribute("href")).toBe("https://example.com");
    expect(cta?.textContent).toBe("Learn more");
    expect(cta?.getAttribute("target")).toBe("_blank");
    expect(cta?.getAttribute("rel")).toBe("noopener noreferrer");
  });

  it("omits rel entirely for a same-tab (target=_self) call-to-action", () => {
    const { container } = render(
      <CarouselCaption
        slide={makeSlide({ href: "https://example.com", target: "_self" })}
        activeIndex={0}
      />,
    );
    const cta =
      container.querySelector<HTMLAnchorElement>(".met-carousel__cta");
    expect(cta?.getAttribute("target")).toBe("_self");
    expect(cta?.hasAttribute("rel")).toBe(false);
  });

  it("renders the contract's own default CTA label when actionLabel was omitted upstream (CarouselCaption itself applies no fallback - that's useCarouselSlides.ts's own job now)", () => {
    const { container } = render(
      <CarouselCaption
        slide={makeSlide({ href: "https://example.com" })}
        activeIndex={0}
      />,
    );
    expect(container.querySelector(".met-carousel__cta")?.textContent).toBe(
      carouselSlideContract.props.actionLabel.default,
    );
  });

  it("sanitizes title/caption HTML - a script tag never survives", () => {
    const { container } = render(
      <CarouselCaption
        slide={makeSlide({
          title: '<img src=x onerror="alert(1)">Safe title',
          caption: "<script>alert(1)</script>Safe caption",
        })}
        activeIndex={0}
      />,
    );
    expect(
      container.querySelector(".met-carousel__title")?.innerHTML,
    ).not.toContain("onerror");
    expect(
      container.querySelector(".met-carousel__description")?.innerHTML,
    ).not.toContain("<script>");
  });

  it("keys the content wrapper by activeIndex, so a slide change remounts it and replays its entrance animation", () => {
    const { container, rerender } = render(
      <CarouselCaption slide={makeSlide({ title: "First" })} activeIndex={0} />,
    );
    const firstNode = container.querySelector(".met-carousel__caption-content");
    rerender(
      <CarouselCaption
        slide={makeSlide({ title: "Second" })}
        activeIndex={1}
      />,
    );
    const secondNode = container.querySelector(
      ".met-carousel__caption-content",
    );
    expect(secondNode).not.toBe(firstNode);
    expect(container.querySelector(".met-carousel__title")?.textContent).toBe(
      "Second",
    );
  });

  it("suppresses the entrance animation when animate=false - the very first slide on initial page load must appear instantly, not fade in", () => {
    // Regression test for a real, confirmed bug: unlike the previous
    // `transition`-based entrance (which never fires on an element's
    // first style resolution), this wrapper's `animation` plays on its
    // own first paint too, always - without this override, the very
    // first slide's caption/CTA would visibly fade in on every fresh
    // page load. Confirmed via a real axe color-contrast violation
    // caught mid-fade during an "at rest" scan that used to run well
    // after any animation had already settled.
    const { container } = render(
      <CarouselCaption slide={makeSlide()} activeIndex={0} animate={false} />,
    );
    const content = container.querySelector<HTMLElement>(
      ".met-carousel__caption-content",
    );
    expect(content?.style.animation).toBe("none");
  });

  it("plays the entrance animation by default (animate defaults to true)", () => {
    const { container } = render(
      <CarouselCaption slide={makeSlide()} activeIndex={0} />,
    );
    const content = container.querySelector<HTMLElement>(
      ".met-carousel__caption-content",
    );
    expect(content?.style.animation).toBe("");
  });

  it("omits the whole overlay for an image-only slide - no empty, padded glass panel", () => {
    const { container } = render(
      <CarouselCaption
        slide={makeSlide({ title: "", caption: "" })}
        activeIndex={0}
      />,
    );
    expect(container.querySelector(".met-carousel__caption")).toBeNull();
  });

  it("omits the description entirely for a title-only slide - no dead spacing from an empty <p>", () => {
    const { container } = render(
      <CarouselCaption
        slide={makeSlide({ title: "Just a title", caption: "" })}
        activeIndex={0}
      />,
    );
    expect(container.querySelector(".met-carousel__title")?.textContent).toBe(
      "Just a title",
    );
    expect(container.querySelector(".met-carousel__description")).toBeNull();
  });

  it("omits the title entirely for a caption-only slide - no empty <h3>", () => {
    const { container } = render(
      <CarouselCaption
        slide={makeSlide({ title: "", caption: "Just a caption" })}
        activeIndex={0}
      />,
    );
    expect(container.querySelector(".met-carousel__title")).toBeNull();
    expect(
      container.querySelector(".met-carousel__description")?.textContent,
    ).toBe("Just a caption");
  });

  it("still renders the overlay for an image-only slide that only has a CTA", () => {
    const { container } = render(
      <CarouselCaption
        slide={makeSlide({
          title: "",
          caption: "",
          href: "https://example.com",
        })}
        activeIndex={0}
      />,
    );
    expect(container.querySelector(".met-carousel__caption")).not.toBeNull();
    expect(container.querySelector(".met-carousel__cta")).not.toBeNull();
    expect(container.querySelector(".met-carousel__title")).toBeNull();
    expect(container.querySelector(".met-carousel__description")).toBeNull();
  });
});
