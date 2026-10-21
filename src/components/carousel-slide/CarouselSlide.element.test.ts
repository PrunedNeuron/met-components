import { describe, expect, it } from "vitest";
import "./CarouselSlide.element";

describe("<met-carousel-slide> custom element (real attribute path)", () => {
  it("is registered as a light element that leaves its fallback image rendered", () => {
    expect(customElements.get("met-carousel-slide")).toBeDefined();
    const el = document.createElement("met-carousel-slide");
    el.innerHTML = '<img slot="met-fallback" src="a.png" alt="A">';
    document.body.appendChild(el);
    // No shadow root to take the fallback image out of the rendered tree
    // before the parent <met-carousel> upgrades.
    expect(el.shadowRoot).toBeNull();
    expect(el.querySelector('img[slot="met-fallback"]')).not.toBeNull();
    document.body.removeChild(el);
  });

  it("exposes every attribute as a real, correctly-coerced typed property", () => {
    const el = document.createElement("met-carousel-slide") as HTMLElement &
      Record<string, unknown>;
    el.setAttribute("src", "a.png");
    el.setAttribute("alt", "A");
    el.setAttribute("title", "Title");
    el.setAttribute("caption", "Caption text");
    el.setAttribute("href", "https://example.com");
    el.setAttribute("action-label", "Read more");
    el.setAttribute("target", "_self");
    document.body.appendChild(el);

    expect(el.src).toBe("a.png");
    expect(el.alt).toBe("A");
    expect(el.title).toBe("Title");
    expect(el.caption).toBe("Caption text");
    expect(el.href).toBe("https://example.com");
    expect(el.actionLabel).toBe("Read more");
    expect(el.target).toBe("_self");

    document.body.removeChild(el);
  });
});
