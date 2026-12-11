import { fireEvent, waitFor } from "@testing-library/react";
import { act } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import "../bibliography/Bibliography.element";
import "../cite/Cite.element";
import "./Reference.element";

afterEach(async () => {
  await act(async () => {
    document.body.replaceChildren();
    vi.restoreAllMocks();
  });
});

function mount(): { bibliography: HTMLElement; reference: HTMLElement } {
  const bibliography = document.createElement("met-bibliography");

  bibliography.setAttribute("label", "References");

  const reference = document.createElement("met-reference");
  reference.id = "ref-kotsche-2026";

  reference.setAttribute("author-short", "Kötsche et al.");

  reference.setAttribute("year", "2026");

  reference.setAttribute("authors", "Kötsche, A.; Maahn, M.");

  reference.setAttribute("publication-title", "Snow microphysical processes");

  reference.setAttribute(
    "container-title",
    "Atmospheric Chemistry and Physics",
  );

  reference.setAttribute("doi", "10.5194/acp-26-3277-2026");

  reference.setAttribute("type", "article");

  reference.innerHTML = "<p>Manually authored <em>reference</em> text.</p>";
  bibliography.append(reference);
  document.body.append(bibliography);
  return { bibliography, reference };
}

describe("<met-bibliography>/<met-reference>", () => {
  it("keeps a named generated fallback slotted until its first commit", () => {
    const reference = document.createElement("met-reference");
    expect(
      reference.shadowRoot?.querySelector(
        'slot[name="met-generated"][data-met-placeholder]',
      ),
    ).not.toBeNull();
  });

  it("preserves and slots the authoritative light-DOM body", async () => {
    const { bibliography, reference } = await act(async () => mount());
    await waitFor(() =>
      expect(
        reference.shadowRoot?.querySelector("slot:not([data-met-placeholder])"),
      ).not.toBeNull(),
    );
    // The generated entry (the default source) is the only content in the
    // document; the authored body is set aside intact, so a selection
    // across the page copies exactly what is rendered.
    expect(
      reference.querySelector("[data-met-reference-generated]"),
    ).not.toBeNull();
    expect(reference.textContent).not.toContain("Manually authored");
    await act(async () => reference.setAttribute("content-source", "manual"));
    await waitFor(() =>
      expect(reference.querySelector("p")?.textContent).toBe(
        "Manually authored reference text.",
      ),
    );
    expect(
      reference.querySelector("[data-met-reference-generated]"),
    ).toBeNull();
    // Numbered by default, so the list is an <ol>: assistive technology
    // announces the same numbering sighted readers see.
    expect(
      bibliography.shadowRoot?.querySelector("ol.met-bibliography__list"),
    ).not.toBeNull();
    expect(reference).toHaveAttribute("role", "listitem");
  });

  it("adds DOI and BibTeX copy actions", async () => {
    const { reference } = await act(async () => mount());
    const clipboard = { writeText: vi.fn().mockResolvedValue(undefined) };
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: clipboard,
    });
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
    const { reference } = await act(async () => mount());
    const citation = document.createElement("met-cite");
    await act(async () => {
      citation.setAttribute("ref", "ref-kotsche-2026");

      document.body.append(citation);
    });
    await waitFor(() =>
      expect(
        reference.shadowRoot?.querySelector(".met-reference__action--backlink"),
      ).toHaveTextContent("Cited 1×"),
    );
  });

  it("moves a shadow-root citation's count when its ref changes", async () => {
    const { bibliography, reference } = await act(async () => mount());
    const other = document.createElement("met-reference");
    other.id = "ref-other";
    other.setAttribute("publication-title", "Another title");
    const host = document.createElement("div");
    const citation = document.createElement("met-cite");
    await act(async () => {
      bibliography.append(other);
      citation.setAttribute("ref", "ref-kotsche-2026");
      host.attachShadow({ mode: "open" }).append(citation);
      document.body.append(host);
    });
    const backlink = (element: HTMLElement) =>
      element.shadowRoot?.querySelector(".met-reference__action--backlink");
    await waitFor(() =>
      expect(backlink(reference)).toHaveTextContent("Cited 1×"),
    );
    await act(async () => citation.setAttribute("ref", "ref-other"));
    await waitFor(() => expect(backlink(other)).toHaveTextContent("Cited 1×"));
    expect(backlink(reference)).toBeNull();
  });

  it("leaves a modified click on the Cited N× backlink to native anchor behavior", async () => {
    const { reference } = await act(async () => mount());
    const citation = document.createElement("met-cite");
    await act(async () => {
      citation.setAttribute("ref", "ref-kotsche-2026");

      document.body.append(citation);
    });
    const backlink = await waitFor(() => {
      const link = reference.shadowRoot?.querySelector(
        ".met-reference__action--backlink",
      ) as HTMLAnchorElement;
      expect(link).toHaveTextContent("Cited 1×");
      return link;
    });

    // dispatchEvent returns false only when preventDefault() was called -
    // by the time it returns, every handler has already run.
    expect(fireEvent.click(backlink, { ctrlKey: true })).toBe(true);
    expect(fireEvent.click(backlink, { button: 1 })).toBe(true);
    expect(fireEvent.click(backlink)).toBe(false);
  });

  it("generates a readable fallback only when no body was authored", async () => {
    const reference = document.createElement("met-reference");
    await act(async () => {
      reference.id = "metadata-only";

      reference.setAttribute("authors", "Kötsche, A.; Maahn, M.");

      reference.setAttribute("year", "2026");

      reference.setAttribute(
        "publication-title",
        "Snow microphysical processes",
      );

      document.body.append(reference);
    });
    await waitFor(() =>
      expect(
        reference.querySelector("[data-met-reference-generated]"),
      ).toHaveTextContent(
        "Kötsche, A. and M. Maahn, 2026: Snow microphysical processes",
      ),
    );
    expect(
      reference.shadowRoot?.querySelector(
        '.met-reference__content slot[name="met-generated"]',
      ),
    ).not.toBeNull();
  });

  it("keeps a metadata fallback visible when the only authored node is a comment", async () => {
    const reference = document.createElement("met-reference");
    await act(async () => {
      reference.setAttribute("publication-title", "Metadata title");
      reference.innerHTML =
        '<!-- editor note --><p data-met-reference-generated slot="met-generated">Server fallback.</p>';
      document.body.append(reference);
    });
    await waitFor(() =>
      expect(
        reference.querySelector("[data-met-reference-generated]"),
      ).toHaveTextContent("Metadata title."),
    );
    expect(
      reference.shadowRoot?.querySelector(
        '.met-reference__content slot[name="met-generated"]',
      ),
    ).not.toBeNull();
  });

  it("keeps the authored body when issue-only metadata cannot form an entry", async () => {
    const reference = document.createElement("met-reference");
    await act(async () => {
      reference.setAttribute("content-source", "generated");
      reference.setAttribute("issue", "10");
      reference.innerHTML = "<p>Authored <em>entry</em>.</p>";
      document.body.append(reference);
    });
    await waitFor(() =>
      expect(
        reference.shadowRoot?.querySelector(".met-reference__content slot"),
      ).not.toBeNull(),
    );
    expect(
      reference.querySelector("[data-met-reference-generated]"),
    ).toBeNull();
    expect(reference.querySelector("p")?.textContent).toBe("Authored entry.");
  });

  it("does not turn unsafe metadata URLs into light-DOM links", async () => {
    const reference = document.createElement("met-reference");
    await act(async () => {
      reference.setAttribute("publication-title", "Metadata title");
      reference.setAttribute("url", "javascript:alert(1)");
      document.body.append(reference);
    });
    await waitFor(() =>
      expect(
        reference.querySelector("[data-met-reference-generated]"),
      ).toHaveTextContent("Metadata title."),
    );
    expect(
      reference.querySelector("[data-met-reference-generated] a"),
    ).toBeNull();
  });

  it("inherits source and style, permits overrides, and preserves authored markup", async () => {
    const { bibliography, reference } = await act(async () => mount());
    await act(async () => {
      bibliography.setAttribute("content-source", "generated");
      bibliography.setAttribute("author-style", "initials-first");
    });
    const content = () =>
      reference.shadowRoot?.querySelector(".met-reference__content");
    const generated = () =>
      reference.querySelector("[data-met-reference-generated]");
    await waitFor(() =>
      expect(generated()).toHaveTextContent(
        "A. Kötsche and M. Maahn, 2026: Snow microphysical processes",
      ),
    );
    expect(
      content()?.querySelector('slot[name="met-generated"]'),
    ).not.toBeNull();
    // The authored markup is set aside, not lost: it returns intact.
    expect(reference.querySelector("em")).toBeNull();

    await act(async () => {
      reference.setAttribute("author-style", "surname-first");
    });
    await waitFor(() =>
      expect(generated()).toHaveTextContent(
        "Kötsche, A. and Maahn, M., 2026: Snow microphysical processes",
      ),
    );
    await act(async () => {
      bibliography.setAttribute("author-conjunction", "ampersand");
    });
    await waitFor(() =>
      expect(generated()).toHaveTextContent(
        "Kötsche, A. & Maahn, M., 2026: Snow microphysical processes",
      ),
    );
    await act(async () => {
      reference.setAttribute("author-conjunction", "none");
    });
    await waitFor(() =>
      expect(generated()).toHaveTextContent(
        "Kötsche, A., Maahn, M., 2026: Snow microphysical processes",
      ),
    );
    await act(async () => {
      reference.removeAttribute("author-conjunction");
      bibliography.removeAttribute("author-conjunction");
    });
    await act(async () => {
      reference.setAttribute("content-source", "manual");
    });
    await waitFor(() =>
      expect(content()?.querySelector("slot")).not.toBeNull(),
    );
    // Back in the document, exactly as authored.
    await waitFor(() =>
      expect(reference.querySelector("em")?.textContent).toBe("reference"),
    );
    await act(async () => {
      reference.removeAttribute("content-source");
      bibliography.setAttribute("content-source", "auto");
    });
    await waitFor(() =>
      expect(content()?.querySelector("slot")).not.toBeNull(),
    );
  });

  it("falls back from unavailable metadata or manual body", async () => {
    const reference = document.createElement("met-reference");
    await act(async () => {
      reference.setAttribute("content-source", "generated");
      reference.innerHTML =
        "<p>Only <a href='https://example.org'>manual</a> text.</p>";
      document.body.append(reference);
    });
    await waitFor(() =>
      expect(
        reference.shadowRoot?.querySelector(".met-reference__content slot"),
      ).not.toBeNull(),
    );
    await act(async () => {
      reference.setAttribute("content-source", "manual");
      reference.setAttribute("publication-title", "Metadata title");
      reference.replaceChildren();
    });
    await waitFor(() =>
      expect(
        reference.querySelector("[data-met-reference-generated]"),
      ).toHaveTextContent("Metadata title."),
    );
  });

  it("renders no visible heading by default, naming the section accessibly instead", async () => {
    const { bibliography } = await act(async () => mount());
    await waitFor(() =>
      expect(
        bibliography.shadowRoot?.querySelector(".met-bibliography"),
      ).toHaveAttribute("aria-label", "References"),
    );
    expect(bibliography.shadowRoot?.querySelector("h2")).toBeNull();
  });

  it("renders a visible heading at the requested level when heading-level is set", async () => {
    const { bibliography } = await act(async () => mount());
    await act(async () => {
      bibliography.setAttribute("heading-level", "3");
    });
    await waitFor(() => {
      const heading = bibliography.shadowRoot?.querySelector("h3");
      expect(heading).toHaveTextContent("References");
      expect(
        bibliography.shadowRoot?.querySelector(".met-bibliography"),
      ).toHaveAttribute("aria-labelledby", heading?.id);
    });
  });

  it("legacy with heading-level=none renders no internal visible heading, only naming the section accessibly", async () => {
    const { bibliography } = await act(async () => mount());
    await act(async () => {
      bibliography.setAttribute("variant", "legacy");

      bibliography.setAttribute("heading-level", "none");
    });
    await waitFor(() =>
      expect(
        bibliography.shadowRoot?.querySelector(".met-bibliography"),
      ).toHaveAttribute("aria-label", "References"),
    );
    expect(
      bibliography.shadowRoot?.querySelector(".met-bibliography__heading"),
    ).toBeNull();
    expect(
      bibliography.shadowRoot?.querySelector(".met-bibliography__legacy-label"),
    ).toBeNull();
    for (const level of [2, 3, 4, 5, 6]) {
      expect(bibliography.shadowRoot?.querySelector(`h${level}`)).toBeNull();
    }
  });

  it("legacy with an explicit heading-level renders a real heading, not a special legacy label", async () => {
    const { bibliography } = await act(async () => mount());
    await act(async () => {
      bibliography.setAttribute("variant", "legacy");

      bibliography.setAttribute("heading-level", "3");
    });
    await waitFor(() => {
      const heading = bibliography.shadowRoot?.querySelector("h3");
      expect(heading).toHaveTextContent("References");
      expect(
        bibliography.shadowRoot?.querySelector(".met-bibliography"),
      ).toHaveAttribute("aria-labelledby", heading?.id);
    });
    expect(
      bibliography.shadowRoot?.querySelector(".met-bibliography__legacy-label"),
    ).toBeNull();
  });

  it("updates settings/numbering/role after a cross-parent move from one bibliography to another, without destroying the element", async () => {
    // Regression for the same "[host]-only effect dependency" bug class
    // Card already had fixed for its own grid-coordination hook - see
    // useReferenceHostState's own comment on why `parentEl`, not just
    // `host`, must be in the effect's dependency array.
    const { bibliography: bibliographyA, reference } = await act(async () =>
      mount(),
    );
    const bibliographyB = document.createElement("met-bibliography");
    await act(async () => {
      bibliographyB.setAttribute("label", "Other References");

      bibliographyB.setAttribute("numbered", "false");
    });
    const otherRef = document.createElement("met-reference");
    await act(async () => {
      otherRef.id = "ref-other";

      otherRef.setAttribute("authors", "Other, A.");

      otherRef.setAttribute("year", "2020");

      bibliographyB.append(otherRef);

      document.body.append(bibliographyB);
    });

    await waitFor(() =>
      expect(
        reference.shadowRoot?.querySelector(".met-reference__number"),
      ).not.toBeNull(),
    );
    const shadowRootBefore = reference.shadowRoot;

    // A plain synchronous reparent - defineMetElement.ts's deferred-
    // disconnect fallback (disconnectedCallback's cleanup deferred by one
    // microtask, cancelled if connectedCallback fires again before it
    // runs) keeps this the SAME React root/custom element instance rather
    // than tearing it down and recreating it.
    await act(async () => {
      bibliographyB.append(reference);
    });

    await waitFor(() =>
      expect(
        reference.shadowRoot?.querySelector(".met-reference__number"),
      ).toBeNull(),
    );
    expect(reference.shadowRoot).toBe(shadowRootBefore);
    expect(reference).toHaveAttribute("role", "listitem");
    expect(reference.parentElement).toBe(bibliographyB);
    expect(bibliographyA.contains(reference)).toBe(false);
  });

  it("defaults an unknown/missing reference type to @misc in generated BibTeX", async () => {
    const clipboard = { writeText: vi.fn().mockResolvedValue(undefined) };
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: clipboard,
    });
    const reference = document.createElement("met-reference");
    await act(async () => {
      reference.id = "untyped-ref";

      reference.setAttribute("authors", "Kötsche, A.");

      reference.setAttribute("year", "2026");

      document.body.append(reference);
    });
    await waitFor(() =>
      expect(reference.shadowRoot?.querySelectorAll("button").length).toBe(1),
    );
    const button = reference.shadowRoot?.querySelector("button") as Element;

    fireEvent.click(button);

    await waitFor(() =>
      expect(clipboard.writeText).toHaveBeenCalledWith(
        expect.stringContaining("@misc{"),
      ),
    );
  });
});
