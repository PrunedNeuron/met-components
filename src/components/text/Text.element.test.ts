import { describe, expect, it } from "vitest";
import "./Text.element";

describe("<met-text> custom element (real attribute path)", () => {
  it("is registered and attaches no shadow root", () => {
    expect(customElements.get("met-text")).toBeDefined();

    const el = document.createElement("met-text");
    document.body.appendChild(el);
    expect(el.shadowRoot).toBeNull();
    document.body.removeChild(el);
  });

  it("is a genuine no-op by default - no attributes, no coerced property values", () => {
    const el = document.createElement("met-text") as HTMLElement &
      Record<string, unknown>;
    document.body.appendChild(el);

    expect(el.justify).toBeUndefined();
    expect(el.align).toBeUndefined();
    expect(el.wrap).toBeUndefined();
    expect(el.case).toBeUndefined();
    expect(el.getAttributeNames()).toHaveLength(0);

    document.body.removeChild(el);
  });

  it("exposes justify/align/wrap/case as real, correctly-coerced typed properties", () => {
    const el = document.createElement("met-text") as HTMLElement &
      Record<string, unknown>;
    el.setAttribute("justify", "");
    el.setAttribute("align", "center");
    el.setAttribute("wrap", "pretty");
    el.setAttribute("case", "upper");
    document.body.appendChild(el);

    expect(el.justify).toBe(true);
    expect(el.align).toBe("center");
    expect(el.wrap).toBe("pretty");
    expect(el.case).toBe("upper");

    document.body.removeChild(el);
  });

  it("never hides, moves, or clones its own light-DOM authored content", () => {
    const el = document.createElement("met-text");
    el.setAttribute("justify", "");
    el.innerHTML = "<p>Real authored content.</p>";
    document.body.appendChild(el);

    expect(el.children).toHaveLength(1);
    expect(el.querySelector("p")?.textContent).toBe("Real authored content.");
    expect(el.hidden).toBe(false);

    document.body.removeChild(el);
  });

  it("a live attribute edit (e.g. from DokuWiki's live preview) updates the property", () => {
    const el = document.createElement("met-text") as HTMLElement &
      Record<string, unknown>;
    el.setAttribute("case", "upper");
    document.body.appendChild(el);
    expect(el.case).toBe("upper");

    el.setAttribute("case", "lower");
    expect(el.case).toBe("lower");

    document.body.removeChild(el);
  });

  it("a JS property assignment reflects back to its HTML attribute", () => {
    const el = document.createElement("met-text") as HTMLElement &
      Record<string, unknown>;
    document.body.appendChild(el);

    el.align = "justify";
    expect(el.getAttribute("align")).toBe("justify");

    el.justify = true;
    expect(el.getAttribute("justify")).toBe("");

    document.body.removeChild(el);
  });
});
