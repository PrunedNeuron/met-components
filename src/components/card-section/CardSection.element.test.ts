import { waitFor } from "@testing-library/react";
import { act } from "react";
import { afterEach, describe, expect, it } from "vitest";
import "./CardSection.element";

afterEach(async () => {
  await act(async () => {
    document.body.replaceChildren();
  });
});

function mount(attrs: Record<string, string> = {}, html = ""): HTMLElement {
  const section = document.createElement("met-card-section");
  for (const [name, value] of Object.entries(attrs)) {
    section.setAttribute(name, value);
  }
  section.innerHTML = html;
  document.body.append(section);
  return section;
}

describe("<met-card-section>", () => {
  it("projects authored flow content through the default slot, unmodified", async () => {
    const section = await act(async () =>
      mount({}, "<p>Prose.</p><ul><li>One</li><li>Two</li></ul>"),
    );
    await waitFor(() =>
      expect(
        section.shadowRoot?.querySelector("slot:not([data-met-placeholder])"),
      ).not.toBeNull(),
    );
    expect(section.querySelector("p")?.textContent).toBe("Prose.");
    expect(section.querySelectorAll("li")).toHaveLength(2);
  });

  it('variant="metadata" renders a real Shadow-DOM label, not just a CSS pseudo-element', async () => {
    const section = await act(async () =>
      mount(
        { variant: "metadata", label: "Place" },
        "University of Oklahoma, USA",
      ),
    );
    await waitFor(() =>
      expect(
        section.shadowRoot?.querySelector('[part="label"]'),
      ).not.toBeNull(),
    );
    expect(
      section.shadowRoot?.querySelector('[part="label"]')?.textContent,
    ).toBe("Place");
  });

  it("does not render a label element at all for the default variant", async () => {
    const section = await act(async () => mount({}, "Just prose."));
    await waitFor(() =>
      expect(
        section.shadowRoot?.querySelector("slot:not([data-met-placeholder])"),
      ).not.toBeNull(),
    );
    expect(section.shadowRoot?.querySelector('[part="label"]')).toBeNull();
  });

  it("reacts to a label attribute change", async () => {
    const section = await act(async () =>
      mount({ variant: "metadata", label: "Place" }, "x"),
    );
    await waitFor(() =>
      expect(
        section.shadowRoot?.querySelector('[part="label"]')?.textContent,
      ).toBe("Place"),
    );
    await act(async () => {
      section.setAttribute("label", "Time Period");
    });
    await waitFor(() =>
      expect(
        section.shadowRoot?.querySelector('[part="label"]')?.textContent,
      ).toBe("Time Period"),
    );
  });

  it("removing the label attribute removes the rendered label entirely", async () => {
    const section = await act(async () =>
      mount({ variant: "metadata", label: "Place" }, "x"),
    );
    await waitFor(() =>
      expect(
        section.shadowRoot?.querySelector('[part="label"]'),
      ).not.toBeNull(),
    );
    await act(async () => {
      section.removeAttribute("label");
    });
    await waitFor(() =>
      expect(section.shadowRoot?.querySelector('[part="label"]')).toBeNull(),
    );
  });

  it("never destroys or re-renders authored slotted content when the label changes", async () => {
    const section = await act(async () =>
      mount({ variant: "metadata", label: "Place" }, "<em>authored</em>"),
    );
    const authoredNode = section.querySelector("em");
    await act(async () => {
      section.setAttribute("label", "Something else");
    });
    await waitFor(() =>
      expect(
        section.shadowRoot?.querySelector('[part="label"]')?.textContent,
      ).toBe("Something else"),
    );
    expect(section.querySelector("em")).toBe(authoredNode);
  });
});
