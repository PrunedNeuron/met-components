import { fireEvent, waitFor } from "@testing-library/react";
import { act } from "react";
import { afterEach, describe, expect, it, onTestFinished, vi } from "vitest";
import "../bibliography/Bibliography.element";
import "../reference/Reference.element";
import "./Cite.element";

const mounted: HTMLElement[] = [];

function reference(): HTMLElement {
  const element = document.createElement("met-reference");
  element.id = "ref-kotsche-2026";

  element.setAttribute("author-short", "Kötsche et al.");

  element.setAttribute("year", "2026");

  element.setAttribute("publication-title", "Snow microphysical processes");

  element.setAttribute("container-title", "Atmospheric Chemistry and Physics");

  element.setAttribute("doi", "10.5194/acp-26-3277-2026");

  element.textContent = "Authoritative authored reference text.";
  document.body.append(element);
  mounted.push(element);
  return element;
}

function citation(attrs: Record<string, string>): HTMLElement {
  const element = document.createElement("met-cite");
  for (const [name, value] of Object.entries(attrs))
    element.setAttribute(name, value);

  document.body.prepend(element);
  mounted.push(element);
  return element;
}

afterEach(async () => {
  await act(async () => {
    for (const element of mounted) element.remove();
    mounted.length = 0;
  });
});

describe("<met-cite>", () => {
  it("copies the entry as the bibliography renders it", async () => {
    const writeText = vi.fn(async (_text: string) => {});
    vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText } });
    onTestFinished(() => {
      vi.unstubAllGlobals();
    });
    await act(async () => {
      const element = document.createElement("met-reference");
      element.id = "ref-copy";
      element.setAttribute("authors", "Chen, Jian-Yu");
      element.setAttribute("year", "2020");
      element.setAttribute("publication-title", "A study");
      element.setAttribute("title-style", "quoted");
      element.setAttribute("type", "preprint");
      element.setAttribute("content-source", "generated");
      element.setAttribute("extract", "auto");
      // Extraction completes the entry from the body; the explicit title
      // and type still win.
      element.textContent = "Chen, J.-Y., 2020: A study, Some Journal, 3, 1-5.";
      document.body.append(element);
      mounted.push(element);
    });
    const cite = await act(async () => citation({ ref: "ref-copy" }));
    await waitFor(() =>
      expect(cite.shadowRoot?.querySelector("a")).not.toBeNull(),
    );
    fireEvent.focus(cite.shadowRoot?.querySelector("a") as HTMLElement);
    const copy = await waitFor(() => {
      const button = [
        ...(cite.shadowRoot?.querySelectorAll("button") ?? []),
      ].find((b) => b.textContent?.includes("Copy citation"));
      expect(button).toBeDefined();
      return button as HTMLButtonElement;
    });
    // A type outside the known list labels the preview as written.
    expect(
      cite.shadowRoot?.querySelector(".met-scholar-preview__eyebrow"),
    ).toHaveTextContent("Preprint · 2020");
    // The extractor loads lazily: until it has, the entry is the authored
    // body, so copy again until the formatted entry is what is copied.
    const text = await waitFor(async () => {
      await act(async () => copy.click());
      const copied = String(writeText.mock.lastCall?.[0]);
      expect(copied).toContain("\u201cA study");
      return copied;
    });
    expect(text).toContain("Some Journal, 3, 1-5.");
  });

  it("generates parenthetical and narrative labels from normalized metadata", async () => {
    await act(async () => reference());
    const element = await act(async () =>
      citation({ ref: "ref-kotsche-2026" }),
    );
    await waitFor(() =>
      expect(element.shadowRoot?.querySelector("a")?.textContent).toBe(
        "(Kötsche et al., 2026)",
      ),
    );
    await act(async () => {
      element.setAttribute("mode", "narrative");
    });
    await waitFor(() =>
      expect(element.shadowRoot?.querySelector("a")?.textContent).toBe(
        "Kötsche et al. (2026)",
      ),
    );
  });

  it("uses text as the exact display override", async () => {
    await act(async () => reference());
    const element = await act(async () =>
      citation({
        ref: "ref-kotsche-2026",
        text: "Kötsche et al. (2026)",
      }),
    );
    await waitFor(() =>
      expect(element.shadowRoot?.querySelector("a")?.textContent).toBe(
        "Kötsche et al. (2026)",
      ),
    );
  });

  it("keeps a missing reference readable with a native fragment link", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const element = await act(async () =>
      citation({ ref: "missing", text: "(Missing, 2026)" }),
    );
    await waitFor(() => {
      const link = element.shadowRoot?.querySelector("a");
      expect(link).toHaveTextContent("(Missing, 2026)");
      expect(link).toHaveAttribute("href", "#missing");
    });
    vi.restoreAllMocks();
  });

  it("opens its shared preview on focus and closes it on Escape", async () => {
    await act(async () => reference());
    const element = await act(async () =>
      citation({ ref: "ref-kotsche-2026" }),
    );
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
    fireEvent.keyDown(document, { key: "Escape" });
    await waitFor(() =>
      expect(
        element.shadowRoot?.querySelector(".met-scholar-preview"),
      ).toHaveAttribute("aria-hidden", "true"),
    );
  });

  it("Escape from inside the preview returns focus without reopening it", async () => {
    await act(async () => reference());
    const element = await act(async () =>
      citation({ ref: "ref-kotsche-2026" }),
    );
    await waitFor(() =>
      expect(element.shadowRoot?.querySelector("a")).not.toBeNull(),
    );
    const link = element.shadowRoot?.querySelector("a") as HTMLAnchorElement;
    const preview = () =>
      element.shadowRoot?.querySelector(".met-scholar-preview");
    fireEvent.focus(link);
    await waitFor(() =>
      expect(preview()).toHaveAttribute("aria-hidden", "false"),
    );
    const action = preview()?.querySelector(
      ".met-scholar-preview__action",
    ) as HTMLElement;
    fireEvent.blur(link);
    fireEvent.focus(action);
    fireEvent.keyDown(document, { key: "Escape" });
    await waitFor(() =>
      expect(preview()).toHaveAttribute("aria-hidden", "true"),
    );
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(preview()).toHaveAttribute("aria-hidden", "true");
  });

  it("never throws for malformed markup and degrades harmlessly", async () => {
    const noRef = await act(async () => citation({}));
    await waitFor(() => expect(noRef.shadowRoot?.textContent).toBe(""));
    expect(noRef.shadowRoot?.querySelector("a")).toBeNull();

    const textOnly = await act(async () => citation({ text: "something" }));
    await waitFor(() =>
      expect(textOnly.shadowRoot?.textContent).toBe("something"),
    );
    expect(textOnly.shadowRoot?.querySelector("a")).toBeNull();

    const blankRef = await act(async () => citation({ ref: "" }));
    await waitFor(() => expect(blankRef.shadowRoot?.textContent).toBe(""));
    expect(blankRef.shadowRoot?.querySelector("a")).toBeNull();

    const whitespaceRef = await act(async () =>
      citation({ ref: "   ", text: "(Missing, 2026)" }),
    );
    await waitFor(() =>
      expect(whitespaceRef.shadowRoot?.textContent).toBe("(Missing, 2026)"),
    );
    expect(whitespaceRef.shadowRoot?.querySelector("a")).toBeNull();
  });

  it("leaves a modified click (e.g. open-in-new-tab) to native anchor behavior", async () => {
    await act(async () => reference());
    const element = await act(async () =>
      citation({ ref: "ref-kotsche-2026" }),
    );
    await waitFor(() =>
      expect(element.shadowRoot?.querySelector("a")).not.toBeNull(),
    );
    const link = element.shadowRoot?.querySelector("a") as HTMLAnchorElement;

    // dispatchEvent (what fireEvent.click ultimately calls) returns false
    // only when the event was canceled via preventDefault() - by the time
    // it returns, every handler (React's included) has already run.
    expect(fireEvent.click(link, { ctrlKey: true })).toBe(true);
    expect(fireEvent.click(link, { button: 1 })).toBe(true);
    expect(fireEvent.click(link)).toBe(false);
  });
});

describe("<met-cite> bibliography-level previews", () => {
  function bibliographyWithReference(previews?: boolean): {
    bibliography: HTMLElement;
    reference: HTMLElement;
  } {
    const bib = document.createElement("met-bibliography");
    if (previews !== undefined) {
      bib.setAttribute("previews", String(previews));
    }
    const ref = document.createElement("met-reference");
    ref.id = "ref-bib-previews";

    ref.setAttribute("author-short", "Doe et al.");

    ref.setAttribute("year", "2020");

    bib.append(ref);
    document.body.append(bib);
    mounted.push(bib);
    return { bibliography: bib, reference: ref };
  }

  it("previews a reference with its own profile, as its entry renders", async () => {
    const { bibliography, reference: ref } = await act(async () =>
      bibliographyWithReference(),
    );
    await act(async () => {
      bibliography.setAttribute("profile", "meteo");
      bibliography.setAttribute("content-source", "generated");
      ref.setAttribute("authors", "Chen, Jian-Yu; Trömel, Silke");
      ref.setAttribute("profile", "surname-ampersand");
    });
    const element = await act(async () =>
      citation({ ref: "ref-bib-previews" }),
    );
    const entry = () =>
      element.shadowRoot?.querySelector(".met-scholar-preview__entry");
    await waitFor(() =>
      expect(element.shadowRoot?.querySelector("a")).not.toBeNull(),
    );
    fireEvent.focus(element.shadowRoot?.querySelector("a") as HTMLElement);
    // The reference's profile wins over its bibliography's ...
    await waitFor(() =>
      expect(entry()).toHaveTextContent("Chen, J.-Y. & Trömel, S., 2020."),
    );
    // ... the entry says the same ...
    await waitFor(() =>
      expect(
        `${ref.shadowRoot?.textContent ?? ""} ${ref.textContent ?? ""}`,
      ).toContain("Chen, J.-Y. & Trömel, S."),
    );
    // ... an explicit setting beats both profiles ...
    await act(async () => ref.setAttribute("author-conjunction", "and"));
    await waitFor(() =>
      expect(entry()).toHaveTextContent("Chen, J.-Y. and Trömel, S., 2020."),
    );
    // ... and without its own profile the bibliography's is inherited.
    await act(async () => {
      ref.removeAttribute("author-conjunction");
      ref.removeAttribute("profile");
    });
    await waitFor(() =>
      expect(entry()).toHaveTextContent("Chen, J.-Y. and S. Trömel, 2020."),
    );
    // A bibliography profile reaches the preview too.
    await act(async () =>
      bibliography.setAttribute("profile", "surname-ampersand"),
    );
    await waitFor(() =>
      expect(entry()).toHaveTextContent("Chen, J.-Y. & Trömel, S., 2020."),
    );
  });

  it("keeps preview text and authors aligned with the selected presentation", async () => {
    const { bibliography, reference: ref } = await act(async () =>
      bibliographyWithReference(),
    );
    await act(async () => {
      bibliography.setAttribute("content-source", "auto");
      ref.setAttribute("authors", "Chen, Jian-Yu; Trömel, Silke");
      ref.textContent = "Authored entry text.";
    });
    const element = await act(async () =>
      citation({ ref: "ref-bib-previews" }),
    );
    const preview = () =>
      element.shadowRoot?.querySelector(".met-scholar-preview");
    await waitFor(() =>
      expect(element.shadowRoot?.querySelector("a")).not.toBeNull(),
    );
    // The preview is loaded on first interaction.
    fireEvent.focus(element.shadowRoot?.querySelector("a") as HTMLElement);
    await waitFor(() =>
      expect(
        preview()?.querySelector(".met-scholar-preview__entry"),
      ).toHaveTextContent("Authored entry text."),
    );
    // Partial metadata never replaces an authored body (it would truncate
    // it); without one, the entry is generated from what there is.
    await act(async () => {
      ref.textContent = "";
      bibliography.setAttribute("content-source", "generated");
      bibliography.setAttribute("author-style", "initials-first");
    });
    await waitFor(() =>
      expect(
        preview()?.querySelector(".met-scholar-preview__entry"),
      ).toHaveTextContent("J.-Y. Chen and S. Trömel, 2020."),
    );
    expect(
      preview()?.querySelector(".met-scholar-preview__entry"),
    ).toHaveTextContent("J.-Y. Chen and S. Trömel");
    await act(async () => {
      bibliography.setAttribute("author-conjunction", "none");
    });
    await waitFor(() =>
      expect(
        preview()?.querySelector(".met-scholar-preview__entry"),
      ).toHaveTextContent("J.-Y. Chen, S. Trömel, 2020."),
    );
  });

  it("previews default to enabled when the owning bibliography doesn't set the previews attribute at all", async () => {
    await act(async () => bibliographyWithReference());
    const element = await act(async () =>
      citation({ ref: "ref-bib-previews" }),
    );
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

  it("the owning bibliography's previews=\"false\" disables this citation's hover/focus preview", async () => {
    await act(async () => bibliographyWithReference(false));
    const element = await act(async () =>
      citation({ ref: "ref-bib-previews" }),
    );
    await waitFor(() =>
      expect(element.shadowRoot?.querySelector("a")).not.toBeNull(),
    );
    const link = element.shadowRoot?.querySelector("a") as HTMLAnchorElement;
    fireEvent.focus(link);
    // Give any (incorrect) async open a chance to happen before asserting
    // it never did - the preview element stays permanently closed rather
    // than merely "not yet open".
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    expect(
      element.shadowRoot?.querySelector(
        ".met-scholar-preview:not([aria-hidden='true'])",
      ),
    ).toBeNull();
  });

  it("click navigation still works when the owning bibliography disables previews", async () => {
    await act(async () => bibliographyWithReference(false));
    const element = await act(async () =>
      citation({ ref: "ref-bib-previews" }),
    );
    await waitFor(() =>
      expect(element.shadowRoot?.querySelector("a")).not.toBeNull(),
    );
    const link = element.shadowRoot?.querySelector("a") as HTMLAnchorElement;
    // dispatchEvent returns false only when preventDefault() was called -
    // i.e. this component's own in-page navigation actually ran, exactly
    // like the unrelated preview toggle never happened.
    expect(fireEvent.click(link)).toBe(false);
    expect(link).toHaveAttribute("href", "#ref-bib-previews");
  });

  it("updating the bibliography's previews prop at runtime updates citation behavior dynamically", async () => {
    const { bibliography } = await act(async () =>
      bibliographyWithReference(true),
    );
    const element = await act(async () =>
      citation({ ref: "ref-bib-previews" }),
    );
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
    fireEvent.blur(link);
    await waitFor(() =>
      expect(
        element.shadowRoot?.querySelector(".met-scholar-preview"),
      ).toHaveAttribute("aria-hidden", "true"),
    );

    await act(async () => {
      bibliography.setAttribute("previews", "false");
    });
    // Waits for the new previews value to actually reach this citation
    // (Bibliography's own re-render/dataset write, then the scholar
    // registry's separate MutationObserver noticing that dataset change -
    // see scholarRegistry.ts's own attributeFilter) BEFORE focusing -
    // ScholarLink only ever consults previewEnabled at the moment it
    // opens, so focusing before that propagation finished would prove
    // nothing about the updated value.
    await waitFor(() =>
      expect(bibliography.dataset.metBibliographyPreviews).toBe("false"),
    );
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    fireEvent.focus(link);
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    expect(
      element.shadowRoot?.querySelector(
        ".met-scholar-preview:not([aria-hidden='true'])",
      ),
    ).toBeNull();
  });

  it("closes an already-open preview immediately once the owning bibliography's previews flip to false, without a blur/pointerleave", async () => {
    const { bibliography } = await act(async () =>
      bibliographyWithReference(true),
    );
    const element = await act(async () =>
      citation({ ref: "ref-bib-previews" }),
    );
    await waitFor(() =>
      expect(element.shadowRoot?.querySelector("a")).not.toBeNull(),
    );
    const link = element.shadowRoot?.querySelector("a") as HTMLAnchorElement;

    // 1. Open the preview.
    fireEvent.focus(link);
    await waitFor(() =>
      expect(
        element.shadowRoot?.querySelector(".met-scholar-preview"),
      ).toHaveAttribute("aria-hidden", "false"),
    );

    // 2. Flip the bibliography to previews=false while the citation is
    // still focused (no blur/pointerleave in between).
    await act(async () => {
      bibliography.setAttribute("previews", "false");
    });

    // 3. The already-open popover closes on its own.
    await waitFor(() =>
      expect(
        element.shadowRoot?.querySelector(".met-scholar-preview"),
      ).toHaveAttribute("aria-hidden", "true"),
    );

    // Click navigation is unaffected by any of this.
    expect(fireEvent.click(link)).toBe(false);
    expect(link).toHaveAttribute("href", "#ref-bib-previews");
  });
});

describe("<met-cite> multi-reference and styles", () => {
  const bib = (attrs: Record<string, string> = {}) => {
    const el = document.createElement("met-bibliography");
    for (const [n, v] of Object.entries(attrs)) el.setAttribute(n, v);

    for (const [id, authors, year] of [
      ["g14", "Grabowski, W. W.", "2014"],
      ["g15", "Grabowski, W. W.", "2015"],
      ["gm16", "Grabowski, W. W.; Morrison, H.", "2016"],
    ] as const) {
      const r = document.createElement("met-reference");
      r.id = id;

      r.setAttribute("authors", authors);

      r.setAttribute("year", year);

      r.textContent = `${authors} ${year}`;
      el.append(r);
    }
    document.body.append(el);
    mounted.push(el);
    return el;
  };
  // The visible citation text, without the (hidden) preview popovers.
  const text = (el: HTMLElement) => {
    const clone = document.createElement("div");
    for (const node of el.shadowRoot?.childNodes ?? []) {
      clone.append(node.cloneNode(true));
    }
    for (const popover of clone.querySelectorAll("[popover]")) popover.remove();
    // Range members are read by assistive technology, not seen.
    for (const member of clone.querySelectorAll(".met-cite__range-member")) {
      member.remove();
    }
    return (clone.textContent ?? "").replace(/\s+/g, " ").trim();
  };
  const links = (el: HTMLElement) =>
    Array.from(el.shadowRoot?.querySelectorAll("a.met-scholar-link") ?? []).map(
      (a) => a.getAttribute("href"),
    );

  it("groups authors and links each year to its own entry", async () => {
    await act(async () => bib());
    const el = await act(async () => citation({ ref: "g14 g15, gm16" }));
    await waitFor(() =>
      expect(text(el)).toBe(
        "(Grabowski, 2014, 2015; Grabowski and Morrison, 2016)",
      ),
    );
    expect(links(el)).toEqual(["#g14", "#g15", "#gm16"]);
    // The host label is published by a passive effect after the links render.
    await waitFor(() =>
      expect(el).toHaveAttribute(
        "data-met-label",
        "(Grabowski, 2014, 2015; Grabowski and Morrison, 2016)",
      ),
    );
  });

  it("adds a pre-note and a locator inside the brackets", async () => {
    await act(async () => bib());
    const el = await act(async () =>
      citation({ ref: "g14", prenote: "see", postnote: "p. 12" }),
    );
    await waitFor(() => expect(text(el)).toBe("(see Grabowski, 2014, p. 12)"));
  });

  it("follows a numeric bibliography with compressed ranges", async () => {
    await act(async () => bib({ "citation-style": "numeric" }));
    const el = await act(async () => citation({ ref: "gm16 g14 g15" }));
    await waitFor(() => expect(text(el)).toBe("[1–3]"));
    const none = await act(async () =>
      citation({ ref: "gm16 g14", collapse: "none" }),
    );
    await waitFor(() => expect(text(none)).toBe("[3, 1]"));
  });

  it("counts a multi-reference citation for every cited entry", async () => {
    const el = await act(async () => bib());
    await act(async () => citation({ ref: "g14 gm16" }));
    await waitFor(() =>
      expect(
        el
          .querySelector("#gm16")
          ?.shadowRoot?.querySelector(".met-reference__action--backlink")
          ?.textContent,
      ).toBe("Cited 1×"),
    );
  });

  it("marks unresolved citations without losing their text", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    onTestFinished(() => warn.mockRestore());

    const el = await act(async () => citation({ ref: "nope" }));
    await waitFor(() => expect(el).toHaveAttribute("data-unresolved"));
    expect(await act(async () => text(el))).toBe("(nope)");

    expect(warn.mock.calls).toEqual([
      [
        '<met-cite>: no <met-reference id="nope"> is currently present; keeping the citation readable and its native fragment link intact.',
      ],
    ]);
  });
});

describe("<met-cite> superscript narrative", () => {
  it("keeps the author on the line and raises only the number", async () => {
    const bibliography = document.createElement("met-bibliography");
    await act(async () => {
      bibliography.setAttribute("citation-style", "superscript");
    });
    const ref = document.createElement("met-reference");
    await act(async () => {
      ref.id = "sup-ref";

      ref.setAttribute("authors", "Frech, M.; Hagen, M.; Mammen, T.");

      ref.setAttribute("year", "2017");

      ref.textContent = "Frech 2017";

      bibliography.append(ref);

      document.body.append(bibliography);
    });
    mounted.push(bibliography);
    const el = await act(async () =>
      citation({ ref: "sup-ref", mode: "narrative" }),
    );
    await waitFor(() =>
      expect(el.shadowRoot?.querySelector("sup a")?.textContent).toBe("1"),
    );
    expect(
      el.shadowRoot?.querySelector("sup")?.previousSibling?.textContent,
    ).toBe("Frech et al.");
  });
});
