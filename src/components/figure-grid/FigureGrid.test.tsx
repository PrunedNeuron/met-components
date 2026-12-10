import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  finishLightboxClose,
  useLightboxClock,
} from "../../../tests/helpers/lightbox-clock";
import {
  type FigureDescriptor,
  setFigureDescriptor,
} from "../../shared/figureDescriptor";
import { FigureGrid, type FigureSpec } from "./FigureGrid";

const images = [
  { src: "a.png", alt: "Dendrite 1" },
  { src: "b.png", alt: "Dendrite 2" },
  { src: "c.png", alt: "Dendrite 3" },
];

describe("FigureGrid", () => {
  it("renders one thumbnail per image", () => {
    render(<FigureGrid images={images} />);
    expect(screen.getAllByRole("img")).toHaveLength(3);
  });

  it("derives an image's alt text from its caption when alt is omitted, matching standalone Figure's own fallback", () => {
    render(
      <FigureGrid
        images={[{ src: "a.png", caption: "<strong>Bold</strong> caption" }]}
      />,
    );
    expect(screen.getByRole("img")).toHaveAccessibleName("Bold caption");
  });

  it("derives an image's alt text from its title when neither alt nor caption is given", () => {
    render(<FigureGrid images={[{ src: "a.png", title: "Figure 1" }]} />);
    expect(screen.getByRole("img")).toHaveAccessibleName("Figure 1");
  });

  it("respects decorative=true, forcing alt='' regardless of caption/title", () => {
    const { container } = render(
      <FigureGrid
        images={[{ src: "a.png", caption: "ignored", decorative: true }]}
      />,
    );
    // alt="" gives the image "presentation" role (not "img"), the
    // correct native semantics for a decorative image - queried directly
    // rather than via getByRole("img"), which wouldn't find it.
    expect(container.querySelector("img")).toHaveAttribute("alt", "");
  });

  it("warns about a legacy image entry with no accessible text at all, same diagnostic policy as standalone Figure", () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    render(<FigureGrid images={[{ src: "unique-no-alt.png" }]} />);
    expect(warnSpy).toHaveBeenCalledWith(
      expect.stringContaining("unique-no-alt.png"),
    );
    warnSpy.mockRestore();
  });

  it("passes fetchPriority through to the rendered thumbnail", () => {
    render(
      <FigureGrid
        images={[{ src: "a.png", alt: "A", fetchPriority: "high" }]}
      />,
    );
    expect(screen.getByRole("img")).toHaveAttribute("fetchpriority", "high");
  });

  it("shows an error instead of crashing when images is empty or missing", () => {
    render(<FigureGrid images={[]} />);
    expect(screen.getByRole("alert")).toHaveTextContent("No images");
  });

  it("drops a structurally malformed images entry (figureSpec.schema.ts) but keeps the rest", () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    render(
      <FigureGrid
        images={[
          { src: "a.png", alt: "A" },
          // @ts-expect-error - deliberately malformed for this test
          { notSrc: "oops" },
          { src: "c.png", alt: "C" },
        ]}
      />,
    );
    expect(screen.getAllByRole("img")).toHaveLength(2);
    expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining("images[1]"));
    errorSpy.mockRestore();
  });

  it("shows the 'no images' error when every entry is malformed", () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    render(
      // @ts-expect-error - deliberately malformed for this test
      <FigureGrid images={[{ notSrc: "oops" }]} />,
    );
    expect(screen.getByRole("alert")).toHaveTextContent("No images");
    errorSpy.mockRestore();
  });

  it("renders the whole collection as a real <figure>, with the shared caption as a real <figcaption>", () => {
    const { container } = render(
      <FigureGrid images={images} caption="Simulated dendrites and plates." />,
    );
    const figure = container.querySelector(".met-figure-grid");
    expect(figure?.tagName).toBe("FIGURE");
    const caption = container.querySelector(".met-figure-grid__caption");
    expect(caption?.tagName).toBe("FIGCAPTION");
    // <figcaption> must be the figure's first or last child - here, the
    // last (captionPosition defaults to "bottom").
    expect(figure?.lastElementChild).toBe(caption);
  });

  it("renders the shared title/caption inline, same as Figure", () => {
    const { container } = render(
      <FigureGrid
        images={images}
        title="Figure 1"
        caption="Simulated dendrites and plates."
      />,
    );
    expect(
      container.querySelector(".met-figure-grid__caption")?.innerHTML,
    ).toBe("<strong>Figure 1</strong>: Simulated dendrites and plates.");
  });

  it("applies the requested caption alignment", () => {
    const { container } = render(
      <FigureGrid images={images} caption="x" captionAlign="center" />,
    );
    expect(container.querySelector(".met-figure-grid__caption")).toHaveClass(
      "met-figure-grid__caption--center",
    );
  });

  it("applies captionAlign='justify' as its own class, matching Figure", () => {
    const { container } = render(
      <FigureGrid images={images} caption="x" captionAlign="justify" />,
    );
    expect(container.querySelector(".met-figure-grid__caption")).toHaveClass(
      "met-figure-grid__caption--justify",
    );
  });

  it("marks captionJustify='always' on the shared caption, matching Figure", () => {
    const { container } = render(
      <FigureGrid
        images={images}
        caption="x"
        captionAlign="justify"
        captionJustify="always"
      />,
    );
    expect(container.querySelector(".met-figure-grid__caption")).toHaveClass(
      "met-figure-grid__caption--justify-always",
    );
  });

  it("wraps the shared caption 'pretty' by default, and only 'wrap' adds no class", () => {
    const { container: defaultContainer } = render(
      <FigureGrid images={images} caption="x" />,
    );
    expect(
      defaultContainer.querySelector(".met-figure-grid__caption"),
    ).toHaveClass("met-figure-grid__caption--wrap-pretty");

    const { container } = render(
      <FigureGrid images={images} caption="x" captionTextWrap="wrap" />,
    );
    expect(
      container.querySelector(".met-figure-grid__caption")?.className,
    ).not.toContain("wrap-");
  });

  it("is a lightbox gallery by default, but a linked item keeps its link", () => {
    const { container } = render(
      <FigureGrid
        images={[
          { src: "a.png", alt: "A" },
          { src: "b.png", alt: "B", href: "https://example.org" },
        ]}
      />,
    );
    const items = container.querySelectorAll("li");
    expect(items[0]?.querySelector("button")).not.toBeNull();
    expect(items[1]?.querySelector("button")).toBeNull();
    expect(items[1]?.querySelector("a")?.getAttribute("href")).toBe(
      "https://example.org",
    );
  });

  it("a site's runtime lightbox default applies below the grid's own setting", () => {
    const { container: off } = render(
      <FigureGrid
        images={[{ src: "a.png", alt: "A" }]}
        {...({ runtimeDefaults: { lightbox: false } } as object)}
      />,
    );
    expect(off.querySelector("li button")).toBeNull();
    const { container: on } = render(
      <FigureGrid
        images={[{ src: "a.png", alt: "A" }]}
        lightbox
        {...({ runtimeDefaults: { lightbox: false } } as object)}
      />,
    );
    expect(on.querySelector("li button")).not.toBeNull();
  });

  it("an explicit grid lightbox=false turns the gallery off", () => {
    const { container } = render(
      <FigureGrid images={[{ src: "a.png", alt: "A" }]} lightbox={false} />,
    );
    expect(container.querySelector("li button")).toBeNull();
  });

  it("sets --met-grid-columns from the columns prop", () => {
    const { container } = render(<FigureGrid images={images} columns={3} />);
    // The inline style carrying prop-driven custom properties lives on the
    // outer wrapper (container.firstChild), not on .met-figure-grid itself -
    // that wrapper exists so the lightbox (a sibling of .met-figure-grid)
    // also inherits these values. See the :host comment in FigureGrid.css.
    const wrapper = container.firstChild as HTMLElement;
    expect(wrapper.style.getPropertyValue("--met-grid-columns")).toBe("3");
  });

  it('columns="auto" applies the columns-auto class and leaves --met-grid-columns unset', () => {
    const { container } = render(<FigureGrid images={images} columns="auto" />);
    const wrapper = container.firstChild as HTMLElement;
    expect(wrapper.style.getPropertyValue("--met-grid-columns")).toBe("");
    expect(
      container.querySelector(".met-figure-grid--columns-auto"),
    ).not.toBeNull();
  });

  it("a plain numeric columns value never applies the columns-auto class", () => {
    const { container } = render(<FigureGrid images={images} columns={6} />);
    expect(
      container.querySelector(".met-figure-grid--columns-auto"),
    ).toBeNull();
  });

  it("sets --met-grid-min-item-width from the minItemWidth prop", () => {
    const { container } = render(
      <FigureGrid images={images} minItemWidth={280} />,
    );
    const wrapper = container.firstChild as HTMLElement;
    expect(wrapper.style.getPropertyValue("--met-grid-min-item-width")).toBe(
      "280px",
    );
  });

  it("sets --met-figure-gap from a gap preset or an exact length", () => {
    const gapOf = (gap: string | number) => {
      const { container, unmount } = render(
        <FigureGrid images={images} gap={gap} />,
      );
      const value = (
        container.firstChild as HTMLElement
      ).style.getPropertyValue("--met-figure-gap");
      unmount();
      return value;
    };
    expect(gapOf("lg")).toBe("1rem");
    expect(gapOf("none")).toBe("0px");
    expect(gapOf("12")).toBe("12px");
    expect(gapOf(8)).toBe("8px");
    expect(gapOf("1.5em")).toBe("1.5em");
    // Rejected values leave the stylesheet default in place.
    expect(gapOf("url(x)")).toBe("");
  });

  it("opens the gallery lightbox on a thumbnail click, showing the right image", () => {
    render(<FigureGrid images={images} clickAction="lightbox" />);

    fireEvent.click(
      screen.getByRole("button", { name: "View larger: Dendrite 2" }),
    );

    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(screen.getByText("2 / 3")).toBeInTheDocument();
  });

  it("navigates next/previous and wraps around at both ends", () => {
    render(<FigureGrid images={images} clickAction="lightbox" />);

    fireEvent.click(
      screen.getByRole("button", { name: "View larger: Dendrite 1" }),
    );

    expect(screen.getByText("1 / 3")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Previous image" }));

    expect(screen.getByText("3 / 3")).toBeInTheDocument(); // wrapped backward past the start

    fireEvent.click(screen.getByRole("button", { name: "Next image" }));

    fireEvent.click(screen.getByRole("button", { name: "Next image" }));

    expect(screen.getByText("2 / 3")).toBeInTheDocument(); // 2 -> wrap to 0 -> 1
  });

  it("navigates with arrow keys and closes with Escape (deferred until the exit animation finishes)", async () => {
    useLightboxClock();

    render(<FigureGrid images={images} clickAction="lightbox" />);

    fireEvent.click(
      screen.getByRole("button", { name: "View larger: Dendrite 1" }),
    );

    fireEvent.keyDown(document, { key: "ArrowRight" });
    expect(screen.getByText("2 / 3")).toBeInTheDocument();

    // Simulates the real browser firing a cancelable `cancel` event on the
    // open modal <dialog> when the user presses Escape (see
    // shared/Lightbox.tsx's onCancel handler) - jsdom's HTMLDialogElement
    // doesn't implement real modal keyboard semantics at all (see
    // src/test-setup.ts), so a plain keydown wouldn't trigger anything on
    // its own.
    fireEvent(
      screen.getByRole("dialog"),
      new Event("cancel", { cancelable: true }),
    );
    expect(screen.getByRole("dialog")).toHaveClass("met-lightbox--closing");

    await finishLightboxClose(() => {
      expect(screen.getByRole("dialog")).toHaveClass("met-lightbox--closing");
    });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("warns on an unknown modifier but still renders", () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    render(<FigureGrid images={images} modifiers="not-a-real-one" />);
    expect(warnSpy).toHaveBeenCalledWith(
      expect.stringContaining("not-a-real-one"),
    );
    warnSpy.mockRestore();
  });

  it("applies hover-effect as its own class, independent of modifiers", () => {
    const { container } = render(
      <FigureGrid images={images} hoverEffect="zoom" />,
    );
    expect(container.querySelector(".met-figure-grid")).toHaveClass(
      "met-figure-grid--hover-zoom",
    );
  });

  it("clickAction='lightbox' produces the met-figure-grid--lightbox class needed for its CSS", () => {
    const { container } = render(
      <FigureGrid images={images} clickAction="lightbox" />,
    );
    expect(container.querySelector(".met-figure-grid")).toHaveClass(
      "met-figure-grid--lightbox",
    );
  });

  it("applies frame as a modifier on the whole grid wrapper, distinct from card (which is per-thumbnail)", () => {
    const { container } = render(
      <FigureGrid images={images} modifiers="frame" />,
    );
    expect(container.querySelector(".met-figure-grid")).toHaveClass(
      "met-figure-grid--frame",
    );
  });

  it('variant="modern" applies the card class per legacy item, never to the whole grid wrapper', () => {
    const { container } = render(
      <FigureGrid images={images} variant="modern" />,
    );
    expect(
      container.querySelector(".met-figure-grid")?.className,
    ).not.toContain("met-figure-grid--modern");
    const items = container.querySelectorAll(".met-figure-grid-item");
    expect(items.length).toBe(images.length);
    for (const item of items) {
      expect(item).toHaveClass("met-figure-grid-item--modern");
    }
  });

  it("variant=\"modern\" + shadow/radius override propagate to every legacy item's own override vars (via the item's own buildFrameStyleVars-derived inline style, applied grid-wide since legacy images[] entries have no per-item override today)", () => {
    const { container } = render(
      <FigureGrid images={images} variant="modern" shadow="none" radius={6} />,
    );
    const wrapper = container.firstChild as HTMLElement;
    expect(
      wrapper.style.getPropertyValue("--met-figure-shadow-override"),
    ).not.toBe("");
    expect(wrapper.style.getPropertyValue("--met-figure-radius-override")).toBe(
      "6px",
    );
  });

  it('caption-divider="none" suppresses the per-item divider class even under variant="modern"', () => {
    const { container } = render(
      <FigureGrid images={images} variant="modern" captionDivider="none" />,
    );
    const items = container.querySelectorAll(".met-figure-grid-item");
    for (const item of items) {
      expect(item.className).not.toContain(
        "met-figure-grid-item--caption-divider",
      );
    }
  });

  it('captionDivider="auto" (default) applies the divider class per item under variant="modern"', () => {
    const { container } = render(
      <FigureGrid images={images} variant="modern" />,
    );
    const items = container.querySelectorAll(".met-figure-grid-item");
    expect(items.length).toBeGreaterThan(0);
    for (const item of items) {
      expect(item).toHaveClass("met-figure-grid-item--caption-divider");
    }
  });

  it("uses a plain space (not a colon) as the separator for captionStyle='badge', matching Figure", () => {
    const { container } = render(
      <FigureGrid
        images={images}
        title="Figure 1"
        caption="A caption"
        captionStyle="badge"
      />,
    );
    expect(
      container.querySelector(".met-figure-grid__caption")?.innerHTML,
    ).toBe("<strong>Figure 1</strong> A caption");
  });

  it("applies the correct captionStyle class, and no extra class for the default style", () => {
    const { container: defaultContainer } = render(
      <FigureGrid images={images} caption="x" />,
    );
    expect(
      defaultContainer.querySelector(".met-figure-grid__caption")?.className,
    ).not.toContain("style-");

    const { container: quoteContainer } = render(
      <FigureGrid images={images} caption="x" captionStyle="quote" />,
    );
    expect(
      quoteContainer.querySelector(".met-figure-grid__caption"),
    ).toHaveClass("met-figure-grid__caption--style-quote");
  });

  it("sets --met-figure-shadow from the shadow prop, applied unconditionally to every thumbnail", () => {
    const { container } = render(
      <FigureGrid images={images} shadow="strong" />,
    );
    const wrapper = container.firstChild as HTMLElement;
    expect(wrapper.style.getPropertyValue("--met-figure-shadow")).toContain(
      "0.14",
    );
  });

  it("sets border-width/color/opacity from their own dedicated props", () => {
    const { container } = render(
      <FigureGrid
        images={images}
        borderWidth={2}
        borderColor="#00ff00"
        borderOpacity={0.6}
      />,
    );
    const wrapper = container.firstChild as HTMLElement;
    expect(wrapper.style.getPropertyValue("--met-figure-border-width")).toBe(
      "2px",
    );
    expect(wrapper.style.getPropertyValue("--met-figure-border-color")).toBe(
      "#00ff00",
    );
    expect(wrapper.style.getPropertyValue("--met-figure-border-opacity")).toBe(
      "0.6",
    );
  });

  it("resolves a thumbnail's loading state via .complete/.naturalWidth when already finished before onLoad could attach - same cached-image race fix as Figure, ported here since GridItem previously had no status tracking at all", () => {
    const completeSpy = vi
      .spyOn(window.HTMLImageElement.prototype, "complete", "get")
      .mockReturnValue(true);
    const widthSpy = vi
      .spyOn(window.HTMLImageElement.prototype, "naturalWidth", "get")
      .mockReturnValue(300);

    const { container } = render(<FigureGrid images={images} />);
    for (const thumb of container.querySelectorAll(
      ".met-figure-grid-item__img",
    )) {
      expect(thumb.className).not.toContain(
        "met-figure-grid-item__img--loading",
      );
    }

    completeSpy.mockRestore();
    widthSpy.mockRestore();
  });

  it("shows a per-thumbnail error instead of a broken-image icon when a grid image fails to load", () => {
    render(<FigureGrid images={images} />);
    const imgs = screen.getAllByRole("img");
    // biome-ignore lint/style/noNonNullAssertion: getAllByRole above already returned exactly 2 images (the two rendered by `images`) - imgs[1] existing is guaranteed by this test's own setup, not an assumption; fireEvent.error() requires a real Element argument, so optional chaining (?.) isn't an option here the way it is for the property-access cases elsewhere in this file.
    fireEvent.error(imgs[1]!);
    expect(screen.getAllByRole("alert")).toHaveLength(1);
    expect(screen.getAllByRole("img")).toHaveLength(2);
  });

  it("uses fullSrc for the gallery lightbox image when set, falling back to src otherwise", () => {
    const imagesWithFullSrc = [
      { src: "thumb-a.jpg", alt: "A", fullSrc: "full-a.jpg" },
      { src: "thumb-b.jpg", alt: "B" },
    ];
    render(<FigureGrid images={imagesWithFullSrc} clickAction="lightbox" />);

    fireEvent.click(screen.getByRole("button", { name: "View larger: A" }));

    expect(
      document.querySelector(".met-figure-grid__lightbox-img"),
    ).toHaveAttribute("src", "full-a.jpg");

    fireEvent.click(screen.getByRole("button", { name: "Next image" }));

    expect(
      document.querySelector(".met-figure-grid__lightbox-img"),
    ).toHaveAttribute("src", "thumb-b.jpg");
  });

  it("stays on the default grid layout class-wise when layout isn't set (no regression)", () => {
    const { container } = render(<FigureGrid images={images} />);
    expect(
      container.querySelector(".met-figure-grid")?.className,
    ).not.toContain("layout-row");
  });

  it.each(["grid", "row", "justified"] as const)(
    'variant="modern" applies the per-item card class under layout="%s" too',
    (layout) => {
      const { container } = render(
        <FigureGrid images={images} variant="modern" layout={layout} />,
      );
      const items = container.querySelectorAll(".met-figure-grid-item");
      expect(items.length).toBe(images.length);
      for (const item of items) {
        expect(item).toHaveClass("met-figure-grid-item--modern");
      }
    },
  );

  it("applies the layout-row class, and no per-item inline width, before the container has been measured (jsdom's ResizeObserver mock never fires)", () => {
    const { container } = render(<FigureGrid images={images} layout="row" />);
    expect(container.querySelector(".met-figure-grid")).toHaveClass(
      "met-figure-grid--layout-row",
    );
    // The row-balancing algorithm (shared/useRowBalanceLayout.ts) needs a
    // real ResizeObserver measurement before it can compute per-item
    // pixel widths - see that hook's own header comment. jsdom's
    // ResizeObserver mock (test-setup.ts) never actually fires, so this
    // component-level test only exercises the class/wiring; the real
    // balanced-row math itself is covered by
    // shared/useRowBalanceLayout.test.tsx (a controllable ResizeObserver
    // stand-in) and the tests/browser/row-layout-*.spec.ts Playwright
    // specs (real layout).
    const items = container.querySelectorAll(".met-figure-grid__item");
    expect(items.length).toBe(images.length);
    for (const item of items) {
      expect((item as HTMLElement).style.width).toBe("");
    }
  });

  it("applies a per-image width/height override as an inline style on that image only", () => {
    const imagesWithOverride = [
      { src: "a.png", alt: "A", width: 400, height: 250 },
      { src: "b.png", alt: "B" },
    ];
    render(<FigureGrid images={imagesWithOverride} />);
    const imgs = screen.getAllByRole("img");
    expect(imgs[0]).toHaveStyle({ width: "400px", height: "250px" });
    expect(imgs[1]?.style.width).toBe("");
    expect(imgs[1]?.style.height).toBe("");
  });

  it("renders a per-image caption independent of the grid's shared caption", () => {
    const imagesWithCaption = [
      { src: "a.png", alt: "A", title: "Station A", caption: "Rooftop unit" },
      { src: "b.png", alt: "B" },
    ];
    const { container } = render(
      <FigureGrid images={imagesWithCaption} caption="Shared grid caption" />,
    );
    const itemCaptions = container.querySelectorAll(
      ".met-figure-grid-item__caption",
    );
    expect(itemCaptions).toHaveLength(1);
    // Wrapped in its own <span> (matching Figure's own top-level caption
    // structure - see Figure.tsx) rather than being the figcaption's own
    // direct innerHTML, since an item-attribution line (source/credit/
    // license - shared/useAttributionHtml.ts) can render as a sibling
    // within the same figcaption.
    expect(itemCaptions[0]?.innerHTML).toBe(
      "<span><strong>Station A</strong>: Rooftop unit</span>",
    );
    // The grid's own shared caption is untouched and still present.
    expect(
      container.querySelector(".met-figure-grid__caption")?.textContent,
    ).toBe("Shared grid caption");
  });

  it("defaults a per-image caption to captionStyle='default' regardless of the grid-level captionStyle", () => {
    const imagesWithCaption = [
      { src: "a.png", alt: "A", caption: "Per-image caption" },
    ];
    const { container } = render(
      <FigureGrid images={imagesWithCaption} captionStyle="badge" />,
    );
    const itemCaption = container.querySelector(
      ".met-figure-grid-item__caption",
    );
    expect(itemCaption?.className).not.toContain("style-");
  });

  it("applies the eyebrow, underline, serif, and boxed caption style classes, matching Figure", () => {
    for (const style of ["eyebrow", "underline", "serif", "boxed"] as const) {
      const { container } = render(
        <FigureGrid images={images} caption="x" captionStyle={style} />,
      );
      expect(container.querySelector(".met-figure-grid__caption")).toHaveClass(
        `met-figure-grid__caption--style-${style}`,
      );
    }
  });

  it("applies a per-image captionTextWrap override, independent of the grid-level value", () => {
    const imagesWithWrap = [
      {
        src: "a.png",
        alt: "A",
        caption: "Per-image caption",
        captionTextWrap: "balance" as const,
      },
    ];
    const { container } = render(
      <FigureGrid images={imagesWithWrap} captionTextWrap="pretty" />,
    );
    const itemCaption = container.querySelector(
      ".met-figure-grid-item__caption",
    );
    expect(itemCaption).toHaveClass(
      "met-figure-grid-item__caption--wrap-balance",
    );
  });

  it("falls back to figureDefaults.captionTextWrap, then the collection default, for a per-image caption", () => {
    const imagesWithCaption = [
      { src: "a.png", alt: "A", caption: "Per-image caption" },
    ];
    const { container } = render(
      <FigureGrid
        images={imagesWithCaption}
        figureDefaults={{ captionTextWrap: "stable" }}
      />,
    );
    const itemCaption = container.querySelector(
      ".met-figure-grid-item__caption",
    );
    expect(itemCaption).toHaveClass(
      "met-figure-grid-item__caption--wrap-stable",
    );
  });

  it("passes each image's own srcset/sizes through to its thumbnail <img>", () => {
    const { container } = render(
      <FigureGrid
        images={[
          {
            src: "a-480.png",
            alt: "A",
            srcset: "a-480.png 480w, a-900.png 900w",
            sizes: "300px",
          },
          { src: "b.png", alt: "B" },
        ]}
      />,
    );
    const thumbs = container.querySelectorAll(".met-figure-grid-item__img");
    expect(thumbs[0]).toHaveAttribute(
      "srcset",
      "a-480.png 480w, a-900.png 900w",
    );
    expect(thumbs[0]).toHaveAttribute("sizes", "300px");
    expect(thumbs[1]).not.toHaveAttribute("srcset");
    expect(thumbs[1]).not.toHaveAttribute("sizes");
  });

  describe("met-figure-grid-open/-close/-navigate custom events (the container prop the custom-element adapter injects)", () => {
    // See Figure.test.tsx's identical helper for why this renders into a
    // real ShadowRoot rather than using Testing Library's default
    // document.body-bound `screen` (which doesn't pierce shadow
    // boundaries) - it mirrors the custom-element adapter's real mount shape.
    function renderIntoShadowRoot() {
      const host = document.createElement("div");
      const shadow = host.attachShadow({ mode: "open" });
      document.body.appendChild(host);
      render(<FigureGrid images={images} lightbox container={shadow} />, {
        container: shadow as unknown as HTMLElement,
      });
      return host;
    }

    it("dispatches met-figure-grid-open with the clicked thumbnail's index", () => {
      const host = renderIntoShadowRoot();
      const shadow = host.shadowRoot as ShadowRoot;
      const handler = vi.fn();
      host.addEventListener("met-figure-grid-open", handler);

      const thumbButtons = shadow.querySelectorAll(
        ".met-figure-grid-item__media",
      );

      fireEvent.click(thumbButtons[1] as HTMLElement);

      expect(handler).toHaveBeenCalledTimes(1);
      const event = handler.mock.calls[0]?.[0] as CustomEvent;
      expect(event.detail).toEqual({
        index: 1,
      });
      host.remove();
    });

    it("dispatches met-figure-grid-navigate with the new index when paging via next", () => {
      const host = renderIntoShadowRoot();
      const shadow = host.shadowRoot as ShadowRoot;
      const handler = vi.fn();
      host.addEventListener("met-figure-grid-navigate", handler);

      fireEvent.click(
        shadow.querySelectorAll(
          ".met-figure-grid-item__media",
        )[0] as HTMLElement,
      );

      fireEvent.click(
        shadow.querySelector('button[aria-label="Next image"]') as HTMLElement,
      );

      expect(handler).toHaveBeenCalledTimes(1);
      const event = handler.mock.calls[0]?.[0] as CustomEvent;
      expect(event.detail).toEqual({
        index: 1,
      });
      host.remove();
    });

    it("dispatches met-figure-grid-close only once the close animation finishes", async () => {
      useLightboxClock();

      const host = await act(async () => renderIntoShadowRoot());
      const shadow = host.shadowRoot as ShadowRoot;
      const handler = vi.fn();
      host.addEventListener("met-figure-grid-close", handler);

      fireEvent.click(
        shadow.querySelectorAll(
          ".met-figure-grid-item__media",
        )[0] as HTMLElement,
      );

      const dialog = shadow.querySelector("dialog") as HTMLElement;
      fireEvent(dialog, new Event("cancel", { cancelable: true }));

      expect(handler).not.toHaveBeenCalled();
      await finishLightboxClose(() => {
        expect(handler).not.toHaveBeenCalled();
      });
      expect(handler).toHaveBeenCalledTimes(1);
      await act(async () => {
        host.remove();
      });
    });
  });

  describe("per-item lightbox participation (mixed lightbox-enabled/disabled images)", () => {
    function renderIntoShadowRoot(imgs: FigureSpec[]) {
      const host = document.createElement("div");
      const shadow = host.attachShadow({ mode: "open" });
      document.body.appendChild(host);
      render(<FigureGrid images={imgs} lightbox container={shadow} />, {
        container: shadow as unknown as HTMLElement,
      });
      return host;
    }

    it("does not render a lightbox trigger for an item whose own lightbox is false", () => {
      const host = renderIntoShadowRoot([
        { src: "a.png", alt: "A" },
        { src: "b.png", alt: "B", lightbox: false },
        { src: "c.png", alt: "C" },
      ]);
      const shadow = host.shadowRoot as ShadowRoot;
      expect(
        shadow.querySelectorAll("button.met-figure-grid-item__media"),
      ).toHaveLength(2);
      host.remove();
    });

    it("skips a non-participating item when computing which gallery index a later item opens at", () => {
      const host = renderIntoShadowRoot([
        { src: "a.png", alt: "A" },
        { src: "b.png", alt: "B", lightbox: false },
        { src: "c.png", alt: "C" },
      ]);
      const shadow = host.shadowRoot as ShadowRoot;
      const handler = vi.fn();
      host.addEventListener("met-figure-grid-open", handler);

      // Only two <button> triggers exist (a.png, c.png) - clicking the
      // second one (c.png) must open the gallery at index 1 (its
      // position among participating images), not index 2 (its position
      // in the full, unfiltered images[] array).
      const triggers = shadow.querySelectorAll(
        "button.met-figure-grid-item__media",
      );

      fireEvent.click(triggers[1] as HTMLElement);

      expect(handler).toHaveBeenCalledTimes(1);
      const event = handler.mock.calls[0]?.[0] as CustomEvent;
      expect(event.detail).toEqual({ index: 1 });

      const lightboxImg = shadow.querySelector(
        ".met-figure-grid__lightbox-img",
      ) as HTMLImageElement;
      expect(lightboxImg.src).toContain("c.png");
      host.remove();
    });

    it("prev/next navigation only cycles through participating images", () => {
      const host = renderIntoShadowRoot([
        { src: "a.png", alt: "A" },
        { src: "b.png", alt: "B", lightbox: false },
        { src: "c.png", alt: "C" },
      ]);
      const shadow = host.shadowRoot as ShadowRoot;
      const handler = vi.fn();
      host.addEventListener("met-figure-grid-navigate", handler);

      fireEvent.click(
        shadow.querySelectorAll(
          "button.met-figure-grid-item__media",
        )[0] as HTMLElement,
      );

      fireEvent.click(
        shadow.querySelector('button[aria-label="Next image"]') as HTMLElement,
      );

      // From a.png (gallery index 0), next must land on c.png (gallery
      // index 1) - b.png (lightbox: false) is never a valid navigation
      // target.
      expect(handler).toHaveBeenCalledTimes(1);
      const event = handler.mock.calls[0]?.[0] as CustomEvent;
      expect(event.detail).toEqual({ index: 1 });
      host.remove();
    });

    it("figureDefaults.lightbox=false excludes every item unless an item explicitly opts back in", () => {
      const { container } = render(
        <FigureGrid
          images={[
            { src: "a.png", alt: "A" },
            { src: "b.png", alt: "B", lightbox: true },
          ]}
          lightbox
          figureDefaults={{ lightbox: false }}
        />,
      );
      expect(
        container.querySelectorAll("button.met-figure-grid-item__media"),
      ).toHaveLength(1);
    });

    it("closes the gallery, rather than leaving a stuck scroll lock with no visible dialog, if the open image stops participating", async () => {
      const host = document.createElement("div");
      const shadow = host.attachShadow({ mode: "open" });
      await act(async () => {
        document.body.appendChild(host);
      });
      const { rerender } = render(
        <FigureGrid
          images={[
            { src: "a.png", alt: "A" },
            { src: "b.png", alt: "B" },
          ]}
          lightbox
          container={shadow}
        />,
        { container: shadow as unknown as HTMLElement },
      );

      // Open the gallery on the second (last) image.
      const triggers = shadow.querySelectorAll(
        "button.met-figure-grid-item__media",
      );

      fireEvent.click(triggers[1] as HTMLElement);

      expect(shadow.querySelector("dialog")).not.toBeNull();

      // Re-render with that same open image now excluded from the
      // gallery (its own lightbox explicitly turned off) - the
      // participating set shrinks out from under the still-open index.
      rerender(
        <FigureGrid
          images={[
            { src: "a.png", alt: "A" },
            { src: "b.png", alt: "B", lightbox: false },
          ]}
          lightbox
          container={shadow}
        />,
      );

      await waitFor(() => {
        expect(shadow.querySelector("dialog")).toBeNull();
      });
      await act(async () => {
        host.remove();
      });
    });
  });

  describe("images[] entry href URL safety", () => {
    it("drops a javascript: href on a non-lightbox item instead of rendering it as a real link", () => {
      const errorSpy = vi
        .spyOn(console, "error")
        .mockImplementation(() => undefined);
      const { container } = render(
        <FigureGrid
          images={[{ src: "a.png", alt: "A", href: "javascript:alert(1)" }]}
        />,
      );
      expect(
        container.querySelector("a.met-figure-grid-item__link"),
      ).toBeNull();
      expect(errorSpy).toHaveBeenCalled();
      errorSpy.mockRestore();
    });

    it("renders a safe href as a real link", () => {
      const { container } = render(
        <FigureGrid
          images={[{ src: "a.png", alt: "A", href: "https://example.com" }]}
        />,
      );
      const link = container.querySelector("a.met-figure-grid-item__link");
      expect(link).toHaveAttribute("href", "https://example.com");
    });
  });

  describe("duplicate src values (React key collisions)", () => {
    it("renders every entry when two images share the same src, without crashing", () => {
      const { container } = render(
        <FigureGrid
          images={[
            { src: "a.png", alt: "First" },
            { src: "a.png", alt: "Second" },
          ]}
        />,
      );
      const imgs = container.querySelectorAll(".met-figure-grid-item__img");
      expect(imgs).toHaveLength(2);
      expect(Array.from(imgs).map((el) => el.getAttribute("alt"))).toEqual([
        "First",
        "Second",
      ]);
    });
  });

  describe("slotted composition (nested <met-figure>/<wiki-figure> children, design.md §31)", () => {
    // Appends the figure children to `host` BEFORE rendering FigureGrid
    // into its ShadowRoot - mirroring how a real page actually works: the
    // browser parses a custom element's full light-DOM content (including
    // any nested children) before ever upgrading/rendering it, so those
    // children genuinely already exist by the time FigureGrid's own React
    // tree first renders. useLayoutEffect's initial sync (see
    // useFigureChildren.ts) is what lets FigureGrid pick them up on its
    // very first commit rather than only after a later re-render.
    function renderWithChildren(
      childTagNames: string[],
      extraProps: Record<string, unknown> = {},
    ) {
      const host = document.createElement("div");
      const shadow = host.attachShadow({ mode: "open" });
      document.body.appendChild(host);
      const children = childTagNames.map((tag) => {
        const el = document.createElement(tag);
        host.appendChild(el);
        return el;
      });
      render(<FigureGrid container={shadow} {...extraProps} />, {
        container: shadow as unknown as HTMLElement,
      });
      return { host, shadow: host.shadowRoot as ShadowRoot, children };
    }

    function reportState(
      child: HTMLElement,
      descriptor: Record<string, unknown>,
    ) {
      // Mirrors Figure.tsx's own real effect: the durable store is
      // written BEFORE the event dispatches (see figureDescriptor.ts's
      // own comment) - useFigureChildren.ts reads the store directly,
      // not the event's `detail`, so a test that only dispatched the
      // event without this would no longer observe a descriptor at all.
      setFigureDescriptor(child, descriptor as unknown as FigureDescriptor);
      fireEvent(
        child,
        new CustomEvent("met-figure-state-change", {
          detail: descriptor,
          bubbles: true,
          composed: true,
        }),
      );
    }

    it("renders one <li><slot> per slotted figure child instead of the legacy images-array path", () => {
      const { shadow, children } = renderWithChildren([
        "met-figure",
        "wiki-figure",
      ]);
      const items = shadow.querySelectorAll(".met-figure-grid__item");
      expect(items).toHaveLength(2);
      for (const [i, item] of Array.from(items).entries()) {
        const slot = item.querySelector("slot") as HTMLSlotElement;
        expect(slot).not.toBeNull();
        expect(slot.name).toBe(children[i]?.getAttribute("slot"));
      }
    });

    it("does not show the 'no images provided' error when it has slotted children and no images prop", () => {
      const { shadow } = renderWithChildren(["met-figure"]);
      expect(shadow.querySelector(".met-figure-grid__error")).toBeNull();
    });

    it("prefers slotted children over a legacy images array when both are given", () => {
      const { shadow } = renderWithChildren(["met-figure", "met-figure"], {
        images,
      });
      expect(shadow.querySelectorAll(".met-figure-grid__item")).toHaveLength(2);
      expect(shadow.querySelector(".met-figure-grid-item__img")).toBeNull();
    });

    it("intercepts a slotted child's met-figure-request-open and opens its own shared gallery instead, when the grid itself wants a shared lightbox", () => {
      const { host, shadow, children } = renderWithChildren(
        ["met-figure", "met-figure"],
        { lightbox: true },
      );
      reportState(children[0] as HTMLElement, {
        src: "a.png",
        alt: "A",
        lightbox: true,
        zoomable: true,
        maxZoom: 4,
      });
      reportState(children[1] as HTMLElement, {
        src: "b.png",
        alt: "B",
        lightbox: true,
        zoomable: true,
        maxZoom: 4,
      });
      const openHandler = vi.fn();
      host.addEventListener("met-figure-grid-open", openHandler);

      const event = new CustomEvent("met-figure-request-open", {
        detail: {},
        bubbles: true,
        composed: true,
        cancelable: true,
      });
      fireEvent(children[1] as HTMLElement, event);

      expect(event.defaultPrevented).toBe(true);
      expect(openHandler).toHaveBeenCalledTimes(1);
      const openEvent = openHandler.mock.calls[0]?.[0] as CustomEvent;
      expect(openEvent.detail).toEqual({ index: 1 });
      const img = shadow.querySelector(
        ".met-figure-grid__lightbox-img",
      ) as HTMLImageElement;
      expect(img.src).toContain("b.png");
      host.remove();
    });

    it("upgrade-order independence: reads a child's descriptor immediately even when the child 'upgraded' (reported state) before this FigureGrid ever mounted", () => {
      // Simulates a child Figure custom element that upgraded and
      // dispatched its initial met-figure-state-change BEFORE its parent
      // FigureGrid connected/started listening - a real, common ordering
      // for independently lazy-loaded custom elements, not a contrived
      // edge case (see useFigureChildren.ts's own header comment). No
      // event is fired here at all; only the durable store is written,
      // exactly like the one real event this child will ever have
      // actually dispatched, now long gone by the time FigureGrid mounts.
      const host = document.createElement("div");
      const shadow = host.attachShadow({ mode: "open" });
      document.body.appendChild(host);
      const child = document.createElement("met-figure");
      host.appendChild(child);
      setFigureDescriptor(child, {
        src: "already-upgraded.png",
        alt: "Already upgraded",
        lightbox: true,
        zoomable: true,
        maxZoom: 4,
      });

      render(<FigureGrid container={shadow} lightbox />, {
        container: shadow as unknown as HTMLElement,
      });

      // Opens via the same request-open interception every slotted
      // Figure uses - if FigureGrid had failed to discover this child's
      // descriptor (the bug this test guards against), `figureChildren`
      // would still find the ELEMENT (via the MutationObserver-driven
      // scan, unaffected by event timing) but `findIndex` below would
      // still succeed since it matches on the element, not the
      // descriptor - the real proof is the rendered image's `src`,
      // sourced from that child's descriptor.
      fireEvent(
        child,
        new CustomEvent("met-figure-request-open", {
          detail: {},
          bubbles: true,
          composed: true,
          cancelable: true,
        }),
      );

      const img = shadow.querySelector(
        ".met-figure-grid__lightbox-img",
      ) as HTMLImageElement;
      expect(img.src).toContain("already-upgraded.png");
      host.remove();
    });

    it("figureDefaults: applies a collection default to a child that didn't set it, never to one that did", () => {
      const host = document.createElement("div");
      const shadow = host.attachShadow({ mode: "open" });
      document.body.appendChild(host);
      const plain = document.createElement("met-figure");
      const explicit = document.createElement("met-figure");
      // Set BEFORE FigureGrid ever renders - matching how real
      // wiki-authored content actually arrives (an attribute present in
      // the parsed markup from the very first render), not a later
      // mutation that would just overwrite an already-injected value.

      explicit.setAttribute("variant", "outline");

      host.appendChild(plain);
      host.appendChild(explicit);

      render(
        <FigureGrid container={shadow} figureDefaults={{ variant: "card" }} />,
        {
          container: shadow as unknown as HTMLElement,
        },
      );

      expect((plain as HTMLElement & { variant?: string }).variant).toBe(
        "card",
      );
      expect((explicit as HTMLElement & { variant?: string }).variant).toBe(
        undefined,
      );
      expect(explicit).toHaveAttribute("variant", "outline");
      host.remove();
    });

    it("figureDefaults: reverts once the prop itself is removed (a re-render with a different figureDefaults)", () => {
      const host = document.createElement("div");
      const shadow = host.attachShadow({ mode: "open" });
      document.body.appendChild(host);
      const child = document.createElement("met-figure");
      host.appendChild(child);

      const { rerender } = render(
        <FigureGrid container={shadow} figureDefaults={{ variant: "card" }} />,
        { container: shadow as unknown as HTMLElement },
      );
      expect((child as HTMLElement & { variant?: string }).variant).toBe(
        "card",
      );

      rerender(<FigureGrid container={shadow} figureDefaults={{}} />);
      expect(
        (child as HTMLElement & { variant?: string }).variant,
      ).toBeUndefined();
      host.remove();
    });

    it("never intercepts met-figure-request-open when the grid itself has no shared lightbox requested", () => {
      const { host, children } = renderWithChildren(["met-figure"]);
      const event = new CustomEvent("met-figure-request-open", {
        detail: {},
        bubbles: true,
        composed: true,
        cancelable: true,
      });
      fireEvent(children[0] as HTMLElement, event);

      expect(event.defaultPrevented).toBe(false);
      host.remove();
    });

    it("ignores met-figure-request-open from an element that isn't one of its own tracked figure children", async () => {
      const { host } = renderWithChildren(["met-figure"], {
        lightbox: true,
      });
      // A plain light-DOM sibling of the tracked figure child - not a
      // <met-figure>/<wiki-figure>, so useFigureChildren never tracked it.
      const stray = document.createElement("div");
      await act(async () => {
        host.appendChild(stray);
      });
      const event = new CustomEvent("met-figure-request-open", {
        detail: {},
        bubbles: true,
        composed: true,
        cancelable: true,
      });
      fireEvent(stray, event);

      expect(event.defaultPrevented).toBe(false);
      host.remove();
    });
  });

  it("renders per-image source/credit/license as an attribution line, independent per image", () => {
    const { container } = render(
      <FigureGrid
        images={[
          { src: "a.png", alt: "A", source: "NASA GSFC" },
          { src: "b.png", alt: "B" },
        ]}
      />,
    );
    const attributions = container.querySelectorAll(
      ".met-figure-grid-item__attribution",
    );
    expect(attributions).toHaveLength(1);
    expect(attributions[0]?.textContent).toBe("Source: NASA GSFC");
  });

  it("still renders a per-item figcaption for attribution alone, even with no per-image title/caption", () => {
    const { container } = render(
      <FigureGrid images={[{ src: "a.png", alt: "A", license: "CC0" }]} />,
    );
    expect(
      container.querySelector(".met-figure-grid-item__caption"),
    ).toBeInTheDocument();
    expect(
      container.querySelector(".met-figure-grid-item__attribution")
        ?.textContent,
    ).toBe("License: CC0");
  });
});

describe('layout="justified" (shared/justifiedLayout.ts)', () => {
  // The global ResizeObserver mock (src/test-setup.ts) is a pure no-op -
  // these tests need a controllable one that captures the callback for
  // manual invocation, same pattern as useJustifiedLayout.test.tsx.
  let resizeCallback: ResizeObserverCallback | null = null;

  class ControllableResizeObserver {
    constructor(callback: ResizeObserverCallback) {
      resizeCallback = callback;
    }
    observe(): void {}
    disconnect(): void {}
    unobserve(): void {}
  }

  function fireResize(width: number) {
    act(() => {
      resizeCallback?.(
        [
          {
            contentRect: { width } as DOMRectReadOnly,
            borderBoxSize: [{ inlineSize: width, blockSize: 0 }],
          } as unknown as ResizeObserverEntry,
        ],
        {} as ResizeObserver,
      );
    });
  }

  beforeEach(() => {
    resizeCallback = null;
    vi.stubGlobal("ResizeObserver", ControllableResizeObserver);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("renders without any per-item sizing before the container is first measured", () => {
    const { container } = render(
      <FigureGrid images={images} layout="justified" />,
    );
    const item = container.querySelector(
      ".met-figure-grid__item",
    ) as HTMLElement;
    expect(item.style.width).toBe("");
  });

  it("targetRowHeight drives justified sizing; an unset targetRowHeight falls back to its own built-in default (220), not any layout='row' concept", () => {
    const images = [
      {
        src: "a.png",
        alt: "Landscape image",
        intrinsicWidth: 1600,
        intrinsicHeight: 900,
      },
    ];

    const { container: withTarget } = render(
      <FigureGrid images={images} layout="justified" targetRowHeight={80} />,
    );
    fireResize(1000);
    const targetThumb = withTarget.querySelector(
      ".met-figure-grid-item__img",
    ) as HTMLImageElement;
    expect(Number.parseFloat(targetThumb.style.height)).toBeCloseTo(80, 0);

    const { container: withDefault } = render(
      <FigureGrid images={images} layout="justified" />,
    );
    fireResize(1000);
    const defaultThumb = withDefault.querySelector(
      ".met-figure-grid-item__img",
    ) as HTMLImageElement;
    expect(Number.parseFloat(defaultThumb.style.height)).toBeCloseTo(220, 0);
  });

  it("applies computed per-item width/height once the container is measured, from intrinsicWidth/Height", () => {
    const { container } = render(
      <FigureGrid
        images={[
          {
            src: "a.png",
            alt: "Landscape image",
            intrinsicWidth: 1600,
            intrinsicHeight: 900,
          },
          {
            src: "b.png",
            alt: "Portrait image",
            intrinsicWidth: 900,
            intrinsicHeight: 1600,
          },
        ]}
        layout="justified"
        targetRowHeight={200}
      />,
    );

    fireResize(1000);

    const items = container.querySelectorAll(".met-figure-grid__item");
    expect(items).toHaveLength(2);
    for (const item of Array.from(items)) {
      expect((item as HTMLElement).style.width).not.toBe("");
    }
    const thumbs = container.querySelectorAll(".met-figure-grid-item__img");
    for (const thumb of Array.from(thumbs)) {
      expect((thumb as HTMLElement).style.height).not.toBe("");
    }
  });

  it("falls back to a square ratio for an entry with no intrinsic/width-height data, without crashing", () => {
    const { container } = render(
      <FigureGrid
        images={[
          { src: "a.png", alt: "Square image" },
          { src: "b.png", alt: "Wide image", width: 400, height: 200 },
        ]}
        layout="justified"
      />,
    );

    expect(() => fireResize(800)).not.toThrow();
    const items = container.querySelectorAll(".met-figure-grid__item");
    expect(items).toHaveLength(2);
  });

  it("uses width/height as a ratio fallback when intrinsicWidth/Height are omitted", () => {
    const { container } = render(
      <FigureGrid
        images={[
          { src: "a.png", alt: "Layout image", width: 400, height: 200 },
        ]}
        layout="justified"
      />,
    );
    fireResize(1000);
    const item = container.querySelector(
      ".met-figure-grid__item",
    ) as HTMLElement;
    // A single 2:1 item in a wide container forms its own row, scaled
    // down to fit - width should end up roughly 2x its height.
    const thumb = container.querySelector(
      ".met-figure-grid-item__img",
    ) as HTMLImageElement;
    const w = Number.parseFloat(thumb.style.width);
    const h = Number.parseFloat(thumb.style.height);
    expect(w / h).toBeCloseTo(2, 1);
    expect(item.style.width).not.toBe("");
  });

  it("works with slotted <met-figure> children too, sizing from each child's own reported ratio", () => {
    const host = document.createElement("div");
    const shadow = host.attachShadow({ mode: "open" });
    document.body.appendChild(host);
    const child1 = document.createElement("met-figure");
    const child2 = document.createElement("met-figure");
    host.appendChild(child1);
    host.appendChild(child2);

    render(<FigureGrid layout="justified" container={shadow} />, {
      container: shadow as unknown as HTMLElement,
    });

    setFigureDescriptor(child1, {
      src: "a.png",
      alt: "A",
      ratio: 16 / 9,
      lightbox: false,
      zoomable: false,
      maxZoom: 4,
    });
    fireEvent(
      child1,
      new CustomEvent("met-figure-state-change", {
        detail: {},
        bubbles: true,
        composed: true,
      }),
    );
    setFigureDescriptor(child2, {
      src: "b.png",
      alt: "B",
      ratio: 1,
      lightbox: false,
      zoomable: false,
      maxZoom: 4,
    });
    fireEvent(
      child2,
      new CustomEvent("met-figure-state-change", {
        detail: {},
        bubbles: true,
        composed: true,
      }),
    );

    fireResize(1000);

    const items = shadow.querySelectorAll(".met-figure-grid__item--slotted");
    expect(items).toHaveLength(2);
    for (const item of Array.from(items)) {
      expect((item as HTMLElement).style.width).not.toBe("");
    }

    host.remove();
  });
});

describe("FigureGrid images validation memoization", () => {
  it("validates an unchanged gallery once across unrelated re-renders", () => {
    // A malformed entry logs once per validation pass - a direct count.
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const validations = () =>
      errorSpy.mock.calls.filter((args) =>
        String(args[0]).includes("images[1] is malformed"),
      ).length;
    const images = [{ src: "a.png", alt: "A" }, {}] as FigureSpec[];
    const { rerender, container } = render(
      <FigureGrid images={images} caption="one" />,
    );
    const afterMount = validations();
    expect(afterMount).toBeGreaterThan(0);
    rerender(<FigureGrid images={images} caption="two" />);
    rerender(<FigureGrid images={images} caption="three" />);
    expect(validations()).toBe(afterMount);

    rerender(<FigureGrid images={[...images]} caption="three" />);
    expect(validations()).toBeGreaterThan(afterMount);
    expect(container.querySelectorAll("img")).toHaveLength(1);
    errorSpy.mockRestore();
  });
});
