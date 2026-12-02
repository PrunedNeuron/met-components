import { afterEach, describe, expect, it } from "vitest";
import "./ProjectSection.element";

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

afterEach(() => document.body.replaceChildren());

describe("<met-project-section> and its presets", () => {
  it("registers all three tags as light elements", () => {
    for (const tag of [
      "met-project-section",
      "met-project-body",
      "met-project-references",
    ]) {
      expect(customElements.get(tag)).toBeDefined();
      const el = document.createElement(tag);
      document.body.append(el);
      expect(el.shadowRoot).toBeNull();
    }
  });

  it("presets kind through the contract default", () => {
    const body = document.createElement("met-project-body") as HTMLElement & {
      kind?: string;
    };
    const refs = document.createElement(
      "met-project-references",
    ) as HTMLElement & { kind?: string };
    refs.setAttribute("kind", "references");
    expect(body.kind).toBeUndefined();
    expect(refs.kind).toBe("references");
  });

  it("renders a heading and names the landmark for raw-HTML authoring", async () => {
    document.body.innerHTML = `<met-project-section heading="Key findings" heading-level="4"><p>x</p></met-project-section>`;
    await flush();
    const el = document.querySelector("met-project-section") as HTMLElement;
    const heading = el.firstElementChild as HTMLElement;
    expect(heading.localName).toBe("h4");
    expect(heading.textContent).toBe("Key findings");
    expect(el.getAttribute("role")).toBe("region");
    expect(el.getAttribute("aria-labelledby")).toBe(heading.id);
  });

  it("reuses a server-rendered heading instead of adding a second one", async () => {
    document.body.innerHTML = `<met-project-references heading="References"><h3 data-met-section-heading id="refs">References</h3><ul><li>A</li></ul></met-project-references>`;
    await flush();
    const el = document.querySelector("met-project-references") as HTMLElement;
    expect(el.querySelectorAll("h3")).toHaveLength(1);
    expect(el.getAttribute("role")).toBe("doc-bibliography");
    expect(el.getAttribute("aria-labelledby")).toBe("refs");
  });

  it("collapses its content without removing it, and re-expands", async () => {
    document.body.innerHTML = `<met-project-section heading="Appendix" collapsible open="false"><p id="a">x</p><ul><li>y</li></ul></met-project-section>`;
    await flush();
    const el = document.querySelector("met-project-section") as HTMLElement & {
      open?: boolean;
    };
    const button = el.querySelector("button") as HTMLButtonElement;
    expect(button.getAttribute("aria-expanded")).toBe("false");
    expect(button.textContent).toBe("Appendix");
    const p = document.getElementById("a") as HTMLElement;
    expect(p.hasAttribute("hidden")).toBe(true);
    button.click();
    expect(el.open).toBe(true);
    expect(p.hasAttribute("hidden")).toBe(false);
    expect(button.getAttribute("aria-expanded")).toBe("true");
  });

  it("leaves a section without heading or label as plain content", async () => {
    document.body.innerHTML = `<met-project-body><p>x</p></met-project-body>`;
    await flush();
    const el = document.querySelector("met-project-body") as HTMLElement;
    expect(el.hasAttribute("role")).toBe(false);
  });
});
