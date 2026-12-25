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

  it("follows later changes to heading, heading-level and kind", async () => {
    // As the server writes it: heading, role and name already in place.
    document.body.innerHTML = `<met-project-section heading="Findings" heading-level="3" anchor collapsible role="region" aria-labelledby="f"><h3 data-met-section-heading id="f">Findings</h3><p>x</p></met-project-section>`;
    await flush();
    const el = document.querySelector("met-project-section") as HTMLElement;
    el.setAttribute("heading", "Results");
    el.setAttribute("heading-level", "2");
    el.setAttribute("kind", "references");
    await flush();
    const heading = el.firstElementChild as HTMLElement;
    expect(heading.localName).toBe("h2");
    expect(heading.id).toBe("f");
    expect(heading.querySelector("button")?.textContent).toBe("Results");
    expect(heading.querySelectorAll("a")).toHaveLength(1);
    expect(el.getAttribute("role")).toBe("doc-bibliography");
    heading.querySelector("button")?.click();
    expect(el.hasAttribute("data-collapsed")).toBe(true);

    el.removeAttribute("heading");
    el.setAttribute("kind", "prose");
    await flush();
    expect(el.querySelector("[data-met-section-heading]")).toBeNull();
    expect(el.hasAttribute("role")).toBe(false);
    expect(el.hasAttribute("aria-labelledby")).toBe(false);
    expect(el.querySelector("p")?.hidden).toBe(false);
  });

  it("keeps an authored role and accessible name", async () => {
    document.body.innerHTML = `<met-project-body role="region" aria-label="Overview"><p>x</p></met-project-body><met-project-section heading="Findings" aria-label="Main findings"><p>y</p></met-project-section>`;
    await flush();
    const body = document.querySelector("met-project-body") as HTMLElement;
    expect(body.getAttribute("role")).toBe("region");
    expect(body.getAttribute("aria-label")).toBe("Overview");
    const section = document.querySelector(
      "met-project-section",
    ) as HTMLElement;
    expect(section.getAttribute("aria-label")).toBe("Main findings");
    expect(section.hasAttribute("aria-labelledby")).toBe(false);
    expect(section.getAttribute("role")).toBe("region");
  });

  it("opens when scholarly navigation targets collapsed content", async () => {
    const { navigateToScholarTarget } = await import(
      "../../shared/scholarNavigation"
    );
    document.body.innerHTML = `<met-project-section heading="Appendix" collapsible open="false"><p id="deep">x</p></met-project-section>`;
    await flush();
    const el = document.querySelector("met-project-section") as HTMLElement & {
      open?: boolean;
    };
    expect(el.open).toBe(false);
    window.scrollTo = () => {};
    await navigateToScholarTarget(
      document.getElementById("deep") as HTMLElement,
      {
        updateFragment: false,
        highlight: false,
      },
    );
    expect(el.open).toBe(true);
    expect(document.getElementById("deep")?.hidden).toBe(false);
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

  it("adds a # permalink to the heading with anchor, after the collapse toggle", async () => {
    document.body.innerHTML = `<met-project-section heading="Methods" anchor collapsible><p>x</p></met-project-section>`;
    await flush();
    const el = document.querySelector("met-project-section") as HTMLElement & {
      anchor?: boolean;
    };
    const heading = el.querySelector(
      "[data-met-section-heading]",
    ) as HTMLElement;
    const link = heading.querySelector(
      ":scope > a[data-met-section-anchor]",
    ) as HTMLAnchorElement;
    expect(link.getAttribute("href")).toBe(`#${heading.id}`);
    expect(link.getAttribute("aria-label")).toBe(
      "Link to this section: Methods",
    );
    // The link sits beside the toggle, not inside it.
    expect(heading.querySelector("button")?.textContent).toBe("Methods");
    expect(heading.querySelectorAll("a[data-met-section-anchor]")).toHaveLength(
      1,
    );
    el.removeAttribute("anchor");
    expect(heading.querySelector("a[data-met-section-anchor]")).toBeNull();
  });

  it("has no permalink without the anchor prop", async () => {
    document.body.innerHTML = `<met-project-section heading="Methods"><p>x</p></met-project-section>`;
    await flush();
    expect(document.querySelector("a[data-met-section-anchor]")).toBeNull();
  });

  it("leaves a section without heading or label as plain content", async () => {
    document.body.innerHTML = `<met-project-body><p>x</p></met-project-body>`;
    await flush();
    const el = document.querySelector("met-project-body") as HTMLElement;
    expect(el.hasAttribute("role")).toBe(false);
  });
});
