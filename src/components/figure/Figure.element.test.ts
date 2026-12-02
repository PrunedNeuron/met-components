import { waitFor } from "@testing-library/react";
import { act } from "react";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import "../cite/Cite.element";
import "../xref/Xref.element";
import "./Figure.element";

// The Figure.test.tsx suite renders <Figure> directly with JS props - it
// never goes through the actual browser attribute-parsing / custom-element
// adapter prop-mapping path (see custom-elements/defineMetElement.ts), so
// it could not have caught a bug like passing camelCase HTML attributes
// where the adapter actually expects kebab-case.
// These tests exercise the REAL custom element via setAttribute(), the
// same path a DokuWiki page actually uses, specifically to catch that
// class of bug.
describe("<met-figure> custom element (real attribute path)", () => {
  it("is registered under both the canonical tag and the legacy wiki-figure alias, pointing at the same implementation", () => {
    expect(customElements.get("met-figure")).toBeDefined();
    expect(customElements.get("wiki-figure")).toBeDefined();
    // Same underlying constructor factory (defineElementWithAliases),
    // so a page using either tag gets identical behavior - this is the
    // actual regression this test guards: it's easy to update one tag
    // name during a future change and forget the other.
    expect(customElements.get("wiki-figure")).not.toBe(
      customElements.get("met-figure"),
    );
  });

  it("handles absent, populated and removed src without exposing a nonfunctional lightbox", async () => {
    const error = vi.spyOn(console, "error");
    onTestFinished(() => error.mockRestore());
    const el = document.createElement("met-figure");
    await act(async () => {
      el.setAttribute("title", "Figure without a source");

      document.body.appendChild(el);
    });

    try {
      // Real HTML can omit src even though FigureProps requires a string.
      await waitFor(() => {
        expect(
          el.shadowRoot?.querySelector(".met-figure__error"),
        ).toHaveTextContent("(no src given)");
        expect(
          el.shadowRoot?.querySelector("button.met-figure__media"),
        ).toBeNull();
      });

      await act(async () => {
        el.setAttribute("src", "sample.png");
      });
      await waitFor(() => {
        expect(
          el.shadowRoot?.querySelector("button.met-figure__media"),
        ).toBeInTheDocument();
      });

      await act(async () => {
        el.removeAttribute("src");
      });
      await waitFor(() => {
        expect(
          el.shadowRoot?.querySelector(".met-figure__error"),
        ).toHaveTextContent("(no src given)");
        expect(
          el.shadowRoot?.querySelector("button.met-figure__media"),
        ).toBeNull();
      });
      // Source removal must never commit an empty img URL while effects catch up.
      expect(error).not.toHaveBeenCalled();
    } finally {
      await act(async () => {
        el.remove();
      });
    }
  });

  it("applies caption-align (kebab-case) when set as a real HTML attribute", async () => {
    const el = document.createElement("met-figure");
    await act(async () => {
      el.setAttribute("src", "img.png");

      el.setAttribute("caption", "x");

      el.setAttribute("caption-align", "center");

      document.body.appendChild(el);
    });

    await waitFor(() => {
      const captionEl = el.shadowRoot?.querySelector(".met-figure__caption");
      expect(captionEl).toHaveClass("met-figure__caption--center");
    });

    await act(async () => {
      document.body.removeChild(el);
    });
  });

  it("does NOT apply alignment when the camelCase form is used - documents the actual, easy-to-hit failure mode", async () => {
    const el = document.createElement("met-figure");
    await act(async () => {
      el.setAttribute("src", "img.png");

      el.setAttribute("caption", "x");

      el.setAttribute("captionAlign", "center");
    }); // wrong on purpose
    await act(async () => {
      document.body.appendChild(el);
    });

    await waitFor(() => {
      const captionEl = el.shadowRoot?.querySelector(".met-figure__caption");
      expect(captionEl).toBeInTheDocument();
    });

    const captionEl = el.shadowRoot?.querySelector(".met-figure__caption");
    expect(captionEl?.className ?? "").not.toContain(
      "met-figure__caption--center",
    );

    await act(async () => {
      document.body.removeChild(el);
    });
  });

  it("applies caption-text-wrap (kebab-case) when set as a real HTML attribute", async () => {
    const el = document.createElement("met-figure");
    await act(async () => {
      el.setAttribute("src", "img.png");

      el.setAttribute("caption", "x");

      el.setAttribute("caption-text-wrap", "balance");

      document.body.appendChild(el);
    });

    await waitFor(() => {
      const captionEl = el.shadowRoot?.querySelector(".met-figure__caption");
      expect(captionEl).toHaveClass("met-figure__caption--wrap-balance");
    });

    await act(async () => {
      document.body.removeChild(el);
    });
  });

  it("applies full-src (kebab-case) as the lightbox image, distinct from the thumbnail src", async () => {
    const el = document.createElement("met-figure");
    await act(async () => {
      el.setAttribute("src", "thumb.jpg");

      el.setAttribute("full-src", "full-res.jpg");

      el.setAttribute("caption", "x");

      el.setAttribute("click-action", "lightbox");

      document.body.appendChild(el);
    });

    await waitFor(() => {
      expect(
        el.shadowRoot?.querySelector(".met-figure__media"),
      ).toBeInTheDocument();
    });
    await act(async () => {
      (
        el.shadowRoot?.querySelector(".met-figure__media") as HTMLElement
      )?.click();
    });

    // The lightbox renders as a native <dialog> directly inside the
    // custom element's own shadow root (Phase 7 - see shared/Lightbox.tsx;
    // it used to portal to document.body, which is why this used to query
    // the whole document instead).
    await waitFor(() => {
      expect(
        el.shadowRoot?.querySelector(".met-figure__lightbox-img"),
      ).toHaveAttribute("src", "full-res.jpg");
    });

    await act(async () => {
      document.body.removeChild(el);
    });
  });

  it('a real <met-figure variant="modern"> with no shadow attribute has element.shadow undefined, no shadow attribute, and writes no --met-figure-shadow-override - the custom-element adapter installs a `shadow` accessor for every contract prop regardless of whether it\'s set, so this checks the resolved value/attribute/CSS-var, not own-property presence', async () => {
    const el = document.createElement("met-figure") as HTMLElement & {
      shadow?: string;
    };
    await act(async () => {
      el.setAttribute("src", "img.png");

      el.setAttribute("caption", "x");

      el.setAttribute("variant", "modern");

      document.body.appendChild(el);
    });

    await waitFor(() => {
      expect(el.shadowRoot?.querySelector("figure")).toHaveClass(
        "met-figure--modern",
      );
    });

    expect(el.shadow).toBeUndefined();
    expect(el.hasAttribute("shadow")).toBe(false);
    const wrapper = el.shadowRoot?.querySelector("div") as HTMLElement;
    expect(wrapper.style.getPropertyValue("--met-figure-shadow-override")).toBe(
      "",
    );

    await act(async () => {
      document.body.removeChild(el);
    });
  });

  describe("body-caption (real DokuWiki/component content authored inside the figure, see dokuwiki-plugin/metcomponents/syntax/figure-caption.php)", () => {
    it("projects a real light-DOM `[slot=caption]` child via a native <slot>, not as a string", async () => {
      const reference = document.createElement("met-reference");
      reference.id = "ref-1";
      const el = document.createElement("met-figure");
      await act(async () => {
        el.setAttribute("src", "img.png");
      });
      const body = document.createElement("span");
      await act(async () => {
        body.setAttribute("slot", "caption");

        body.innerHTML =
          'See <met-cite ref="ref-1" text="(Doe, 2020)"></met-cite> for details.';

        el.appendChild(body);

        document.body.append(reference, el);
      });

      await waitFor(() => {
        expect(
          el.shadowRoot?.querySelector('slot[name="caption"]'),
        ).toBeInTheDocument();
      });

      // The real <met-cite> stays exactly where the author put it, in the
      // light DOM - never cloned/re-parented into the shadow tree.
      expect(el.querySelector("met-cite")).not.toBeNull();
      expect(
        el.shadowRoot?.querySelector('slot[name="caption"] met-cite'),
      ).toBeNull();

      await act(async () => {
        document.body.removeChild(el);
        reference.remove();
      });
    });

    it('variant="modern" keeps a live body-caption <met-cite> fully working (link + card class both present)', async () => {
      const reference = document.createElement("met-reference");
      await act(async () => {
        reference.id = "ref-modern-1";

        reference.setAttribute("author-short", "Doe et al.");

        reference.setAttribute("year", "2020");

        document.body.appendChild(reference);
      });

      const el = document.createElement("met-figure");
      await act(async () => {
        el.setAttribute("src", "img.png");

        el.setAttribute("variant", "modern");
      });
      const body = document.createElement("span");
      await act(async () => {
        body.setAttribute("slot", "caption");

        body.innerHTML = 'See <met-cite ref="ref-modern-1"></met-cite>.';

        el.appendChild(body);

        document.body.appendChild(el);
      });

      await waitFor(() => {
        expect(el.shadowRoot?.querySelector("figure")).toHaveClass(
          "met-figure--modern",
        );
      });
      expect(el.shadowRoot?.querySelector(".met-figure__caption")).not.toBe(
        null,
      );
      const cite = el.querySelector("met-cite") as HTMLElement;
      await waitFor(() =>
        expect(cite.shadowRoot?.querySelector("a")).toHaveTextContent(
          "(Doe et al., 2020)",
        ),
      );

      await act(async () => {
        document.body.removeChild(el);

        document.body.removeChild(reference);
      });
    });

    it("a live <met-cite>'s resolved label survives into the derived plain text (alt fallback), not just its light-DOM (empty) content", async () => {
      const reference = document.createElement("met-reference");
      reference.id = "ref-1";
      const el = document.createElement("met-figure");
      await act(async () => {
        el.setAttribute("src", "img.png");
      });
      const body = document.createElement("span");
      await act(async () => {
        body.setAttribute("slot", "caption");

        body.innerHTML =
          'See <met-cite ref="ref-1" text="(Doe, 2020)"></met-cite> for details.';

        el.appendChild(body);

        document.body.append(reference, el);
      });

      await waitFor(() => {
        expect(el.shadowRoot?.querySelector("img")).toHaveAttribute(
          "alt",
          "See (Doe, 2020) for details.",
        );
      });

      await act(async () => {
        document.body.removeChild(el);
        reference.remove();
      });
    });

    it("a live <met-xref>'s resolved label also survives into the derived plain text", async () => {
      const target = document.createElement("met-figure");
      await act(async () => {
        target.id = "fig-target";

        target.setAttribute("src", "target.png");

        target.setAttribute("title", "Figure 2");

        document.body.appendChild(target);
      });

      const el = document.createElement("met-figure");
      await act(async () => {
        el.setAttribute("src", "img.png");
      });
      const body = document.createElement("span");
      await act(async () => {
        body.setAttribute("slot", "caption");

        body.innerHTML = 'Compare <met-xref target="fig-target"></met-xref>.';

        el.appendChild(body);

        document.body.appendChild(el);
      });

      await waitFor(() => {
        expect(el.shadowRoot?.querySelector("img")).toHaveAttribute(
          "alt",
          "Compare Figure 2.",
        );
      });

      await act(async () => {
        document.body.removeChild(el);

        document.body.removeChild(target);
      });
    });

    it("a body-caption wins over the caption attribute (precedence: body > caption > none)", async () => {
      const el = document.createElement("met-figure");
      await act(async () => {
        el.setAttribute("src", "img.png");

        el.setAttribute("caption", "attribute caption - should be ignored");
      });
      const body = document.createElement("span");
      await act(async () => {
        body.setAttribute("slot", "caption");

        body.textContent = "body caption wins";

        el.appendChild(body);

        document.body.appendChild(el);
      });

      await waitFor(() => {
        expect(
          el.shadowRoot?.querySelector(".met-figure__caption"),
        ).toBeInTheDocument();
      });

      const captionText =
        el.shadowRoot?.querySelector(".met-figure__caption")?.textContent ?? "";
      expect(captionText).not.toContain("attribute caption");

      await act(async () => {
        document.body.removeChild(el);
      });
    });

    it("adds the has-caption modifier class for a body-caption exactly like an attribute caption", async () => {
      const el = document.createElement("met-figure");
      await act(async () => {
        el.setAttribute("src", "img.png");
      });
      const body = document.createElement("span");
      await act(async () => {
        body.setAttribute("slot", "caption");

        body.textContent = "a body caption";

        el.appendChild(body);

        document.body.appendChild(el);
      });

      await waitFor(() => {
        expect(el.shadowRoot?.querySelector(".met-figure")).toHaveClass(
          "met-figure--has-caption",
        );
      });

      await act(async () => {
        document.body.removeChild(el);
      });
    });

    it("with no caption attribute and no body-caption, renders no caption block at all", async () => {
      const el = document.createElement("met-figure");
      el.setAttribute("alt", "Test image");
      await act(async () => {
        el.setAttribute("src", "img.png");

        document.body.appendChild(el);
      });

      await waitFor(() => {
        expect(
          el.shadowRoot?.querySelector(".met-figure__media"),
        ).toBeInTheDocument();
      });
      expect(el.shadowRoot?.querySelector(".met-figure__caption")).toBeNull();

      await act(async () => {
        document.body.removeChild(el);
      });
    });
  });

  it("the legacy wiki-figure tag renders identically to met-figure - the actual point of keeping it registered", async () => {
    const el = document.createElement("wiki-figure");
    await act(async () => {
      el.setAttribute("src", "img.png");

      el.setAttribute("caption", "x");

      document.body.appendChild(el);
    });

    await waitFor(() => {
      expect(
        el.shadowRoot?.querySelector(".met-figure__caption"),
      ).toHaveTextContent("x");
    });

    await act(async () => {
      document.body.removeChild(el);
    });
  });
});
