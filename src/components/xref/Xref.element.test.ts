import { fireEvent, waitFor } from "@testing-library/react";
import { act } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import "../bibliography/Bibliography.element";
import "../figure/Figure.element";
import "../figure-grid/FigureGrid.element";
import "./Xref.element";

afterEach(async () => {
  await act(async () => {
    document.body.replaceChildren();
    vi.restoreAllMocks();
  });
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
    await act(async () => {
      figure.id = "fig-turbulence";

      figure.setAttribute("src", "https://example.com/turbulence.png");

      figure.setAttribute("title", "Figure 2");

      figure.setAttribute("caption", "Conceptual diagram of turbulence.");

      document.body.append(figure);
    });

    const element = await act(async () => xref("fig-turbulence"));
    await waitFor(() =>
      expect(element.shadowRoot?.querySelector("a")).toHaveTextContent(
        "Figure 2",
      ),
    );
    const link = element.shadowRoot?.querySelector("a") as HTMLAnchorElement;
    await act(async () => {
      link.focus();
    });
    await waitFor(() => {
      const preview = element.shadowRoot?.querySelector(".met-scholar-preview");
      expect(preview).toHaveAttribute("aria-hidden", "false");
      expect(preview).toHaveTextContent("Conceptual diagram of turbulence.");
      // "Figure 2" is the eyebrow only, never repeated as a heading.
      expect(
        preview?.querySelector(".met-scholar-preview__eyebrow"),
      ).toHaveTextContent("Figure 2");
      expect(preview?.querySelector(".met-scholar-preview__title")).toBeNull();
      expect(preview?.querySelector("img")).toHaveAttribute(
        "src",
        "https://example.com/turbulence.png",
      );
    });
  });

  it('derives a shortened label with format="short", only for labels that clearly begin with Figure', async () => {
    const figure = document.createElement("met-figure");
    await act(async () => {
      figure.id = "fig-turbulence";

      figure.setAttribute("title", "Figure 2");

      document.body.append(figure);
    });

    const element = await act(async () => xref("fig-turbulence"));
    await act(async () => {
      element.setAttribute("format", "short");
    });
    await waitFor(() =>
      expect(element.shadowRoot?.querySelector("a")).toHaveTextContent(
        "Fig. 2",
      ),
    );

    await act(async () => {
      figure.setAttribute("title", "Conceptual overview");
    });
    await waitFor(() =>
      expect(element.shadowRoot?.querySelector("a")).toHaveTextContent(
        "Conceptual overview",
      ),
    );
  });

  it("labels heading targets with their text and shortens Section/Equation", async () => {
    const heading = document.createElement("h3");
    await act(async () => {
      heading.id = "methods";

      heading.textContent = "Section 3 Methods";

      document.body.append(heading);
    });
    const element = await act(async () => xref("methods"));
    await waitFor(() =>
      expect(element.shadowRoot?.querySelector("a")).toHaveTextContent(
        "Section 3 Methods",
      ),
    );
    await act(async () => {
      element.setAttribute("format", "short");
    });
    await waitFor(() =>
      expect(element.shadowRoot?.querySelector("a")).toHaveTextContent(
        "Sect. 3 Methods",
      ),
    );
    await act(async () => {
      heading.remove();
    });
  });

  it("labels tables, tabs and project sections with their own names", async () => {
    const targets = document.createElement("div");
    targets.innerHTML = `
      <met-table id="t1" title="Table 1."></met-table>
      <met-tab id="t2" label="Results"></met-tab>
      <met-project-body id="t3" heading="Data &amp; methods"></met-project-body>
      <met-table id="t4"></met-table>`;
    await act(async () => document.body.append(targets));
    for (const [id, label] of [
      ["t1", "Table 1"],
      ["t2", "Results"],
      ["t3", "Data & methods"],
      ["t4", "t4"],
    ] as const) {
      const element = await act(async () => xref(id));
      await waitFor(() =>
        expect(element.shadowRoot?.querySelector("a")).toHaveTextContent(label),
      );
    }
  });

  async function openPreview(element: HTMLElement): Promise<HTMLElement> {
    await waitFor(() =>
      expect(element.shadowRoot?.querySelector("a")).not.toBeNull(),
    );
    fireEvent.focus(element.shadowRoot?.querySelector("a") as HTMLElement);
    return waitFor(() => {
      const preview = element.shadowRoot?.querySelector<HTMLElement>(
        ".met-scholar-preview",
      );
      expect(preview).toHaveAttribute("aria-hidden", "false");
      return preview as HTMLElement;
    });
  }
  const sources = (preview: HTMLElement) =>
    [...preview.querySelectorAll("img")].map((img) => img.getAttribute("src"));

  it.each(["met-figure-grid", "wiki-figure-grid"])(
    "previews a <%s> with its pictures and shared caption, and follows edits",
    async (tag) => {
      const holder = document.createElement("div");
      holder.innerHTML = `<${tag} id="g-${tag}" title="Figure 3" caption="Two <b>runs</b>.">
        <met-figure src="a.png" title="(a)"></met-figure>
        <met-figure src="b.png" caption="Not this one"></met-figure>
        <met-figure src="javascript:alert(1)"></met-figure></${tag}>`;
      await act(async () => document.body.append(holder));
      const preview = await openPreview(
        await act(async () => xref(`g-${tag}`)),
      );
      expect(sources(preview)).toEqual(["a.png", "b.png"]);
      expect(
        preview.querySelector(".met-scholar-preview__eyebrow"),
      ).toHaveTextContent("Figure 3");
      expect(preview).toHaveTextContent("Two runs.");
      expect(preview).not.toHaveTextContent("Not this one");
      expect(preview).toHaveTextContent("Click to reveal this figure");
      await act(async () => {
        holder.firstElementChild?.setAttribute("caption", "Three runs.");
      });
      await waitFor(() => expect(preview).toHaveTextContent("Three runs."));
      await act(async () => holder.remove());
    },
  );

  it("shows four pictures of a larger grid and counts the rest, also from an images list", async () => {
    const holder = document.createElement("div");
    const list = Array.from({ length: 6 }, (_, i) => ({ src: `${i}.png` }));
    holder.innerHTML = `<met-figure-grid id="g-six">${list
      .map(({ src }) => `<met-figure src="${src}"></met-figure>`)
      .join("")}</met-figure-grid>
      <met-figure-grid id="g-list"></met-figure-grid>
      <met-figure-grid id="g-bad" title="Figure 9" images="{oops"></met-figure-grid>`;
    holder
      .querySelector("#g-list")
      ?.setAttribute("images", JSON.stringify([...list, null, { src: 5 }]));
    await act(async () => document.body.append(holder));
    for (const id of ["g-six", "g-list"]) {
      const preview = await openPreview(await act(async () => xref(id)));
      expect(sources(preview)).toEqual(["0.png", "1.png", "2.png", "3.png"]);
      expect(
        preview.querySelector(".met-scholar-preview__more"),
      ).toHaveTextContent("+2");
    }
    const bad = await openPreview(await act(async () => xref("g-bad")));
    expect(sources(bad)).toEqual([]);
    expect(bad).toHaveTextContent("Figure 9");
    await act(async () => holder.remove());
  });

  it("reads the words of a citation or link inside the caption", async () => {
    const holder = document.createElement("div");
    holder.innerHTML = `<met-figure-grid id="g-cite" title="Figure 4"><met-figure src="a.png"></met-figure></met-figure-grid>
      <met-figure id="f-cite" title="Figure 5" src="a.png"></met-figure>`;
    for (const [id, target] of [
      ["g-cite", "f-cite"],
      ["f-cite", "g-cite"],
    ])
      holder
        .querySelector(`#${id}`)
        ?.setAttribute(
          "caption",
          `Runs (see <met-xref target="${target}" format="short"></met-xref>).`,
        );
    await act(async () => document.body.append(holder));
    for (const [id, words] of [
      ["g-cite", "Runs (see Fig. 5)."],
      ["f-cite", "Runs (see Fig. 4)."],
    ] as const) {
      const preview = await openPreview(await act(async () => xref(id)));
      await waitFor(() => expect(preview).toHaveTextContent(words));
    }
    await act(async () => holder.remove());
  });

  it("names a grid's panels when it has no caption of its own", async () => {
    const holder = document.createElement("div");
    holder.innerHTML = `<met-figure-grid id="g-panels">
      <met-figure src="a.png" title="(a)" caption="Antenna"></met-figure>
      <met-figure src="b.png" title="(b)" caption="Prototype."></met-figure></met-figure-grid>`;
    await act(async () => document.body.append(holder));
    const preview = await openPreview(
      await act(async () => xref("g-panels", "Fig. 1")),
    );
    expect(
      preview.querySelector(".met-scholar-preview__eyebrow"),
    ).toHaveTextContent("Fig. 1");
    expect(preview).toHaveTextContent("(a): Antenna. (b): Prototype.");
    await act(async () => holder.remove());
  });

  it("previews a table by its title and caption, and gives a heading none", async () => {
    const holder = document.createElement("div");
    holder.innerHTML = `<met-table id="tab-p" title="Table 1." caption="Mean errors."></met-table><h3 id="plain-h">Methods</h3>`;
    await act(async () => document.body.append(holder));
    const preview = await openPreview(await act(async () => xref("tab-p")));
    expect(preview).toHaveTextContent("Table 1");
    expect(preview).toHaveTextContent("Mean errors.");
    expect(preview).toHaveTextContent("Click to reveal this table");
    expect(preview.querySelector("img")).toBeNull();

    const heading = await act(async () => xref("plain-h"));
    await waitFor(() =>
      expect(heading.shadowRoot?.querySelector("a")).not.toBeNull(),
    );
    fireEvent.focus(heading.shadowRoot?.querySelector("a") as HTMLElement);
    await act(async () => new Promise((resolve) => setTimeout(resolve, 20)));
    expect(
      heading.shadowRoot?.querySelector(".met-scholar-preview"),
    ).toBeNull();
    await act(async () => holder.remove());
  });

  it("converts a rich-text figure title to plain text for the derived label and preview", async () => {
    const figure = document.createElement("met-figure");
    await act(async () => {
      figure.id = "fig-rich-title";

      figure.setAttribute("title", "<strong>Figure 1</strong>");

      document.body.append(figure);
    });

    const element = await act(async () => xref("fig-rich-title"));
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
    const element = await act(async () => xref("missing-figure", "Fig. 99"));
    await waitFor(() => {
      const link = element.shadowRoot?.querySelector("a");
      expect(link).toHaveTextContent("Fig. 99");
      expect(link).toHaveAttribute("href", "#missing-figure");
    });
  });

  it("never throws for malformed markup and degrades harmlessly", async () => {
    const noTarget = document.createElement("met-xref");
    await act(async () => {
      document.body.prepend(noTarget);
    });
    await waitFor(() => expect(noTarget.shadowRoot?.textContent).toBe(""));
    expect(noTarget.shadowRoot?.querySelector("a")).toBeNull();

    const textOnly = document.createElement("met-xref");
    await act(async () => {
      textOnly.setAttribute("text", "something");

      document.body.prepend(textOnly);
    });
    await waitFor(() =>
      expect(textOnly.shadowRoot?.textContent).toBe("something"),
    );
    expect(textOnly.shadowRoot?.querySelector("a")).toBeNull();

    const blankTarget = await act(async () => xref(""));
    await waitFor(() => expect(blankTarget.shadowRoot?.textContent).toBe(""));
    expect(blankTarget.shadowRoot?.querySelector("a")).toBeNull();

    const whitespaceTarget = await act(async () => xref("   ", "Fig. 99"));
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
    const { element } = await act(async () => scope(undefined));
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
    const { element } = await act(async () => scope(false));
    await waitFor(() =>
      expect(element.shadowRoot?.querySelector("a")).not.toBeNull(),
    );
    const link = element.shadowRoot?.querySelector("a") as HTMLAnchorElement;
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

  it("click navigation still works when the scope's bibliography disables previews", async () => {
    const { element } = await act(async () => scope(false));
    await waitFor(() =>
      expect(element.shadowRoot?.querySelector("a")).not.toBeNull(),
    );
    const link = element.shadowRoot?.querySelector("a") as HTMLAnchorElement;
    expect(fireEvent.click(link)).toBe(false);
    expect(link.getAttribute("href")).toMatch(/^#fig-scope-target-/);
  });

  it("multiple local bibliographies/scopes do not interfere with each other", async () => {
    const { element: elementOff } = await act(async () => scope(false));
    const { element: elementOn } = await act(async () => scope(true));

    await waitFor(() => {
      expect(elementOff.shadowRoot?.querySelector("a")).not.toBeNull();
      expect(elementOn.shadowRoot?.querySelector("a")).not.toBeNull();
    });

    const linkOff = elementOff.shadowRoot?.querySelector(
      "a",
    ) as HTMLAnchorElement;
    fireEvent.focus(linkOff);
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    expect(
      elementOff.shadowRoot?.querySelector(
        ".met-scholar-preview:not([aria-hidden='true'])",
      ),
    ).toBeNull();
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
