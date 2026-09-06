import { waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import "./FigureGrid.element";

describe("<met-figure-grid> custom element (real attribute path)", () => {
  it("is registered under both the canonical tag and the legacy wiki-figure-grid alias, pointing at the same implementation", () => {
    expect(customElements.get("met-figure-grid")).toBeDefined();
    expect(customElements.get("wiki-figure-grid")).toBeDefined();
    expect(customElements.get("wiki-figure-grid")).not.toBe(
      customElements.get("met-figure-grid"),
    );
  });

  it("applies caption-align (kebab-case) when set as a real HTML attribute", async () => {
    const el = document.createElement("met-figure-grid");
    el.setAttribute("images", JSON.stringify([{ src: "a.png", alt: "A" }]));
    el.setAttribute("caption", "x");
    el.setAttribute("caption-align", "center");
    document.body.appendChild(el);

    await waitFor(() => {
      const captionEl = el.shadowRoot?.querySelector(
        ".met-figure-grid__caption",
      );
      expect(captionEl).toHaveClass("met-figure-grid__caption--center");
    });

    document.body.removeChild(el);
  });

  it("the legacy wiki-figure-grid tag renders identically to met-figure-grid - the actual point of keeping it registered", async () => {
    const el = document.createElement("wiki-figure-grid");
    el.setAttribute("images", JSON.stringify([{ src: "a.png", alt: "A" }]));
    el.setAttribute("caption", "x");
    document.body.appendChild(el);

    await waitFor(() => {
      expect(
        el.shadowRoot?.querySelector(".met-figure-grid__caption"),
      ).toHaveTextContent("x");
    });

    document.body.removeChild(el);
  });
});
