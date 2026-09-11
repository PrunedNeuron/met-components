import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { FigureGrid } from "./FigureGrid";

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

  it("shows an error instead of crashing when images is empty or missing", () => {
    render(<FigureGrid images={[]} />);
    expect(screen.getByRole("alert")).toHaveTextContent("No images");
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

  it("sets --met-grid-columns from the columns prop", () => {
    const { container } = render(<FigureGrid images={images} columns={3} />);
    // The inline style carrying prop-driven custom properties lives on the
    // outer wrapper (container.firstChild), not on .met-figure-grid itself -
    // that wrapper exists so the lightbox (a sibling of .met-figure-grid)
    // also inherits these values. See the :host comment in FigureGrid.css.
    const wrapper = container.firstChild as HTMLElement;
    expect(wrapper.style.getPropertyValue("--met-grid-columns")).toBe("3");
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

    await vi.waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });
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
    for (const thumb of container.querySelectorAll(".met-figure-grid__thumb")) {
      expect(thumb.className).not.toContain("met-figure-grid__thumb--loading");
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

  it("applies the layout-row class and --met-grid-row-height when layout='row'", () => {
    const { container } = render(
      <FigureGrid images={images} layout="row" rowHeight={180} />,
    );
    expect(container.querySelector(".met-figure-grid")).toHaveClass(
      "met-figure-grid--layout-row",
    );
    const wrapper = container.firstChild as HTMLElement;
    expect(wrapper.style.getPropertyValue("--met-grid-row-height")).toBe(
      "180px",
    );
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
      ".met-figure-grid__item-caption",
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
      ".met-figure-grid__item-caption",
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
    const thumbs = container.querySelectorAll(".met-figure-grid__thumb");
    expect(thumbs[0]).toHaveAttribute(
      "srcset",
      "a-480.png 480w, a-900.png 900w",
    );
    expect(thumbs[0]).toHaveAttribute("sizes", "300px");
    expect(thumbs[1]).not.toHaveAttribute("srcset");
    expect(thumbs[1]).not.toHaveAttribute("sizes");
  });

  describe("met-figure-grid-open/-close/-navigate custom events (the container prop @r2wc/core injects)", () => {
    // See Figure.test.tsx's identical helper for why this renders into a
    // real ShadowRoot rather than using Testing Library's default
    // document.body-bound `screen` (which doesn't pierce shadow
    // boundaries) - it mirrors r2wc's real mount shape.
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
        ".met-figure-grid__thumb-button",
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
          ".met-figure-grid__thumb-button",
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
      const host = renderIntoShadowRoot();
      const shadow = host.shadowRoot as ShadowRoot;
      const handler = vi.fn();
      host.addEventListener("met-figure-grid-close", handler);

      fireEvent.click(
        shadow.querySelectorAll(
          ".met-figure-grid__thumb-button",
        )[0] as HTMLElement,
      );
      const dialog = shadow.querySelector("dialog") as HTMLElement;
      fireEvent(dialog, new Event("cancel", { cancelable: true }));

      expect(handler).not.toHaveBeenCalled();
      await vi.waitFor(() => {
        expect(handler).toHaveBeenCalledTimes(1);
      });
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
      ".met-figure-grid__item-attribution",
    );
    expect(attributions).toHaveLength(1);
    expect(attributions[0]?.textContent).toBe("Source: NASA GSFC");
  });

  it("still renders a per-item figcaption for attribution alone, even with no per-image title/caption", () => {
    const { container } = render(
      <FigureGrid images={[{ src: "a.png", alt: "A", license: "CC0" }]} />,
    );
    expect(
      container.querySelector(".met-figure-grid__item-caption"),
    ).toBeInTheDocument();
    expect(
      container.querySelector(".met-figure-grid__item-attribution")
        ?.textContent,
    ).toBe("License: CC0");
  });
});
