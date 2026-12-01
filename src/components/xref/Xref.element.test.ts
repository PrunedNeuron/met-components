import { fireEvent, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import "../bibliography/Bibliography.element";
import "../figure/Figure.element";
import "./Xref.element";

afterEach(() => {
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

function xref(target: string, text?: string): HTMLElement {
  const element = document.createElement("met-xref");
  element.setAttribute("target", target);
  if (text) element.setAttribute("text", text);
  document.body.prepend(element);
  return element;
}

describe("<met-xref>", () => {
  it("derives its label and shared preview from the public Figure descriptor", async () => {
    const figure = document.createElement("met-figure");
    figure.id = "fig-turbulence";
    figure.setAttribute("src", "https://example.com/turbulence.png");
    figure.setAttribute("title", "Figure 2");
    figure.setAttribute("caption", "Conceptual diagram of turbulence.");
    document.body.append(figure);

    const element = xref("fig-turbulence");
    await waitFor(() =>
      expect(element.shadowRoot?.querySelector("a")).toHaveTextContent(
        "Figure 2",
      ),
    );
    const link = element.shadowRoot?.querySelector("a") as HTMLAnchorElement;
    link.focus();
    await waitFor(() => {
      const preview = element.shadowRoot?.querySelector(".met-scholar-preview");
      expect(preview).toHaveAttribute("aria-hidden", "false");
      expect(preview).toHaveTextContent("Conceptual diagram of turbulence.");
      expect(preview?.querySelector("img")).toHaveAttribute(
        "src",
        "https://example.com/turbulence.png",
      );
    });
  });

  it('derives a shortened label with format="short", only for labels that clearly begin with Figure', async () => {
    const figure = document.createElement("met-figure");
    figure.id = "fig-turbulence";
    figure.setAttribute("title", "Figure 2");
    document.body.append(figure);

    const element = xref("fig-turbulence");
    element.setAttribute("format", "short");
    await waitFor(() =>
      expect(element.shadowRoot?.querySelector("a")).toHaveTextContent(
        "Fig. 2",
      ),
    );

    figure.setAttribute("title", "Conceptual overview");
    await waitFor(() =>
      expect(element.shadowRoot?.querySelector("a")).toHaveTextContent(
        "Conceptual overview",
      ),
    );
  });

  it("labels heading targets with their text and shortens Section/Equation", async () => {
    const heading = document.createElement("h3");
    heading.id = "methods";
    heading.textContent = "Section 3 Methods";
    document.body.append(heading);
    const element = xref("methods");
    await waitFor(() =>
      expect(element.shadowRoot?.querySelector("a")).toHaveTextContent(
        "Section 3 Methods",
      ),
    );
    element.setAttribute("format", "short");
    await waitFor(() =>
      expect(element.shadowRoot?.querySelector("a")).toHaveTextContent(
        "Sect. 3 Methods",
      ),
    );
    heading.remove();
  });

  it("converts a rich-text figure title to plain text for the derived label and preview", async () => {
    const figure = document.createElement("met-figure");
    figure.id = "fig-rich-title";
    figure.setAttribute("title", "<strong>Figure 1</strong>");
    document.body.append(figure);

    const element = xref("fig-rich-title");
    await waitFor(() =>
      expect(element.shadowRoot?.querySelector("a")).toHaveTextContent(
        "Figure 1",
      ),
    );
    expect(element.shadowRoot?.querySelector("a")?.innerHTML).not.toContain(
      "<strong>",
    );
  });

  it("keeps an explicit label and native fragment link when its target is missing", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const element = xref("missing-figure", "Fig. 99");
    await waitFor(() => {
      const link = element.shadowRoot?.querySelector("a");
      expect(link).toHaveTextContent("Fig. 99");
      expect(link).toHaveAttribute("href", "#missing-figure");
    });
  });

  it("never throws for malformed markup and degrades harmlessly", async () => {
    const noTarget = document.createElement("met-xref");
    document.body.prepend(noTarget);
    await waitFor(() => expect(noTarget.shadowRoot?.textContent).toBe(""));
    expect(noTarget.shadowRoot?.querySelector("a")).toBeNull();

    const textOnly = document.createElement("met-xref");
    textOnly.setAttribute("text", "something");
    document.body.prepend(textOnly);
    await waitFor(() =>
      expect(textOnly.shadowRoot?.textContent).toBe("something"),
    );
    expect(textOnly.shadowRoot?.querySelector("a")).toBeNull();

    const blankTarget = xref("");
    await waitFor(() => expect(blankTarget.shadowRoot?.textContent).toBe(""));
    expect(blankTarget.shadowRoot?.querySelector("a")).toBeNull();

    const whitespaceTarget = xref("   ", "Fig. 99");
    await waitFor(() =>
      expect(whitespaceTarget.shadowRoot?.textContent).toBe("Fig. 99"),
    );
    expect(whitespaceTarget.shadowRoot?.querySelector("a")).toBeNull();
  });
});

describe("<met-xref> bibliography-level previews (scope resolution)", () => {
  let scopeSequence = 0;

  function scope(previews: boolean | undefined): {
    section: HTMLElement;
    element: HTMLElement;
  } {
    scopeSequence += 1;
    const targetId = `fig-scope-target-${scopeSequence}`;
    const section = document.createElement("section");
    const figure = document.createElement("met-figure");
    figure.id = targetId;
    figure.setAttribute("src", "target.png");
    figure.setAttribute("title", "Figure 2");
    section.appendChild(figure);
    const element = xref(targetId);
    section.appendChild(element);
    const bib = document.createElement("met-bibliography");
    if (previews !== undefined) bib.setAttribute("previews", String(previews));
    section.appendChild(bib);
    document.body.appendChild(section);
    return { section, element };
  }

  it("previews default to enabled when no controlling bibliography sets previews at all", async () => {
    const { element } = scope(undefined);
    await waitFor(() =>
      expect(element.shadowRoot?.querySelector("a")).not.toBeNull(),
    );
    const link = element.shadowRoot?.querySelector("a") as HTMLAnchorElement;
    fireEvent.focus(link);
    await waitFor(() =>
      expect(
        element.shadowRoot?.querySelector(".met-scholar-preview"),
      ).toHaveAttribute("aria-hidden", "false"),
    );
  });

  it("the scope's controlling bibliography previews=false disables this xref's preview", async () => {
    const { element } = scope(false);
    await waitFor(() =>
      expect(element.shadowRoot?.querySelector("a")).not.toBeNull(),
    );
    const link = element.shadowRoot?.querySelector("a") as HTMLAnchorElement;
    fireEvent.focus(link);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(
      element.shadowRoot?.querySelector(".met-scholar-preview"),
    ).toHaveAttribute("aria-hidden", "true");
  });

  it("click navigation still works when the scope's bibliography disables previews", async () => {
    const { element } = scope(false);
    await waitFor(() =>
      expect(element.shadowRoot?.querySelector("a")).not.toBeNull(),
    );
    const link = element.shadowRoot?.querySelector("a") as HTMLAnchorElement;
    expect(fireEvent.click(link)).toBe(false);
    expect(link.getAttribute("href")).toMatch(/^#fig-scope-target-/);
  });

  it("multiple local bibliographies/scopes do not interfere with each other", async () => {
    const { element: elementOff } = scope(false);
    const { element: elementOn } = scope(true);

    await waitFor(() => {
      expect(elementOff.shadowRoot?.querySelector("a")).not.toBeNull();
      expect(elementOn.shadowRoot?.querySelector("a")).not.toBeNull();
    });

    const linkOff = elementOff.shadowRoot?.querySelector(
      "a",
    ) as HTMLAnchorElement;
    fireEvent.focus(linkOff);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(
      elementOff.shadowRoot?.querySelector(".met-scholar-preview"),
    ).toHaveAttribute("aria-hidden", "true");
    fireEvent.blur(linkOff);

    const linkOn = elementOn.shadowRoot?.querySelector(
      "a",
    ) as HTMLAnchorElement;
    fireEvent.focus(linkOn);
    await waitFor(() =>
      expect(
        elementOn.shadowRoot?.querySelector(".met-scholar-preview"),
      ).toHaveAttribute("aria-hidden", "false"),
    );
  });
});
