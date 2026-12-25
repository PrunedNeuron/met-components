import { afterEach, describe, expect, it } from "vitest";
import {
  PROJECT_PRESETS,
  projectContract,
} from "../../contracts/project.contract";
import "./Project.element";

describe("<met-project> custom element (real attribute path)", () => {
  afterEach(() => {
    document.body.replaceChildren();
  });

  it("is registered and attaches no shadow root", () => {
    expect(customElements.get("met-project")).toBeDefined();

    const el = document.createElement("met-project");
    document.body.appendChild(el);
    expect(el.shadowRoot).toBeNull();
  });

  it("has no coerced property values by default", () => {
    const el = document.createElement("met-project") as HTMLElement &
      Record<string, unknown>;
    document.body.appendChild(el);

    expect(el.layout).toBeUndefined();
    expect(el.variant).toBeUndefined();
    expect(el.width).toBeUndefined();
    expect(el.maxWidth).toBeUndefined();
    expect(el.background).toBeUndefined();
    expect(el.shadow).toBeUndefined();
    expect(el.border).toBeUndefined();
    expect(el.radius).toBeUndefined();
    expect(el.overflow).toBeUndefined();
    expect(el.padding).toBeUndefined();
    expect(el.getAttributeNames()).toHaveLength(0);
  });

  it("exposes every prop as a real, correctly-coerced typed property", () => {
    const el = document.createElement("met-project") as HTMLElement &
      Record<string, unknown>;
    el.setAttribute("layout", "box");
    el.setAttribute("variant", "plain");
    el.setAttribute("width", "wide");
    el.setAttribute("background", "surface");
    el.setAttribute("shadow", "medium");
    el.setAttribute("border", "strong");
    el.setAttribute("radius", "lg");
    el.setAttribute("overflow", "visible");
    el.setAttribute("padding", "md");
    document.body.appendChild(el);

    expect(el.layout).toBe("box");
    expect(el.variant).toBe("plain");
    expect(el.width).toBe("wide");
    expect(el.background).toBe("surface");
    expect(el.shadow).toBe("medium");
    expect(el.border).toBe("strong");
    expect(el.radius).toBe("lg");
    expect(el.overflow).toBe("visible");
    expect(el.padding).toBe("md");
  });

  it("never hides, moves, or clones its own light-DOM authored children", () => {
    const el = document.createElement("met-project");
    el.innerHTML =
      "<h1>Project title</h1><met-tabs><met-tab id='a' label='A'><p>Real authored content.</p></met-tab></met-tabs>";
    const heading = el.querySelector("h1");
    const tab = el.querySelector("met-tab");
    document.body.appendChild(el);

    expect(el.querySelector("h1")).toBe(heading);
    expect(el.querySelector("met-tab")).toBe(tab);
    expect(el.querySelector("p")?.textContent).toBe("Real authored content.");
    expect(el.hidden).toBe(false);
  });

  it("a live attribute edit (e.g. from DokuWiki's live preview) updates the property", () => {
    const el = document.createElement("met-project") as HTMLElement &
      Record<string, unknown>;
    el.setAttribute("variant", "card");
    document.body.appendChild(el);
    expect(el.variant).toBe("card");

    el.setAttribute("variant", "plain");
    expect(el.variant).toBe("plain");
  });

  it("a JS property assignment reflects back to its HTML attribute", () => {
    const el = document.createElement("met-project") as HTMLElement &
      Record<string, unknown>;
    document.body.appendChild(el);

    el.width = "reading";
    expect(el.getAttribute("width")).toBe("reading");

    el.variant = "plain";
    expect(el.getAttribute("variant")).toBe("plain");
  });

  it("offers every defined preset, and expands only the project's own attributes", () => {
    expect(projectContract.props.preset.values).toEqual(
      Object.keys(PROJECT_PRESETS),
    );
    const el = document.createElement("met-project");
    el.setAttribute("preset", "report");
    el.setAttribute("width", "full");
    el.innerHTML = "<met-tabs></met-tabs>";
    document.body.appendChild(el);
    expect(el.getAttribute("layout")).toBe("box");
    expect(el.getAttribute("width")).toBe("full");
    expect(el.querySelector("met-tabs")?.hasAttribute("variant")).toBe(false);
  });

  describe("maxWidth -> --met-project-max-width-attr inline style", () => {
    it("sets the inline custom property for a valid positive number", () => {
      const el = document.createElement("met-project") as HTMLElement &
        Record<string, unknown>;
      el.setAttribute("max-width", "1360");
      document.body.appendChild(el);

      expect(el.maxWidth).toBe(1360);
      expect(el.style.getPropertyValue("--met-project-max-width-attr")).toBe(
        "1360px",
      );
    });

    it("ignores a negative or zero max-width, leaving no inline override", () => {
      const el = document.createElement("met-project") as HTMLElement &
        Record<string, unknown>;
      el.setAttribute("max-width", "-100");
      document.body.appendChild(el);

      expect(el.style.getPropertyValue("--met-project-max-width-attr")).toBe(
        "",
      );

      el.setAttribute("max-width", "0");
      expect(el.style.getPropertyValue("--met-project-max-width-attr")).toBe(
        "",
      );
    });

    it("ignores an unparseable max-width", () => {
      const el = document.createElement("met-project") as HTMLElement &
        Record<string, unknown>;
      el.setAttribute("max-width", "not-a-number");
      document.body.appendChild(el);

      expect(el.maxWidth).toBeUndefined();
      expect(el.style.getPropertyValue("--met-project-max-width-attr")).toBe(
        "",
      );
    });

    it("removing the attribute removes the inline override", () => {
      const el = document.createElement("met-project") as HTMLElement &
        Record<string, unknown>;
      el.setAttribute("max-width", "1360");
      document.body.appendChild(el);
      expect(el.style.getPropertyValue("--met-project-max-width-attr")).toBe(
        "1360px",
      );

      el.removeAttribute("max-width");
      expect(el.style.getPropertyValue("--met-project-max-width-attr")).toBe(
        "",
      );
    });

    it("a JS property assignment also syncs the inline style", () => {
      const el = document.createElement("met-project") as HTMLElement &
        Record<string, unknown>;
      document.body.appendChild(el);

      el.maxWidth = 1500;
      expect(el.getAttribute("max-width")).toBe("1500");
      expect(el.style.getPropertyValue("--met-project-max-width-attr")).toBe(
        "1500px",
      );

      el.maxWidth = undefined;
      expect(el.getAttribute("max-width")).toBeNull();
      expect(el.style.getPropertyValue("--met-project-max-width-attr")).toBe(
        "",
      );
    });
    it("accepts a length with a unit, keeping the unit verbatim", () => {
      const el = document.createElement("met-project") as HTMLElement &
        Record<string, unknown>;
      document.body.appendChild(el);
      for (const value of ["80%", "60rem", "90vw", "70cqi", "1200px"]) {
        el.setAttribute("max-width", value);
        expect(el.maxWidth).toBe(value);
        expect(el.style.getPropertyValue("--met-project-max-width-attr")).toBe(
          value,
        );
      }
    });

    it("accepts a min()/clamp() expression", () => {
      const el = document.createElement("met-project") as HTMLElement &
        Record<string, unknown>;
      el.setAttribute("max-width", "min(100%, 72rem)");
      document.body.appendChild(el);
      expect(el.maxWidth).toBe("min(100%, 72rem)");
      expect(el.style.getPropertyValue("--met-project-max-width-attr")).toBe(
        "min(100%, 72rem)",
      );
    });

    it("rejects an unknown unit, a zero length and hostile input", () => {
      const el = document.createElement("met-project") as HTMLElement &
        Record<string, unknown>;
      document.body.appendChild(el);
      for (const value of ["80parsecs", "0%", "url(x)", "10px; color: red"]) {
        el.setAttribute("max-width", value);
        expect(
          el.style.getPropertyValue("--met-project-max-width-attr"),
          value,
        ).toBe("");
      }
    });

    it("a string property assignment reflects the attribute and the style", () => {
      const el = document.createElement("met-project") as HTMLElement &
        Record<string, unknown>;
      document.body.appendChild(el);
      el.maxWidth = "80%";
      expect(el.getAttribute("max-width")).toBe("80%");
      expect(el.style.getPropertyValue("--met-project-max-width-attr")).toBe(
        "80%",
      );
    });
  });
});
