import { describe, expect, it } from "vitest";
import "./Tab.element";

describe("<met-tab> custom element (real attribute path)", () => {
  it("is registered, has no legacy alias, and attaches no shadow root", () => {
    expect(customElements.get("met-tab")).toBeDefined();
    expect(customElements.get("wiki-tab")).toBeUndefined();

    const el = document.createElement("met-tab");
    document.body.appendChild(el);
    expect(el.shadowRoot).toBeNull();
    document.body.removeChild(el);
  });

  it("exposes label/disabled as real, correctly-coerced typed properties", () => {
    const el = document.createElement("met-tab") as HTMLElement &
      Record<string, unknown>;
    el.id = "abstract";
    el.setAttribute("label", "Abstract");
    el.setAttribute("disabled", "");
    document.body.appendChild(el);

    expect(el.label).toBe("Abstract");
    expect(el.disabled).toBe(true);
    // The native id accessor - not a custom accessor this element defines
    // - keeps working exactly as normal (see Tab.element.ts/
    // defineMetLightElement.ts's own comments on why `id` is skipped).
    expect(el.id).toBe("abstract");
    expect(document.getElementById("abstract")).toBe(el);

    document.body.removeChild(el);
  });

  it("never hides, moves, or clones its own light-DOM authored content", () => {
    const el = document.createElement("met-tab");
    el.setAttribute("label", "Abstract");
    el.innerHTML =
      "<h3 data-met-tab-fallback-heading>Abstract</h3><p>Real authored content.</p>";
    document.body.appendChild(el);

    expect(el.children).toHaveLength(2);
    expect(el.querySelector("[data-met-tab-fallback-heading]")).not.toBeNull();
    expect(el.querySelector("p")?.textContent).toBe("Real authored content.");
    expect(el.hidden).toBe(false);

    document.body.removeChild(el);
  });

  it("a live attribute edit (e.g. from DokuWiki's live preview) updates the property", () => {
    const el = document.createElement("met-tab") as HTMLElement &
      Record<string, unknown>;
    el.setAttribute("label", "2025");
    document.body.appendChild(el);
    expect(el.label).toBe("2025");

    el.setAttribute("label", "2026");
    expect(el.label).toBe("2026");

    document.body.removeChild(el);
  });
});
