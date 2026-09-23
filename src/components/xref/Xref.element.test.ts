import { waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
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

  it("keeps an explicit label and native fragment link when its target is missing", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const element = xref("missing-figure", "Fig. 99");
    await waitFor(() => {
      const link = element.shadowRoot?.querySelector("a");
      expect(link).toHaveTextContent("Fig. 99");
      expect(link).toHaveAttribute("href", "#missing-figure");
    });
  });
});
