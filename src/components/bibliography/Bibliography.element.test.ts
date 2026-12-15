import { waitFor } from "@testing-library/react";
import { act } from "react";
import { afterEach, describe, expect, it, onTestFinished, vi } from "vitest";
import "./Bibliography.element";
import "../reference/Reference.element";

afterEach(async () => {
  await act(async () => {
    document.body.replaceChildren();
  });
});

describe("<met-bibliography> previews", () => {
  it("defaults to data-met-bibliography-previews='true' when previews isn't set", async () => {
    const el = document.createElement("met-bibliography");
    await act(async () => {
      document.body.append(el);
    });

    await waitFor(() =>
      expect(el.dataset.metBibliographyPreviews).toBe("true"),
    );
  });

  it("reflects previews='false' as a real HTML attribute onto the host dataset", async () => {
    const el = document.createElement("met-bibliography");
    await act(async () => {
      el.setAttribute("previews", "false");

      document.body.append(el);
    });

    await waitFor(() =>
      expect(el.dataset.metBibliographyPreviews).toBe("false"),
    );
  });

  it("updates the dataset dynamically when the previews attribute changes at runtime", async () => {
    const el = document.createElement("met-bibliography");
    await act(async () => {
      document.body.append(el);
    });
    await waitFor(() =>
      expect(el.dataset.metBibliographyPreviews).toBe("true"),
    );

    await act(async () => {
      el.setAttribute("previews", "false");
    });
    await waitFor(() =>
      expect(el.dataset.metBibliographyPreviews).toBe("false"),
    );

    await act(async () => {
      el.setAttribute("previews", "true");
    });
    await waitFor(() =>
      expect(el.dataset.metBibliographyPreviews).toBe("true"),
    );
  });

  it("cleans up the dataset attribute once the element disconnects", async () => {
    const el = document.createElement("met-bibliography");
    await act(async () => {
      document.body.append(el);
    });
    await waitFor(() =>
      expect(el.dataset.metBibliographyPreviews).toBe("true"),
    );

    await act(async () => {
      el.remove();
    });
    await waitFor(() =>
      expect(el.dataset.metBibliographyPreviews).toBeUndefined(),
    );
  });
});

describe("<met-bibliography> settings writes", () => {
  it("changing one setting rewrites only that data attribute", async () => {
    const el = document.createElement("met-bibliography");
    await act(async () => {
      document.body.append(el);
    });
    await waitFor(() =>
      expect(el.dataset.metBibliographyDensity).toBe("compact"),
    );

    const changed: string[] = [];
    const observer = new MutationObserver((records) => {
      for (const r of records) changed.push(r.attributeName ?? "");
    });
    observer.observe(el, { attributes: true });
    await act(async () => {
      el.setAttribute("density", "comfortable");
    });
    await waitFor(() =>
      expect(el.dataset.metBibliographyDensity).toBe("comfortable"),
    );
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    observer.disconnect();
    expect(
      changed.filter((n) => n.startsWith("data-met-bibliography")),
    ).toEqual(["data-met-bibliography-density"]);
  });
});

describe("<met-bibliography> layout and spacing props", () => {
  const mountWith = (attrs: Record<string, string>, refs = 2) => {
    const el = document.createElement("met-bibliography");
    for (const [name, value] of Object.entries(attrs)) {
      el.setAttribute(name, value);
    }
    for (let i = 0; i < refs; i += 1) {
      const reference = document.createElement("met-reference");
      reference.id = `r${i}`;

      reference.setAttribute("authors", "Frech, M.; Hagen, M.; Mammen, T.");

      reference.setAttribute("year", "2017");

      reference.setAttribute("doi", "10.1175/JTECH-D-16-0076.1");

      reference.innerHTML = "<p>Frech, M., 2017: Monitoring.</p>";
      el.append(reference);
    }
    document.body.append(el);
    return el;
  };
  const section = (el: HTMLElement) =>
    el.shadowRoot?.querySelector<HTMLElement>(".met-bibliography");
  const entry = (el: HTMLElement, i = 0) =>
    el.children[i]?.shadowRoot?.querySelector<HTMLElement>(".met-reference");

  it("writes preset and exact spacing values as custom properties", async () => {
    const el = await act(async () =>
      mountWith({
        gap: "sm",
        padding: "6",
        indent: "2.5rem",
        size: "md",
        leading: "1.45",
        inset: "clamp(4px, 2cqi, 12px)",
      }),
    );
    await waitFor(() => expect(section(el)).toBeTruthy());
    const style = section(el)?.style;
    expect(style?.getPropertyValue("--met-bibliography-gap")).toBe("0.5em");
    expect(style?.getPropertyValue("--met-bibliography-padding")).toBe("6px");
    expect(style?.getPropertyValue("--met-bibliography-indent")).toBe("2.5rem");
    expect(style?.getPropertyValue("--met-bibliography-size")).toBe("1em");
    expect(style?.getPropertyValue("--met-bibliography-leading")).toBe("1.45");
  });

  it("ignores invalid values, keeping the variant's default", async () => {
    const el = await act(async () =>
      mountWith({ gap: "url(x)", padding: "-3px", size: "huge" }),
    );
    await waitFor(() => expect(section(el)).toBeTruthy());
    const style = section(el)?.style;
    expect(style?.getPropertyValue("--met-bibliography-gap")).toBe("");
    expect(style?.getPropertyValue("--met-bibliography-padding")).toBe("");
    expect(style?.getPropertyValue("--met-bibliography-size")).toBe("");
  });

  it("legacy keeps bullets and hides actions by default, as before", async () => {
    const el = await act(async () => mountWith({ variant: "legacy" }));
    await waitFor(() => expect(entry(el)).toBeTruthy());
    expect(el.dataset.metBibliographyMarker).toBe("disc");
    expect(entry(el)?.dataset.marker).toBe("disc");
    expect(
      el.children[0]?.shadowRoot?.querySelector(".met-reference__actions"),
    ).toBeNull();
    expect(el.shadowRoot?.querySelector("ul")).not.toBeNull();
  });

  it("legacy honors marker and actions=always", async () => {
    const el = await act(async () =>
      mountWith({
        variant: "legacy",
        marker: "number",
        actions: "always",
      }),
    );
    await waitFor(() =>
      expect(entry(el, 1)?.style.listStyleType).toBe('"2. "'),
    );
    expect(el.shadowRoot?.querySelector("ol")).not.toBeNull();
    expect(
      el.children[0]?.shadowRoot?.querySelector(".met-reference__actions"),
    ).not.toBeNull();
  });

  it("numeric citation style marks entries [n]", async () => {
    const el = await act(async () =>
      mountWith({ "citation-style": "numeric" }),
    );
    await waitFor(() =>
      expect(
        el.children[1]?.shadowRoot?.querySelector(".met-reference__marker")
          ?.textContent,
      ).toBe("[2]"),
    );
  });

  it("gives repeated action buttons a per-entry accessible name", async () => {
    const el = await act(async () => mountWith({}));
    await waitFor(() =>
      expect(
        el.children[0]?.shadowRoot?.querySelector(
          'button[aria-label="Copy BibTeX for Frech et al., 2017"]',
        ),
      ).not.toBeNull(),
    );
  });

  it("resolves dividers and columns onto the section", async () => {
    const el = await act(async () =>
      mountWith({ variant: "cards", columns: "2" }),
    );
    await waitFor(() => expect(section(el)).toBeTruthy());
    expect(section(el)?.dataset.dividers).toBe("none");
    expect(section(el)?.dataset.columns).toBe("2");
  });
});

describe("<met-bibliography> naming and semantics", () => {
  const section = (el: HTMLElement) =>
    el.shadowRoot?.querySelector<HTMLElement>(".met-bibliography");

  it("is a doc-bibliography named by the page heading directly above it", async () => {
    // DokuWiki's shape: <h5>References</h5><div class="level5"><met-bibliography>
    const heading = document.createElement("h5");
    await act(async () => {
      heading.textContent = "  References  ";
    });
    const level = document.createElement("div");
    await act(async () => {
      level.className = "level5";
    });
    const el = document.createElement("met-bibliography");
    await act(async () => {
      level.append(el);

      document.body.append(heading, level);
    });
    await waitFor(() =>
      expect(section(el)?.getAttribute("aria-label")).toBe("References"),
    );
    expect(section(el)?.getAttribute("role")).toBe("doc-bibliography");
  });

  it("does not borrow a heading that is not immediately before it", async () => {
    const heading = document.createElement("h3");
    await act(async () => {
      heading.textContent = "Methods";
    });
    const paragraph = document.createElement("p");
    await act(async () => {
      paragraph.textContent = "Text.";
    });
    const el = document.createElement("met-bibliography");
    await act(async () => {
      document.body.append(heading, paragraph, el);
    });
    await waitFor(() =>
      expect(section(el)?.getAttribute("aria-label")).toBe("References"),
    );
  });

  it("an explicit label always wins", async () => {
    const heading = document.createElement("h3");
    await act(async () => {
      heading.textContent = "Literature";
    });
    const el = document.createElement("met-bibliography");
    await act(async () => {
      el.setAttribute("label", "Cited works");

      document.body.append(heading, el);
    });
    await waitFor(() =>
      expect(section(el)?.getAttribute("aria-label")).toBe("Cited works"),
    );
  });

  it("treats removed or unknown variants as plain", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    onTestFinished(() => warn.mockRestore());

    const el = document.createElement("met-bibliography");
    await act(async () => {
      el.setAttribute("variant", "hanging");

      document.body.append(el);
    });
    await waitFor(() => expect(section(el)?.dataset.variant).toBe("plain"));

    expect(warn.mock.calls).toEqual([
      [
        '<met-bibliography>: variant="hanging" is not a recognized value (expected one of: plain, soft, legacy, cards). The default is used instead.',
      ],
    ]);
  });
});

describe("<met-bibliography> radius", () => {
  const radiusOf = async (value: string | null) => {
    const el = document.createElement("met-bibliography");
    if (value !== null)
      await act(async () => {
        el.setAttribute("radius", value);
      });
    await act(async () => {
      document.body.append(el);
    });
    let section: HTMLElement | null | undefined;
    await waitFor(() => {
      section = el.shadowRoot?.querySelector<HTMLElement>(".met-bibliography");
      expect(section).toBeTruthy();
    });
    return section?.style.getPropertyValue("--met-bibliography-radius");
  };

  it("defaults to the site's token (nothing written inline)", async () => {
    expect(await radiusOf(null)).toBe("");
    expect(await radiusOf("auto")).toBe("");
  });

  it("maps presets onto the site's radius scale and accepts exact values", async () => {
    expect(await radiusOf("sm")).toBe("var(--radius-sm, var(--met-radius-sm))");
    expect(await radiusOf("none")).toBe("0px");
    expect(await radiusOf("xl")).toBe("var(--radius-xl, 16px)");
    expect(await radiusOf("6")).toBe("6px");
    expect(await radiusOf("0.5rem")).toBe("0.5rem");
    expect(await radiusOf("url(x)")).toBe("");
  });
});

describe("<met-bibliography> visible heading", () => {
  const mount = async (attrs: Record<string, string>) => {
    const el = document.createElement("met-bibliography");
    for (const [name, value] of Object.entries(attrs))
      el.setAttribute(name, value);
    await act(async () => {
      document.body.append(el);
    });
    await waitFor(() =>
      expect(el.shadowRoot?.querySelector("section, nav, div")).toBeTruthy(),
    );
    return el;
  };
  const heading = (el: HTMLElement) =>
    el.shadowRoot?.querySelector(".met-bibliography__heading");

  it("shows no heading without heading-level, label or not", async () => {
    expect(heading(await mount({}))).toBeNull();
    expect(heading(await mount({ label: "Literature" }))).toBeNull();
  });

  it('reads "References" with heading-level and no label', async () => {
    const el = await mount({ "heading-level": "3" });
    await waitFor(() => expect(heading(el)?.tagName).toBe("H3"));
    expect(heading(el)).toHaveTextContent("References");
  });

  it("an explicit label replaces the default heading text", async () => {
    const el = await mount({ "heading-level": "2", label: "Literature" });
    await waitFor(() => expect(heading(el)).toHaveTextContent("Literature"));
  });
});

describe("<met-bibliography> density from the site config", () => {
  it("follows a site default, and an explicit attribute still wins", async () => {
    const { applyRuntimeConfig, __resetRuntimeConfigForTests } = await import(
      "../../shared/runtimeConfigStore"
    );
    try {
      await act(async () =>
        applyRuntimeConfig({
          components: { bibliography: { density: "compact" } },
        }),
      );
      const el = document.createElement("met-bibliography");
      await act(async () => {
        document.body.append(el);
      });
      await waitFor(() =>
        expect(el.dataset.metBibliographyDensity).toBe("compact"),
      );
      await act(async () => el.setAttribute("density", "comfortable"));
      await waitFor(() =>
        expect(el.dataset.metBibliographyDensity).toBe("comfortable"),
      );
    } finally {
      __resetRuntimeConfigForTests();
    }
  });
});

describe("<met-bibliography> density default", () => {
  const densityOf = async (attrs: Record<string, string>) => {
    const el = document.createElement("met-bibliography");
    for (const [name, value] of Object.entries(attrs))
      el.setAttribute(name, value);
    await act(async () => {
      document.body.append(el);
    });
    await waitFor(() => expect(el.dataset.metBibliographyDensity).toBeTruthy());
    return el.dataset.metBibliographyDensity;
  };

  it("is comfortable for legacy and compact for every other variant", async () => {
    expect(await densityOf({ variant: "legacy" })).toBe("comfortable");
    for (const variant of ["plain", "soft", "cards"])
      expect(await densityOf({ variant })).toBe("compact");
    expect(await densityOf({})).toBe("compact");
  });

  it("an explicit density wins for every variant", async () => {
    expect(await densityOf({ variant: "legacy", density: "compact" })).toBe(
      "compact",
    );
    expect(await densityOf({ variant: "soft", density: "comfortable" })).toBe(
      "comfortable",
    );
  });
});

describe("<met-bibliography> formatting profile", () => {
  it("applies a named profile, with the list's own settings winning", async () => {
    const el = document.createElement("met-bibliography");
    await act(async () => {
      el.setAttribute("profile", "apa");
      el.setAttribute("doi-style", "label");
      document.body.append(el);
    });
    await waitFor(() =>
      expect(el.dataset.metBibliographyAuthorStyle).toBe("surname-first"),
    );
    expect(el.dataset.metBibliographyAuthorConjunction).toBe("ampersand");
    expect(el.dataset.metBibliographyDoiStyle).toBe("label");

    await act(async () => {
      el.setAttribute("author-style", "full-name");
    });
    await waitFor(() =>
      expect(el.dataset.metBibliographyAuthorStyle).toBe("full-name"),
    );

    await act(async () => {
      el.removeAttribute("profile");
      el.removeAttribute("author-style");
    });
    await waitFor(() =>
      expect(el.dataset.metBibliographyAuthorStyle).toBe("meteo"),
    );
    expect(el.dataset.metBibliographyAuthorConjunction).toBe("and");
  });
});

describe("<met-bibliography> with content kept as written", () => {
  it("is a list of its references, and stops being one while authored content is kept", async () => {
    const el = document.createElement("met-bibliography");
    el.innerHTML =
      '<met-reference id="a" authors="Doe, J." year="2020" publication-title="A"></met-reference>';
    await act(async () => {
      document.body.append(el);
    });
    const list = () => el.shadowRoot?.querySelector('[part="list"]');
    const reference = el.querySelector("met-reference") as HTMLElement;
    await waitFor(() => expect(list()?.localName).toMatch(/^(ol|ul)$/u));
    expect(reference.getAttribute("role")).toBe("listitem");

    const authored = document.createElement("ol");
    authored.innerHTML = "<li>Parent<ol><li>child</li></ol></li>";
    await act(async () => {
      el.append(authored);
    });
    await waitFor(() => expect(list()?.localName).toBe("div"));
    expect(reference.hasAttribute("role")).toBe(false);

    await act(async () => {
      authored.remove();
    });
    await waitFor(() => expect(list()?.localName).toMatch(/^(ol|ul)$/u));
    expect(reference.getAttribute("role")).toBe("listitem");
  });
});
