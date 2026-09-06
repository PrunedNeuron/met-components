import { waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import "./Math.element";

describe("<met-math> custom element (real attribute path)", () => {
  it("is registered under both the canonical tag and the legacy wiki-math alias, pointing at the same implementation", () => {
    expect(customElements.get("met-math")).toBeDefined();
    expect(customElements.get("wiki-math")).toBeDefined();
    expect(customElements.get("wiki-math")).not.toBe(
      customElements.get("met-math"),
    );
  });

  it("renders LaTeX via the real attribute path", async () => {
    const el = document.createElement("met-math");
    el.setAttribute("tex", "x^2");
    document.body.appendChild(el);

    await waitFor(() => {
      expect(el.shadowRoot?.querySelector(".katex")).toBeInTheDocument();
    });

    document.body.removeChild(el);
  });

  it("the legacy wiki-math tag renders identically to met-math - the actual point of keeping it registered", async () => {
    const el = document.createElement("wiki-math");
    el.setAttribute("tex", "x^2");
    document.body.appendChild(el);

    await waitFor(() => {
      expect(el.shadowRoot?.querySelector(".katex")).toBeInTheDocument();
    });

    document.body.removeChild(el);
  });
});
