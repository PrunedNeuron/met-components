import { renderHook, waitFor } from "@testing-library/react";
import { act } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import "../components/carousel-slide/CarouselSlide.element";
import { carouselSlideContract } from "../contracts/carousel-slide.contract";
import { useCarouselSlides } from "./useCarouselSlides";

let hosts: HTMLElement[] = [];

function makeShadowHost() {
  const host = document.createElement("div");
  document.body.appendChild(host);
  hosts.push(host);
  const shadow = host.attachShadow({ mode: "open" });
  return { host, shadow };
}

function addSlide(
  host: HTMLElement,
  attrs: Record<string, string>,
): HTMLElement {
  const el = document.createElement("met-carousel-slide");
  for (const [name, value] of Object.entries(attrs)) {
    el.setAttribute(name, value);
  }
  host.appendChild(el);
  return el;
}

afterEach(async () => {
  await act(async () => {
    for (const host of hosts) host.remove();
    hosts = [];
  });
});

describe("useCarouselSlides", () => {
  it("returns an empty list when container is undefined", () => {
    const { result } = renderHook(() => useCarouselSlides(undefined));
    expect(result.current).toEqual([]);
  });

  it("reads every met-carousel-slide light-DOM child's typed properties, in order", () => {
    const { host, shadow } = makeShadowHost();
    addSlide(host, { src: "a.png", alt: "A", title: "Title A" });
    addSlide(host, { src: "b.png", alt: "B", title: "Title B" });

    const { result } = renderHook(() => useCarouselSlides(shadow));

    expect(result.current).toHaveLength(2);
    expect(result.current[0]).toMatchObject({
      src: "a.png",
      alt: "A",
      title: "Title A",
    });
    expect(result.current[1]).toMatchObject({
      src: "b.png",
      alt: "B",
      title: "Title B",
    });
  });

  it("never mistakes the plugin's server-rendered fallback image for a body caption", () => {
    const { host, shadow } = makeShadowHost();
    const fallback =
      '<img slot="met-fallback" src="a.png" alt="A" loading="lazy" decoding="async">';
    addSlide(host, { src: "a.png", caption: "Attribute caption" }).innerHTML =
      fallback;
    addSlide(host, {
      src: "b.png",
    }).innerHTML = `${fallback} Body <strong>caption</strong>`;

    const { result } = renderHook(() => useCarouselSlides(shadow));

    expect(result.current[0]?.caption).toBe("Attribute caption");
    expect(result.current[1]?.caption).toBe("Body <strong>caption</strong>");
    // The page itself is untouched.
    expect(host.querySelectorAll('img[slot="met-fallback"]')).toHaveLength(2);
  });

  it("never mistakes the plugin's server-rendered fallback text for a body caption", () => {
    const { host, shadow } = makeShadowHost();
    const fallback =
      '<img slot="met-fallback" src="a.png" alt="" loading="lazy" decoding="async">' +
      '<div slot="met-fallback" data-met-fallback-text><h3>T</h3><p>Attribute caption</p><a href="/x">More Information</a></div>';
    addSlide(host, {
      src: "a.png",
      title: "T",
      caption: "Attribute caption",
      href: "/x",
    }).innerHTML = fallback;

    const { result } = renderHook(() => useCarouselSlides(shadow));

    expect(result.current[0]?.caption).toBe("Attribute caption");
    expect(result.current[0]?.title).toBe("T");
    expect(host.querySelector("[data-met-fallback-text]")).not.toBeNull();
  });

  it("ignores non-carousel-slide light-DOM children", () => {
    const { host, shadow } = makeShadowHost();
    addSlide(host, { src: "a.png" });
    host.appendChild(document.createElement("div"));

    const { result } = renderHook(() => useCarouselSlides(shadow));
    expect(result.current).toHaveLength(1);
  });

  it("defaults target to _self when omitted", () => {
    const { host, shadow } = makeShadowHost();
    addSlide(host, { src: "a.png" });
    const { result } = renderHook(() => useCarouselSlides(shadow));
    expect(result.current[0]?.target).toBe("_self");
  });

  it("defaults alt to an empty string when omitted, never derived from title", () => {
    const { host, shadow } = makeShadowHost();
    addSlide(host, { src: "a.png", title: "A Title" });
    const { result } = renderHook(() => useCarouselSlides(shadow));
    expect(result.current[0]?.alt).toBe("");
  });

  it("treats an empty or whitespace-only action-label as omitted, falling back to the canonical default - never rendering an unlabeled CTA", () => {
    const { host, shadow } = makeShadowHost();
    addSlide(host, {
      src: "a.png",
      href: "https://example.com",
      "action-label": "",
    });
    addSlide(host, {
      src: "b.png",
      href: "https://example.com",
      "action-label": "   ",
    });

    const { result } = renderHook(() => useCarouselSlides(shadow));

    expect(result.current[0]?.actionLabel).toBe(
      carouselSlideContract.props.actionLabel.default,
    );
    expect(result.current[1]?.actionLabel).toBe(
      carouselSlideContract.props.actionLabel.default,
    );
  });

  it("drops an unsafe href and logs a diagnostic, keeping the rest of the slide intact", () => {
    const consoleError = vi
      .spyOn(console, "error")
      .mockImplementation(() => {});
    const { host, shadow } = makeShadowHost();
    addSlide(host, { src: "a.png", href: "javascript:alert(1)" });

    const { result } = renderHook(() => useCarouselSlides(shadow));

    expect(result.current[0]?.href).toBeUndefined();
    expect(result.current[0]?.src).toBe("a.png");
    expect(consoleError).toHaveBeenCalledWith(expect.stringContaining("href"));
    consoleError.mockRestore();
  });

  it("keeps a safe href", () => {
    const { host, shadow } = makeShadowHost();
    addSlide(host, { src: "a.png", href: "https://example.com" });
    const { result } = renderHook(() => useCarouselSlides(shadow));
    expect(result.current[0]?.href).toBe("https://example.com");
  });

  it("drops an unsafe srcset candidate", () => {
    const consoleError = vi
      .spyOn(console, "error")
      .mockImplementation(() => {});
    const { host, shadow } = makeShadowHost();
    addSlide(host, { src: "a.png", srcset: "javascript:alert(1) 1x" });

    const { result } = renderHook(() => useCarouselSlides(shadow));

    expect(result.current[0]?.srcset).toBeUndefined();
    consoleError.mockRestore();
  });

  it("re-syncs when a slide is added or removed (childList mutation)", async () => {
    const { host, shadow } = await act(async () => makeShadowHost());
    await act(async () => addSlide(host, { src: "a.png" }));
    const { result, rerender } = renderHook(() => useCarouselSlides(shadow));
    expect(result.current).toHaveLength(1);

    await act(async () => addSlide(host, { src: "b.png" }));
    // MutationObserver callbacks run as a microtask - flush it.
    await act(async () => {
      await Promise.resolve();
    });
    rerender();
    expect(result.current).toHaveLength(2);
  });

  it("re-syncs when a tracked slide's own attribute changes", async () => {
    const { host, shadow } = await act(async () => makeShadowHost());
    const slide = await act(async () =>
      addSlide(host, { src: "a.png", title: "Old" }),
    );
    const { result, rerender } = renderHook(() => useCarouselSlides(shadow));
    expect(result.current[0]?.title).toBe("Old");

    await act(async () => {
      slide.setAttribute("title", "New");

      await Promise.resolve();
    });
    rerender();
    expect(result.current[0]?.title).toBe("New");
  });

  describe("body-content captions (the preferred authoring form)", () => {
    it("uses body content as the caption when there's no caption attribute", () => {
      const { host, shadow } = makeShadowHost();
      const slide = addSlide(host, { src: "a.png" });
      slide.textContent = "Plain body caption.";

      const { result } = renderHook(() => useCarouselSlides(shadow));
      expect(result.current[0]?.caption).toBe("Plain body caption.");
    });

    it("carries rich HTML body content through unmangled - sanitization happens later, at render time (Carousel.tsx's CarouselCaption), not here", () => {
      const { host, shadow } = makeShadowHost();
      const slide = addSlide(host, { src: "a.png" });
      slide.innerHTML = "rich <strong>text</strong> body";

      const { result } = renderHook(() => useCarouselSlides(shadow));
      expect(result.current[0]?.caption).toBe(
        "rich <strong>text</strong> body",
      );
    });

    it("still supports the compact/legacy caption attribute when there's no body content", () => {
      const { host, shadow } = makeShadowHost();
      addSlide(host, { src: "a.png", caption: "Attribute caption." });

      const { result } = renderHook(() => useCarouselSlides(shadow));
      expect(result.current[0]?.caption).toBe("Attribute caption.");
    });

    it("prefers body content over the caption attribute when both are present, and warns about the ambiguity - never concatenating them", () => {
      const consoleWarn = vi
        .spyOn(console, "warn")
        .mockImplementation(() => {});
      const { host, shadow } = makeShadowHost();
      const slide = addSlide(host, {
        src: "a.png",
        caption: "Attribute caption",
      });
      slide.textContent = "Body caption";

      const { result } = renderHook(() => useCarouselSlides(shadow));

      expect(result.current[0]?.caption).toBe("Body caption");
      expect(consoleWarn).toHaveBeenCalledWith(
        expect.stringContaining("caption"),
      );
      expect(consoleWarn).toHaveBeenCalledWith(
        expect.stringContaining("mutually exclusive"),
      );
      consoleWarn.mockRestore();
    });

    it("falls back to the caption attribute when the body is whitespace-only (pure indentation) - and never warns, since there's no real ambiguity", () => {
      const consoleWarn = vi
        .spyOn(console, "warn")
        .mockImplementation(() => {});
      const { host, shadow } = makeShadowHost();
      const slide = addSlide(host, {
        src: "a.png",
        caption: "Attribute caption",
      });
      slide.textContent = "\n    \n";

      const { result } = renderHook(() => useCarouselSlides(shadow));

      expect(result.current[0]?.caption).toBe("Attribute caption");
      expect(consoleWarn).not.toHaveBeenCalled();
      consoleWarn.mockRestore();
    });

    it("re-syncs when a slide's own body text is edited (a live-preview edit), the same way an attribute edit already does", async () => {
      const { host, shadow } = await act(async () => makeShadowHost());
      const slide = await act(async () => addSlide(host, { src: "a.png" }));
      await act(async () => {
        slide.textContent = "Old body caption";
      });
      const { result, rerender } = renderHook(() => useCarouselSlides(shadow));
      expect(result.current[0]?.caption).toBe("Old body caption");

      const textNode = slide.firstChild;
      if (!textNode) throw new Error("expected a text node child");
      await act(async () => {
        textNode.textContent = "New body caption";
      });
      // MutationObserver callbacks run as a microtask - flush it.
      await act(async () => {
        await Promise.resolve();
      });
      rerender();
      expect(result.current[0]?.caption).toBe("New body caption");
    });
  });
});

describe("useCarouselSlides work avoidance", () => {
  it("keeps the same slides and logs a diagnostic once across unrelated mutations", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const { host, shadow } = await act(async () => makeShadowHost());
    const slide = await act(async () =>
      addSlide(host, { src: "a.png", href: "javascript:alert(1)" }),
    );
    const { result } = renderHook(() => useCarouselSlides(shadow));
    const before = result.current;
    expect(before).toHaveLength(1);

    await act(async () => {
      slide.setAttribute("data-unrelated", "1");

      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(result.current).toBe(before);
    expect(
      errorSpy.mock.calls.filter(([m]) => String(m).includes("href=")),
    ).toHaveLength(1);

    await act(async () => {
      slide.setAttribute("src", "b.png");
    });
    await waitFor(() => expect(result.current[0]?.src).toBe("b.png"));
    errorSpy.mockRestore();
  });
});
