import { type CSSProperties, useLayoutEffect } from "react";
import { isSafeUrl } from "../../shared/urlSafety";
import { useEntranceAnimation } from "../../shared/useEntranceAnimation";
import { useImageLoadStatus } from "../../shared/useImageLoadStatus";
import { buildCardStyleVars } from "./cardStyleVars";
import { useCardGridCoordination } from "./useCardGridCoordination";
import { useCardSections } from "./useCardSections";

export type CardProps = {
  image?: string;
  alt?: string;
  decorative?: boolean;
  title?: string;
  subtitle?: string;
  href?: string;
  headingLevel?: "1" | "2" | "3" | "4" | "5" | "6";
  variant?: "inset" | "flush" | "plain";
  background?: string;
  mediaBackground?: string;
  textColor?: string;
  mutedColor?: string;
  accentColor?: string;
  radius?: number;
  shadow?: "none" | "soft" | "medium" | "strong";
  borderWidth?: number;
  borderColor?: string;
  borderOpacity?: number;
  padding?: number;
  contentPadding?: number;
  imageHeight?: number;
  imageRatio?: string;
  imageFit?: "cover" | "contain" | "fill" | "none";
  imagePosition?: string;
  imageRadius?: number;
  loading?: "lazy" | "eager";
  fetchPriority?: "high" | "low" | "auto";
  /** Reuses the shared `AnimationStyle` union verbatim (see useEntranceAnimation.ts) - the task's own illustrative "none|fade-up|fade|zoom-in" list is a subset of it. */
  loadAnimation?: "none" | "fade" | "fade-up" | "fade-scale" | "zoom-in";
  /** Space-separated composable tokens: any of "lift", "zoom", "glow" - e.g. "lift zoom". Matches the library's existing composable hover-effect convention (see propGroups.ts's FRAME_PROP_CONTRACT.hoverEffect). */
  hoverEffect?: string;
  hoverIntensity?: number;
  hoverDuration?: number;
};

/**
 * `shadow`/`imageFit`/`loadAnimation`/`hoverEffect` are `contextDependent`
 * on `card.contract.ts` - their built-in fallback depends on `variant`,
 * so `defineMetElement`'s generic runtime-default auto-fill deliberately
 * skips them (see componentContract.ts's own comment on `contextDependent`);
 * this component resolves them itself, the same `explicit ??
 * runtimeDefaults?.x ?? variantDefault` chain Figure.tsx uses for its own
 * `lightbox`/`captionAlign`.
 */
const VARIANT_BUILTIN_DEFAULTS: Record<
  "inset" | "flush" | "plain",
  {
    imageFit: "cover" | "contain" | "fill" | "none";
    loadAnimation: "none" | "fade" | "fade-up" | "fade-scale" | "zoom-in";
    hoverEffect: string;
  }
> = {
  flush: { imageFit: "fill", loadAnimation: "none", hoverEffect: "none" },
  inset: { imageFit: "cover", loadAnimation: "none", hoverEffect: "none" },
  plain: { imageFit: "cover", loadAnimation: "none", hoverEffect: "none" },
};

const HEADING_TAGS = {
  "1": "h1",
  "2": "h2",
  "3": "h3",
  "4": "h4",
  "5": "h5",
  "6": "h6",
} as const;

/**
 * `<met-card>`'s Shadow-DOM rendering. Structural layout (`:host`'s own
 * `display: grid; grid-template-rows: subgrid`) is entirely CSS
 * (Card.css) - this component only computes structural STATE (section
 * count via `useCardSections`, the grid-broadcast row-span/media-track
 * signal via `useCardGridCoordination`, stagger delay), never measures
 * pixels or heights (see the approved plan's "no JS height measurement"
 * requirement).
 *
 * Media+header are wrapped in a single nested-subgrid `<a part="header-link">`
 * only when `href` is set (see Card.css's `[part="header-link"]` rule and
 * the Phase 0 spike this mirrors) - the default/no-href case renders media
 * and header as plain top-level siblings, so a card's own sections may
 * still hold their own independent interactive content without any risk
 * of nested `<a>`/interactive-in-interactive markup.
 */
export function Card({
  image,
  alt,
  decorative,
  title,
  subtitle,
  href,
  headingLevel = "3",
  variant = "plain",
  background,
  mediaBackground,
  textColor,
  mutedColor,
  accentColor,
  radius,
  shadow,
  borderWidth,
  borderColor,
  borderOpacity,
  padding,
  contentPadding,
  imageHeight,
  imageRatio,
  imageFit,
  imagePosition,
  imageRadius,
  loading = "lazy",
  fetchPriority,
  loadAnimation,
  hoverEffect,
  hoverIntensity,
  hoverDuration,
  container,
  runtimeDefaults,
}: CardProps & {
  container?: ShadowRoot;
  runtimeDefaults?: {
    imageFit?: CardProps["imageFit"];
    loadAnimation?: CardProps["loadAnimation"];
    hoverEffect?: string;
  };
}) {
  const variantDefaults = VARIANT_BUILTIN_DEFAULTS[variant];
  const resolvedImageFit =
    imageFit ?? runtimeDefaults?.imageFit ?? variantDefaults.imageFit;
  const resolvedLoadAnimation =
    loadAnimation ??
    runtimeDefaults?.loadAnimation ??
    variantDefaults.loadAnimation;
  const resolvedHoverEffect =
    hoverEffect ?? runtimeDefaults?.hoverEffect ?? variantDefaults.hoverEffect;
  const host =
    container?.host instanceof HTMLElement ? container.host : undefined;

  // `hoverEffect` is contextDependent (its built-in default depends on
  // `variant`), so its RESOLVED value isn't necessarily what's reflected
  // on the host's own `hover-effect` attribute (defineMetElement only
  // reflects the raw prop as authored, never a component-internal
  // fallback). `:host:hover`'s own CSS transform needs to read the
  // resolved value, so it's written here as a dedicated, internal data
  // attribute directly on the host - the same "component writes a real
  // attribute onto its own host in an effect" pattern Reference.tsx uses
  // for its `role="listitem"`.
  useLayoutEffect(() => {
    if (!host) return;
    host.setAttribute("data-resolved-hover-effect", resolvedHoverEffect);
    return () => {
      host.removeAttribute("data-resolved-hover-effect");
    };
  }, [host, resolvedHoverEffect]);

  // Called BEFORE useCardSections below, and both use useLayoutEffect -
  // this attaches the order-change listener before useCardSections's own
  // layout effect dispatches this card's structure-change (which the
  // parent grid may reply to synchronously, in the same event-dispatch
  // call). Layout effects run in hook-call order within one component,
  // so this ordering is what makes the very first synchronous round trip
  // land on an already-listening card instead of racing past it.
  const {
    rowSpan: broadcastRowSpan,
    hasMedia: broadcastHasMedia,
    staggerDelay,
  } = useCardGridCoordination(host);
  const sections = useCardSections(container);

  const {
    status: imgStatus,
    setStatus: setImgStatus,
    imgRef,
  } = useImageLoadStatus(image);

  const entranceRef = useEntranceAnimation<HTMLDivElement>(
    resolvedLoadAnimation,
    staggerDelay,
  );

  // See Figure.tsx's own identical pattern/comment - an unsafe href is
  // treated as though it were never given at all, not rendered as a
  // dead/broken link.
  const safeHref = href && isSafeUrl(href, false) ? href : undefined;
  if (href && !safeHref) {
    console.error(
      `<met-card>: href="${href}" was dropped - unsafe URL scheme.`,
    );
  }

  const ownHasMedia = Boolean(image);
  // Standalone (no <met-card-grid> ancestor): fall back to this card's
  // own structural facts rather than an undefined broadcast value.
  const hasMedia = broadcastHasMedia ?? ownHasMedia;
  const rowSpan = broadcastRowSpan ?? (hasMedia ? 2 : 1) + sections.length;

  const style = {
    // `display: "contents"` is load-bearing, not cosmetic: this wrapper
    // must generate no box of its own, so its children (media/header
    // link, header, sections) become the ACTUAL top-level rendered nodes
    // that participate in :host's own `grid-template-rows: subgrid` -
    // exactly what the Phase 0 spike proved works. A `display:contents`
    // element still participates in ordinary CSS inheritance, so the
    // custom properties set here still cascade into its children even
    // though it generates no box itself. `variant` is read directly off
    // the host element via `:host([variant="..."])` in Card.css (it's
    // already a real reflected HTML attribute via the contract);
    // `hover-effect`'s RESOLVED value (see `data-resolved-hover-effect`
    // above) is contextDependent, so it's written explicitly instead.
    display: "contents",
    ...buildCardStyleVars({
      background,
      mediaBackground,
      textColor,
      mutedColor,
      accentColor,
      radius,
      shadow,
      borderWidth,
      borderColor,
      borderOpacity,
      padding,
      contentPadding,
      imageHeight,
      imageRadius,
      hoverIntensity,
      hoverDuration,
    }),
    "--met-card-row-span": rowSpan,
  } as CSSProperties;

  const HeadingTag = HEADING_TAGS[headingLevel];

  const resolvedAlt = decorative ? "" : (alt ?? "");
  if (image && !decorative && !alt) {
    console.warn(
      "<met-card>: image has no alt text and is not marked decorative.",
    );
  }

  const mediaEl = hasMedia ? (
    <div
      className="met-card__media"
      part="media"
      data-status={ownHasMedia ? imgStatus : "empty"}
    >
      {ownHasMedia ? (
        <>
          <img
            ref={imgRef}
            className="met-card__image"
            part="image"
            src={image}
            alt={resolvedAlt}
            loading={loading}
            fetchPriority={fetchPriority}
            style={{
              objectFit: resolvedImageFit,
              objectPosition: imagePosition,
              aspectRatio: imageRatio,
            }}
            onLoad={() => setImgStatus("loaded")}
            onError={() => setImgStatus("error")}
          />
          {imgStatus === "error" ? (
            <div className="met-card__image-error" role="alert">
              Image failed to load
            </div>
          ) : null}
        </>
      ) : null}
    </div>
  ) : null;

  const headerEl = (
    <div className="met-card__header" part="header">
      <HeadingTag className="met-card__title" part="title">
        {title}
      </HeadingTag>
      {subtitle ? (
        <p className="met-card__subtitle" part="subtitle">
          {subtitle}
        </p>
      ) : null}
    </div>
  );

  return (
    <div ref={entranceRef} className="met-card" style={style}>
      {safeHref ? (
        <a className="met-card__header-link" part="header-link" href={safeHref}>
          {mediaEl}
          {headerEl}
        </a>
      ) : (
        <>
          {mediaEl}
          {headerEl}
        </>
      )}
      <div className="met-card__sections" part="sections">
        {sections.map((section) => (
          <div
            className="met-card__section"
            part="section"
            key={section.slotName}
          >
            <slot name={section.slotName} />
          </div>
        ))}
      </div>
    </div>
  );
}
