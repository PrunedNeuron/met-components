import { waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import "./FigureGrid.element";

describe("<wiki-figure-grid> custom element (real attribute path)", () => {
  it("is registered", () => {
    expect(customElements.get("wiki-figure-grid")).toBeDefined();
  });

  it("applies caption-align (kebab-case) when set as a real HTML attribute", async () => {
    const el = document.createElement("wiki-figure-grid");
    el.setAttribute("images", JSON.stringify([{ src: "a.png", alt: "A" }]));
    el.setAttribute("caption", "x");
    el.setAttribute("caption-align", "center");
    document.body.appendChild(el);

    await waitFor(() => {
      const captionEl = el.shadowRoot?.querySelector(
        ".dw-figure-grid__caption",
      );
      expect(captionEl).toHaveClass("dw-figure-grid__caption--center");
    });

    document.body.removeChild(el);
  });
});
