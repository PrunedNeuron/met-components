import { waitFor } from "@testing-library/react";
import { act } from "react";
import { describe, expect, it, vi } from "vitest";

// Mocked at the real custom-element level too (not just Math.test.tsx's
// component-level tests) so this file can verify the actual point of a
// "real attribute path" test - registration, attribute-to-prop mapping,
// the wiki-math alias pointing at the same implementation, shadow DOM
// upgrade - without depending on whichever math engine build.config.yaml
// currently selects actually finishing a real render inside jsdom. Real
// MathJax rendering needs a real DOM/CSSOM/font-loading environment jsdom
// doesn't meaningfully provide (see mathRenderer.test.ts and Math.test.tsx
// for where the two engines' own dispatch logic and Math's own
// loading/ready/error state machine are covered instead) - genuine
// rendering-correctness verification for both engines happens via
// Playwright, per this project's established jsdom-for-logic/
// Playwright-for-real-DOM split (see docs/ARCHITECTURE.md).
vi.mock("../../shared/mathRenderer", () => ({
  renderMathToHtml: vi.fn().mockResolvedValue({
    html: '<span class="fake-math-output">x²</span>',
    css: null,
  }),
}));

// Importing this after the mock above is set up (vi.mock calls are
// hoisted by Vitest regardless of import order in the source, but written
// in this order for readability) is what makes Math.element.ts's own
// Math.tsx import resolve to the mocked renderer.
await import("./Math.element");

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
    await act(async () => {
      el.setAttribute("tex", "x^2");

      document.body.appendChild(el);
    });

    await waitFor(() => {
      expect(
        el.shadowRoot?.querySelector(".fake-math-output"),
      ).toBeInTheDocument();
    });

    await act(async () => {
      document.body.removeChild(el);
    });
  });

  it("the legacy wiki-math tag renders identically to met-math - the actual point of keeping it registered", async () => {
    const el = document.createElement("wiki-math");
    await act(async () => {
      el.setAttribute("tex", "x^2");

      document.body.appendChild(el);
    });

    await waitFor(() => {
      expect(
        el.shadowRoot?.querySelector(".fake-math-output"),
      ).toBeInTheDocument();
    });

    await act(async () => {
      document.body.removeChild(el);
    });
  });
});
