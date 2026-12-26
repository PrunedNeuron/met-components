import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { act } from "react";
import { afterEach, describe, expect, it, onTestFinished, vi } from "vitest";
import {
  finishLightboxClose,
  useLightboxClock,
} from "../../../tests/helpers/lightbox-clock";
import { getFigureDescriptor } from "../../shared/figureDescriptor";
import type { FigureProps } from "./Figure";
import { Figure } from "./Figure";

// Only the "keeps math/rich-caption rendering intact through a zoom
// toggle" test below actually needs math processing to happen at all -
// its regression concern (a re-render must never reset already-processed
// caption HTML back to raw source text) is engine-agnostic, so it's
// mocked here rather than depending on whichever real engine
// build.config.yaml's math.font currently selects finishing a real render
// inside jsdom. Real MathJax rendering needs a DOM/CSSOM/font-loading
// environment jsdom doesn't meaningfully provide - that's verified for
// real via Playwright instead (see docs/ARCHITECTURE.md §4).
// The mock performs the same kind of in-place DOM mutation the real
// engine would (replacing the delimited source text with processed
// markup), which is exactly what this regression test needs to exercise.
vi.mock("../../shared/mathjax/engine", () => ({
  renderMathInScope: vi.fn(async (el: HTMLElement) => {
    el.innerHTML = el.innerHTML.replace(
      /\$x\^2\$/,
      '<span class="fake-math">x²</span>',
    );
    return "";
  }),
}));

afterEach(() => {
  document.body.style.position = "";
  document.body.style.top = "";
  document.body.style.width = "";
  document.body.style.overflow = "";
  document.body.style.paddingRight = "";
  window.scrollTo(0, 0);
});

// Simulates the real browser firing a cancelable `cancel` event on the
// open modal <dialog> when the user presses Escape (see shared/Lightbox.tsx's
// onCancel handler) - jsdom's HTMLDialogElement doesn't implement real
// modal keyboard semantics at all (see src/test-setup.ts's own comment),
// so a plain `fireEvent.keyDown(document, { key: "Escape" })` wouldn't
// trigger anything on its own; dispatching the event a real browser would
// have synthesized is what actually exercises the onCancel handler here.
function pressEscapeOnLightbox() {
  fireEvent(
    screen.getByRole("dialog"),
    new Event("cancel", { cancelable: true }),
  );
}

describe("Figure", () => {
  it("renders the image", () => {
    render(<Figure src="img.png" title="Figure 1" caption="A test caption" />);
    expect(screen.getByRole("img")).toHaveAttribute("src", "img.png");
  });

  it("falls back to caption for alt text when alt isn't given", () => {
    render(<Figure src="img.png" caption="A test caption" />);
    expect(screen.getByRole("img")).toHaveAttribute("alt", "A test caption");
  });

  it("prefers an explicit alt over caption/title", () => {
    render(
      <Figure
        src="img.png"
        title="Figure 1"
        caption="Caption text"
        alt="Explicit alt"
      />,
    );
    expect(screen.getByRole("img")).toHaveAttribute("alt", "Explicit alt");
  });

  it("renders title and caption inline, bold title followed by a colon", () => {
    const { container } = render(
      <Figure src="img.png" title="Figure 1" caption="A test caption" />,
    );
    const text = container.querySelector(".met-figure__text");
    expect(text?.innerHTML).toBe("<strong>Figure 1</strong>: A test caption");
  });

  it("omits the colon when only a title or only a caption is given", () => {
    const { container: titleOnly } = render(
      <Figure src="img.png" title="Figure 1" />,
    );
    expect(titleOnly.querySelector(".met-figure__text")?.innerHTML).toBe(
      "<strong>Figure 1</strong>",
    );

    const { container: captionOnly } = render(
      <Figure src="img.png" caption="Just a caption" />,
    );
    expect(captionOnly.querySelector(".met-figure__text")?.textContent).toBe(
      "Just a caption",
    );
  });

  it("applies only known modifier classes, ignoring unknown ones", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    onTestFinished(() => warn.mockRestore());

    const { container } = render(
      <Figure
        src="img.png"
        caption="x"
        modifiers="natural fit not-a-real-one"
      />,
    );
    const figure = container.querySelector("figure");
    expect(figure).toHaveClass(
      "met-figure",
      "met-figure--natural",
      "met-figure--fit",
    );
    expect(figure?.className).not.toContain("not-a-real-one");

    expect(warn.mock.calls).toEqual([
      [
        '<met-figure>: unknown modifier(s) "not-a-real-one" - ignored. Known modifiers: natural, fit, outline, overlay, reveal, card, frame, modern, quiet, float-left, float-right, center-text, caption-top, side, full-bleed',
      ],
    ]);
  });

  it('variant="modern" applies its class without disturbing the existing default style/other variants', () => {
    const { container: defaultRender } = render(
      <Figure src="img.png" title="Figure 1" caption="x" />,
    );
    expect(defaultRender.querySelector("figure")?.className).not.toContain(
      "met-figure--modern",
    );

    const { container } = render(
      <Figure src="img.png" title="Figure 1" caption="x" variant="modern" />,
    );
    const figure = container.querySelector("figure");
    expect(figure).toHaveClass("met-figure", "met-figure--modern");
    expect(figure?.className).not.toContain("met-figure--card");
    expect(figure?.className).not.toContain("met-figure--frame");
  });

  it('variant="modern" combined with modifiers="quiet" carries both classes, so the CSS combination rule (.met-figure--modern.met-figure--quiet) can match - the actual chrome-suppression is a CSS cascade fact verified in the Playwright spec, not something jsdom can assert', () => {
    const { container } = render(
      <Figure src="img.png" caption="x" variant="modern" modifiers="quiet" />,
    );
    const figure = container.querySelector("figure");
    expect(figure).toHaveClass("met-figure--modern", "met-figure--quiet");
  });

  it('captionDivider is suppressed for variant="modern" + modifiers="quiet" together, same as quiet alone', () => {
    const { container } = render(
      <Figure src="img.png" caption="x" variant="modern" modifiers="quiet" />,
    );
    expect(container.querySelector("figure")?.className).not.toContain(
      "met-figure--caption-divider",
    );
  });

  describe('variant="modern" as a preset (existing appearance props override it)', () => {
    // These only assert the override var is ABSENT/PRESENT on the wrapper's
    // inline style - jsdom cannot resolve CSS var()/color-mix() cascade at
    // all, so what the CSS actually resolves TO (the prototype's own
    // fallback values, or an override winning over them) is verified for
    // real in tests/browser/figure-modern-cascade.spec.ts instead.
    it("writes no *-override vars when shadow/radius/border-* are all left unset - modern falls through to its own preset defaults", () => {
      const { container } = render(
        <Figure src="img.png" caption="x" variant="modern" />,
      );
      const figure = container.firstChild as HTMLElement;
      for (const name of [
        "--met-figure-shadow-override",
        "--met-figure-radius-override",
        "--met-figure-border-width-override",
        "--met-figure-border-color-override",
        "--met-figure-border-opacity-override",
      ]) {
        expect(figure.style.getPropertyValue(name)).toBe("");
      }
    });

    it('writes an explicit shadow to --met-figure-shadow-override, including shadow="none"', () => {
      const { container } = render(
        <Figure src="img.png" caption="x" variant="modern" shadow="none" />,
      );
      const figure = container.firstChild as HTMLElement;
      expect(
        figure.style.getPropertyValue("--met-figure-shadow-override"),
      ).not.toBe("");
    });

    it("writes an explicit radius/border-* to their own override vars", () => {
      const { container } = render(
        <Figure
          src="img.png"
          caption="x"
          variant="modern"
          radius={4}
          borderWidth={0}
          borderColor="#123456"
          borderOpacity={0.75}
        />,
      );
      const figure = container.firstChild as HTMLElement;
      expect(
        figure.style.getPropertyValue("--met-figure-radius-override"),
      ).toBe("4px");
      expect(
        figure.style.getPropertyValue("--met-figure-border-width-override"),
      ).toBe("0px");
      expect(
        figure.style.getPropertyValue("--met-figure-border-color-override"),
      ).toBe("#123456");
      expect(
        figure.style.getPropertyValue("--met-figure-border-opacity-override"),
      ).toBe("0.75");
    });

    it('background stays media-only under variant="modern" - written to the same shared --met-figure-bg var, no separate modern-surface override', () => {
      const { container } = render(
        <Figure
          src="img.png"
          caption="x"
          variant="modern"
          background="#f7f7f7"
        />,
      );
      const figure = container.firstChild as HTMLElement;
      expect(figure.style.getPropertyValue("--met-figure-bg")).toBe("#f7f7f7");
    });

    it("explicit shadow/radius on a non-modern variant still emit the shared override vars - the JS-side writing isn't modern-gated, only the CSS that consumes them is", () => {
      const { container } = render(
        <Figure
          src="img.png"
          caption="x"
          variant="card"
          shadow="strong"
          radius={2}
        />,
      );
      const figure = container.firstChild as HTMLElement;
      // The override vars are written unconditionally by frameStyleVars
      // whenever the prop is explicit, regardless of variant - only the
      // CSS ever gates their effect to variant="modern" specifically. This
      // just confirms the JS-side var writing itself isn't accidentally
      // modern-gated (which would be redundant, not wrong) - i.e. it
      // behaves the same for card as it does for modern.
      expect(
        figure.style.getPropertyValue("--met-figure-shadow-override"),
      ).not.toBe("");
      expect(
        figure.style.getPropertyValue("--met-figure-radius-override"),
      ).toBe("2px");
    });

    it("modern + full-bleed + an explicit radius override still flattens to a square corner (full-bleed's own higher-specificity rule wins)", () => {
      const { container } = render(
        <Figure
          src="img.png"
          caption="x"
          variant="modern"
          position="full-bleed"
          radius={20}
        />,
      );
      const figure = container.querySelector("figure");
      expect(figure).toHaveClass(
        "met-figure--modern",
        "met-figure--full-bleed",
      );
      // The actual resolved border-radius (0, not 20px) is a CSS cascade
      // fact jsdom can't compute - verified in the Playwright spec. This
      // only confirms both classes still coexist correctly so that CSS
      // rule has something to match against.
    });
  });

  describe("authoring diagnostics", () => {
    it("logs a diagnostic once, not again on unrelated re-renders", () => {
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
      const props = {
        src: "a.png",
        alt: "A",
        href: "https://example.com",
        lightbox: true,
      };
      const { rerender } = render(<Figure {...props} caption="one" />);
      rerender(<Figure {...props} caption="two" />);
      rerender(<Figure {...props} caption="three" />);
      expect(
        warn.mock.calls.filter(([m]) =>
          String(m).includes('"href" is ignored'),
        ),
      ).toHaveLength(1);
      warn.mockRestore();
    });
  });

  describe("image URL policy (mirrors the PHP image-url/srcset checks)", () => {
    it("drops an unsafe srcset/full-src but keeps a safe src", () => {
      const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
      const { container } = render(
        <Figure
          src="/_media/wiki:a.png"
          srcset={"a.png 1x, \u0001javascript:alert(1) 2x"}
          fullSrc=" javascript:alert(1)"
          alt="A"
        />,
      );
      const img = container.querySelector("img");
      expect(img).toHaveAttribute("src", "/_media/wiki:a.png");
      expect(img).not.toHaveAttribute("srcset");
      expect(errorSpy).toHaveBeenCalledWith(
        expect.stringContaining("unsafe URL scheme"),
      );
      errorSpy.mockRestore();
    });

    it("never renders an unsafe src", () => {
      const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
      const { container } = render(
        <Figure src={"java\nscript:alert(1)"} alt="A" />,
      );
      expect(container.innerHTML).not.toContain("script:alert");
      errorSpy.mockRestore();
    });
  });

  describe("captionDivider", () => {
    it('defaults to "auto": no divider class for the default variant', () => {
      const { container } = render(<Figure src="img.png" caption="x" />);
      expect(container.querySelector("figure")?.className).not.toContain(
        "met-figure--caption-divider",
      );
    });

    it('"auto" (default) shows the divider for variant="modern"', () => {
      const { container } = render(
        <Figure src="img.png" caption="x" variant="modern" />,
      );
      expect(container.querySelector("figure")).toHaveClass(
        "met-figure--caption-divider",
      );
    });

    it('"none" suppresses the divider even under variant="modern"', () => {
      const { container } = render(
        <Figure
          src="img.png"
          caption="x"
          variant="modern"
          captionDivider="none"
        />,
      );
      expect(container.querySelector("figure")?.className).not.toContain(
        "met-figure--caption-divider",
      );
    });

    it('"line" shows the divider for a non-modern variant too', () => {
      const { container } = render(
        <Figure
          src="img.png"
          caption="x"
          variant="card"
          captionDivider="line"
        />,
      );
      expect(container.querySelector("figure")).toHaveClass(
        "met-figure--caption-divider",
      );
    });

    it("places the class correctly for caption-top vs. bottom-caption (the CSS then draws the opposite border edge)", () => {
      const { container: bottom } = render(
        <Figure src="img.png" caption="x" variant="modern" />,
      );
      const bottomFigure = bottom.querySelector("figure");
      expect(bottomFigure).toHaveClass("met-figure--caption-divider");
      expect(bottomFigure?.className).not.toContain("met-figure--caption-top");

      const { container: top } = render(
        <Figure
          src="img.png"
          caption="x"
          variant="modern"
          captionPosition="top"
        />,
      );
      const topFigure = top.querySelector("figure");
      expect(topFigure).toHaveClass(
        "met-figure--caption-divider",
        "met-figure--caption-top",
      );
    });

    it('is suppressed when the caption is overlaid, regardless of captionDivider="line"', () => {
      const { container } = render(
        <Figure
          src="img.png"
          caption="x"
          captionDivider="line"
          captionOverlay="always"
        />,
      );
      expect(container.querySelector("figure")?.className).not.toContain(
        "met-figure--caption-divider",
      );
    });

    it('is suppressed for variant="quiet", regardless of captionDivider="line"', () => {
      const { container } = render(
        <Figure
          src="img.png"
          caption="x"
          variant="quiet"
          captionDivider="line"
        />,
      );
      expect(container.querySelector("figure")?.className).not.toContain(
        "met-figure--caption-divider",
      );
    });
  });

  describe("modern hover-effect targets the whole card", () => {
    it("modern + lift/glow put the compound classes on the outer figure, same as any other variant's hover-effect classes", () => {
      const { container } = render(
        <Figure
          src="img.png"
          caption="x"
          variant="modern"
          hoverEffect="lift glow"
        />,
      );
      const figure = container.querySelector("figure");
      expect(figure).toHaveClass(
        "met-figure--modern",
        "met-figure--hover-lift",
        "met-figure--hover-glow",
      );
    });

    it("non-modern lift/glow class computation is unaffected", () => {
      const { container } = render(
        <Figure src="img.png" caption="x" hoverEffect="lift" />,
      );
      const figure = container.querySelector("figure");
      expect(figure).toHaveClass("met-figure--hover-lift");
      expect(figure?.className).not.toContain("met-figure--modern");
    });
  });

  it("wraps the media in a link when href is given", () => {
    const { container } = render(
      <Figure src="img.png" caption="x" href="https://example.com" />,
    );
    const link = container.querySelector("a.met-figure__link");
    expect(link).toHaveAttribute("href", "https://example.com");
  });

  it("drops a javascript: href instead of rendering it as a real link", () => {
    const errorSpy = vi
      .spyOn(console, "error")
      .mockImplementation(() => undefined);
    const { container } = render(
      // biome-ignore lint/security/noScriptUrl: the literal javascript: URL is the deliberate test fixture - this test verifies it's rejected, not that it's ever actually invoked.
      <Figure src="img.png" caption="x" href="javascript:alert(1)" />,
    );
    expect(container.querySelector("a.met-figure__link")).toBeNull();
    expect(errorSpy).toHaveBeenCalled();
    errorSpy.mockRestore();
  });

  it("shows a fallback message instead of a broken image icon when the image fails to load", () => {
    render(<Figure src="bad-url.png" caption="x" />);
    const img = screen.getByRole("img");
    fireEvent.error(img);
    expect(screen.getByRole("alert")).toHaveTextContent("bad-url.png");
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
  });

  it("warns in the console on an unknown modifier, but still applies the known ones", () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { container } = render(
      <Figure src="img.png" caption="x" modifiers="fit typoo" />,
    );
    expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining("typoo"));
    expect(container.querySelector("figure")).toHaveClass("met-figure--fit");
    warnSpy.mockRestore();
  });

  it('defaults to fit="responsive" (no crop) when neither fit nor modifiers is set', () => {
    const { container } = render(<Figure src="img.png" caption="x" />);
    const figure = container.querySelector("figure");
    expect(figure).toHaveClass("met-figure--natural");
    expect(figure?.className).not.toContain("met-figure--fit");
  });

  it('fit="cover" opts back into the old cropping default explicitly', () => {
    const { container } = render(
      <Figure src="img.png" caption="x" fit="cover" />,
    );
    const figure = container.querySelector("figure");
    expect(figure?.className).not.toContain("met-figure--natural");
    expect(figure?.className).not.toContain("met-figure--fit");
  });

  it('fit="original" applies the true-pixel-size look', () => {
    const { container } = render(
      <Figure src="img.png" caption="x" fit="original" />,
    );
    expect(container.querySelector("figure")).toHaveClass("met-figure--fit");
  });

  it('accepts the legacy pre-rename fit="natural"/fit="fit" attribute values, both aliased to responsive', () => {
    // Exercises values this prop accepted before it was typed to today's
    // cover/responsive/original vocabulary - already-published content
    // may still send them as a raw attribute string (see Figure.tsx's
    // own comment). Cast via `unknown`, not `any`, to reach past the
    // current type without disabling type checking on the rest of the
    // call.
    const legacyFitProp = (value: string) =>
      ({ fit: value }) as unknown as { fit: FigureProps["fit"] };

    const { container: natural } = render(
      <Figure src="img.png" caption="x" {...legacyFitProp("natural")} />,
    );
    expect(natural.querySelector("figure")).toHaveClass("met-figure--natural");

    const { container: legacyFit } = render(
      <Figure src="img.png" caption="x" {...legacyFitProp("fit")} />,
    );
    const legacyFigure = legacyFit.querySelector("figure");
    expect(legacyFigure).toHaveClass("met-figure--natural");
    expect(legacyFigure?.className).not.toContain("met-figure--fit");
  });

  it('does not override an explicit modifiers="fit" token with the new fit-prop default', () => {
    const { container } = render(
      <Figure src="img.png" caption="x" modifiers="fit" />,
    );
    const figure = container.querySelector("figure");
    expect(figure).toHaveClass("met-figure--fit");
    expect(figure?.className).not.toContain("met-figure--natural");
  });

  it("opens the lightbox on click, and defers closing it until the exit animation finishes", async () => {
    useLightboxClock();

    render(
      <Figure
        src="img.png"
        title="Figure 1"
        caption="A caption"
        clickAction="lightbox"
      />,
    );
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /^View larger image/ }));

    expect(screen.getByRole("dialog")).toBeInTheDocument();

    pressEscapeOnLightbox();
    // Still present immediately - it should NOT vanish synchronously, that
    // was the original bug report (the lightbox "just jumps", no exit
    // animation). It should be marked as closing while it plays one.
    expect(screen.getByRole("dialog")).toHaveClass("met-lightbox--closing");

    await finishLightboxClose(() => {
      expect(screen.getByRole("dialog")).toHaveClass("met-lightbox--closing");
    });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("renders the lightbox trigger as a real <button>, not a div with an imitation role - natively focusable and keyboard-operable without any hand-rolled key handling", () => {
    render(<Figure src="img.png" caption="x" clickAction="lightbox" />);
    const trigger = screen.getByRole("button", { name: /^View larger image/ });
    expect(trigger.tagName).toBe("BUTTON");
  });

  it("names the lightbox trigger after the image, whose alt text the button's label replaces", () => {
    const { rerender } = render(<Figure src="img.png" alt="Radar mosaic" />);
    expect(
      screen.getByRole("button", { name: "View larger image: Radar mosaic" }),
    ).toBeInTheDocument();
    rerender(<Figure src="img.png" decorative />);
    expect(
      screen.getByRole("button", { name: "View larger image" }),
    ).toBeInTheDocument();
  });

  it("renders the media as a plain, non-interactive div when there's no click action - a button would wrongly imply an action that isn't there", () => {
    // lightbox defaults to true (design.md §19) - explicitly off here,
    // since that's the actual thing this test verifies.
    const { container } = render(
      <Figure src="img.png" caption="x" lightbox={false} />,
    );
    const media = container.querySelector(".met-figure__media");
    expect(media?.tagName).toBe("DIV");
  });

  it("locks page scroll while the lightbox is open, and restores it once the close animation finishes", async () => {
    useLightboxClock();

    render(<Figure src="img.png" caption="x" clickAction="lightbox" />);
    expect(document.body.style.position).toBe("");

    fireEvent.click(screen.getByRole("button", { name: /^View larger image/ }));

    expect(document.body.style.position).toBe("fixed");

    pressEscapeOnLightbox();
    // Still locked while the exit animation plays - only actually restored
    // once the overlay fully unmounts.
    expect(document.body.style.position).toBe("fixed");

    await finishLightboxClose(() => {
      expect(screen.getByRole("dialog")).toHaveClass("met-lightbox--closing");
    });
    expect(document.body.style.position).toBe("");
  });

  it("keeps math/rich-caption rendering intact through a zoom toggle - regression test: a zoom-triggered re-render must not reset dangerouslySetInnerHTML back to raw unprocessed html (RichCaption's postProcess effect is keyed on html alone, which doesn't change when only zoom does, so it would never re-run)", async () => {
    render(
      <Figure
        src="img.png"
        caption="Formula: $x^2$"
        clickAction="lightbox"
        zoomPan={true}
        showLightboxCaption
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: /^View larger image/ }));

    const richCaptionHost = () =>
      document.querySelector(".met-figure__lightbox-caption");
    // Sanity check: the raw "$x^2$" delimiter text should not be VISIBLE
    // there unprocessed once the math engine has finished rendering it
    // (mocked above - see this file's own header comment). Checked via
    // textContent, not innerHTML - a rendered math element can carry the
    // original source in a non-visible attribute (shared/copyableMath.ts's
    // `data-tex`, feeding the copy-as-LaTeX feature), which would still
    // contain the literal "$x^2$" substring in innerHTML's serialization
    // despite the caption itself being fully, correctly rendered; only
    // textContent reflects what's actually VISIBLE to someone reading the
    // caption, which is what this check is actually about. Both real
    // engines are lazily loaded (a dynamic import, not a static one - see
    // shared/RichCaption.tsx), so this doesn't happen synchronously
    // within the same render pass even for the mock; waitFor lets that
    // microtask actually resolve before asserting on it, rather than
    // asserting on a mid-flight state.
    await waitFor(() => {
      expect(richCaptionHost()?.textContent).not.toContain("$x^2$");
    });
    const beforeZoomHtml = richCaptionHost()?.innerHTML;

    // The real trigger: a wheel event on the viewport flips isZoomed,
    // which re-renders Figure - the caption no longer visually reacts to
    // this at all (an earlier "collapse the caption while zoomed" feature
    // was removed - it made sense under an earlier, non-transform-based
    // zoom implementation but became actively wrong once zoom stopped
    // changing any layout size at all: reported as a real bug, a zoomed
    // region far too small to actually need the caption's space would
    // still hide it). What this test actually guards against is
    // independent of that visual behavior: SOME re-render happening
    // during zoom (regardless of whether it's the collapse class or
    // anything else) must never reset RichCaption's already-processed
    // math output back to raw source text.
    const viewport = document.querySelector(".met-lightbox-viewport");
    expect(viewport).toBeInTheDocument();
    fireEvent.wheel(viewport as Element, { deltaY: -500 });

    // The actual regression: content must still be the processed math
    // output, NOT reset back to the raw "$x^2$" source text. textContent,
    // not innerHTML - see this test's own comment above on why.
    expect(richCaptionHost()?.textContent).not.toContain("$x^2$");
    expect(richCaptionHost()?.innerHTML).toBe(beforeZoomHtml);
  });

  it("closes the lightbox via the close button and via the backdrop, both deferred the same way", async () => {
    useLightboxClock();

    render(<Figure src="img.png" caption="x" clickAction="lightbox" />);

    fireEvent.click(screen.getByRole("button", { name: /^View larger image/ }));

    fireEvent.click(screen.getByRole("button", { name: "Close" }));

    await finishLightboxClose(() => {
      expect(screen.getByRole("dialog")).toHaveClass("met-lightbox--closing");
    });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /^View larger image/ }));

    // The lightbox is a native <dialog> now (Phase 7 - see
    // shared/Lightbox.tsx) - there's no separate backdrop element to
    // click anymore (the real backdrop is the browser-drawn ::backdrop
    // pseudo-element, which isn't part of the DOM at all). A click that
    // lands on the dialog's own box reports the dialog itself as the
    // event target - clicking the dialog element directly reproduces
    // exactly that, the same way a real backdrop click would.
    const dialog = screen.getByRole("dialog");

    fireEvent.click(dialog);

    await finishLightboxClose(() => {
      expect(screen.getByRole("dialog")).toHaveClass("met-lightbox--closing");
    });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("ignores href and warns when clickAction is lightbox", () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { container } = render(
      <Figure
        src="img.png"
        caption="x"
        href="https://example.com"
        clickAction="lightbox"
      />,
    );
    expect(
      container.querySelector("a.met-figure__link"),
    ).not.toBeInTheDocument();
    expect(warnSpy).toHaveBeenCalledWith(
      expect.stringContaining("mutually exclusive"),
    );
    warnSpy.mockRestore();
  });

  it("moves the caption before the media in the actual markup when caption-top is set", () => {
    const { container } = render(
      <Figure src="img.png" caption="x" modifiers="caption-top" />,
    );
    const figure = container.querySelector("figure.met-figure");
    const children = Array.from(figure?.children ?? []);
    const captionIndex = children.findIndex(
      (el) => el.tagName === "FIGCAPTION",
    );
    const mediaIndex = children.findIndex((el) =>
      el.classList.contains("met-figure__media"),
    );
    expect(captionIndex).toBeLessThan(mediaIndex);
  });

  it("applies hover-effect classes independently of modifiers, and combines multiple", () => {
    const { container } = render(
      <Figure src="img.png" caption="x" hoverEffect="zoom lift" />,
    );
    const figure = container.querySelector("figure");
    expect(figure).toHaveClass(
      "met-figure--hover-zoom",
      "met-figure--hover-lift",
    );
    // hoverEffect values must NOT leak into the plain modifiers namespace
    expect(figure?.className).not.toContain("met-figure--zoom ");
  });

  it("warns on an unknown hover-effect value without affecting known ones", () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { container } = render(
      <Figure src="img.png" caption="x" hoverEffect="glow not-a-real-effect" />,
    );
    expect(warnSpy).toHaveBeenCalledWith(
      expect.stringContaining("not-a-real-effect"),
    );
    expect(container.querySelector("figure")).toHaveClass(
      "met-figure--hover-glow",
    );
    warnSpy.mockRestore();
  });

  it("sets --met-figure-hover-intensity and --met-figure-hover-duration from their own dedicated props", () => {
    const { container } = render(
      <Figure
        src="img.png"
        caption="x"
        hoverEffect="lift"
        hoverIntensity={2}
        hoverDuration={0.4}
      />,
    );
    const figure = container.firstChild as HTMLElement; // inline style lives on the wrapper - see the :host comment in Figure.css
    expect(figure.style.getPropertyValue("--met-figure-hover-intensity")).toBe(
      "2",
    );
    expect(figure.style.getPropertyValue("--met-figure-hover-duration")).toBe(
      "0.4s",
    );
  });

  it("clickAction='lightbox' produces the met-figure--lightbox class needed for its CSS", () => {
    const { container } = render(
      <Figure src="img.png" caption="x" clickAction="lightbox" />,
    );
    expect(container.querySelector("figure")).toHaveClass(
      "met-figure--lightbox",
    );
  });

  it("renders explicit HTML links in captions as real, clickable anchors", () => {
    const { container } = render(
      <Figure
        src="img.png"
        caption='See <a href="https://example.com">this station</a> for details.'
      />,
    );
    const link = container.querySelector(".met-figure__text a");
    expect(link).toHaveAttribute("href", "https://example.com");
    expect(link).toHaveTextContent("this station");
  });

  it("auto-linkifies a bare URL in a caption without any HTML written by the author", async () => {
    const { container } = render(
      <Figure src="img.png" caption="Data: https://example.com/dataset.csv" />,
    );
    // auto-linkify runs in an effect after mount - wait for it.
    await waitFor(() => {
      expect(
        container.querySelector(".met-figure__text a"),
      ).toBeInTheDocument();
    });
    const link = container.querySelector(".met-figure__text a");
    expect(link).toHaveAttribute("href", "https://example.com/dataset.csv");
  });

  it("strips script tags and event-handler attributes from captions, but keeps safe markup", () => {
    const { container } = render(
      <Figure
        src="img.png"
        caption='<strong>Bold</strong><script>alert(1)</script><a href="https://x.com" onclick="alert(2)">link</a>'
      />,
    );
    const text = container.querySelector(".met-figure__text");
    expect(text?.querySelector("script")).not.toBeInTheDocument();
    expect(text?.querySelector("a")).not.toHaveAttribute("onclick");
    expect(text?.querySelector("strong")).toBeInTheDocument();
    expect(text?.querySelector("a")).toHaveAttribute("href", "https://x.com");
  });

  it("renders inline SVG icons in captions", () => {
    const { container } = render(
      <Figure
        src="img.png"
        caption='Download <svg viewBox="0 0 24 24"><path d="M1 1h2v2H1z"/></svg>'
      />,
    );
    expect(
      container.querySelector(".met-figure__text svg path"),
    ).toBeInTheDocument();
  });

  it("applies a shadow directly to the media box from the shadow prop, without requiring the card modifier", () => {
    const { container } = render(
      <Figure src="img.png" caption="x" shadow="strong" />,
    );
    const figure = container.firstChild as HTMLElement; // inline style lives on the wrapper - see the :host comment in Figure.css
    // Set on the outer figure element as an inline style; .met-figure__media
    // then picks it up via ordinary CSS inheritance (not its own inline
    // style, which is why this checks `figure`, not `.met-figure__media`).
    expect(figure.style.getPropertyValue("--met-figure-shadow")).toContain(
      "0.14",
    );
  });

  it("sets border-width/color/opacity from their own dedicated props", () => {
    const { container } = render(
      <Figure
        src="img.png"
        caption="x"
        borderWidth={3}
        borderColor="#ff0000"
        borderOpacity={0.5}
      />,
    );
    const figure = container.firstChild as HTMLElement; // inline style lives on the wrapper - see the :host comment in Figure.css
    expect(figure.style.getPropertyValue("--met-figure-border-width")).toBe(
      "3px",
    );
    expect(figure.style.getPropertyValue("--met-figure-border-color")).toBe(
      "#ff0000",
    );
    expect(figure.style.getPropertyValue("--met-figure-border-opacity")).toBe(
      "0.5",
    );
  });

  it("auto-linkified content survives an unrelated re-render (e.g. the image finishing loading) - regression test for a real bug found via browser testing, where dangerouslySetInnerHTML's reconciliation was wiping out the post-processing effect's DOM changes on the very next render", async () => {
    render(
      <Figure src="img.png" caption="Data: https://example.com/data.csv" />,
    );

    await waitFor(() => {
      expect(screen.getByRole("link")).toHaveAttribute(
        "href",
        "https://example.com/data.csv",
      );
    });

    // Simulate the exact trigger that caused the original bug: the image
    // finishing loading, which flips Figure's own imgStatus state and
    // re-renders the component for reasons entirely unrelated to the
    // caption.
    fireEvent.load(screen.getByRole("img"));

    // The link must still be there - a broken RichCaption memoization
    // would have silently reset it back to plain unlinked text here.
    expect(screen.getByRole("link")).toHaveAttribute(
      "href",
      "https://example.com/data.csv",
    );
  });

  it("resolves imgStatus via .complete/.naturalWidth when the image was already finished loading before onLoad could attach - regression test for the cached-image race: onLoad can fire (or the browser can have already fired it) before React's listener attaches, most commonly for an already-cached image, which without this fallback left imgStatus stuck on 'loading' forever", () => {
    const completeSpy = vi
      .spyOn(window.HTMLImageElement.prototype, "complete", "get")
      .mockReturnValue(true);
    const widthSpy = vi
      .spyOn(window.HTMLImageElement.prototype, "naturalWidth", "get")
      .mockReturnValue(400);

    const { container } = render(<Figure src="img.png" caption="x" />);
    // No fireEvent.load(...) at all - onLoad is never dispatched, exactly
    // like the real race. The .complete-based effect must be what
    // resolves this, not the onLoad handler.
    const img = container.querySelector(".met-figure__img");
    expect(img?.className).not.toContain("met-figure__img--loading");

    completeSpy.mockRestore();
    widthSpy.mockRestore();
  });

  it("treats a cached-but-broken image (.complete true, naturalWidth 0) as an error, not a silent success", () => {
    const completeSpy = vi
      .spyOn(window.HTMLImageElement.prototype, "complete", "get")
      .mockReturnValue(true);
    const widthSpy = vi
      .spyOn(window.HTMLImageElement.prototype, "naturalWidth", "get")
      .mockReturnValue(0);

    render(<Figure src="bad-cached.png" caption="x" />);
    expect(screen.getByRole("alert")).toHaveTextContent("bad-cached.png");

    completeSpy.mockRestore();
    widthSpy.mockRestore();
  });

  it("uses fullSrc for the lightbox image when set, but the small src for the on-page thumbnail", () => {
    render(
      <Figure
        src="thumb.jpg"
        fullSrc="full-res.jpg"
        caption="x"
        clickAction="lightbox"
      />,
    );
    expect(screen.getByRole("img")).toHaveAttribute("src", "thumb.jpg");

    fireEvent.click(screen.getByRole("button", { name: /^View larger image/ }));

    const lightboxImg = document.querySelector(".met-figure__lightbox-img");
    expect(lightboxImg).toHaveAttribute("src", "full-res.jpg");
  });

  it("downloads fullSrc (not the thumbnail src) from the lightbox, named after its DokuWiki media id", async () => {
    const fullSrc = "/lib/exe/fetch.php?media=ns:full-res.png&cache=1";
    const fetchSpy = vi.spyOn(global, "fetch").mockResolvedValue({
      ok: true,
      blob: async () => new Blob(["x"], { type: "image/png" }),
    } as Response);
    const originalCreate = URL.createObjectURL;
    await act(async () => {
      URL.createObjectURL = vi.fn(() => "blob:mock");
    });
    const downloads: string[] = [];
    const clickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(function (this: HTMLAnchorElement) {
        downloads.push(this.download);
      });
    const openSpy = vi.spyOn(window, "open").mockImplementation(() => null);
    try {
      render(
        <Figure
          src="thumb.jpg"
          fullSrc={fullSrc}
          caption="x"
          clickAction="lightbox"
        />,
      );

      fireEvent.click(
        screen.getByRole("button", { name: /^View larger image/ }),
      );

      fireEvent.click(screen.getByRole("button", { name: "Download image" }));

      await waitFor(() => expect(downloads).toEqual(["full-res.png"]));
      expect(fetchSpy).toHaveBeenCalledWith(fullSrc);
      expect(openSpy).not.toHaveBeenCalled();
    } finally {
      fetchSpy.mockRestore();
      clickSpy.mockRestore();
      openSpy.mockRestore();
      await act(async () => {
        URL.createObjectURL = originalCreate;
      });
    }
  });

  it("falls back to src in the lightbox when fullSrc isn't given", () => {
    render(<Figure src="only.jpg" caption="x" clickAction="lightbox" />);

    fireEvent.click(screen.getByRole("button", { name: /^View larger image/ }));

    const lightboxImg = document.querySelector(".met-figure__lightbox-img");
    expect(lightboxImg).toHaveAttribute("src", "only.jpg");
  });

  describe("lightbox caption visibility (default flipped to hidden)", () => {
    function openLightbox(props: Partial<FigureProps> = {}) {
      render(
        <Figure src="img.png" caption="the caption" lightbox {...props} />,
      );

      fireEvent.click(
        screen.getByRole("button", { name: /^View larger image/ }),
      );
    }
    const lightboxCaptionSelector = ".met-figure__lightbox-caption";

    it("hides the lightbox caption by default - neither hideLightboxCaption nor showLightboxCaption set", () => {
      openLightbox();
      expect(
        document.querySelector(lightboxCaptionSelector),
      ).not.toBeInTheDocument();
    });

    it("shows the lightbox caption when showLightboxCaption is set", () => {
      openLightbox({ showLightboxCaption: true });
      expect(document.querySelector(lightboxCaptionSelector)).toHaveTextContent(
        "the caption",
      );
    });

    it("shows the lightbox caption when hideLightboxCaption is explicitly false - an alternative to showLightboxCaption", () => {
      openLightbox({ hideLightboxCaption: false });
      expect(document.querySelector(lightboxCaptionSelector)).toHaveTextContent(
        "the caption",
      );
    });

    it("an explicit hideLightboxCaption={true} still hides it even alongside showLightboxCaption - an explicit hide wins", () => {
      openLightbox({ hideLightboxCaption: true, showLightboxCaption: true });
      expect(
        document.querySelector(lightboxCaptionSelector),
      ).not.toBeInTheDocument();
    });

    it('the legacy lightboxCaption="false" string still hides it even alongside showLightboxCaption', () => {
      openLightbox({ lightboxCaption: "false", showLightboxCaption: true });
      expect(
        document.querySelector(lightboxCaptionSelector),
      ).not.toBeInTheDocument();
    });

    it("does not crash, and lets the image render, when the lightbox caption is hidden (default) - regression test for the image rendering unbounded past the dialog when there was no caption element to size around", () => {
      openLightbox();
      const dialog = screen.getByRole("dialog");
      expect(dialog).toBeInTheDocument();
      expect(
        document.querySelector(".met-figure__lightbox-img"),
      ).toBeInTheDocument();
    });
  });

  it("does not start in a zoomed state just from opening the lightbox, before any actual zoom interaction", () => {
    // zoomable defaults to true (design.md §19) - deliberately not
    // overridden here: the point is that merely being zoomable doesn't
    // itself start zoomed, regardless of the zoomable/zoomPan value.
    render(<Figure src="img.png" caption="x" clickAction="lightbox" />);

    fireEvent.click(screen.getByRole("button", { name: /^View larger image/ }));

    const viewport = document.querySelector(".met-lightbox-viewport");
    expect(viewport).toBeInTheDocument();
    expect(viewport).not.toHaveClass("met-lightbox-viewport--zoomed");
  });

  it("resets zoom (no --zoomed class) when the lightbox is reopened after being closed", async () => {
    useLightboxClock();

    render(
      <Figure
        src="img.png"
        caption="x"
        clickAction="lightbox"
        zoomPan={true}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: /^View larger image/ }));

    expect(document.querySelector(".met-lightbox-viewport")).not.toHaveClass(
      "met-lightbox-viewport--zoomed",
    );

    pressEscapeOnLightbox();
    await finishLightboxClose(() => {
      expect(screen.getByRole("dialog")).toHaveClass("met-lightbox--closing");
    });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /^View larger image/ }));

    expect(document.querySelector(".met-lightbox-viewport")).not.toHaveClass(
      "met-lightbox-viewport--zoomed",
    );
  });

  it("applies frame and quiet as independent structural modifiers, distinct from card", () => {
    const { container: frameContainer } = render(
      <Figure src="img.png" caption="x" modifiers="frame" />,
    );
    expect(frameContainer.querySelector("figure")).toHaveClass(
      "met-figure--frame",
    );

    const { container: quietContainer } = render(
      <Figure src="img.png" caption="x" modifiers="quiet" />,
    );
    expect(quietContainer.querySelector("figure")).toHaveClass(
      "met-figure--quiet",
    );
  });

  it("uses a plain space (not a colon) as the title/caption separator for captionStyle='badge', since the pill already visually separates them", () => {
    const { container } = render(
      <Figure
        src="img.png"
        title="Figure 1"
        caption="A caption"
        captionStyle="badge"
      />,
    );
    const text = container.querySelector(".met-figure__text");
    expect(text?.innerHTML).toBe("<strong>Figure 1</strong> A caption");
  });

  it("keeps the colon separator for the other three caption styles", () => {
    for (const style of ["default", "minimal", "quote"] as const) {
      const { container } = render(
        <Figure
          src="img.png"
          title="Figure 1"
          caption="A caption"
          captionStyle={style}
        />,
      );
      const text = container.querySelector(".met-figure__text");
      expect(text?.innerHTML).toBe("<strong>Figure 1</strong>: A caption");
    }
  });

  it("applies the correct captionStyle class to the figcaption, and applies no extra class for the default style", () => {
    const { container: defaultContainer } = render(
      <Figure src="img.png" caption="x" />,
    );
    expect(
      defaultContainer.querySelector(".met-figure__caption")?.className,
    ).not.toContain("style-");

    const { container: badgeContainer } = render(
      <Figure src="img.png" caption="x" captionStyle="badge" />,
    );
    expect(badgeContainer.querySelector(".met-figure__caption")).toHaveClass(
      "met-figure__caption--style-badge",
    );
  });

  it("applies the eyebrow, underline, serif, and boxed caption style classes", () => {
    for (const style of ["eyebrow", "underline", "serif", "boxed"] as const) {
      const { container } = render(
        <Figure src="img.png" caption="x" captionStyle={style} />,
      );
      expect(container.querySelector(".met-figure__caption")).toHaveClass(
        `met-figure__caption--style-${style}`,
      );
    }
  });

  it("applies captionAlign='justify' as its own class, alongside left/center/right", () => {
    const { container } = render(
      <Figure src="img.png" caption="x" captionAlign="justify" />,
    );
    expect(container.querySelector(".met-figure__caption")).toHaveClass(
      "met-figure__caption--justify",
    );
  });

  it("marks captionJustify='always' on the caption, and nothing for the responsive default", () => {
    const { container: responsive } = render(
      <Figure src="img.png" caption="x" captionAlign="justify" />,
    );
    expect(
      responsive.querySelector(".met-figure__caption")?.className,
    ).not.toContain("justify-always");
    const { container: always } = render(
      <Figure
        src="img.png"
        caption="x"
        captionAlign="justify"
        captionJustify="always"
      />,
    );
    expect(always.querySelector(".met-figure__caption")).toHaveClass(
      "met-figure__caption--justify-always",
    );
  });

  it("applies no captionTextWrap class for the default 'wrap' value", () => {
    const { container } = render(
      <Figure src="img.png" caption="x" captionTextWrap="wrap" />,
    );
    expect(
      container.querySelector(".met-figure__caption")?.className,
    ).not.toContain("wrap-");
  });

  it("applies the balance/pretty/stable/nowrap captionTextWrap classes", () => {
    for (const wrap of ["balance", "pretty", "stable", "nowrap"] as const) {
      const { container } = render(
        <Figure src="img.png" caption="x" captionTextWrap={wrap} />,
      );
      expect(container.querySelector(".met-figure__caption")).toHaveClass(
        `met-figure__caption--wrap-${wrap}`,
      );
    }
  });

  it("uses a plain space (not a colon) for captionStyle='eyebrow', same reasoning as badge - the title is already visually separated by sitting on its own line", () => {
    const { container } = render(
      <Figure
        src="img.png"
        title="Figure 1"
        caption="A caption"
        captionStyle="eyebrow"
      />,
    );
    const text = container.querySelector(".met-figure__text");
    expect(text?.innerHTML).toBe("<strong>Figure 1</strong> A caption");
  });

  it("passes srcset/sizes/fetchPriority through to the on-page thumbnail <img>", () => {
    const { container } = render(
      <Figure
        src="img-480.png"
        caption="x"
        srcset="img-480.png 480w, img-900.png 900w"
        sizes="(min-width: 640px) 600px, 100vw"
        fetchPriority="high"
      />,
    );
    const img = container.querySelector(".met-figure__img");
    expect(img).toHaveAttribute("srcset", "img-480.png 480w, img-900.png 900w");
    expect(img).toHaveAttribute("sizes", "(min-width: 640px) 600px, 100vw");
    expect(img).toHaveAttribute("fetchpriority", "high");
  });

  it("omits srcset/sizes/fetchPriority attributes entirely when not given", () => {
    const { container } = render(<Figure src="img.png" caption="x" />);
    const img = container.querySelector(".met-figure__img");
    expect(img).not.toHaveAttribute("srcset");
    expect(img).not.toHaveAttribute("sizes");
    expect(img).not.toHaveAttribute("fetchpriority");
  });

  describe("met-figure-open/-close custom events (the container prop the custom-element adapter injects)", () => {
    // Mirrors the real mount shape: the custom-element adapter renders React inside the actual
    // ShadowRoot and passes that same ShadowRoot as the `container` prop
    // (see shared/hostEvents.ts) - so the event must be observed on
    // `host`, a real ancestor of the shadow tree, not on the shadow
    // contents themselves. Testing Library's `screen` is bound to
    // `document.body`, which does not pierce a shadow boundary, so this
    // queries `shadow` directly instead.
    function renderIntoShadowRoot(extraProps: Partial<FigureProps> = {}) {
      const host = document.createElement("div");
      const shadow = host.attachShadow({ mode: "open" });
      document.body.appendChild(host);
      render(
        <Figure
          src="img.png"
          caption="x"
          lightbox
          container={shadow}
          {...extraProps}
        />,
        // Testing Library's `container` option is typed HTMLElement, but a
        // ShadowRoot supports everything it actually needs (appendChild,
        // querying) - it's what the custom-element adapter itself mounts React into.
        { container: shadow as unknown as HTMLElement },
      );
      return host;
    }

    it("dispatches met-figure-open on the host element, with the opened index, when the lightbox opens", () => {
      const host = renderIntoShadowRoot();
      const shadow = host.shadowRoot as ShadowRoot;
      const handler = vi.fn();
      host.addEventListener("met-figure-open", handler);

      const openButton = shadow.querySelector(
        'button[aria-label^="View larger image"]',
      ) as HTMLElement;

      fireEvent.click(openButton);

      expect(handler).toHaveBeenCalledTimes(1);
      const event = handler.mock.calls[0]?.[0] as CustomEvent;
      expect(event.detail).toEqual({
        index: 0,
      });
      host.remove();
    });

    it("dispatches met-figure-close only once the close animation actually finishes, not on the initial dismiss", async () => {
      useLightboxClock();

      const host = await act(async () => renderIntoShadowRoot());
      const shadow = host.shadowRoot as ShadowRoot;
      const handler = vi.fn();
      host.addEventListener("met-figure-close", handler);

      fireEvent.click(
        shadow.querySelector(
          'button[aria-label^="View larger image"]',
        ) as HTMLElement,
      );

      const dialog = shadow.querySelector("dialog") as HTMLElement;
      fireEvent(dialog, new Event("cancel", { cancelable: true }));

      expect(handler).not.toHaveBeenCalled();
      await finishLightboxClose(() => {
        expect(handler).not.toHaveBeenCalled();
      });
      expect(handler).toHaveBeenCalledTimes(1);
      const closeEvent = handler.mock.calls[0]?.[0] as CustomEvent;
      expect(closeEvent.detail).toEqual({
        index: 0,
      });
      await act(async () => {
        host.remove();
      });
    });

    it("never throws when container isn't provided - the plain-React-component case (Storybook, tests, a future non-custom-element embedding)", () => {
      render(<Figure src="img.png" caption="x" lightbox />);
      expect(() => {
        fireEvent.click(
          screen.getByRole("button", { name: /^View larger image/ }),
        );
      }).not.toThrow();
    });
  });

  describe("met-figure-request-open/-state-change/-metrics custom events (design.md Part VI parent/child coordination)", () => {
    // Same shadow-boundary mount shape as the met-figure-open/-close
    // describe block above - see its own comment for why.
    function renderIntoShadowRoot(extraProps: Partial<FigureProps> = {}) {
      const host = document.createElement("div");
      const shadow = host.attachShadow({ mode: "open" });
      document.body.appendChild(host);
      render(
        <Figure
          src="img.png"
          caption="x"
          lightbox
          container={shadow}
          {...extraProps}
        />,
        { container: shadow as unknown as HTMLElement },
      );
      return host;
    }

    it("dispatches met-figure-request-open, cancelable, before opening its own lightbox", () => {
      const host = renderIntoShadowRoot();
      const shadow = host.shadowRoot as ShadowRoot;
      const handler = vi.fn();
      host.addEventListener("met-figure-request-open", handler);

      fireEvent.click(
        shadow.querySelector(
          'button[aria-label^="View larger image"]',
        ) as HTMLElement,
      );

      expect(handler).toHaveBeenCalledTimes(1);
      const event = handler.mock.calls[0]?.[0] as CustomEvent;
      expect(event.cancelable).toBe(true);
      expect(event.detail).toEqual({});
      // Nothing called preventDefault(), so Figure's own lightbox still opens.
      expect(shadow.querySelector("dialog")).not.toBeNull();
      host.remove();
    });

    it("never opens its own lightbox when a listener calls preventDefault() on met-figure-request-open", () => {
      const host = renderIntoShadowRoot();
      const shadow = host.shadowRoot as ShadowRoot;
      host.addEventListener("met-figure-request-open", (e) => {
        e.preventDefault();
      });

      fireEvent.click(
        shadow.querySelector(
          'button[aria-label^="View larger image"]',
        ) as HTMLElement,
      );

      expect(shadow.querySelector("dialog")).toBeNull();
      host.remove();
    });

    it("dispatches met-figure-state-change on mount with the resolved descriptor", () => {
      const host = renderIntoShadowRoot({
        title: "T",
        caption: "C",
        ratio: "16/9",
      });
      const shadow = host.shadowRoot as ShadowRoot;
      const handler = vi.fn();
      host.addEventListener("met-figure-state-change", handler);

      // A fresh listener attached after mount won't have caught the
      // mount-time dispatch, so trigger a re-render (a prop that feeds the
      // descriptor actually changing) to observe the next one instead.
      render(
        <Figure
          src="img.png"
          caption="C2"
          title="T"
          ratio="16/9"
          lightbox
          container={shadow}
        />,
        { container: shadow as unknown as HTMLElement },
      );

      expect(handler).toHaveBeenCalled();
      const event = handler.mock.calls.at(-1)?.[0] as CustomEvent;
      expect(event.detail).toMatchObject({
        src: "img.png",
        caption: "C2",
        title: "T",
        ratio: 16 / 9,
        lightbox: true,
        zoomable: true,
      });
      host.remove();
    });

    it("dispatches met-figure-metrics once the image reports its natural dimensions", () => {
      const host = renderIntoShadowRoot();
      const shadow = host.shadowRoot as ShadowRoot;
      const handler = vi.fn();
      host.addEventListener("met-figure-metrics", handler);

      const img = shadow.querySelector("img") as HTMLImageElement;
      Object.defineProperty(img, "naturalWidth", { value: 1600 });
      Object.defineProperty(img, "naturalHeight", { value: 900 });
      fireEvent.load(img);

      expect(handler).toHaveBeenCalledTimes(1);
      const event = handler.mock.calls[0]?.[0] as CustomEvent;
      expect(event.detail).toEqual({
        naturalWidth: 1600,
        naturalHeight: 900,
        aspectRatio: 1600 / 900,
      });
      host.remove();
    });

    it('feeds the loaded image\'s own natural aspect ratio back into the descriptor when neither ratio nor intrinsicWidth/Height was given - without this, layout="justified" treats every plain slotted Figure as permanently square', () => {
      const host = renderIntoShadowRoot({ caption: "C" });
      const shadow = host.shadowRoot as ShadowRoot;
      const handler = vi.fn();
      host.addEventListener("met-figure-state-change", handler);

      const img = shadow.querySelector("img") as HTMLImageElement;
      Object.defineProperty(img, "naturalWidth", { value: 1600 });
      Object.defineProperty(img, "naturalHeight", { value: 900 });
      fireEvent.load(img);

      expect(handler).toHaveBeenCalled();
      const event = handler.mock.calls.at(-1)?.[0] as CustomEvent;
      expect(event.detail).toMatchObject({ ratio: 1600 / 900 });
      host.remove();
    });

    it("an explicit ratio prop still wins over the loaded image's own natural aspect ratio", () => {
      const host = renderIntoShadowRoot({ caption: "C", ratio: "4/3" });
      const shadow = host.shadowRoot as ShadowRoot;

      const img = shadow.querySelector("img") as HTMLImageElement;
      // Deliberately a different ratio than the natural 16:9, to prove
      // the explicit prop is what wins, not merely whichever loads last.
      Object.defineProperty(img, "naturalWidth", { value: 1600 });
      Object.defineProperty(img, "naturalHeight", { value: 900 });
      fireEvent.load(img);

      // No second met-figure-state-change dispatch is expected here -
      // descriptorRatio itself never changes (the explicit prop already
      // resolved it before the image ever loaded), so the descriptor-
      // reporting effect correctly doesn't re-run. What matters is that
      // the durable descriptor - already reported at mount - still holds
      // the explicit ratio, unaffected by the image's own dimensions.
      expect(getFigureDescriptor(host)?.ratio).toBe(4 / 3);
      host.remove();
    });

    it("never throws when container isn't provided - the plain-React-component case", () => {
      expect(() => {
        render(<Figure src="img.png" caption="x" lightbox />);
      }).not.toThrow();
      expect(() => {
        fireEvent.click(
          screen.getByRole("button", { name: /^View larger image/ }),
        );
      }).not.toThrow();
    });
  });

  describe("source/credit/license attribution", () => {
    it("renders only the fields that are actually set, joined by a middle dot, omitting the rest", () => {
      const { container } = render(
        <Figure
          src="img.png"
          alt="Test image"
          caption="x"
          source="NASA GSFC"
          license="CC BY 4.0"
        />,
      );
      const attribution = container.querySelector(".met-figure__attribution");
      expect(attribution?.textContent).toBe(
        "Source: NASA GSFC · License: CC BY 4.0",
      );
      expect(attribution?.textContent).not.toContain("Credit");
    });

    it("renders all three fields in Source/Credit/License order", () => {
      const { container } = render(
        <Figure
          src="img.png"
          alt="Test image"
          caption="x"
          source="ECMWF ERA5"
          credit="J. Smith"
          license="Public domain"
        />,
      );
      expect(
        container.querySelector(".met-figure__attribution")?.textContent,
      ).toBe("Source: ECMWF ERA5 · Credit: J. Smith · License: Public domain");
    });

    it("renders no attribution line at all, and no figcaption, when neither caption nor attribution fields are set", () => {
      const { container } = render(<Figure src="img.png" alt="Test image" />);
      expect(
        container.querySelector(".met-figure__attribution"),
      ).not.toBeInTheDocument();
      expect(container.querySelector("figcaption")).not.toBeInTheDocument();
    });

    it("still renders a figcaption for attribution alone, even with no title/caption", () => {
      const { container } = render(
        <Figure src="img.png" alt="Test image" source="NOAA" />,
      );
      expect(container.querySelector("figcaption")).toBeInTheDocument();
      expect(
        container.querySelector(".met-figure__text"),
      ).not.toBeInTheDocument();
      expect(
        container.querySelector(".met-figure__attribution")?.textContent,
      ).toBe("Source: NOAA");
    });

    it("applies met-figure--has-caption (the reading-width floor) when only attribution is set, no title/caption", () => {
      const { container } = render(
        <Figure src="img.png" alt="Test image" source="NOAA" />,
      );
      expect(container.querySelector("figure")).toHaveClass(
        "met-figure--has-caption",
      );
    });

    it("sanitizes attribution content the same way as caption - a script tag is stripped, a real link survives", () => {
      const { container } = render(
        <Figure
          src="img.png"
          alt="Test image"
          credit='<a href="https://example.com">J. Smith</a><script>alert(1)</script>'
        />,
      );
      const attribution = container.querySelector(".met-figure__attribution");
      expect(attribution?.querySelector("script")).not.toBeInTheDocument();
      expect(attribution?.querySelector("a")).toHaveAttribute(
        "href",
        "https://example.com",
      );
    });
  });

  describe("intrinsic dimensions (intrinsicWidth/intrinsicHeight)", () => {
    it("applies intrinsicWidth/intrinsicHeight as real width/height attributes on the <img>", () => {
      render(
        <Figure
          src="img.png"
          caption="x"
          intrinsicWidth={1600}
          intrinsicHeight={900}
        />,
      );
      const img = screen.getByRole("img");
      expect(img).toHaveAttribute("width", "1600");
      expect(img).toHaveAttribute("height", "900");
    });

    it("omits width/height attributes entirely when intrinsicWidth/intrinsicHeight aren't given", () => {
      render(<Figure src="img.png" caption="x" />);
      const img = screen.getByRole("img");
      expect(img).not.toHaveAttribute("width");
      expect(img).not.toHaveAttribute("height");
    });

    it("doesn't affect the unrelated width/ratio CSS-var behavior - width stays the figure's max render width, not the <img> attribute", () => {
      const { container } = render(
        <Figure
          src="img.png"
          caption="x"
          width={500}
          ratio="16/9"
          intrinsicWidth={1600}
          intrinsicHeight={900}
        />,
      );
      const figure = container.firstChild as HTMLElement; // inline style lives on the wrapper - see the :host comment in Figure.css
      expect(figure.style.getPropertyValue("--met-figure-max-width")).toBe(
        "500px",
      );
      expect(figure.style.getPropertyValue("--met-figure-ratio")).toBe("16/9");
      // The <img>'s HTML size is its display size: the authored width at
      // the file's own ratio (1600x900 shown at 500 -> 500x281).
      const img = screen.getByRole("img");
      expect(img).toHaveAttribute("width", "500");
      expect(img).toHaveAttribute("height", "281");
    });

    it("sizes the <img> for display: 4454x3332 shown at width 800 is 800x598", () => {
      render(
        <Figure
          src="img.png"
          alt="x"
          width={800}
          intrinsicWidth={4454}
          intrinsicHeight={3332}
        />,
      );
      const img = screen.getByRole("img");
      expect(img).toHaveAttribute("width", "800");
      expect(img).toHaveAttribute("height", "598");
    });

    it("keeps the intrinsic size without a width, and the intrinsic ratio for the descriptor", () => {
      render(
        <Figure
          src="img.png"
          alt="x"
          intrinsicWidth={4454}
          intrinsicHeight={3332}
        />,
      );
      const img = screen.getByRole("img");
      expect(img).toHaveAttribute("width", "4454");
      expect(img).toHaveAttribute("height", "3332");
    });

    it("writes no dimensions when the intrinsic size is incomplete (never half a pair)", () => {
      render(
        <Figure src="img.png" alt="x" width={800} intrinsicWidth={4454} />,
      );
      const img = screen.getByRole("img");
      expect(img).not.toHaveAttribute("width");
      expect(img).not.toHaveAttribute("height");
    });
  });

  describe("accessible alt-text resolution (decorative, plain-text derivation)", () => {
    it("prefers an explicit alt over caption/title (including HTML captions)", () => {
      render(
        <Figure
          src="img.png"
          title="Figure 1"
          caption="See <a href='https://example.com'>this paper</a>"
          alt="Explicit alt"
        />,
      );
      expect(screen.getByRole("img")).toHaveAttribute("alt", "Explicit alt");
    });

    it('respects an explicit alt="" as a real empty alt, not a fallback to caption', () => {
      // Not screen.getByRole("img") here - an <img alt=""> has the
      // implicit ARIA role "presentation", not "img" (an empty alt tells
      // assistive tech to skip it entirely), so the accessibility tree
      // itself is the first proof this resolved correctly; querying the
      // element directly checks the actual attribute value regardless.
      const { container } = render(
        <Figure src="img.png" caption="A test caption" alt="" />,
      );
      expect(screen.queryByRole("img")).not.toBeInTheDocument();
      const img = container.querySelector(".met-figure__img");
      expect(img).toHaveAttribute("alt", "");
      // Distinguishing this from "no img element at all" - toHaveAttribute
      // with an empty string asserts the attribute is present and empty,
      // but spell it out explicitly since this is the exact bug being
      // guarded against (alt="" silently re-collapsing into the caption).
      expect(img?.getAttribute("alt")).not.toBe("A test caption");
    });

    it("derives alt text from a caption containing HTML as plain, read-aloud-safe text - not the raw markup", () => {
      render(
        <Figure
          src="img.png"
          caption="See <a href='https://example.com'>this paper</a> for details"
        />,
      );
      expect(screen.getByRole("img")).toHaveAttribute(
        "alt",
        "See this paper for details",
      );
    });

    it("falls back to title (plain-text derived) when there's no caption", () => {
      render(<Figure src="img.png" title="<strong>Figure 1</strong>" />);
      expect(screen.getByRole("img")).toHaveAttribute("alt", "Figure 1");
    });

    it('decorative forces alt="" regardless of alt/caption/title', () => {
      // Also not screen.getByRole("img") - see the alt="" test above for
      // why an empty alt takes the image out of the "img" accessibility
      // role entirely, which is in fact the whole point of "decorative".
      const { container } = render(
        <Figure
          src="img.png"
          title="Figure 1"
          caption="A caption"
          alt="Would otherwise win"
          decorative
        />,
      );
      expect(container.querySelector(".met-figure__img")).toHaveAttribute(
        "alt",
        "",
      );
    });

    describe("missing-accessible-text dev warning", () => {
      it("warns exactly when there's no alt, caption, or title, and not decorative", () => {
        const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
        render(<Figure src="warn-missing-alt.png" />);
        expect(warnSpy).toHaveBeenCalledWith(
          expect.stringContaining("no accessible text"),
        );
        warnSpy.mockRestore();
      });

      it("does not warn when a caption is present", () => {
        const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
        render(<Figure src="warn-has-caption.png" caption="x" />);
        expect(warnSpy).not.toHaveBeenCalledWith(
          expect.stringContaining("no accessible text"),
        );
        warnSpy.mockRestore();
      });

      it("does not warn when a title is present", () => {
        const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
        render(<Figure src="warn-has-title.png" title="x" />);
        expect(warnSpy).not.toHaveBeenCalledWith(
          expect.stringContaining("no accessible text"),
        );
        warnSpy.mockRestore();
      });

      it("does not warn when an explicit alt (including alt='') is present", () => {
        const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
        render(<Figure src="warn-has-alt.png" alt="" />);
        expect(warnSpy).not.toHaveBeenCalledWith(
          expect.stringContaining("no accessible text"),
        );
        warnSpy.mockRestore();
      });

      it("does not warn when decorative is set, even with no alt/caption/title", () => {
        const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
        render(<Figure src="warn-decorative.png" decorative />);
        expect(warnSpy).not.toHaveBeenCalledWith(
          expect.stringContaining("no accessible text"),
        );
        warnSpy.mockRestore();
      });
    });
  });

  describe("new baseline defaults (design.md §19)", () => {
    it("captionAlign defaults to left", () => {
      const { container } = render(<Figure src="img.png" caption="x" />);
      expect(container.querySelector(".met-figure__caption")).toHaveClass(
        "met-figure__caption--left",
      );
    });

    it("loadAnimation defaults to fade-up - the entrance-animation's pre-reveal inline style is applied", () => {
      // useEntranceAnimation sets this synchronously in its effect, before
      // the IntersectionObserver (a no-op stub - see test-setup.ts) ever
      // fires - see that hook's own comment on why the pre-reveal state is
      // applied before paint rather than waiting on intersection.
      const { container } = render(
        <Figure src="img.png" caption="x" lightbox={false} />,
      );
      const figure = container.querySelector("figure") as HTMLElement;
      expect(figure.style.opacity).toBe("0");
    });

    it("respects prefers-reduced-motion even under the new fade-up default - final state immediately, no pre-reveal hidden state", () => {
      const originalMatchMedia = window.matchMedia;
      // biome-ignore lint/suspicious/noExplicitAny: minimal test stub, not a full MediaQueryList
      window.matchMedia = vi.fn().mockReturnValue({ matches: true }) as any;

      const { container } = render(
        <Figure src="img.png" caption="x" lightbox={false} />,
      );
      const figure = container.querySelector("figure") as HTMLElement;
      expect(figure.style.opacity).toBe("1");

      window.matchMedia = originalMatchMedia;
    });

    it("lightbox defaults to true when there is no href and nothing explicit was given", () => {
      const { container } = render(<Figure src="img.png" caption="x" />);
      expect(container.querySelector(".met-figure__media")?.tagName).toBe(
        "BUTTON",
      );
    });

    it("zoomable defaults to true", () => {
      render(<Figure src="img.png" caption="x" />);

      fireEvent.click(
        screen.getByRole("button", { name: /^View larger image/ }),
      );

      expect(
        screen.getByRole("button", { name: "Zoom in" }),
      ).toBeInTheDocument();
    });
  });

  describe("explicit intent vs. defaulted lightbox (design.md §20)", () => {
    it("href alone, no explicit lightbox anywhere: the link wins, no lightbox renders alongside it", () => {
      const { container } = render(
        <Figure src="img.png" caption="x" href="https://example.com" />,
      );
      expect(container.querySelector("a.met-figure__link")).toBeInTheDocument();
      expect(container.querySelector(".met-figure__media")?.tagName).toBe(
        "DIV",
      );
      expect(
        screen.queryByRole("button", { name: /^View larger image/ }),
      ).not.toBeInTheDocument();
    });

    it("href + explicit lightbox={true}: lightbox wins, href is dropped, and it warns", () => {
      const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
      const { container } = render(
        <Figure
          src="img.png"
          caption="x"
          href="https://example.com"
          lightbox
        />,
      );
      expect(
        container.querySelector("a.met-figure__link"),
      ).not.toBeInTheDocument();
      expect(container.querySelector(".met-figure__media")?.tagName).toBe(
        "BUTTON",
      );
      expect(warnSpy).toHaveBeenCalledWith(
        expect.stringContaining("mutually exclusive"),
      );
      warnSpy.mockRestore();
    });

    it("explicit lightbox={false}, no href either: stays off, the new default never leaks through", () => {
      const { container } = render(
        <Figure src="img.png" caption="x" lightbox={false} />,
      );
      expect(container.querySelector(".met-figure__media")?.tagName).toBe(
        "DIV",
      );
    });

    it("explicit zoomable={false}: the zoom controls don't render", () => {
      render(
        <Figure
          src="img.png"
          caption="x"
          clickAction="lightbox"
          zoomable={false}
        />,
      );

      fireEvent.click(
        screen.getByRole("button", { name: /^View larger image/ }),
      );

      expect(
        screen.queryByRole("button", { name: "Zoom in" }),
      ).not.toBeInTheDocument();
    });

    it('an explicit clickAction="none" counts as a deliberate "off", the same as lightbox={false}, even though nothing else was specified', () => {
      const { container } = render(
        <Figure src="img.png" caption="x" clickAction="none" />,
      );
      expect(container.querySelector(".met-figure__media")?.tagName).toBe(
        "DIV",
      );
    });

    it('the legacy clickAction="lightbox" alias still works exactly as before, with no href present', () => {
      const { container } = render(
        <Figure src="img.png" caption="x" clickAction="lightbox" />,
      );
      expect(container.querySelector(".met-figure__media")?.tagName).toBe(
        "BUTTON",
      );
    });
  });

  describe("runtimeDefaults (the contextDependent props a runtime config can still override - implementation.md Phase 9)", () => {
    it("runtimeDefaults.lightbox wins over the href-conditional builtin default", () => {
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
      onTestFinished(() => warn.mockRestore());

      const { container } = render(
        <Figure
          src="img.png"
          caption="x"
          href="https://example.com"
          runtimeDefaults={{ lightbox: true }}
        />,
      );
      expect(container.querySelector(".met-figure__media")?.tagName).toBe(
        "BUTTON",
      );

      expect(warn.mock.calls).toEqual([
        [
          '<met-figure>: "href" is ignored when the lightbox is enabled (lightbox prop, or the legacy clickAction="lightbox") - the two are mutually exclusive interactions.',
        ],
      ]);
    });

    it("an explicit lightbox={false} still wins over runtimeDefaults.lightbox", () => {
      const { container } = render(
        <Figure
          src="img.png"
          caption="x"
          lightbox={false}
          runtimeDefaults={{ lightbox: true }}
        />,
      );
      expect(container.querySelector(".met-figure__media")?.tagName).toBe(
        "DIV",
      );
    });

    it("runtimeDefaults.lightbox=false with no href: still off, same as the flat builtin default", () => {
      const { container } = render(
        <Figure
          src="img.png"
          caption="x"
          runtimeDefaults={{ lightbox: false }}
        />,
      );
      expect(container.querySelector(".met-figure__media")?.tagName).toBe(
        "DIV",
      );
    });

    it("runtimeDefaults.captionAlign wins over the center-text-conditional builtin default", () => {
      const { container } = render(
        <Figure
          src="img.png"
          caption="x"
          runtimeDefaults={{ captionAlign: "right" }}
        />,
      );
      expect(container.querySelector(".met-figure__caption")).toHaveClass(
        "met-figure__caption--right",
      );
    });

    it("an explicit captionAlign still wins over runtimeDefaults.captionAlign", () => {
      const { container } = render(
        <Figure
          src="img.png"
          caption="x"
          captionAlign="left"
          runtimeDefaults={{ captionAlign: "right" }}
        />,
      );
      expect(container.querySelector(".met-figure__caption")).toHaveClass(
        "met-figure__caption--left",
      );
    });

    it("the center-text modifier still wins when neither captionAlign nor runtimeDefaults.captionAlign is given", () => {
      const { container } = render(
        <Figure
          src="img.png"
          caption="x"
          modifiers="center-text"
          runtimeDefaults={{}}
        />,
      );
      expect(container.querySelector(".met-figure__caption")).toHaveClass(
        "met-figure__caption--center",
      );
    });

    it("no runtimeDefaults prop at all behaves exactly like the plain-React-component case (Storybook, tests)", () => {
      const { container } = render(<Figure src="img.png" caption="x" />);
      expect(container.querySelector(".met-figure__caption")).toHaveClass(
        "met-figure__caption--left",
      );
      expect(container.querySelector(".met-figure__media")?.tagName).toBe(
        "BUTTON",
      );
    });
  });
});

describe("Figure with a server-rendered responsive fallback", () => {
  const PICTURE = `<picture slot="met-fallback">
    <source type="image/avif" srcset="a.avif 320w, b.avif 640w" sizes="auto, 100vw">
    <source type="image/webp" srcset="a.webp 320w, b.webp 640w" sizes="auto, 100vw">
    <img src="img.png" srcset="img-320.png 320w, img.png 1600w" sizes="auto, 100vw" width="1600" height="900">
  </picture>`;

  function renderWithFallback(
    html: string,
    extraProps: Partial<FigureProps> = {},
  ) {
    const host = document.createElement("div");
    host.innerHTML = html;
    const shadow = host.attachShadow({ mode: "open" });
    document.body.appendChild(host);
    render(<Figure src="img.png" container={shadow} {...extraProps} />, {
      container: shadow as unknown as HTMLElement,
    });
    return shadow;
  }

  it("renders the same AVIF/WebP sources and candidates inside a <picture>", () => {
    const shadow = renderWithFallback(PICTURE);
    const sources = [...shadow.querySelectorAll("picture > source")];
    expect(sources.map((s) => s.getAttribute("type"))).toEqual([
      "image/avif",
      "image/webp",
    ]);
    expect(sources[0]?.getAttribute("srcset")).toBe("a.avif 320w, b.avif 640w");
    const img = shadow.querySelector("picture > img");
    expect(img?.getAttribute("src")).toBe("img.png");
    expect(img?.getAttribute("srcset")).toBe("img-320.png 320w, img.png 1600w");
    expect(img?.getAttribute("sizes")).toBe("auto, 100vw");
  });

  it("drops `auto` sizes for a high-priority (eager) image", () => {
    const shadow = renderWithFallback(PICTURE, { fetchPriority: "high" });
    expect(shadow.querySelector("picture > img")?.getAttribute("sizes")).toBe(
      "100vw",
    );
    expect(
      shadow.querySelector("picture > source")?.getAttribute("sizes"),
    ).toBe("100vw");
  });

  it("does not lend candidates to a different src, or when the author wrote a srcset", () => {
    const other = renderWithFallback(PICTURE, { src: "other.png" });
    expect(other.querySelector("picture")).toBeNull();
    const authored = renderWithFallback(PICTURE, { srcset: "own.png 1x" });
    expect(authored.querySelector("picture")).toBeNull();
    expect(authored.querySelector("img")?.getAttribute("srcset")).toBe(
      "own.png 1x",
    );
  });

  it("applies an updated `sizes` to the sources as well as the image", () => {
    const shadow = renderWithFallback(PICTURE, { sizes: "50vw" });
    expect(shadow.querySelector("picture > img")?.getAttribute("sizes")).toBe(
      "50vw",
    );
    expect(
      shadow.querySelector("picture > source")?.getAttribute("sizes"),
    ).toBe("50vw");
  });

  it("reserves the server-measured box when the author gave no intrinsic size", () => {
    const img = renderWithFallback(PICTURE).querySelector("picture > img");
    expect(img?.getAttribute("width")).toBe("1600");
    expect(img?.getAttribute("height")).toBe("900");
    const authored = renderWithFallback(PICTURE, {
      intrinsicWidth: 800,
      intrinsicHeight: 600,
    }).querySelector("picture > img");
    expect(authored?.getAttribute("width")).toBe("800");
  });

  it('pins fit="original" to the file\'s own pixel width (width descriptors would rescale it)', () => {
    const original = renderWithFallback(PICTURE, { fit: "original" });
    expect(
      (original.querySelector("picture > img") as HTMLImageElement).style.width,
    ).toBe("1600px");
    const responsive = renderWithFallback(PICTURE);
    expect(
      (responsive.querySelector("picture > img") as HTMLImageElement).style
        .width,
    ).toBe("");
  });

  it("hydrates to the server's display size and never reads it back as the file's size", () => {
    // What the plugin writes for width="800" over a 4454x3332 original:
    // display dimensions on the fallback, intrinsic ones on the host.
    const shadow = renderWithFallback(
      `<picture slot="met-fallback"><source type="image/avif" srcset="a.avif 800w, b.avif 1600w" sizes="auto, min(800px, 100vw)"><img src="img.png" sizes="auto, min(800px, 100vw)" width="800" height="598"></picture>`,
      {
        width: 800,
        intrinsicWidth: 4454,
        intrinsicHeight: 3332,
        fit: "original",
      },
    );
    const img = shadow.querySelector("picture > img") as HTMLImageElement;
    expect(img.getAttribute("width")).toBe("800");
    expect(img.getAttribute("height")).toBe("598");
    expect(img.getAttribute("sizes")).toBe("auto, min(800px, 100vw)");
    // fit="original" is pinned to the FILE's width, not the display one.
    expect(img.style.width).toBe("4454px");
  });

  it("is eager (no sizes=auto) when prioritised, lazy otherwise", () => {
    const html = `<picture slot="met-fallback"><source type="image/avif" srcset="a.avif 800w" sizes="auto, min(800px, 100vw)"><img src="img.png" width="800" height="598"></picture>`;
    const eager = renderWithFallback(html, { fetchPriority: "high" });
    expect(eager.querySelector("source")?.getAttribute("sizes")).toBe(
      "min(800px, 100vw)",
    );
  });

  it("is a plain <img> when the fallback has no sources of its own", () => {
    const shadow = renderWithFallback(
      '<img slot="met-fallback" src="img.png" srcset="img.png 1w">',
    );
    expect(shadow.querySelector("picture")).toBeNull();
    expect(shadow.querySelector("img")?.getAttribute("srcset")).toBe(
      "img.png 1w",
    );
  });
});

describe("Figure badge", () => {
  const badge = (container: HTMLElement) =>
    container.querySelector<HTMLElement>(".met-badge");

  it("renders nothing without a badge, and plain text with the default look", () => {
    const { container, rerender } = render(<Figure src="a.png" alt="Plot" />);
    expect(badge(container)).toBeNull();
    rerender(<Figure src="a.png" alt="Plot" badge="<b>10:51</b>" />);
    expect(badge(container)).toHaveTextContent("<b>10:51</b>");
    expect(badge(container)).toHaveClass(
      "met-badge--frosted",
      "met-badge--top-right",
    );
    expect(badge(container)?.getAttribute("style")).toBeNull();
  });

  it("takes a look, a corner and an inset", () => {
    const { container } = render(
      <Figure
        src="a.png"
        badge="A"
        badgeVariant="dark"
        badgePosition="bottom-left"
        badgeInset="9% 16%"
      />,
    );
    expect(badge(container)).toHaveClass(
      "met-badge--dark",
      "met-badge--bottom-left",
    );
    expect(badge(container)?.style.getPropertyValue("--_badge-block")).toBe(
      "9%",
    );
    expect(badge(container)?.style.getPropertyValue("--_badge-inline")).toBe(
      "16%",
    );
  });

  it("ignores an inset that is not one or two lengths", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    onTestFinished(() => warn.mockRestore());
    const { container } = render(
      <Figure src="a.png" badge="A" badgeInset="1px;color:red" />,
    );
    expect(badge(container)?.getAttribute("style")).toBeNull();
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("badge-inset"));
  });

  it("is part of the button's name and shown in the lightbox without a caption", () => {
    render(<Figure src="a.png" alt="Plot" badge="10:51" />);
    fireEvent.click(
      screen.getByRole("button", { name: "View larger image: Plot: 10:51" }),
    );
    expect(
      screen.getByRole("dialog").querySelector(".met-lightbox-badge"),
    ).toHaveTextContent("10:51");
  });
});
