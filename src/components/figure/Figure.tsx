import { useEffect, useRef, useState } from "react";
import { makeVarSetter } from "../../shared/cssVars";
import type { FrameProps } from "../../shared/frameProps";
import { buildFrameStyleVars } from "../../shared/frameStyleVars";
import { Search } from "../../shared/icons";
import { looksLikeSvgDefaultObjectSize } from "../../shared/imageIntrinsicSize";
import { Lightbox } from "../../shared/Lightbox";
import { addKnownModifier, parseModifiers } from "../../shared/modifiers";
import { RichCaption } from "../../shared/RichCaption";
import { mightContainMath, useCaptionHtml } from "../../shared/useCaptionHtml";
import { useEntranceAnimation } from "../../shared/useEntranceAnimation";
import { useImageLoadStatus } from "../../shared/useImageLoadStatus";
import { useLightboxState } from "../../shared/useLightboxState";
import { useMathPreload } from "../../shared/useMathPreload";

// Pure layout/style modifiers ONLY - static, not tied to any interaction.
// Hover-triggered effects live in hoverEffect. Click behavior lives in
// clickAction. Load/scroll behavior lives in loadAnimation. Each trigger
// category is its own prop - see FigureProps below for the reasoning.
const KNOWN_MODIFIERS = [
  "natural",
  "fit",
  "outline", // shorthand for a subtle default border - see borderWidth/borderColor/borderOpacity for fine control
  "overlay",
  "reveal",
  "card", // modern: subtle border, soft shadow, tight padding
  "frame", // traditional: generous mat padding, hairline border, square corners - a picture-frame look, distinct from card
  "quiet", // the opposite of both: zero chrome anywhere, blends into surrounding text, overrides shadow/border props
  "float-left",
  "float-right",
  "center-text", // kept for backwards compatibility - prefer caption-align="center"
  "caption-top",
  "side",
  "full-bleed",
] as const;

// Hover-triggered visual effects - independent of each other, combine any
// number: hover-effect="zoom lift"
const KNOWN_HOVER_EFFECTS = [
  "zoom",
  "lift",
  "glow",
  "brighten",
  "desaturate",
] as const;

export type FigureProps = FrameProps & {
  /** Image URL — any format the browser supports (PNG, JPEG, SVG, WebP, AVIF, `data:` URIs, ...). */
  src: string;
  /** Accessible alt text. Falls back to `caption`, then `title`, if omitted. */
  alt?: string;
  /** Short label, e.g. `"Figure 1"`. */
  title?: string;
  /** The description. May contain HTML — see the "Rich captions" docs page. */
  caption?: string;
  /** Max width in px. */
  width?: number;
  /** CSS `aspect-ratio`, e.g. `"16/9"`, `"4/3"`. */
  ratio?: string;
  // Separate caption text used ONLY in the lightbox, overriding the
  // normal caption there. undefined (default) falls back to the regular
  // title/caption - existing usage is unaffected. Pass the literal string
  // "false" to hide the lightbox caption entirely regardless of the main
  // caption - a plain string convention (not a boolean prop) so wiki
  // authors can write lightbox-caption="false" directly, without the
  // awkward extra JSON-quoting a true boolean/union prop would need for
  // this custom-element attribute. Useful for a caption that's too
  // long/detailed to want repeated at full size in the lightbox, or where
  // the lightbox should just show the image.
  /**
   * Separate caption text shown ONLY in the lightbox, overriding the
   * normal caption there. Falls back to the regular title/caption when
   * omitted. Set to the literal string `"false"` to hide the lightbox
   * caption entirely (or use `hideLightboxCaption` instead).
   */
  lightboxCaption?: string;
  // A real boolean alternative to the lightboxCaption="false" string
  // convention above, now that bare-presence boolean attributes
  // (<met-figure hide-lightbox-caption>) work via the DokuWiki authoring
  // layer (see PROJECT_PLAN.md §5 Phase 1) - no longer meaningfully more
  // awkward to write than a string sentinel. lightboxCaption="false"
  // keeps working unchanged for anything already written that way.
  //
  // The DEFAULT flipped this round: the lightbox caption is now hidden
  // by default (explicit ask - most lightbox usage in practice is a
  // figure whose on-page caption is already long/detailed, and repeating
  // it at full size over the zoomed image was the less common intent,
  // not the more common one). `hideLightboxCaption` is kept, unchanged in
  // spelling and meaning, purely for symmetry/explicitness and for
  // `hideLightboxCaption={false}` (or `hide-lightbox-caption="false"`) to
  // still read naturally as one way to opt back in. `showLightboxCaption`
  // below is the other, more directly-named way to do the same thing.
  /**
   * Hides the lightbox caption entirely.
   * @default true
   */
  hideLightboxCaption?: boolean;
  // Opts back into showing the lightbox caption now that hiding it is the
  // default (see hideLightboxCaption above) - `<met-figure
  // show-lightbox-caption lightbox>`. Purely additive: has no effect if
  // `lightboxCaption` is the literal string `"false"` (that string
  // convention always wins, the same as it always has) or if
  // `hideLightboxCaption` is explicitly `true` - an explicit "hide" beats
  // an explicit "show" rather than the two silently fighting over which
  // was written last.
  /**
   * Opts back into showing the lightbox caption (`<met-figure
   * show-lightbox-caption lightbox>`).
   * @default false
   */
  showLightboxCaption?: boolean;
  /** Wraps the image in a link. Ignored if `lightbox` is also set. */
  href?: string;
  // Optional separate, higher-resolution image shown ONLY in the
  // lightbox - lets the on-page thumbnail stay a small/optimized asset
  // (fast page load) while the lightbox shows the real full-size
  // original. Only meaningful together with the `lightbox` prop (or the
  // legacy clickAction="lightbox"); has no effect otherwise, since
  // there's no lightbox to show it in. Falls
  // back to `src` when omitted - existing usage is unaffected.
  /**
   * Separate, higher-resolution image shown ONLY in the lightbox; the
   * on-page thumbnail keeps using `src`. Falls back to `src` when omitted.
   */
  fullSrc?: string;

  // --- Discoverable alternatives to modifiers="..." tokens (Phase 2b) ---
  // Each of these is purely additive - see shared/frameProps.ts's own
  // header comment for the full rationale. `modifiers` keeps working
  // completely unchanged for any already-published content using it.

  // How the image itself is sized within the figure - named after the
  // real CSS `object-fit` vocabulary developers already know, rather than
  // this project's own previous modifiers="natural"/"fit" token names
  // (kept working forever, unchanged, for already-published content -
  // see below - but never renamed to this because a modifiers TOKEN is
  // permanent published-content syntax, while a discoverable PROP's
  // accepted values are free to be named well from the start).
  // "fit=\"fit\"" told a reader nothing about what actually fit what;
  // these three read as what they do on first glance:
  //   "cover": crops to fill the figure's own aspect-ratio box (the
  //     `ratio` prop, or 16/9) - matches CSS object-fit:cover exactly.
  //   "responsive" (DEFAULT as of round 8, was "cover" through round 7):
  //     no cropping - the image keeps its own natural aspect ratio,
  //     scaled to fill the figure's width (was modifiers="natural").
  //     Made the default because cropping risks cutting off panel
  //     labels/data in scientific figures, which is never acceptable for
  //     this project's content - explicit `fit="cover"` is still
  //     available for anyone who genuinely wants a crop.
  //   "original": the image renders at its own true pixel size, never
  //     enlarged past it, centered within the figure (was
  //     modifiers="fit"). For an SVG authored with only a `viewBox` (no
  //     real intrinsic pixel size to preserve) this automatically falls
  //     back to the same behavior as "responsive" instead - see the
  //     imgHasNoIntrinsicSize effect below.
  // Legacy values: before this prop existed in this vocabulary, its
  // accepted string values WERE literally "natural"/"fit" (the same
  // words as the old modifiers="..." tokens) - so already-published
  // content may set fit="natural" or fit="fit" directly, as a plain
  // HTML attribute, not just via modifiers="...". Both are still
  // accepted, forever, resolved in Figure() below rather than in this
  // type (which only advertises the current vocabulary to new authors).
  // fit="natural" always meant the same thing "responsive" does today,
  // so it's unchanged. fit="fit" used to mean the true-pixel-size/
  // centered look ("original" today) - deliberately RE-POINTED to
  // "responsive" instead (round 8, explicit instruction: never crop),
  // not a bug and not the same as fit="original"'s own behavior.
  /**
   * How the image is sized within the figure: `"cover"` crops to fill
   * the figure's aspect-ratio box; `"responsive"` (default) never crops,
   * scaling to the figure's width; `"original"` renders at true pixel
   * size, centered, never enlarged.
   * @default "responsive"
   */
  fit?: "cover" | "responsive" | "original";
  // Page-flow positioning - the modifiers="float-left"/"float-right"/
  // "side"/"full-bleed" tokens. Figure-only: FigureGrid has no
  // equivalent (a whole grid floating alongside text isn't a supported
  // layout there).
  /**
   * Page-flow positioning: text wraps for `"float-left"`/`"float-right"`,
   * `"side"` places image and caption side-by-side (≥640px), `"full-bleed"`
   * removes corner rounding and caption side-padding.
   */
  position?: "float-left" | "float-right" | "side" | "full-bleed";
  // The modifiers="overlay"/"overlay reveal" pair, expressed as what
  // they actually are - one choice of three caption-overlay behaviors -
  // rather than two separately-combinable tokens where one only ever
  // does anything alongside the other (reveal has no effect without
  // overlay also being set, in the modifiers string form). "none"
  // (default): normal caption below the image. "always": caption floats
  // over the image at all times. "hover": caption floats over the image
  // but only becomes visible on hover/focus. Figure-only, same reasoning
  // as `position` above.
  /**
   * `"none"` (default): caption sits below the image. `"always"`:
   * caption floats over the image. `"hover"`: caption floats over the
   * image, visible only on hover/focus.
   * @default "none"
   */
  captionOverlay?: "none" | "always" | "hover";
};

export function Figure({
  src,
  alt,
  title,
  caption,
  width,
  ratio,
  captionAlign,
  captionStyle = "default",
  captionPosition,
  lightboxCaption,
  hideLightboxCaption,
  showLightboxCaption,
  captionMinWidth,
  href,
  fullSrc,
  modifiers,
  fit,
  variant,
  position,
  captionOverlay,
  radius,
  shadow,
  accentColor,
  background,
  borderWidth,
  borderColor,
  borderOpacity,
  hoverEffect,
  hoverIntensity,
  hoverDuration,
  loadAnimation = "none",
  clickAction,
  zoomPan,
  lightbox,
  zoomable,
  maxZoom,
}: FigureProps) {
  // New-name prop wins whenever it's explicitly set (including an
  // explicit `false`/`lightbox={false}`) - `??` only falls through to
  // the legacy prop when the new one is genuinely absent. See
  // DEPRECATIONS.md.
  const isZoomable = zoomable ?? zoomPan ?? false;
  const applied = parseModifiers(modifiers, KNOWN_MODIFIERS, "met-figure");
  // Discoverable-prop alternatives to modifiers="..." tokens (Phase 2b) -
  // purely additive to whatever the modifiers string already produced,
  // see FigureProps' own doc comments for the full rationale. `fit`
  // specifically needs its own translation (rather than a direct
  // addKnownModifier call like variant/position below) because its
  // values were deliberately renamed to real object-fit vocabulary - see
  // FigureProps' own comment on `fit` - while the underlying modifier
  // TOKENS ("natural"/"fit") stay exactly as published content already
  // uses them, permanently. r2wc declares `fit` as a bare "string" (no
  // enum validation - see Figure.element.ts), so an unrecognized value
  // silently falls through every branch below to whatever the base CSS
  // does unmodified - this is exactly how a legacy value going
  // unhandled would silently misrender, rather than error, so every
  // legacy string this prop has ever accepted must stay listed here.
  //
  // `fit` is typed today as "cover" | "responsive" | "original", but
  // this prop's very first shipped vocabulary (before it was renamed to
  // real object-fit terms) used the literal strings "natural" and
  // "fit" - so already-published content may set fit="natural" or
  // fit="fit" directly as a plain attribute. Both are handled here via
  // a widened cast, forever, same as the type's own comment says.
  const rawFit = fit as string | undefined;
  const explicitFitModifier = applied.has("natural") || applied.has("fit");
  if (rawFit === "responsive" || rawFit === "natural") {
    applied.add("natural");
  } else if (rawFit === "original") {
    applied.add("fit");
  } else if (rawFit === "fit") {
    // Deliberate re-point (round 8, explicit instruction): this legacy
    // value used to mean the true-pixel-size/centered look ("original"
    // today), which never cropped either - but the ask was specifically
    // to alias it to "responsive"'s behavior, not preserve its old one.
    applied.add("natural");
  } else if (rawFit === undefined && !explicitFitModifier) {
    // No fit prop AND no modifiers="natural"/"fit" token set either -
    // round 8 changed the true default (previously "cover", i.e. crop)
    // to "responsive" (no crop), since cropping risks cutting off
    // panel labels/data in scientific figures. `fit="cover"` remains
    // explicitly available for anyone who wants the old default back.
    applied.add("natural");
  }
  if (variant) {
    addKnownModifier(
      applied,
      variant,
      KNOWN_MODIFIERS,
      "met-figure",
      "variant",
    );
  }
  if (position) {
    addKnownModifier(
      applied,
      position,
      KNOWN_MODIFIERS,
      "met-figure",
      "position",
    );
  }
  if (captionPosition === "top") applied.add("caption-top");
  if (captionOverlay === "always" || captionOverlay === "hover") {
    applied.add("overlay");
  }
  if (captionOverlay === "hover") applied.add("reveal");
  const activeHoverEffects = parseModifiers(
    hoverEffect,
    KNOWN_HOVER_EFFECTS,
    "met-figure (hover-effect)",
  );
  const isLightbox = lightbox ?? clickAction === "lightbox";
  const isCaptionTop = applied.has("caption-top");
  const resolvedAlign =
    captionAlign ?? (applied.has("center-text") ? "center" : undefined);

  // <a href> and the lightbox's own click handler would nest two
  // interactive elements inside one another, which is invalid and
  // confusing. lightbox (or the legacy clickAction="lightbox") wins;
  // href is silently dropped and flagged.
  const useLink = !!href && !isLightbox;
  if (href && isLightbox) {
    console.warn(
      '<met-figure>: "href" is ignored when the lightbox is enabled (lightbox prop, or the legacy clickAction="lightbox") - the two are mutually exclusive interactions.',
    );
  }

  // A missing/empty src is a routine authoring mistake (a blank attribute,
  // a namespace typo in a DokuWiki media path) - detecting it immediately
  // means the error state shows right away instead of only after the
  // browser gives up waiting on a request that was never going anywhere.
  const {
    status: imgStatus,
    setStatus: setImgStatus,
    imgRef,
  } = useImageLoadStatus(src);

  // fit="original" is meant to respect a raster image's own true pixel
  // resolution rather than stretching it (see the CSS rule this class
  // overrides) - but that has no real meaning for an SVG authored with
  // only a viewBox (no width/height attributes on its root element),
  // which has NO actual intrinsic pixel size at all, only an intrinsic
  // aspect ratio. For such an SVG, the browser's own CSS/SVG-integration
  // "default object size" fallback (a fixed 300x150, letterboxed to
  // whatever aspect ratio the SVG does have) kicks in instead - a real,
  // deterministic, spec'd behavior, confirmed via Playwright, but
  // completely unrelated to this figure's own width prop or embedding
  // context. A real, reported bug: such an SVG's rendered size was
  // "unaffected by width" - stuck at that fixed fallback regardless of
  // what the width prop said. Detected once the image loads (the ONLY
  // way to know - CSS has no way to distinguish "has a real intrinsic
  // size" from "browser guessed one" via a selector) and, once detected,
  // falls back to the same "fill the available width, preserve aspect
  // ratio" behavior fit="responsive" already gives every image - the one
  // sane choice when there's no real size to preserve in the first
  // place.
  const [imgHasNoIntrinsicSize, setImgHasNoIntrinsicSize] = useState(false);
  useEffect(() => {
    if (fit !== "original" || imgStatus !== "loaded" || !imgRef.current) {
      setImgHasNoIntrinsicSize(false);
      return;
    }
    setImgHasNoIntrinsicSize(
      looksLikeSvgDefaultObjectSize(
        imgRef.current.naturalWidth,
        imgRef.current.naturalHeight,
      ),
    );
  }, [fit, imgStatus, imgRef]);

  // The CSS class above alone (width:100%) turned out NOT to be enough -
  // confirmed empirically, not assumed: a PERCENTAGE width still doesn't
  // escape .met-figure's own width:fit-content circularity, since a
  // percentage on a descendant of an indeterminate-size ancestor resolves
  // AS IF it were auto for the purposes of that ancestor's own fit-content
  // computation - which for an <img>, falls right back to its (bogus,
  // fallback) naturalWidth, the exact problem this is meant to fix. Only
  // an EXPLICIT, already-resolved PIXEL width genuinely breaks that
  // circularity. Measured from .met-figure-container specifically - the
  // one ancestor in this chain with a genuinely definite (non-fit-content,
  // non-circular) width: it fills its own parent up to --met-figure-max-
  // width (the width prop's cap), with no dependency on ITS children's
  // content at all. Same ResizeObserver-driven "measure a real ancestor,
  // apply the result as an explicit inline size" technique already used
  // for the identical class of problem in shared/useLightboxZoom.ts (see
  // that file's own comment for the fuller root-cause explanation of why
  // CSS alone can't hand a descendant's resolved size back into an
  // ancestor's own sizing pass).
  useEffect(() => {
    if (!imgHasNoIntrinsicSize) return;
    const img = imgRef.current;
    const container = img?.closest<HTMLElement>(".met-figure-container");
    if (!img || !container) return;

    const observer = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      const width =
        entry.borderBoxSize?.[0]?.inlineSize ?? entry.contentRect.width;
      if (width > 0) img.style.width = `${width}px`;
    });
    observer.observe(container);
    return () => {
      observer.disconnect();
      img.style.width = "";
    };
  }, [imgHasNoIntrinsicSize, imgRef]);

  const { index, isOpen, isClosing, open, close, goTo } = useLightboxState();
  const triggerRef = useRef<HTMLElement>(null);

  const entranceRef = useEntranceAnimation<HTMLElement>(loadAnimation);

  const className = [
    "met-figure",
    ...Array.from(applied).map((m) => `met-figure--${m}`),
    ...Array.from(activeHoverEffects).map((m) => `met-figure--hover-${m}`),
    ...(isLightbox ? ["met-figure--lightbox"] : []),
    // Gives the whole figure a sensible minimum reading width when a
    // caption is present - see the min-width rule in Figure.css for the
    // full rationale. Checked directly here rather than via captionHtml
    // (computed later) since the underlying condition is simpler to
    // express this way without reordering.
    ...(title || caption ? ["met-figure--has-caption"] : []),
  ].join(" ");

  // Shared styling tokens (radius, shadow, accent, background, border,
  // hover intensity/duration, width, captionMinWidth) - see
  // shared/frameStyleVars.ts, the single implementation FigureGrid also
  // uses. `ratio` is applied separately right after: it's Figure-only
  // (a per-image aspect ratio; FigureGrid has no equivalent concept for
  // a whole grid), so it doesn't belong in the genuinely-shared set.
  const figureStyle = buildFrameStyleVars({
    width,
    captionMinWidth,
    radius,
    shadow,
    accentColor,
    background,
    borderWidth,
    borderColor,
    borderOpacity,
    hoverIntensity,
    hoverDuration,
  });
  makeVarSetter(figureStyle)("--met-figure-ratio", ratio);

  const resolvedAlt = alt ?? caption ?? title ?? "";

  // Rich caption pipeline: combine title+caption into one HTML string,
  // sanitize it (DOMPurify - allows links, basic formatting, inline
  // icons; strips anything that could execute script or navigate via an
  // unsafe scheme), render it as real HTML, then post-process for bare
  // URLs (auto-linkify) and LaTeX (KaTeX).
  const captionHtml = useCaptionHtml(title, caption, captionStyle);
  const captionMightNeedMath = mightContainMath(
    `${title ?? ""} ${caption ?? ""} ${lightboxCaption ?? ""}`,
  );

  // Proactively starts warming up whichever math engine is configured, as
  // soon as ANY caption text on this instance (on-page or lightbox-only)
  // might contain math - see shared/useMathPreload.ts for the full
  // rationale.
  useMathPreload(captionMightNeedMath);

  // See the hideLightboxCaption/showLightboxCaption prop docs above.
  // "false" (the literal lightboxCaption string) always hides the
  // lightbox caption, same as always. An explicit hideLightboxCaption={true}
  // hides it too. Otherwise it's shown only when explicitly opted back
  // into (hideLightboxCaption={false} or showLightboxCaption) - the
  // lightbox caption is hidden by DEFAULT now (neither prop present),
  // a flip from this component's earlier behavior.
  const lightboxDisabled =
    lightboxCaption === "false" ||
    hideLightboxCaption === true ||
    !(hideLightboxCaption === false || showLightboxCaption === true);
  const lightboxCaptionHtml = useCaptionHtml(
    lightboxDisabled ? "" : title,
    lightboxDisabled ? "" : (lightboxCaption ?? caption),
    captionStyle,
  );

  const mediaContent = (
    <>
      {imgStatus === "error" ? (
        <div className="met-figure__error" role="alert">
          Image failed to load: {src || "(no src given)"}
        </div>
      ) : (
        <img
          ref={imgRef}
          className={`met-figure__img${imgStatus === "loading" ? " met-figure__img--loading" : ""}${imgHasNoIntrinsicSize ? " met-figure__img--fill-intrinsic" : ""}`}
          part="image"
          src={src}
          alt={resolvedAlt}
          // Deliberately NOT loading="lazy" - see PROJECT_PLAN.md for the
          // real, confirmed Shadow-DOM-lazy-loading reliability issue
          // this avoids.
          decoding="async"
          onLoad={() => setImgStatus("loaded")}
          onError={() => setImgStatus("error")}
        />
      )}
      {isLightbox && imgStatus !== "error" && (
        <span className="met-figure__zoom-hint">
          <Search size={18} strokeWidth={2} aria-hidden="true" />
        </span>
      )}
    </>
  );

  // A real <button> when lightbox-interactive - natively focusable,
  // natively keyboard-operable (Enter/Space "just work", no manual
  // onKeyDown needed), and correctly announced by assistive tech as a
  // button rather than an imitation of one. Previously a
  // `<div role="button" tabIndex={0}>` with hand-rolled Enter/Space
  // handling - functionally similar but strictly worse: any subtle gap
  // between that hand-rolled behavior and what a real button does for
  // free is a real accessibility bug waiting to happen, not a stylistic
  // preference. Matches the pattern FigureGrid's own thumbnail trigger
  // already used. A plain, non-interactive <div> when there's nothing to
  // click - a button implies an action, and there isn't one here.
  const media = isLightbox ? (
    <button
      type="button"
      className="met-figure__media"
      part="media"
      ref={triggerRef as React.RefObject<HTMLButtonElement | null>}
      aria-label="View larger image"
      onClick={() => open(0)}
    >
      {mediaContent}
    </button>
  ) : (
    <div
      className="met-figure__media"
      part="media"
      ref={triggerRef as React.RefObject<HTMLDivElement | null>}
    >
      {mediaContent}
    </div>
  );

  const captionBlock = captionHtml && (
    <figcaption
      className={`met-figure__caption${resolvedAlign ? ` met-figure__caption--${resolvedAlign}` : ""}${captionStyle !== "default" ? ` met-figure__caption--style-${captionStyle}` : ""}`}
      part="caption"
    >
      <RichCaption html={captionHtml} className="met-figure__text" />
    </figcaption>
  );

  return (
    // display:contents - this wrapper carries NO visual/layout meaning of
    // its own, it exists purely so figureStyle's prop-driven
    // custom-property overrides are visible to BOTH the main figure AND
    // the lightbox below (a SIBLING, not a descendant) - see the :host
    // comment in Figure.css.
    <div style={figureStyle}>
      {/* Query container for the @container rules in Figure.css (side,
          float) - deliberately its OWN wrapper, not .met-figure itself
          and not :host. See Figure.css for the full rationale. */}
      <div className="met-figure-container">
        <figure className={className} ref={entranceRef}>
          {isCaptionTop && captionBlock}
          {useLink ? (
            <a className="met-figure__link" href={href}>
              {media}
            </a>
          ) : (
            media
          )}
          {!isCaptionTop && captionBlock}
        </figure>
      </div>

      <Lightbox
        classPrefix="met-figure"
        images={[
          {
            src,
            fullSrc,
            alt: resolvedAlt,
            captionHtml: lightboxCaptionHtml,
            captionAlign: resolvedAlign,
          },
        ]}
        index={index ?? 0}
        isOpen={isOpen}
        isClosing={isClosing}
        onClose={close}
        onNavigate={(i) => goTo(i, 1)}
        restoreFocusRef={triggerRef}
        zoomable={isZoomable}
        maxZoom={maxZoom}
      />
    </div>
  );
}
