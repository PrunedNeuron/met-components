import { waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import "./Figure.element";

// The Figure.test.tsx suite renders <Figure> directly with JS props - it
// never goes through the actual browser attribute-parsing / r2wc
// prop-mapping path, so it could not have caught a bug like passing
// camelCase HTML attributes that r2wc actually expects in kebab-case.
// These tests exercise the REAL custom element via setAttribute(), the
// same path a DokuWiki page actually uses, specifically to catch that
// class of bug.
describe("<wiki-figure> custom element (real attribute path)", () => {
  it("is registered", () => {
    expect(customElements.get("wiki-figure")).toBeDefined();
  });

  it("applies caption-align (kebab-case) when set as a real HTML attribute", async () => {
    const el = document.createElement("wiki-figure");
    el.setAttribute("src", "img.png");
    el.setAttribute("caption", "x");
    el.setAttribute("caption-align", "center");
    document.body.appendChild(el);

    await waitFor(() => {
      const captionEl = el.shadowRoot?.querySelector(".dw-figure__caption");
      expect(captionEl).toHaveClass("dw-figure__caption--center");
    });

    document.body.removeChild(el);
  });

  it("does NOT apply alignment when the camelCase form is used - documents the actual, easy-to-hit failure mode", async () => {
    const el = document.createElement("wiki-figure");
    el.setAttribute("src", "img.png");
    el.setAttribute("caption", "x");
    el.setAttribute("captionAlign", "center"); // wrong on purpose
    document.body.appendChild(el);

    await waitFor(() => {
      const captionEl = el.shadowRoot?.querySelector(".dw-figure__caption");
      expect(captionEl).toBeInTheDocument();
    });

    const captionEl = el.shadowRoot?.querySelector(".dw-figure__caption");
    expect(captionEl?.className ?? "").not.toContain(
      "dw-figure__caption--center",
    );

    document.body.removeChild(el);
  });

  it("applies full-src (kebab-case) as the lightbox image, distinct from the thumbnail src", async () => {
    const el = document.createElement("wiki-figure");
    el.setAttribute("src", "thumb.jpg");
    el.setAttribute("full-src", "full-res.jpg");
    el.setAttribute("caption", "x");
    el.setAttribute("click-action", "lightbox");
    document.body.appendChild(el);

    await waitFor(() => {
      expect(
        el.shadowRoot?.querySelector(".dw-figure__media"),
      ).toBeInTheDocument();
    });
    (el.shadowRoot?.querySelector(".dw-figure__media") as HTMLElement)?.click();

    await waitFor(() => {
      expect(
        el.shadowRoot?.querySelector(".dw-figure__lightbox-img"),
      ).toHaveAttribute("src", "full-res.jpg");
    });

    document.body.removeChild(el);
  });
});
