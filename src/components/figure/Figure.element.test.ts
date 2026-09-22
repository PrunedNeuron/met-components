import { waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import "./Figure.element";

// The Figure.test.tsx suite renders <Figure> directly with JS props - it
// never goes through the actual browser attribute-parsing / custom-element
// adapter prop-mapping path (see custom-elements/defineMetElement.ts), so
// it could not have caught a bug like passing camelCase HTML attributes
// where the adapter actually expects kebab-case.
// These tests exercise the REAL custom element via setAttribute(), the
// same path a DokuWiki page actually uses, specifically to catch that
// class of bug.
describe("<met-figure> custom element (real attribute path)", () => {
  it("is registered under both the canonical tag and the legacy wiki-figure alias, pointing at the same implementation", () => {
    expect(customElements.get("met-figure")).toBeDefined();
    expect(customElements.get("wiki-figure")).toBeDefined();
    // Same underlying constructor factory (defineElementWithAliases),
    // so a page using either tag gets identical behavior - this is the
    // actual regression this test guards: it's easy to update one tag
    // name during a future change and forget the other.
    expect(customElements.get("wiki-figure")).not.toBe(
      customElements.get("met-figure"),
    );
  });

  it("applies caption-align (kebab-case) when set as a real HTML attribute", async () => {
    const el = document.createElement("met-figure");
    el.setAttribute("src", "img.png");
    el.setAttribute("caption", "x");
    el.setAttribute("caption-align", "center");
    document.body.appendChild(el);

    await waitFor(() => {
      const captionEl = el.shadowRoot?.querySelector(".met-figure__caption");
      expect(captionEl).toHaveClass("met-figure__caption--center");
    });

    document.body.removeChild(el);
  });

  it("does NOT apply alignment when the camelCase form is used - documents the actual, easy-to-hit failure mode", async () => {
    const el = document.createElement("met-figure");
    el.setAttribute("src", "img.png");
    el.setAttribute("caption", "x");
    el.setAttribute("captionAlign", "center"); // wrong on purpose
    document.body.appendChild(el);

    await waitFor(() => {
      const captionEl = el.shadowRoot?.querySelector(".met-figure__caption");
      expect(captionEl).toBeInTheDocument();
    });

    const captionEl = el.shadowRoot?.querySelector(".met-figure__caption");
    expect(captionEl?.className ?? "").not.toContain(
      "met-figure__caption--center",
    );

    document.body.removeChild(el);
  });

  it("applies caption-text-wrap (kebab-case) when set as a real HTML attribute", async () => {
    const el = document.createElement("met-figure");
    el.setAttribute("src", "img.png");
    el.setAttribute("caption", "x");
    el.setAttribute("caption-text-wrap", "balance");
    document.body.appendChild(el);

    await waitFor(() => {
      const captionEl = el.shadowRoot?.querySelector(".met-figure__caption");
      expect(captionEl).toHaveClass("met-figure__caption--wrap-balance");
    });

    document.body.removeChild(el);
  });

  it("applies full-src (kebab-case) as the lightbox image, distinct from the thumbnail src", async () => {
    const el = document.createElement("met-figure");
    el.setAttribute("src", "thumb.jpg");
    el.setAttribute("full-src", "full-res.jpg");
    el.setAttribute("caption", "x");
    el.setAttribute("click-action", "lightbox");
    document.body.appendChild(el);

    await waitFor(() => {
      expect(
        el.shadowRoot?.querySelector(".met-figure__media"),
      ).toBeInTheDocument();
    });
    (
      el.shadowRoot?.querySelector(".met-figure__media") as HTMLElement
    )?.click();

    // The lightbox renders as a native <dialog> directly inside the
    // custom element's own shadow root (Phase 7 - see shared/Lightbox.tsx;
    // it used to portal to document.body, which is why this used to query
    // the whole document instead).
    await waitFor(() => {
      expect(
        el.shadowRoot?.querySelector(".met-figure__lightbox-img"),
      ).toHaveAttribute("src", "full-res.jpg");
    });

    document.body.removeChild(el);
  });

  it("the legacy wiki-figure tag renders identically to met-figure - the actual point of keeping it registered", async () => {
    const el = document.createElement("wiki-figure");
    el.setAttribute("src", "img.png");
    el.setAttribute("caption", "x");
    document.body.appendChild(el);

    await waitFor(() => {
      expect(
        el.shadowRoot?.querySelector(".met-figure__caption"),
      ).toHaveTextContent("x");
    });

    document.body.removeChild(el);
  });
});
