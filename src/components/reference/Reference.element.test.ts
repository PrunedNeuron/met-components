import { fireEvent, waitFor } from "@testing-library/react";
import { act } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import "../bibliography/Bibliography.element";
import "../cite/Cite.element";
import "./Reference.element";
import "../text/Text.element";

afterEach(async () => {
  await act(async () => {
    document.body.replaceChildren();
    vi.restoreAllMocks();
  });
});

function mount(): { bibliography: HTMLElement; reference: HTMLElement } {
  const bibliography = document.createElement("met-bibliography");

  bibliography.setAttribute("label", "References");
  // The placeholder body below is not a real citation: keep extraction
  // off so these tests see attributes-only generated entries.
  bibliography.setAttribute("extract", "off");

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

describe("<met-reference> authored body while its generated entry shows", () => {
  const CHEN =
    "Chen, J.-Y., S. Trömel, A. Ryzhkov, and C. Simmer, 2021: Assessing the benefits of specific attenuation for quantitative precipitation estimation with a C-band radar network. Journal of Hydrometeorology, 22, 2617–2631, ";
  const DOI = "https://doi.org/10.1175/JHM-D-20-0299.1";
  const GROB =
    "Grabowski, W. W., 2014: Extracting microphysical impacts in large-eddy simulations of shallow convection. Journal of the Atmospheric Sciences, 71, 4493–4499, ";

  async function mountRead(body: string | Node) {
    const bibliography = document.createElement("met-bibliography");
    bibliography.setAttribute("extract", "auto");
    const reference = document.createElement("met-reference");
    reference.id = "read";
    if (typeof body === "string") reference.innerHTML = body;
    else reference.append(body);
    bibliography.append(reference);
    await act(async () => document.body.append(bibliography));
    return reference;
  }
  const generated = (reference: HTMLElement) =>
    reference.querySelector("[data-met-reference-generated]");
  /** Exactly one branch in the document: the generated entry or the body. */
  const authoredInDocument = (reference: HTMLElement) =>
    Array.from(reference.childNodes).filter(
      (node) =>
        !(
          node instanceof Element &&
          node.hasAttribute("data-met-reference-generated")
        ) && /\S/u.test(node.textContent ?? ""),
    );

  it("reads a replacement body, never the stale parked one", async () => {
    const reference = await mountRead(
      `<p>${CHEN}<a href="${DOI}">${DOI}</a>.</p>`,
    );
    await waitFor(() =>
      expect(generated(reference)).toHaveTextContent("Chen, J.-Y."),
    );
    expect(authoredInDocument(reference)).toHaveLength(0);
    await act(async () => {
      const replacement = document.createElement("p");
      replacement.textContent = `${GROB}https://doi.org/10.1175/JAS-D-14-0231.1.`;
      reference.append(replacement);
    });
    await waitFor(() =>
      expect(generated(reference)).toHaveTextContent("Grabowski, W. W., 2014"),
    );
    expect(generated(reference)).not.toHaveTextContent("Chen");
    expect(authoredInDocument(reference)).toHaveLength(0);
  });

  it("re-reads an edit made to the parked (detached) body", async () => {
    const paragraph = document.createElement("p");
    paragraph.innerHTML = `${CHEN}<a href="${DOI}">${DOI}</a>.`;
    const reference = await mountRead(paragraph);
    await waitFor(() =>
      expect(generated(reference)).toHaveTextContent("22, 2617–2631"),
    );
    expect(paragraph.isConnected).toBe(false);
    await act(async () => {
      const text = paragraph.firstChild as Text;
      text.data = text.data.replace("22, 2617", "23, 2617");
    });
    await waitFor(() =>
      expect(generated(reference)).toHaveTextContent("23, 2617–2631"),
    );
    // A parked link's destination is extraction input too.
    await act(async () =>
      paragraph
        .querySelector("a")
        ?.setAttribute("href", "https://example.org/elsewhere"),
    );
    // The link's text is the DOI but it leads elsewhere (link-mismatch):
    // which one is meant is the author's call, so the edited body returns.
    await waitFor(() => expect(generated(reference)).toBeNull());
    expect(reference.textContent).toContain("Assessing the benefits");
    expect(
      reference.querySelector('a[href="https://example.org/elsewhere"]'),
    ).not.toBeNull();
  });

  it("follows a link destination edit and keeps one branch through manual and back", async () => {
    const reference = await mountRead(
      `<p>${CHEN}<a href="${DOI}">${DOI}</a>.</p>`,
    );
    await waitFor(() => expect(generated(reference)).not.toBeNull());
    // Switch to manual: the parked body returns, alone.
    await act(async () => reference.setAttribute("content-source", "manual"));
    await waitFor(() => expect(generated(reference)).toBeNull());
    expect(reference.textContent).toContain("Assessing the benefits");
    const link = reference.querySelector("a") as HTMLAnchorElement;
    await act(async () =>
      link.setAttribute("href", "https://example.org/elsewhere"),
    );
    await act(async () =>
      reference.setAttribute("content-source", "generated"),
    );
    // The DOI written out now leads elsewhere (link-mismatch): the body
    // stays, still exactly one branch in the document.
    await waitFor(() =>
      expect(
        reference.querySelector('a[href="https://example.org/elsewhere"]'),
      ).not.toBeNull(),
    );
    expect(generated(reference)).toBeNull();
    expect(reference.textContent).toContain("Assessing the benefits");
  });
});

describe("<met-reference>: extracted and explicit fields render alike", () => {
  const TEXT =
    "Battaglia, A., P. Martire, E. Caubet, L. Phalippou, F. Stesina, P. Kollias, and A. Illingworth, 2022: End to end simulator for the WIVERN W-band Doppler conically scanning spaceborne radar, Atmospheric Measurement Techniques, 2021, 1–31.";
  const render = async (attrs: Record<string, string>, body: string) => {
    const bibliography = document.createElement("met-bibliography");
    bibliography.setAttribute("extract", "auto");
    bibliography.setAttribute("container-style", "bold");
    const reference = document.createElement("met-reference");
    reference.id = `r-${Object.keys(attrs).length}`;
    for (const [name, value] of Object.entries(attrs))
      reference.setAttribute(name, value);
    reference.textContent = body;
    bibliography.append(reference);
    await act(async () => document.body.append(bibliography));
    const entry = () =>
      reference.querySelector("[data-met-reference-generated]");
    await waitFor(() => expect(entry()?.querySelector("b")).not.toBeNull());
    return entry()?.innerHTML;
  };

  it("constructs the same entry, with container-style, from text alone or from attributes", async () => {
    const fromText = await render({}, TEXT);
    const fromAttributes = await render(
      {
        authors:
          "Battaglia, A.; Martire, P.; Caubet, E.; Phalippou, L.; Stesina, F.; Kollias, P.; Illingworth, A.",
        year: "2022",
        "publication-title":
          "End to end simulator for the WIVERN W-band Doppler conically scanning spaceborne radar",
        "container-title": "Atmospheric Measurement Techniques",
        volume: "2021",
        pages: "1–31",
        type: "article",
      },
      TEXT,
    );
    expect(fromText).toContain("<b>Atmospheric Measurement Techniques</b>");
    expect(fromAttributes).toBe(fromText);
  });
});

describe("<met-reference> outside a bibliography", () => {
  it("follows site defaults (components.bibliography) applied after it rendered", async () => {
    const { applyRuntimeConfig, __resetRuntimeConfigForTests } = await import(
      "../../shared/runtimeConfigStore"
    );
    const reference = document.createElement("met-reference");
    reference.id = "standalone";
    reference.innerHTML =
      "<p>Grabowski, W. W., 2014: Extracting microphysical impacts in large-eddy simulations of shallow convection. Journal of the Atmospheric Sciences, 71, 4493–4499, https://doi.org/10.1175/JAS-D-14-0231.1.</p>";
    await act(async () => document.body.append(reference));
    const generated = () =>
      reference.querySelector("[data-met-reference-generated]");
    // Extraction is auto by default: the formatted entry shows.
    await waitFor(() =>
      expect(generated()).toHaveTextContent(
        "Grabowski, W. W., 2014: Extracting",
      ),
    );
    try {
      await act(async () =>
        applyRuntimeConfig({
          components: { bibliography: { extract: "off" } },
        }),
      );
      // A site that turns extraction off gets the authored body back.
      await waitFor(() => expect(generated()).toBeNull());
    } finally {
      __resetRuntimeConfigForTests();
    }
  });
});

describe("a reference inside <met-text>", () => {
  it("keeps the constructed entry when <met-text> adds URL breaks to its link", async () => {
    document.body.innerHTML = `<met-text justify><met-bibliography extract="auto"><met-reference id="b">
<p>Shrestha, P., S. Trömel, R. Evaristo and C. Simmer, 2022b: Evaluation of modelled summertime convective storms using polarimetric radar observations, Atmos. Chem. Phys., 22, 7593–7618, <a href="https://doi.org/10.5194/acp-22-7593-2022">https://doi.org/10.5194/acp-22-7593-2022</a>.</p>
</met-reference></met-bibliography></met-text>`;
    const reference = document.getElementById("b") as HTMLElement;
    await waitFor(() =>
      expect(
        reference.querySelector("[data-met-reference-generated] i")
          ?.textContent,
      ).toBe("Atmos. Chem. Phys."),
    );
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 50));
    });
    expect(
      reference.querySelector("[data-met-reference-generated]"),
    ).not.toBeNull();
    expect(reference.textContent).not.toContain("Evaristo and C.");
  });
});

describe("<met-reference> enhanced lifecycle", () => {
  const BODY =
    "Doe, J., 2020: A study of snow. J. Atmos. Sci., 77, 1–2, doi:10.1175/JAS-D-19-0001.1.";

  function mountEnhanceable(): HTMLElement {
    const bibliography = document.createElement("met-bibliography");
    const reference = document.createElement("met-reference");
    reference.id = "ref-doe-2020";
    reference.setAttribute("content-source", "enhanced");
    reference.textContent = BODY;
    bibliography.append(reference);
    document.body.append(bibliography);
    return reference;
  }

  function assertSound(reference: HTMLElement): void {
    // No wrapper inside a wrapper, no link inside a link.
    expect(
      reference.querySelectorAll("[data-met-enhanced] [data-met-enhanced]"),
    ).toHaveLength(0);
    expect(reference.querySelectorAll("a a")).toHaveLength(0);
    const doiLinks = [...reference.querySelectorAll("a")].filter((a) =>
      a.href.includes("10.1175/JAS-D-19-0001.1"),
    );
    expect(doiLinks.length).toBeLessThanOrEqual(1);
  }

  it("survives repeated manual, enhanced and generated switching", async () => {
    const reference = await act(async () => mountEnhanceable());
    await waitFor(() => expect(reference.textContent).toContain("A study"));
    await waitFor(() =>
      expect(
        reference.querySelectorAll("[data-met-enhanced]").length,
      ).toBeGreaterThan(0),
    );
    const enhancedHtml = reference.innerHTML;
    assertSound(reference);

    const order = ["manual", "generated", "enhanced", "generated", "manual"];
    for (let round = 0; round < 3; round++) {
      for (const source of [...order, "enhanced"]) {
        await act(async () => reference.setAttribute("content-source", source));
        assertSound(reference);
        if (source === "manual") {
          await waitFor(() =>
            expect(
              reference.querySelectorAll("[data-met-enhanced]"),
            ).toHaveLength(0),
          );
          expect(reference.textContent?.trim()).toBe(BODY);
        }
      }
      // Back on enhanced: the same DOM every round, never accumulating.
      await waitFor(() => expect(reference.innerHTML).toBe(enhancedHtml));
    }
  });

  it("settles without a mutation loop", async () => {
    const reference = await act(async () => mountEnhanceable());
    await waitFor(() => expect(reference.textContent).toContain("A study"));
    let mutations = 0;
    const observer = new MutationObserver((records) => {
      mutations += records.length;
    });
    observer.observe(reference, {
      subtree: true,
      childList: true,
      attributes: true,
      characterData: true,
    });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 50));
    });
    observer.disconnect();
    expect(mutations).toBe(0);
  });

  it("re-applies when the DOI changes and drops the stale link", async () => {
    const reference = await act(async () => mountEnhanceable());
    await waitFor(() => expect(reference.textContent).toContain("A study"));
    await act(async () =>
      reference.setAttribute("doi", "10.1175/JAS-D-19-0001.1"),
    );
    assertSound(reference);
    await act(async () => reference.removeAttribute("doi"));
    assertSound(reference);
    expect(reference.textContent?.trim()).toBe(BODY);
  });

  it("follows a move to another bibliography", async () => {
    const reference = await act(async () => mountEnhanceable());
    await waitFor(() => expect(reference.textContent).toContain("A study"));
    const other = document.createElement("met-bibliography");
    other.setAttribute("content-source", "manual");
    await act(async () => {
      document.body.append(other);
      other.append(reference);
    });
    assertSound(reference);
    await act(async () => reference.removeAttribute("content-source"));
    await waitFor(() =>
      expect(reference.querySelectorAll("[data-met-enhanced]")).toHaveLength(0),
    );
    expect(reference.textContent?.trim()).toBe(BODY);
  });
});

describe("<met-reference> link target", () => {
  function mountLinked(bibAttrs: Record<string, string> = {}): HTMLElement {
    const bibliography = document.createElement("met-bibliography");
    bibliography.setAttribute("extract", "off");
    for (const [k, v] of Object.entries(bibAttrs))
      bibliography.setAttribute(k, v);
    const reference = document.createElement("met-reference");
    reference.id = "ref-link";
    reference.setAttribute("authors", "Doe, J.");
    reference.setAttribute("year", "2020");
    reference.setAttribute("publication-title", "A study");
    reference.setAttribute("container-title", "J. Atmos. Sci.");
    reference.setAttribute("doi", "10.1175/JAS-D-19-0001.1");
    reference.setAttribute("type", "article");
    bibliography.append(reference);
    document.body.append(bibliography);
    return reference;
  }
  const entryLink = (reference: HTMLElement) =>
    reference.querySelector("[data-met-reference-generated] a");

  it("opens generated links in a new tab by default", async () => {
    const reference = await act(async () => mountLinked());
    await waitFor(() => expect(entryLink(reference)).not.toBeNull());
    expect(entryLink(reference)?.getAttribute("target")).toBe("_blank");
    expect(entryLink(reference)?.getAttribute("rel")).toBe(
      "noopener noreferrer",
    );
    const doiAction = reference.shadowRoot?.querySelector(
      "a.met-reference__action",
    );
    expect(doiAction?.getAttribute("target")).toBe("_blank");
  });

  it("follows the bibliography's same-tab and a reference's own override", async () => {
    const reference = await act(async () =>
      mountLinked({ "link-target": "same-tab" }),
    );
    await waitFor(() => expect(entryLink(reference)).not.toBeNull());
    await waitFor(() =>
      expect(entryLink(reference)?.hasAttribute("target")).toBe(false),
    );
    expect(entryLink(reference)?.hasAttribute("rel")).toBe(false);
    expect(
      reference.shadowRoot
        ?.querySelector("a.met-reference__action")
        ?.hasAttribute("target"),
    ).toBe(false);
    await act(async () => reference.setAttribute("link-target", "new-tab"));
    await waitFor(() =>
      expect(entryLink(reference)?.getAttribute("target")).toBe("_blank"),
    );
  });
});
