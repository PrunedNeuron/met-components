import { waitFor } from "@testing-library/react";
import { act } from "react";
import { describe, expect, it } from "vitest";
import "../figure/Figure.element";
import "./FigureGrid.element";

describe("<met-figure-grid> custom element (real attribute path)", () => {
  it("is registered under both the canonical tag and the legacy wiki-figure-grid alias, pointing at the same implementation", () => {
    expect(customElements.get("met-figure-grid")).toBeDefined();
    expect(customElements.get("wiki-figure-grid")).toBeDefined();
    expect(customElements.get("wiki-figure-grid")).not.toBe(
      customElements.get("met-figure-grid"),
    );
  });

  it("applies caption-align (kebab-case) when set as a real HTML attribute", async () => {
    const el = document.createElement("met-figure-grid");
    await act(async () => {
      el.setAttribute("images", JSON.stringify([{ src: "a.png", alt: "A" }]));

      el.setAttribute("caption", "x");

      el.setAttribute("caption-align", "center");

      document.body.appendChild(el);
    });

    await waitFor(() => {
      const captionEl = el.shadowRoot?.querySelector(
        ".met-figure-grid__caption",
      );
      expect(captionEl).toHaveClass("met-figure-grid__caption--center");
    });

    await act(async () => {
      document.body.removeChild(el);
    });
  });

  it('figure-defaults=\'{"variant":"modern"}\' gives each slotted <met-figure> child the modern card, without a variant of its own set on the grid element itself', async () => {
    const el = document.createElement("met-figure-grid");
    await act(async () => {
      el.setAttribute("figure-defaults", '{"variant":"modern"}');
    });
    const first = document.createElement("met-figure");
    await act(async () => {
      first.setAttribute("src", "a.png");
      first.setAttribute("alt", "First image");
    });
    const second = document.createElement("met-figure");
    await act(async () => {
      second.setAttribute("src", "b.png");
      second.setAttribute("alt", "Second image");

      el.appendChild(first);

      el.appendChild(second);

      document.body.appendChild(el);
    });

    await waitFor(() => {
      expect(first.shadowRoot?.querySelector("figure")).toHaveClass(
        "met-figure--modern",
      );
      expect(second.shadowRoot?.querySelector("figure")).toHaveClass(
        "met-figure--modern",
      );
    });
    // Never a grid-wide wrapper class - each child styles itself.
    expect(
      el.shadowRoot?.querySelector(".met-figure-grid")?.className ?? "",
    ).not.toContain("met-figure-grid--modern");

    await act(async () => {
      document.body.removeChild(el);
    });
  });

  it('grid-level variant="modern" acts as a collection default for slotted <met-figure> children, same as figureDefaults would', async () => {
    const el = document.createElement("met-figure-grid");
    await act(async () => {
      el.setAttribute("variant", "modern");
    });
    const first = document.createElement("met-figure");
    await act(async () => {
      first.setAttribute("src", "a.png");
      first.setAttribute("alt", "First image");
    });
    const second = document.createElement("met-figure");
    await act(async () => {
      second.setAttribute("src", "b.png");
      second.setAttribute("alt", "Second image");

      el.appendChild(first);

      el.appendChild(second);

      document.body.appendChild(el);
    });

    await waitFor(() => {
      expect(first.shadowRoot?.querySelector("figure")).toHaveClass(
        "met-figure--modern",
      );
      expect(second.shadowRoot?.querySelector("figure")).toHaveClass(
        "met-figure--modern",
      );
    });
    // Never a grid-wide wrapper class - each child styles itself.
    expect(
      el.shadowRoot?.querySelector(".met-figure-grid")?.className ?? "",
    ).not.toContain("met-figure-grid--modern");

    await act(async () => {
      document.body.removeChild(el);
    });
  });

  it('an explicit child variant overrides the grid-level variant="modern" default', async () => {
    const el = document.createElement("met-figure-grid");
    await act(async () => {
      el.setAttribute("variant", "modern");
    });
    const plain = document.createElement("met-figure");
    await act(async () => {
      plain.setAttribute("src", "a.png");
      plain.setAttribute("alt", "Plain child image");
    });
    const explicit = document.createElement("met-figure");
    await act(async () => {
      explicit.setAttribute("src", "b.png");
      explicit.setAttribute("alt", "Explicit child image");
    });
    // Authored BEFORE the grid ever renders, matching real wiki-authored
    // content - see FigureGrid.test.tsx's own figureDefaults precedence
    // test for the same ordering rationale.
    await act(async () => {
      explicit.setAttribute("variant", "outline");

      el.appendChild(plain);

      el.appendChild(explicit);

      document.body.appendChild(el);
    });

    await waitFor(() => {
      expect(plain.shadowRoot?.querySelector("figure")).toHaveClass(
        "met-figure--modern",
      );
      // Each custom element owns an independent React root. The plain
      // child's root committing does not guarantee this sibling's root
      // has committed in the same turn, so wait for BOTH rendered states
      // before asserting precedence instead of racing the second root.
      const explicitFigure = explicit.shadowRoot?.querySelector("figure");
      expect(explicitFigure).toHaveClass("met-figure--outline");
      expect(explicitFigure?.className ?? "").not.toContain(
        "met-figure--modern",
      );
    });
    // The authored attribute itself is untouched - never clobbered.
    expect(explicit).toHaveAttribute("variant", "outline");

    await act(async () => {
      document.body.removeChild(el);
    });
  });

  it('figureDefaults.variant still overrides the grid-level variant="modern" default, per the existing precedence model', async () => {
    const el = document.createElement("met-figure-grid");
    await act(async () => {
      el.setAttribute("variant", "modern");

      el.setAttribute("figure-defaults", '{"variant":"card"}');
    });
    const child = document.createElement("met-figure");
    await act(async () => {
      child.setAttribute("src", "a.png");
      child.setAttribute("alt", "Child image");

      el.appendChild(child);

      document.body.appendChild(el);
    });

    await waitFor(() => {
      expect(child.shadowRoot?.querySelector("figure")).toHaveClass(
        "met-figure--card",
      );
    });
    expect(
      child.shadowRoot?.querySelector("figure")?.className ?? "",
    ).not.toContain("met-figure--modern");

    await act(async () => {
      document.body.removeChild(el);
    });
  });

  it("removing/changing the grid's variant re-resolves the slotted children's own modern default", async () => {
    const el = document.createElement("met-figure-grid");
    await act(async () => {
      el.setAttribute("variant", "modern");
    });
    const child = document.createElement("met-figure");
    await act(async () => {
      child.setAttribute("src", "a.png");
      child.setAttribute("alt", "Child image");

      el.appendChild(child);

      document.body.appendChild(el);
    });

    await waitFor(() =>
      expect(child.shadowRoot?.querySelector("figure")).toHaveClass(
        "met-figure--modern",
      ),
    );

    await act(async () => {
      el.removeAttribute("variant");
    });
    await waitFor(() =>
      expect(
        child.shadowRoot?.querySelector("figure")?.className ?? "",
      ).not.toContain("met-figure--modern"),
    );

    await act(async () => {
      el.setAttribute("variant", "modern");
    });
    await waitFor(() =>
      expect(child.shadowRoot?.querySelector("figure")).toHaveClass(
        "met-figure--modern",
      ),
    );

    await act(async () => {
      document.body.removeChild(el);
    });
  });

  it('grid-level variant="modern" + shadow="none" give a slotted child with no own shadow the override var, without needing figure-defaults', async () => {
    const el = document.createElement("met-figure-grid");
    await act(async () => {
      el.setAttribute("variant", "modern");

      el.setAttribute("shadow", "none");
    });
    const child = document.createElement("met-figure");
    await act(async () => {
      child.setAttribute("src", "a.png");
      child.setAttribute("alt", "Child image");

      el.appendChild(child);

      document.body.appendChild(el);
    });

    await waitFor(() => {
      expect(child.shadowRoot?.querySelector("figure")).toHaveClass(
        "met-figure--modern",
      );
    });
    const wrapper = child.shadowRoot?.querySelector("div") as HTMLElement;
    expect(
      wrapper.style.getPropertyValue("--met-figure-shadow-override"),
    ).not.toBe("");

    await act(async () => {
      document.body.removeChild(el);
    });
  });

  it("an explicit figure-defaults.shadow beats the grid-level shadow gap-fill", async () => {
    const el = document.createElement("met-figure-grid");
    await act(async () => {
      el.setAttribute("variant", "modern");

      el.setAttribute("shadow", "strong");

      el.setAttribute("figure-defaults", '{"shadow":"soft"}');
    });
    const child = document.createElement("met-figure");
    await act(async () => {
      child.setAttribute("src", "a.png");
      child.setAttribute("alt", "Child image");

      el.appendChild(child);

      document.body.appendChild(el);
    });

    await waitFor(() => {
      const wrapper = child.shadowRoot?.querySelector("div") as HTMLElement;
      expect(
        wrapper.style.getPropertyValue("--met-figure-shadow-override"),
      ).not.toBe("");
    });
    // "soft" (figure-defaults) won, not "strong" (the grid-level gap-fill
    // value) - useFigureChildren.ts applies a resolved figureDefaults
    // value as a real attribute on the child, so this checks the actual
    // value that landed, not just that some override fired.
    expect(child).toHaveAttribute("shadow", "soft");

    await act(async () => {
      document.body.removeChild(el);
    });
  });

  it("a child's own explicit shadow beats both figure-defaults and the grid-level value", async () => {
    const el = document.createElement("met-figure-grid");
    await act(async () => {
      el.setAttribute("variant", "modern");

      el.setAttribute("shadow", "strong");

      el.setAttribute("figure-defaults", '{"shadow":"soft"}');
    });
    const child = document.createElement("met-figure");
    await act(async () => {
      child.setAttribute("src", "a.png");
      child.setAttribute("alt", "Child image");

      child.setAttribute("shadow", "none");

      el.appendChild(child);

      document.body.appendChild(el);
    });

    await waitFor(() => {
      expect(child.shadowRoot?.querySelector("figure")).toHaveClass(
        "met-figure--modern",
      );
    });
    expect(child).toHaveAttribute("shadow", "none");

    await act(async () => {
      document.body.removeChild(el);
    });
  });

  it("a non-modern grid never propagates shadow/radius/border-* to a slotted child, even when the grid itself sets them", async () => {
    const el = document.createElement("met-figure-grid");
    await act(async () => {
      el.setAttribute("shadow", "strong");

      el.setAttribute("radius", "20");
    });
    const child = document.createElement("met-figure");
    await act(async () => {
      child.setAttribute("src", "a.png");
      child.setAttribute("alt", "Child image");

      el.appendChild(child);

      document.body.appendChild(el);
    });

    await waitFor(() => {
      expect(child.shadowRoot?.querySelector("figure")).toBeInTheDocument();
    });
    const wrapper = child.shadowRoot?.querySelector("div") as HTMLElement;
    expect(wrapper.style.getPropertyValue("--met-figure-shadow-override")).toBe(
      "",
    );
    expect(wrapper.style.getPropertyValue("--met-figure-radius-override")).toBe(
      "",
    );

    await act(async () => {
      document.body.removeChild(el);
    });
  });

  it('grid-level caption-divider="none" suppresses a slotted child\'s divider even under variant="modern", and propagates regardless of variant (unlike the 5 style props)', async () => {
    const el = document.createElement("met-figure-grid");
    await act(async () => {
      el.setAttribute("variant", "modern");

      el.setAttribute("caption-divider", "none");
    });
    const child = document.createElement("met-figure");
    await act(async () => {
      child.setAttribute("src", "a.png");
      child.setAttribute("alt", "Child image");

      child.setAttribute("caption", "x");

      el.appendChild(child);

      document.body.appendChild(el);
    });

    await waitFor(() => {
      expect(child.shadowRoot?.querySelector("figure")).toHaveClass(
        "met-figure--modern",
      );
    });
    expect(
      child.shadowRoot?.querySelector("figure")?.className ?? "",
    ).not.toContain("met-figure--caption-divider");

    await act(async () => {
      document.body.removeChild(el);
    });
  });

  it("no caption-divider attribute on the grid at all: nothing is injected into a slotted child (the built-in 'auto' default is never itself pushed down as a real attribute)", async () => {
    const el = document.createElement("met-figure-grid");
    const child = document.createElement("met-figure");
    await act(async () => {
      child.setAttribute("src", "a.png");
      child.setAttribute("alt", "Child image");

      el.appendChild(child);

      document.body.appendChild(el);
    });

    await waitFor(() => {
      expect(child.shadowRoot?.querySelector("figure")).toBeInTheDocument();
    });
    expect(child).not.toHaveAttribute("caption-divider");

    await act(async () => {
      document.body.removeChild(el);
    });
  });

  it('an EXPLICIT grid-level caption-divider="auto" genuinely becomes the slotted child\'s collection default (a real attribute reaches the child) - distinct from the grid never setting caption-divider at all', async () => {
    const el = document.createElement("met-figure-grid");
    await act(async () => {
      el.setAttribute("caption-divider", "auto");
    });
    const child = document.createElement("met-figure");
    await act(async () => {
      child.setAttribute("src", "a.png");
      child.setAttribute("alt", "Child image");

      el.appendChild(child);

      document.body.appendChild(el);
    });

    await waitFor(() => {
      expect(child.shadowRoot?.querySelector("figure")).toBeInTheDocument();
    });
    // The explicit "auto" was genuinely propagated as a real attribute -
    // not silently treated the same as the grid never setting it (see the
    // preceding test, where no attribute is injected at all). This is the
    // structural proof that an explicit "auto" can still win over a lower
    // (e.g. runtime Figure) default of something else, like "line" -
    // without this, an explicit "auto" would be indistinguishable from
    // "unset" and would never override anything.
    expect(child).toHaveAttribute("caption-divider", "auto");

    await act(async () => {
      document.body.removeChild(el);
    });
  });

  it("a slotted child's own explicit caption-divider beats an explicit grid-level value", async () => {
    const el = document.createElement("met-figure-grid");
    await act(async () => {
      el.setAttribute("caption-divider", "line");
    });
    const child = document.createElement("met-figure");
    await act(async () => {
      child.setAttribute("src", "a.png");
      child.setAttribute("alt", "Child image");

      child.setAttribute("caption-divider", "none");

      el.appendChild(child);

      document.body.appendChild(el);
    });

    await waitFor(() => {
      expect(child.shadowRoot?.querySelector("figure")).toBeInTheDocument();
    });
    expect(child).toHaveAttribute("caption-divider", "none");

    await act(async () => {
      document.body.removeChild(el);
    });
  });

  it("figure-defaults.captionDivider beats the grid-level caption-divider gap-fill", async () => {
    const el = document.createElement("met-figure-grid");
    await act(async () => {
      el.setAttribute("caption-divider", "line");

      el.setAttribute("figure-defaults", '{"captionDivider":"none"}');
    });
    const child = document.createElement("met-figure");
    await act(async () => {
      child.setAttribute("src", "a.png");
      child.setAttribute("alt", "Child image");

      el.appendChild(child);

      document.body.appendChild(el);
    });

    await waitFor(() => {
      expect(child.shadowRoot?.querySelector("figure")).toBeInTheDocument();
    });
    expect(child).toHaveAttribute("caption-divider", "none");

    await act(async () => {
      document.body.removeChild(el);
    });
  });

  it("removing the grid-level shadow re-resolves a slotted child back to no override var", async () => {
    const el = document.createElement("met-figure-grid");
    await act(async () => {
      el.setAttribute("variant", "modern");

      el.setAttribute("shadow", "none");
    });
    const child = document.createElement("met-figure");
    await act(async () => {
      child.setAttribute("src", "a.png");
      child.setAttribute("alt", "Child image");

      el.appendChild(child);

      document.body.appendChild(el);
    });

    await waitFor(() => {
      const wrapper = child.shadowRoot?.querySelector("div") as HTMLElement;
      expect(
        wrapper.style.getPropertyValue("--met-figure-shadow-override"),
      ).not.toBe("");
    });

    await act(async () => {
      el.removeAttribute("shadow");
    });
    await waitFor(() => {
      const wrapper = child.shadowRoot?.querySelector("div") as HTMLElement;
      expect(
        wrapper.style.getPropertyValue("--met-figure-shadow-override"),
      ).toBe("");
    });

    await act(async () => {
      document.body.removeChild(el);
    });
  });

  it("the legacy wiki-figure-grid tag renders identically to met-figure-grid - the actual point of keeping it registered", async () => {
    const el = document.createElement("wiki-figure-grid");
    await act(async () => {
      el.setAttribute("images", JSON.stringify([{ src: "a.png", alt: "A" }]));

      el.setAttribute("caption", "x");

      document.body.appendChild(el);
    });

    await waitFor(() => {
      expect(
        el.shadowRoot?.querySelector(".met-figure-grid__caption"),
      ).toHaveTextContent("x");
    });

    await act(async () => {
      document.body.removeChild(el);
    });
  });
});

describe("<met-figure-grid> badges", () => {
  it("places its figures' badges through figure-defaults, a figure's own value winning", async () => {
    const grid = document.createElement("met-figure-grid");
    grid.setAttribute(
      "figure-defaults",
      '{"badgeInset":"9% 16%","badgeVariant":"dark"}',
    );
    grid.innerHTML = `<met-figure src="a.png" alt="A" badge="10:51"></met-figure>
      <met-figure src="b.png" alt="B" badge="10:56" badge-variant="solid"></met-figure>`;
    await act(async () => document.body.append(grid));
    const badges = () =>
      [...grid.querySelectorAll("met-figure")].map((figure) =>
        figure.shadowRoot?.querySelector<HTMLElement>(".met-badge"),
      );
    await waitFor(() => {
      expect(badges()[0]).toHaveClass("met-badge--dark");
      expect(badges()[1]).toHaveClass("met-badge--solid");
      for (const badge of badges())
        expect(badge?.style.getPropertyValue("--_badge-inline")).toBe("16%");
    });
    await act(async () => grid.remove());
  });

  it("shows an images entry's badge", async () => {
    const grid = document.createElement("met-figure-grid");
    grid.setAttribute(
      "images",
      '[{"src":"a.png","alt":"A","badge":"10:51","badgePosition":"bottom-left"}]',
    );
    await act(async () => document.body.append(grid));
    await waitFor(() =>
      expect(grid.shadowRoot?.querySelector(".met-badge")).toHaveClass(
        "met-badge--frosted",
        "met-badge--bottom-left",
      ),
    );
    await act(async () => grid.remove());
  });
});

describe("<met-figure-grid> images validation is memoized, never stale", () => {
  const srcs = (el: Element) =>
    [...(el.shadowRoot?.querySelectorAll("img") ?? [])].map((img) =>
      img.getAttribute("src"),
    );

  it("re-validates for every property assignment, including the same array mutated in place", async () => {
    const el = document.createElement("met-figure-grid") as HTMLElement & {
      images: { src: string; alt: string }[];
    };
    await act(async () => {
      el.images = [{ src: "a.png", alt: "A" }];

      document.body.appendChild(el);
    });
    await waitFor(() => expect(srcs(el)).toEqual(["a.png"]));

    await act(async () => {
      el.images = [{ src: "b.png", alt: "B" }];
    });
    await waitFor(() => expect(srcs(el)).toEqual(["b.png"]));

    // The array currently rendered, mutated in place and re-assigned.
    const live = [{ src: "c.png", alt: "C" }];
    await act(async () => {
      el.images = live;
    });
    await waitFor(() => expect(srcs(el)).toEqual(["c.png"]));
    live.push({ src: "e.png", alt: "E" });
    await act(async () => {
      el.images = live;
    });
    await waitFor(() => expect(srcs(el)).toEqual(["c.png", "e.png"]));

    await act(async () => {
      el.setAttribute("images", JSON.stringify([{ src: "d.png", alt: "D" }]));
    });
    await waitFor(() => expect(srcs(el)).toEqual(["d.png"]));

    await act(async () => {
      document.body.removeChild(el);
    });
  });
});
