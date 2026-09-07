import { useRef } from "react";
import { makeVarSetter } from "../../shared/cssVars";
import baseStyles from "../../shared/figure-base.css?inline";
import type { FrameProps } from "../../shared/frameProps";
import { buildFrameStyleVars } from "../../shared/frameStyleVars";
import { Search } from "../../shared/icons";
import { Lightbox } from "../../shared/Lightbox";
import { addKnownModifier, parseModifiers } from "../../shared/modifiers";
import { RichCaption } from "../../shared/RichCaption";
import { mightContainMath, useCaptionHtml } from "../../shared/useCaptionHtml";
import { useEntranceAnimation } from "../../shared/useEntranceAnimation";
import { useImageLoadStatus } from "../../shared/useImageLoadStatus";
import { useLightboxState } from "../../shared/useLightboxState";
import { useMathPreload } from "../../shared/useMathPreload";
import styles from "./Figure.css?inline";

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
  src: string;
  alt?: string;
  title?: string;
  caption?: string;
  width?: number;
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
  lightboxCaption?: string;
  // A real boolean alternative to the lightboxCaption="false" string
  // convention above, now that bare-presence boolean attributes
  // (<met-figure hide-lightbox-caption>) work via the DokuWiki authoring
  // layer (see PROJECT_PLAN.md §5 Phase 1) - no longer meaningfully more
  // awkward to write than a string sentinel. Both forms are checked and
  // either hides the lightbox caption; lightboxCaption="false" keeps
  // working unchanged for anything already written that way.
  hideLightboxCaption?: boolean;
  href?: string;
  // Optional separate, higher-resolution image shown ONLY in the
  // lightbox - lets the on-page thumbnail stay a small/optimized asset
  // (fast page load) while the lightbox shows the real full-size
  // original. Only meaningful together with clickAction="lightbox"; has
  // no effect otherwise, since there's no lightbox to show it in. Falls
  // back to `src` when omitted - existing usage is unaffected.
  fullSrc?: string;

  // --- Discoverable alternatives to modifiers="..." tokens (Phase 2b) ---
  // Each of these is purely additive - see shared/frameProps.ts's own
  // header comment for the full rationale. `modifiers` keeps working
  // completely unchanged for any already-published content using it.

  // Object-fit/sizing behavior - the modifiers="natural"/"fit" tokens.
  fit?: "natural" | "fit";
  // Page-flow positioning - the modifiers="float-left"/"float-right"/
  // "side"/"full-bleed" tokens. Figure-only: FigureGrid has no
  // equivalent (a whole grid floating alongside text isn't a supported
  // layout there).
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
  hideLightboxCaption = false,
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
  clickAction = "none",
  zoomPan = false,
  maxZoom,
}: FigureProps) {
  const applied = parseModifiers(modifiers, KNOWN_MODIFIERS, "met-figure");
  // Discoverable-prop alternatives to modifiers="..." tokens (Phase 2b) -
  // purely additive to whatever the modifiers string already produced,
  // see FigureProps' own doc comments for the full rationale.
  if (fit) addKnownModifier(applied, fit, KNOWN_MODIFIERS, "met-figure", "fit");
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
  const isLightbox = clickAction === "lightbox";
  const isCaptionTop = applied.has("caption-top");
  const resolvedAlign =
    captionAlign ?? (applied.has("center-text") ? "center" : undefined);

  // <a href> and the lightbox's own click handler would nest two
  // interactive elements inside one another, which is invalid and
  // confusing. clickAction="lightbox" wins; href is silently dropped and
  // flagged.
  const useLink = !!href && !isLightbox;
  if (href && isLightbox) {
    console.warn(
      '<met-figure>: "href" is ignored when clickAction="lightbox" is set - the two are mutually exclusive interactions.',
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

  // See the lightboxCaption prop doc above. "false" (the literal string)
  // hides the lightbox caption entirely.
  const lightboxDisabled = lightboxCaption === "false" || hideLightboxCaption;
  const lightboxOverrideActive =
    lightboxCaption !== undefined || hideLightboxCaption;
  const lightboxOverrideHtml = useCaptionHtml(
    lightboxDisabled ? "" : title,
    lightboxDisabled ? "" : (lightboxCaption ?? caption),
    captionStyle,
  );
  const lightboxCaptionHtml = lightboxOverrideActive
    ? lightboxOverrideHtml
    : captionHtml;

  const mediaContent = (
    <>
      {imgStatus === "error" ? (
        <div className="met-figure__error" role="alert">
          Image failed to load: {src || "(no src given)"}
        </div>
      ) : (
        <img
          ref={imgRef}
          className={`met-figure__img${imgStatus === "loading" ? " met-figure__img--loading" : ""}`}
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
        portalStyleKey="figure"
        portalCss={baseStyles + styles}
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
        zoomPan={zoomPan}
        maxZoom={maxZoom}
        styleVars={figureStyle}
      />
    </div>
  );
}
