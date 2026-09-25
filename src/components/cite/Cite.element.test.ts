import { fireEvent, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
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

afterEach(() => {
  for (const element of mounted) element.remove();
  mounted.length = 0;
});

describe("<met-cite>", () => {
  it("generates parenthetical and narrative labels from normalized metadata", async () => {
    reference();
    const element = citation({ ref: "ref-kotsche-2026" });
    await waitFor(() =>
      expect(element.shadowRoot?.querySelector("a")?.textContent).toBe(
        "(Kötsche et al., 2026)",
      ),
    );
    element.setAttribute("mode", "narrative");
    await waitFor(() =>
      expect(element.shadowRoot?.querySelector("a")?.textContent).toBe(
        "Kötsche et al. (2026)",
      ),
    );
  });

  it("uses text as the exact display override", async () => {
    reference();
    const element = citation({
      ref: "ref-kotsche-2026",
      text: "Kötsche et al. (2026)",
    });
    await waitFor(() =>
      expect(element.shadowRoot?.querySelector("a")?.textContent).toBe(
        "Kötsche et al. (2026)",
      ),
    );
  });

  it("keeps a missing reference readable with a native fragment link", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const element = citation({ ref: "missing", text: "(Missing, 2026)" });
    await waitFor(() => {
      const link = element.shadowRoot?.querySelector("a");
      expect(link).toHaveTextContent("(Missing, 2026)");
      expect(link).toHaveAttribute("href", "#missing");
    });
    vi.restoreAllMocks();
  });

  it("opens its shared preview on focus and closes it on Escape", async () => {
    reference();
    const element = citation({ ref: "ref-kotsche-2026" });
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

  it("never throws for malformed markup and degrades harmlessly", async () => {
    const noRef = citation({});
    await waitFor(() => expect(noRef.shadowRoot?.textContent).toBe(""));
    expect(noRef.shadowRoot?.querySelector("a")).toBeNull();

    const textOnly = citation({ text: "something" });
    await waitFor(() =>
      expect(textOnly.shadowRoot?.textContent).toBe("something"),
    );
    expect(textOnly.shadowRoot?.querySelector("a")).toBeNull();

    const blankRef = citation({ ref: "" });
    await waitFor(() => expect(blankRef.shadowRoot?.textContent).toBe(""));
    expect(blankRef.shadowRoot?.querySelector("a")).toBeNull();

    const whitespaceRef = citation({ ref: "   ", text: "(Missing, 2026)" });
    await waitFor(() =>
      expect(whitespaceRef.shadowRoot?.textContent).toBe("(Missing, 2026)"),
    );
    expect(whitespaceRef.shadowRoot?.querySelector("a")).toBeNull();
  });

  it("leaves a modified click (e.g. open-in-new-tab) to native anchor behavior", async () => {
    reference();
    const element = citation({ ref: "ref-kotsche-2026" });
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

  it("previews default to enabled when the owning bibliography doesn't set the previews attribute at all", async () => {
    bibliographyWithReference();
    const element = citation({ ref: "ref-bib-previews" });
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
    bibliographyWithReference(false);
    const element = citation({ ref: "ref-bib-previews" });
    await waitFor(() =>
      expect(element.shadowRoot?.querySelector("a")).not.toBeNull(),
    );
    const link = element.shadowRoot?.querySelector("a") as HTMLAnchorElement;
    fireEvent.focus(link);
    // Give any (incorrect) async open a chance to happen before asserting
    // it never did - the preview element stays permanently closed rather
    // than merely "not yet open".
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(
      element.shadowRoot?.querySelector(".met-scholar-preview"),
    ).toHaveAttribute("aria-hidden", "true");
  });

  it("click navigation still works when the owning bibliography disables previews", async () => {
    bibliographyWithReference(false);
    const element = citation({ ref: "ref-bib-previews" });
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
    const { bibliography } = bibliographyWithReference(true);
    const element = citation({ ref: "ref-bib-previews" });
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

    bibliography.setAttribute("previews", "false");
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
    await new Promise((resolve) => setTimeout(resolve, 20));
    fireEvent.focus(link);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(
      element.shadowRoot?.querySelector(".met-scholar-preview"),
    ).toHaveAttribute("aria-hidden", "true");
  });

  it("closes an already-open preview immediately once the owning bibliography's previews flip to false, without a blur/pointerleave", async () => {
    const { bibliography } = bibliographyWithReference(true);
    const element = citation({ ref: "ref-bib-previews" });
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
    bibliography.setAttribute("previews", "false");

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
