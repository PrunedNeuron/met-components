import { waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import "../figure/Figure.element";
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

  it('figure-defaults=\'{"variant":"modern"}\' gives each slotted <met-figure> child the modern card, without a variant of its own set on the grid element itself', async () => {
    const el = document.createElement("met-figure-grid");
    el.setAttribute("figure-defaults", '{"variant":"modern"}');
    const first = document.createElement("met-figure");
    first.setAttribute("src", "a.png");
    const second = document.createElement("met-figure");
    second.setAttribute("src", "b.png");
    el.appendChild(first);
    el.appendChild(second);
    document.body.appendChild(el);

    await waitFor(() => {
      expect(first.shadowRoot?.querySelector("figure")).toHaveClass(
        "met-figure--modern",
      );
      expect(second.shadowRoot?.querySelector("figure")).toHaveClass(
        "met-figure--modern",
      );
    });
    // Never a grid-wide wrapper class - each child styles itself.
    expect(
      el.shadowRoot?.querySelector(".met-figure-grid")?.className ?? "",
    ).not.toContain("met-figure-grid--modern");

    document.body.removeChild(el);
  });

  it('grid-level variant="modern" acts as a collection default for slotted <met-figure> children, same as figureDefaults would', async () => {
    const el = document.createElement("met-figure-grid");
    el.setAttribute("variant", "modern");
    const first = document.createElement("met-figure");
    first.setAttribute("src", "a.png");
    const second = document.createElement("met-figure");
    second.setAttribute("src", "b.png");
    el.appendChild(first);
    el.appendChild(second);
    document.body.appendChild(el);

    await waitFor(() => {
      expect(first.shadowRoot?.querySelector("figure")).toHaveClass(
        "met-figure--modern",
      );
      expect(second.shadowRoot?.querySelector("figure")).toHaveClass(
        "met-figure--modern",
      );
    });
    // Never a grid-wide wrapper class - each child styles itself.
    expect(
      el.shadowRoot?.querySelector(".met-figure-grid")?.className ?? "",
    ).not.toContain("met-figure-grid--modern");

    document.body.removeChild(el);
  });

  it('an explicit child variant overrides the grid-level variant="modern" default', async () => {
    const el = document.createElement("met-figure-grid");
    el.setAttribute("variant", "modern");
    const plain = document.createElement("met-figure");
    plain.setAttribute("src", "a.png");
    const explicit = document.createElement("met-figure");
    explicit.setAttribute("src", "b.png");
    // Authored BEFORE the grid ever renders, matching real wiki-authored
    // content - see FigureGrid.test.tsx's own figureDefaults precedence
    // test for the same ordering rationale.
    explicit.setAttribute("variant", "outline");
    el.appendChild(plain);
    el.appendChild(explicit);
    document.body.appendChild(el);

    await waitFor(() => {
      expect(plain.shadowRoot?.querySelector("figure")).toHaveClass(
        "met-figure--modern",
      );
    });
    expect(explicit.shadowRoot?.querySelector("figure")).toHaveClass(
      "met-figure--outline",
    );
    expect(
      explicit.shadowRoot?.querySelector("figure")?.className ?? "",
    ).not.toContain("met-figure--modern");
    // The authored attribute itself is untouched - never clobbered.
    expect(explicit).toHaveAttribute("variant", "outline");

    document.body.removeChild(el);
  });

  it('figureDefaults.variant still overrides the grid-level variant="modern" default, per the existing precedence model', async () => {
    const el = document.createElement("met-figure-grid");
    el.setAttribute("variant", "modern");
    el.setAttribute("figure-defaults", '{"variant":"card"}');
    const child = document.createElement("met-figure");
    child.setAttribute("src", "a.png");
    el.appendChild(child);
    document.body.appendChild(el);

    await waitFor(() => {
      expect(child.shadowRoot?.querySelector("figure")).toHaveClass(
        "met-figure--card",
      );
    });
    expect(
      child.shadowRoot?.querySelector("figure")?.className ?? "",
    ).not.toContain("met-figure--modern");

    document.body.removeChild(el);
  });

  it("removing/changing the grid's variant re-resolves the slotted children's own modern default", async () => {
    const el = document.createElement("met-figure-grid");
    el.setAttribute("variant", "modern");
    const child = document.createElement("met-figure");
    child.setAttribute("src", "a.png");
    el.appendChild(child);
    document.body.appendChild(el);

    await waitFor(() =>
      expect(child.shadowRoot?.querySelector("figure")).toHaveClass(
        "met-figure--modern",
      ),
    );

    el.removeAttribute("variant");
    await waitFor(() =>
      expect(
        child.shadowRoot?.querySelector("figure")?.className ?? "",
      ).not.toContain("met-figure--modern"),
    );

    el.setAttribute("variant", "modern");
    await waitFor(() =>
      expect(child.shadowRoot?.querySelector("figure")).toHaveClass(
        "met-figure--modern",
      ),
    );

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
