import { fireEvent, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import "../bibliography/Bibliography.element";
import "../cite/Cite.element";
import "./Reference.element";

afterEach(() => {
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

function mount(): { bibliography: HTMLElement; reference: HTMLElement } {
  const bibliography = document.createElement("met-bibliography");
  bibliography.setAttribute("label", "References");
  const reference = document.createElement("met-reference");
  reference.id = "ref-kotsche-2026";
  reference.setAttribute("author-short", "Kötsche et al.");
  reference.setAttribute("year", "2026");
  reference.setAttribute("authors", "Kötsche, A.; Maahn, M.");
  reference.setAttribute("title", "Snow microphysical processes");
  reference.setAttribute("doi", "10.5194/acp-26-3277-2026");
  reference.innerHTML = "<p>Manually authored <em>reference</em> text.</p>";
  bibliography.append(reference);
  document.body.append(bibliography);
  return { bibliography, reference };
}

describe("<met-bibliography>/<met-reference>", () => {
  it("preserves and slots the authoritative light-DOM body", async () => {
    const { bibliography, reference } = mount();
    await waitFor(() =>
      expect(reference.shadowRoot?.querySelector("slot")).not.toBeNull(),
    );
    expect(reference.querySelector("p")?.textContent).toBe(
      "Manually authored reference text.",
    );
    expect(
      bibliography.shadowRoot?.querySelector('[role="doc-bibliography"]'),
    ).not.toBeNull();
    expect(
      reference.shadowRoot?.querySelector('[role="doc-biblioentry"]'),
    ).not.toBeNull();
  });

  it("adds DOI and BibTeX copy actions", async () => {
    const clipboard = { writeText: vi.fn().mockResolvedValue(undefined) };
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: clipboard,
    });
    const { reference } = mount();
    await waitFor(() =>
      expect(reference.shadowRoot?.querySelectorAll("button").length).toBe(2),
    );
    const buttons = Array.from(
      reference.shadowRoot?.querySelectorAll("button") ?? [],
    );
    fireEvent.click(
      buttons.find((button) => button.textContent === "Copy DOI") as Element,
    );
    await waitFor(() =>
      expect(clipboard.writeText).toHaveBeenCalledWith(
        "10.5194/acp-26-3277-2026",
      ),
    );
    fireEvent.click(
      buttons.find((button) => button.textContent === "Copy BibTeX") as Element,
    );
    await waitFor(() =>
      expect(clipboard.writeText.mock.calls[1]?.[0]).toContain(
        "@article{kotsche2026",
      ),
    );
  });

  it("shows a live citation count and simple first-citation backlink", async () => {
    const citation = document.createElement("met-cite");
    citation.setAttribute("ref", "ref-kotsche-2026");
    document.body.append(citation);
    const { reference } = mount();
    await waitFor(() =>
      expect(
        reference.shadowRoot?.querySelector('[role="doc-backlink"]'),
      ).toHaveTextContent("Cited 1×"),
    );
  });

  it("generates a readable fallback only when no body was authored", async () => {
    const reference = document.createElement("met-reference");
    reference.id = "metadata-only";
    reference.setAttribute("authors", "Kötsche, A.; Maahn, M.");
    reference.setAttribute("year", "2026");
    reference.setAttribute("title", "Snow microphysical processes");
    document.body.append(reference);
    await waitFor(() =>
      expect(
        reference.shadowRoot?.querySelector(".met-reference__content"),
      ).toHaveTextContent(
        "Kötsche, A.; Maahn, M., 2026, Snow microphysical processes",
      ),
    );
  });
});
