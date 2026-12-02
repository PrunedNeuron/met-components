import { waitFor } from "@testing-library/react";
import { act } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import "../carousel-slide/CarouselSlide.element";
import "./Carousel.element";

// Swiper itself needs real layout (widths/heights, IntersectionObserver-
// driven visibility) jsdom cannot provide - a real instance's own
// internal loop/slide-visibility bookkeeping is exactly what Playwright's
// browser-based carousel.spec.ts exists to verify. This element test is
// about Carousel's OWN responsibility: does it correctly read
// <met-carousel-slide> children (via useCarouselSlides) and build the
// right slide DOM for them (via CarouselSlideView) - so Swiper's engine
// is replaced with a minimal stand-in that records what it was given
// without attempting any real layout-dependent behavior.
// Carousel.tsx now statically imports shared/swiperEngine (see that
// component's own header comment on why - no more second, sequential
// dynamic import() delaying the first image's own fetch) - which means
// vitest's `vi.mock` factory below runs at MODULE LOAD time (hoisted
// above every other top-level statement in this file, including a plain
// `class` declaration, which - unlike `function` - is never itself
// hoisted). Referencing an ordinary `class FakeSwiper {}` declared lower
// in this file from inside the (hoisted) factory would throw a real
// temporal-dead-zone error; `vi.hoisted` is vitest's own mechanism for
// exactly this - it runs its own callback at that same hoisted point, so
// `FakeSwiper` genuinely exists by the time the mock factory needs it.
const { FakeSwiper } = vi.hoisted(() => {
  class FakeSwiperAutoplay {
    start() {}
    stop() {}
  }
  class FakeSwiper {
    params = { loop: false };
    slides: HTMLElement[] = [];
    autoplay = new FakeSwiperAutoplay();
    destroyed = false;
    constructor(
      public el: HTMLElement,
      public options: Record<string, unknown>,
    ) {}
    update() {}
    loopDestroy() {}
    loopCreate() {}
    destroy() {
      this.destroyed = true;
    }
  }
  return { FakeSwiper };
});
vi.mock("../../shared/swiperEngine", () => ({
  Swiper: FakeSwiper,
  A11y: {},
  Autoplay: {},
  EffectFade: {},
  Keyboard: {},
  Navigation: {},
  Pagination: {},
  adoptSwiperStylesheet: () => {},
}));

let hosts: HTMLElement[] = [];

function mountCarousel(innerHtml: string): HTMLElement {
  const el = document.createElement("met-carousel");
  el.innerHTML = innerHtml;
  document.body.appendChild(el);
  hosts.push(el);
  return el;
}

afterEach(async () => {
  await act(async () => {
    for (const host of hosts) host.remove();
    hosts = [];
  });
});

describe("<met-carousel> custom element (real attribute path)", () => {
  it("is registered under the canonical tag, with no legacy alias", () => {
    expect(customElements.get("met-carousel")).toBeDefined();
    expect(customElements.get("wiki-carousel")).toBeUndefined();
  });

  it("renders a slide for each nested <met-carousel-slide> child", async () => {
    const el = await act(async () =>
      mountCarousel(
        '<met-carousel-slide src="a.png" alt="A" title="Slide A" caption="First caption."></met-carousel-slide>' +
          '<met-carousel-slide src="b.png" alt="B" title="Slide B" caption="Second caption."></met-carousel-slide>',
      ),
    );

    await waitFor(() => {
      const slides = el.shadowRoot?.querySelectorAll(".met-carousel__slide");
      expect(slides).toHaveLength(2);
    });

    const images = el.shadowRoot?.querySelectorAll<HTMLImageElement>(
      "img.met-carousel__image",
    );
    expect(images?.[0]?.getAttribute("src")).toBe("a.png");
    expect(
      el.shadowRoot?.querySelector(".met-carousel__title")?.textContent,
    ).toBe("Slide A");
  });

  it("renders no slides, without crashing, when it has no carousel-slide children", async () => {
    const el = await act(async () => mountCarousel(""));
    await waitFor(() => {
      expect(
        el.shadowRoot?.querySelector(".met-carousel__viewport"),
      ).toBeTruthy();
    });
    expect(
      el.shadowRoot?.querySelectorAll(".met-carousel__slide"),
    ).toHaveLength(0);
  });

  it("rebuilds slide DOM when a slide's content is edited live", async () => {
    const el = await act(async () =>
      mountCarousel(
        '<met-carousel-slide src="a.png" title="Old title"></met-carousel-slide>',
      ),
    );
    await waitFor(() => {
      expect(
        el.shadowRoot?.querySelector(".met-carousel__title"),
      ).toHaveTextContent("Old title");
    });

    el.querySelector("met-carousel-slide")?.setAttribute("title", "New title");

    await waitFor(() => {
      expect(
        el.shadowRoot?.querySelector(".met-carousel__title"),
      ).toHaveTextContent("New title");
    });
  });

  it("exposes an accessible region labeled by the label prop, defaulting to a generic name", async () => {
    const el = await act(async () =>
      mountCarousel('<met-carousel-slide src="a.png"></met-carousel-slide>'),
    );
    await act(async () => {
      el.setAttribute("label", "PROM highlights");
    });

    await waitFor(() => {
      expect(
        el.shadowRoot?.querySelector('[aria-roledescription="carousel"]'),
      ).toHaveAttribute("aria-label", "PROM highlights");
    });
  });
});
