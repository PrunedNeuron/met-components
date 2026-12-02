import { waitFor } from "@testing-library/react";
import { act } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import "./Carousel.element";

// Deliberately does NOT statically import "../carousel-slide/CarouselSlide.element"
// at module scope (contrast Carousel.element.test.ts) - the whole point of
// this file is to observe `<met-carousel>` upgrading and reading its
// slotted children BEFORE `<met-carousel-slide>` itself is ever defined,
// reproducing the real-world race: `<met-carousel>` and
// `<met-carousel-slide>` are two independently, lazily loaded
// `entries/*.ts` chunks (see bootstrap.ts) - nothing guarantees the child
// tag is defined by the time the parent's own MutationObserver first
// syncs. `useCarouselSlides.ts` used to read a slide's typed accessor
// properties (`el.src`, `.alt`, ...), which only exist once
// `met-carousel-slide` is defined and this exact element has upgraded -
// an unupgraded child would have silently reported every field empty.
// It now reads straight off each child's HTML attributes instead (see
// that file's own header comment), which exist independent of upgrade
// timing - this test proves that fix against the real custom-element
// registry, not just in isolation.

const { FakeSwiper } = vi.hoisted(() => {
  class FakeSwiperAutoplay {
    start() {}
    stop() {}
  }
  class FakeSwiper {
    params = { loop: false };
    slides: HTMLElement[] = [];
    autoplay = new FakeSwiperAutoplay();
    constructor(
      public el: HTMLElement,
      public options: Record<string, unknown>,
    ) {}
    update() {}
    loopDestroy() {}
    loopCreate() {}
    destroy() {}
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
afterEach(async () => {
  await act(async () => {
    for (const host of hosts) host.remove();
    hosts = [];
  });
});

describe("<met-carousel> vs. <met-carousel-slide> upgrade-order race", () => {
  it("still renders correct slide content when the parent connects and syncs before the child tag is even defined", async () => {
    expect(customElements.get("met-carousel-slide")).toBeUndefined();

    const el = document.createElement("met-carousel");
    await act(async () => {
      el.innerHTML =
        '<met-carousel-slide src="a.png" alt="A" title="Slide A" caption="First caption." href="https://example.com/a" action-label="Go"></met-carousel-slide>' +
        '<met-carousel-slide src="b.png" alt="B" title="Slide B" caption="Second caption."></met-carousel-slide>';

      document.body.appendChild(el);
    });
    hosts.push(el);

    // The parent is already defined (this file's own static import) and
    // upgrades/connects immediately - its own MutationObserver sync runs
    // now, while `met-carousel-slide` is still an unknown element.
    await waitFor(() => {
      const slides = el.shadowRoot?.querySelectorAll(".met-carousel__slide");
      expect(slides).toHaveLength(2);
    });
    expect(
      el.shadowRoot?.querySelector(".met-carousel__title")?.textContent,
    ).toBe("Slide A");
    const images = el.shadowRoot?.querySelectorAll<HTMLImageElement>(
      "img.met-carousel__image",
    );
    expect(images?.[0]?.getAttribute("src")).toBe("a.png");
    const cta = el.shadowRoot?.querySelector(".met-carousel__cta");
    expect(cta).toHaveAttribute("href", "https://example.com/a");

    // Now define the child tag - jsdom upgrades both already-inserted
    // slide elements synchronously. Content must stay correct (not
    // duplicate, not go blank) once they become real typed elements too.
    await import("../carousel-slide/CarouselSlide.element");
    expect(customElements.get("met-carousel-slide")).toBeDefined();

    await waitFor(() => {
      const slides = el.shadowRoot?.querySelectorAll(".met-carousel__slide");
      expect(slides).toHaveLength(2);
    });
    expect(
      el.shadowRoot?.querySelector(".met-carousel__title")?.textContent,
    ).toBe("Slide A");
  });
});
