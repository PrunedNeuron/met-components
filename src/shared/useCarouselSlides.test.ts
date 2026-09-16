import { renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import "../components/carousel-slide/CarouselSlide.element";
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

afterEach(() => {
  for (const host of hosts) host.remove();
  hosts = [];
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

  it("ignores non-carousel-slide light-DOM children", () => {
    const { host, shadow } = makeShadowHost();
    addSlide(host, { src: "a.png" });
    host.appendChild(document.createElement("div"));

    const { result } = renderHook(() => useCarouselSlides(shadow));
    expect(result.current).toHaveLength(1);
  });

  it("defaults target to _blank when omitted", () => {
    const { host, shadow } = makeShadowHost();
    addSlide(host, { src: "a.png" });
    const { result } = renderHook(() => useCarouselSlides(shadow));
    expect(result.current[0]?.target).toBe("_blank");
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
    const { host, shadow } = makeShadowHost();
    addSlide(host, { src: "a.png" });
    const { result, rerender } = renderHook(() => useCarouselSlides(shadow));
    expect(result.current).toHaveLength(1);

    addSlide(host, { src: "b.png" });
    // MutationObserver callbacks run as a microtask - flush it.
    await Promise.resolve();
    rerender();
    expect(result.current).toHaveLength(2);
  });

  it("re-syncs when a tracked slide's own attribute changes", async () => {
    const { host, shadow } = makeShadowHost();
    const slide = addSlide(host, { src: "a.png", title: "Old" });
    const { result, rerender } = renderHook(() => useCarouselSlides(shadow));
    expect(result.current[0]?.title).toBe("Old");

    slide.setAttribute("title", "New");
    await Promise.resolve();
    rerender();
    expect(result.current[0]?.title).toBe("New");
  });
});
