import { fireEvent, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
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
