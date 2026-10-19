import { waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import "./CarouselSlide.element";

describe("<met-carousel-slide> custom element (real attribute path)", () => {
  it("is registered, headless, and renders no shadow content", async () => {
    expect(customElements.get("met-carousel-slide")).toBeDefined();
    const el = document.createElement("met-carousel-slide");
    document.body.appendChild(el);
    // Only the pre-commit placeholder slot, gone once React has committed.
    await waitFor(() => expect(el.shadowRoot?.childNodes.length).toBe(0));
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
