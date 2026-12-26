import type { Ref } from "react";
import { captionClassName } from "../../shared/captionClassName";
import { ImageBadge, type ImageBadgeProps } from "../../shared/ImageBadge";
import { Search } from "../../shared/icons/react";
import { ResponsiveImage } from "../../shared/ResponsiveImage";
import { RichCaption } from "../../shared/RichCaption";
import {
  type ResponsiveSource,
  resolveSizes,
} from "../../shared/responsiveImage";

/**
 * The presentational half of Figure - everything about turning already-
 * resolved values into markup, with no hooks, no event dispatching, and
 * no knowledge of whether it's rendering a standalone `<met-figure>` or
 * (once FigureGrid's own slotted-composition/legacy-adapter phases land)
 * a FigureGrid item. `Figure.tsx` (the "smart" half) owns every hook -
 * resolving props, image-load/intrinsic-size state, entrance animation,
 * caption/attribution HTML, and the actual lightbox instance/event
 * dispatching - and passes the results down here. This split exists
 * specifically so FigureGrid's future legacy `images` data-item path can
 * reuse this exact rendering without a second, drifting copy of it
 * (design.md's "FigureCore should be usable by: standalone Figure custom
 * element, legacy FigureGrid data item compatibility path, without
 * duplicating implementation").
 *
 * Deliberately does NOT render the `<Lightbox>` itself - that's owned by
 * whichever caller decides where opening this Figure's media should
 * actually go (Figure.tsx's own standalone lightbox instance today; a
 * FigureGrid's single shared gallery lightbox once request-open
 * interception is wired up - see shared/figureEvents.ts). `onOpen` is
 * this component's only interactive hook, called on click regardless of
 * what "open" ends up meaning to the caller.
 */
export type FigureCoreProps = {
  className: string;
  entranceRef: Ref<HTMLElement>;

  isLightbox: boolean;
  useLink: boolean;
  href?: string;
  triggerRef: Ref<HTMLElement>;
  onOpen: () => void;

  imgRef: Ref<HTMLImageElement>;
  imgStatus: "loading" | "loaded" | "error";
  imgHasNoIntrinsicSize: boolean;
  onImgLoad: () => void;
  onImgError: () => void;
  src: string;
  alt: string;
  /** HTML `width`: the display size (shared/imageDimensions.ts), not the file's. */
  width?: number;
  /** HTML `height`, proportional to `width` at the file's own ratio. */
  height?: number;
  /** A CSS width for the image in px (fit="original" with server candidates): the file's intrinsic width. */
  pixelWidth?: number;
  srcset?: string;
  sizes?: string;
  /** Modern-format `<source>`s read from the server-rendered fallback. */
  sources?: ResponsiveSource[];
  fetchPriority?: "high" | "low" | "auto";

  badge: ImageBadgeProps;
  isCaptionTop: boolean;
  captionHtml: string;
  hasBodyCaption: boolean;
  attributionHtml: string;
  resolvedAlign: "left" | "center" | "right" | "justify";
  captionStyle: string;
  captionTextWrap: string;
  captionJustify?: "responsive" | "always";
};

export function FigureCore({
  className,
  entranceRef,
  isLightbox,
  useLink,
  href,
  triggerRef,
  onOpen,
  imgRef,
  imgStatus,
  imgHasNoIntrinsicSize,
  onImgLoad,
  onImgError,
  src,
  alt,
  width,
  pixelWidth,
  height,
  srcset,
  sizes,
  sources,
  fetchPriority,
  badge,
  isCaptionTop,
  captionHtml,
  hasBodyCaption,
  attributionHtml,
  resolvedAlign,
  captionStyle,
  captionTextWrap,
  captionJustify,
}: FigureCoreProps) {
  // Source removal is synchronous; the load-status effect may still report
  // the previous image for this render. Never emit an empty image URL.
  const hasSource = src.trim() !== "";
  const lazy = fetchPriority !== "high";
  const resolvedSizes = resolveSizes(sizes, lazy);
  const mediaContent = (
    <>
      {!hasSource || imgStatus === "error" ? (
        <div className="met-figure__error" role="alert">
          Image failed to load: {src || "(no src given)"}
        </div>
      ) : (
        <ResponsiveImage sources={sources} sizes={resolvedSizes}>
          <img
            ref={imgRef}
            className={`met-figure__img${imgStatus === "loading" ? " met-figure__img--loading" : ""}${imgHasNoIntrinsicSize ? " met-figure__img--fill-intrinsic" : ""}`}
            part="image"
            src={src}
            width={width}
            height={height}
            srcSet={srcset}
            sizes={resolvedSizes}
            style={pixelWidth ? { width: `${pixelWidth}px` } : undefined}
            fetchPriority={fetchPriority}
            alt={alt}
            // Lazy unless the author marked this image as a priority: every
            // figure used to start downloading its image the moment its
            // component upgraded, all at once, competing with the page's
            // largest above-the-fold image. Native lazy loading works inside
            // shadow roots in every current engine; an image already in or
            // near the viewport still loads immediately (and the plugin's
            // server-rendered fallback image has usually fetched it first).
            loading={lazy ? "lazy" : "eager"}
            decoding="async"
            onLoad={onImgLoad}
            onError={onImgError}
          />
        </ResponsiveImage>
      )}
      {hasSource && imgStatus !== "error" && <ImageBadge {...badge} />}
      {isLightbox && hasSource && imgStatus !== "error" && (
        <span className="met-figure__zoom-hint">
          <Search size={18} strokeWidth={2} aria-hidden="true" />
        </span>
      )}
    </>
  );

  // A real <button> when lightbox-interactive - natively focusable and
  // keyboard-operable, correctly announced by assistive tech, rather than
  // a hand-rolled `<div role="button">`. A plain <div> otherwise, since a
  // button implies an action that isn't there.
  const canOpenLightbox = isLightbox && hasSource;
  const media = canOpenLightbox ? (
    <button
      type="button"
      className="met-figure__media"
      part="media"
      ref={triggerRef as Ref<HTMLButtonElement>}
      // Names the image too: a button's `aria-label` replaces its content,
      // so a bare "View larger image" kept the picture's alternative text
      // from every screen reader.
      // The badge is part of that content too.
      aria-label={["View larger image", alt, badge.text]
        .filter(Boolean)
        .join(": ")}
      onClick={onOpen}
    >
      {mediaContent}
    </button>
  ) : (
    <div
      className="met-figure__media"
      part="media"
      ref={triggerRef as Ref<HTMLDivElement>}
    >
      {mediaContent}
    </div>
  );

  const captionBlock = (captionHtml || attributionHtml || hasBodyCaption) && (
    <figcaption
      className={captionClassName("met-figure__caption", {
        align: resolvedAlign,
        style: captionStyle,
        wrap: captionTextWrap,
        justify: captionJustify,
      })}
      part="caption"
    >
      {hasBodyCaption ? (
        // Keep the title and real light-DOM body caption in one inline
        // text wrapper, matching the existing attribute-caption layout
        // ("Figure 1: caption..."). The slot stays live, so nested
        // <met-cite>/<met-xref> elements retain their own behavior.
        <span className="met-figure__text met-figure__text--body">
          {captionHtml && (
            <>
              <RichCaption
                html={captionHtml}
                className="met-figure__body-title"
              />
              {captionStyle === "badge" || captionStyle === "eyebrow"
                ? " "
                : ": "}
            </>
          )}
          <slot name="caption" />
        </span>
      ) : (
        captionHtml && (
          <RichCaption html={captionHtml} className="met-figure__text" />
        )
      )}
      {attributionHtml && (
        <RichCaption
          html={attributionHtml}
          as="div"
          className="met-figure__attribution"
        />
      )}
    </figcaption>
  );

  return (
    // The @container query root for side/float layouts (Figure.css) -
    // deliberately its own wrapper, not .met-figure or :host. The
    // caller (Figure.tsx) wraps this in its own style-var-carrying div,
    // a sibling of the Lightbox it also renders - see that file's own
    // comment on why that split matters.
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
  );
}
