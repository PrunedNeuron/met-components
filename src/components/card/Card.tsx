import { type CSSProperties, useLayoutEffect, useMemo } from "react";
import { cardContract } from "../../contracts/card.contract";
import { isInjectedProp } from "../../shared/injectedProps";
import { ResponsiveImage } from "../../shared/ResponsiveImage";
import { readFallbackImage, resolveSizes } from "../../shared/responsiveImage";
import { adoptIntoShadowRoot, getSheet } from "../../shared/stylesheets";
import { isSafeUrl } from "../../shared/urlSafety";
import { useDiagnostic } from "../../shared/useDiagnostic";
import {
  ANIMATION_STYLES,
  useEntranceAnimation,
} from "../../shared/useEntranceAnimation";
import { useImageLoadStatus } from "../../shared/useImageLoadStatus";
import { buildCardStyleVars } from "./cardStyleVars";
import { useCardGridCoordination } from "./useCardGridCoordination";
import { useCardSections } from "./useCardSections";
import { useStretchMarker } from "./useStretchMarker";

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
  titleSize?: string;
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
  appearance?: "filled" | "outlined" | "elevated" | "flat" | "minimal";
  density?: "compact" | "normal" | "comfortable";
  textAlign?: "start" | "center" | "end";
  clickable?: boolean;
  layout?: "vertical" | "horizontal" | "auto";
  mediaPosition?: "top" | "bottom" | "start" | "end" | "overlay" | "background";
  mediaWidth?: string;
  preset?:
    | "editorial"
    | "profile"
    | "publication"
    | "project"
    | "media"
    | "feature"
    | "stat";
  badge?: string;
  /** `none` leaves the card out of its grid's JSON-LD list (DokuWiki plugin). */
  schema?: "auto" | "none";
  span?: number;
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

const APPEARANCES: readonly string[] = [
  "filled",
  "outlined",
  "elevated",
  "flat",
  "minimal",
];
/**
 * A clickable card's stretched link covers the whole card. Interactive
 * content in its sections (light DOM, out of reach of the card's shadow
 * styles) is lifted above the cover so it stays usable, while plain text
 * follows the card link. Zero specificity: any author `position` wins.
 * Adopted into the card's own root (the document, or the shadow root
 * that holds the card) only once a card is actually clickable.
 */
const CLICKABLE_CSS = `:where(${cardContract.tag}[data-clickable]) :where(a[href], button, input, select, textarea, summary, label, iframe, video[controls], audio[controls], [tabindex]:not([tabindex="-1"]), [contenteditable]:not([contenteditable="false"])) { position: relative; z-index: 1; }`;

const DENSITIES: readonly string[] = ["compact", "normal", "comfortable"];
const TEXT_ALIGNS: readonly string[] = ["start", "center", "end"];

function setOptionalAttr(
  host: HTMLElement,
  name: string,
  value: string | undefined,
) {
  if (value === undefined) host.removeAttribute(name);
  else host.setAttribute(name, value);
}

type AxisValues = Pick<
  CardProps,
  | "appearance"
  | "density"
  | "textAlign"
  | "clickable"
  | "layout"
  | "mediaPosition"
  | "mediaWidth"
>;

/** Documented bundles (card.contract.ts `preset`); an explicit prop always wins. */
const PRESETS: Record<string, AxisValues> = {
  editorial: { appearance: "minimal", density: "comfortable" },
  profile: { appearance: "outlined", textAlign: "center" },
  publication: {
    appearance: "outlined",
    density: "compact",
    mediaPosition: "start",
    mediaWidth: "22%",
  },
  project: { appearance: "elevated", clickable: true },
  media: { appearance: "flat", mediaPosition: "overlay" },
  feature: {
    appearance: "elevated",
    density: "comfortable",
    layout: "auto",
    mediaWidth: "45%",
  },
  stat: { appearance: "outlined", density: "comfortable", textAlign: "center" },
};

const LAYOUTS: readonly string[] = ["vertical", "horizontal", "auto"];
const MEDIA_POSITIONS: readonly string[] = [
  "top",
  "bottom",
  "start",
  "end",
  "overlay",
  "background",
];
// A CSS length/percentage only - anything else (a stray `;`, `url()`, a
// custom-property reference) is dropped rather than written to a style.
const SAFE_LENGTH = /^\d*\.?\d+(px|rem|em|%|ch|vw|cqw)?$/;

type Orientation = {
  /** Always set in stretch mode; the base (and, for `auto`, narrow) arrangement. */
  narrow: string | undefined;
  /** Only for `layout=auto`: the arrangement once the card is wide enough. */
  wide: string | undefined;
};

/**
 * Collapses `layout` x `media-position` into the one arrangement name Card.css
 * keys on: `col-top|col-bottom` (media above/below the text), `row-start|
 * row-end` (media beside it), `overlay|background` (media behind it). Only
 * `layout=auto` has a second, wider arrangement. `start`/`end` mean "beside"
 * for fixed layouts and "beside when wide, above/below when narrow" for auto;
 * `overlay`/`background` ignore `layout`.
 */
function resolveOrientation(layout: string, position: string): Orientation {
  if (position === "overlay" || position === "background") {
    return { narrow: position, wide: undefined };
  }
  const after = position === "bottom" || position === "end";
  const beside = after ? "row-end" : "row-start";
  const stacked = after ? "col-bottom" : "col-top";
  if (layout === "auto") return { narrow: stacked, wide: beside };
  if (layout === "horizontal") return { narrow: beside, wide: undefined };
  // vertical: top/bottom stack; start/end are explicitly beside.
  return {
    narrow: position === "start" || position === "end" ? beside : stacked,
    wide: undefined,
  };
}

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
  titleSize,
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
  appearance: appearanceProp,
  density: densityProp,
  textAlign: textAlignProp,
  clickable: clickableProp,
  layout: layoutProp,
  mediaPosition: mediaPositionProp,
  mediaWidth: mediaWidthProp,
  preset,
  badge,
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
  const host =
    container?.host instanceof HTMLElement ? container.host : undefined;
  const presetValues: AxisValues =
    (preset && Object.hasOwn(PRESETS, preset) && PRESETS[preset]) || {};
  // Authored value > preset > site / card-defaults value > built-in: a
  // value the site configuration or the grid's card-defaults injected
  // (shared/injectedProps.ts) yields to the preset the author chose.
  const axis = <K extends keyof AxisValues>(
    key: K,
    value: AxisValues[K],
  ): AxisValues[K] =>
    value !== undefined &&
    presetValues[key] !== undefined &&
    host !== undefined &&
    isInjectedProp(host, key, value)
      ? presetValues[key]
      : (value ?? presetValues[key]);
  const appearance = axis("appearance", appearanceProp) ?? "filled";
  const density = axis("density", densityProp) ?? "normal";
  const textAlign = axis("textAlign", textAlignProp);
  const clickable = axis("clickable", clickableProp) ?? false;
  const layout = axis("layout", layoutProp) ?? "vertical";
  const mediaPosition = axis("mediaPosition", mediaPositionProp) ?? "top";
  const mediaWidth = axis("mediaWidth", mediaWidthProp);

  // A malformed/unrecognized enum-shaped attribute value (parseAttributeValue
  // never validates against the contract's own `values` list - see
  // propCoercion.ts) must not crash render; fall back to "plain" rather
  // than indexing this map with `undefined`.
  const variantDefaults =
    VARIANT_BUILTIN_DEFAULTS[variant] ?? VARIANT_BUILTIN_DEFAULTS.plain;
  const resolvedImageFit =
    imageFit ?? runtimeDefaults?.imageFit ?? variantDefaults.imageFit;
  // Same malformed-enum-attribute concern as `variant` above -
  // `loadAnimation` reaches useEntranceAnimation() below, which would
  // throw (`PRESETS[style]` is `undefined` for an unrecognized style)
  // rather than crash render, this falls back to "none" - genuinely no
  // animation, the same behavior an author who wrote nothing at all gets.
  const rawLoadAnimation =
    loadAnimation ??
    runtimeDefaults?.loadAnimation ??
    variantDefaults.loadAnimation;
  const resolvedLoadAnimation = ANIMATION_STYLES.includes(rawLoadAnimation)
    ? rawLoadAnimation
    : "none";
  const resolvedHoverEffect =
    hoverEffect ?? runtimeDefaults?.hoverEffect ?? variantDefaults.hoverEffect;
  // The server's candidates for THIS image (see responsiveImage.ts); a card
  // had no srcset at all before the plugin wrote them.
  const serverImage = useMemo(
    () => readFallbackImage(host, image ?? ""),
    [host, image],
  );

  // Called BEFORE useCardSections below, and both use useLayoutEffect -
  // this attaches the order-change listener before useCardSections's own
  // layout effect dispatches this card's structure-change (which the
  // parent grid may reply to synchronously, in the same event-dispatch
  // call). Layout effects run in hook-call order within one component,
  // so this ordering is what makes the very first synchronous round trip
  // land on an already-listening card instead of racing past it.
  // Anything other than the default vertical/top card lays out its own
  // content (see Card.css "Stretch mode"): it cannot share subgrid row
  // tracks because its media/header/sections are not a plain vertical
  // stack.
  const resolvedLayout = LAYOUTS.includes(layout) ? layout : "vertical";
  const resolvedMediaPosition = MEDIA_POSITIONS.includes(mediaPosition)
    ? mediaPosition
    : "top";
  const stretch =
    resolvedLayout !== "vertical" || resolvedMediaPosition !== "top";
  const orient = resolveOrientation(resolvedLayout, resolvedMediaPosition);
  useStretchMarker(host, stretch ? resolvedLayout : undefined);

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

  // useEntranceAnimation's ref is normally attached via JSX `ref={...}` on
  // a rendered element - but the only element this component's own JSX
  // fully wraps everything in is a `display: contents` div (see below),
  // which generates no box at all: opacity/transform have no visible
  // target, and IntersectionObserver can never observe a real
  // intersection rectangle for it. The actual visual "card" box is
  // :host itself (Card.css's `:host` rule owns the surface/shadow/
  // radius), which isn't part of this component's own render tree at
  // all (it's the shadow host, one level outside the shadow root) - so
  // it is passed as the hook's explicit target.
  useEntranceAnimation<HTMLElement>(
    resolvedLoadAnimation,
    staggerDelay,
    host ?? null,
  );

  // See Figure.tsx's own identical pattern/comment - an unsafe href is
  // treated as though it were never given at all, not rendered as a
  // dead/broken link.
  const safeHref = href && isSafeUrl(href, false) ? href : undefined;
  useDiagnostic(
    "error",
    href &&
      !safeHref &&
      `<met-card>: href="${href}" was dropped - unsafe URL scheme.`,
  );

  const ownHasMedia = Boolean(image);
  // The header link renders only when it has an accessible name: a title,
  // a subtitle or this card's own image with real alt text. A grid-reserved
  // empty media track or a decorative image is not a name, and a focusable
  // `<a>` without one is a WCAG defect. `clickable` keys on the same flag,
  // so a card is never marked clickable without a link to stretch.
  const headerLinkRenders =
    Boolean(safeHref) &&
    (Boolean(title) ||
      Boolean(subtitle) ||
      (ownHasMedia && !decorative && Boolean(alt)));
  // This card's own media (an authored `image`) always renders,
  // regardless of what the grid broadcasts - a grid-wide "no track"
  // signal must never be able to mask a card's own real content (a real
  // bug: mediaTrack="always"/"auto" both already imply this card's own
  // image counts, but nothing here should DEPEND on that agreement to
  // stay safe). The broadcast value only ever *adds* an empty placeholder
  // track for a media-less card sharing a row with one that does have
  // media - it can never subtract this card's own.
  // A stretch card has no shared media track to reserve.
  const hasMedia = stretch
    ? ownHasMedia
    : ownHasMedia || Boolean(broadcastHasMedia);
  const rowSpan = broadcastRowSpan ?? (hasMedia ? 2 : 1) + sections.length;
  // The nested-subgrid header-link wrapper only ever contributes a media
  // track when one is actually reserved - spanning 2 unconditionally
  // would consume a row the grid never allocated for a media-less card,
  // pushing every section below it into the wrong shared track.
  const headerLinkSpan = hasMedia ? 2 : 1;

  // Custom properties `:host`'s own CSS reads (--met-card-row-span, the
  // override-var pattern's inputs, the resolved variant/hover-effect
  // selectors) MUST be written onto the host element itself - a property
  // set on a descendant inside the shadow tree never flows back UP to an
  // ancestor (:host), even though it does flow further down to that
  // descendant's own children. Written imperatively (not via a `style`
  // prop on any rendered JSX) for the same reason `entranceRef` above is:
  // the host isn't part of this component's own render tree. Also covers
  // `variant`'s resolved value (see `data-resolved-variant` below):
  // `defineMetElement`'s runtime-default auto-fill injects a
  // `configurableDefault` prop straight into React's props object,
  // bypassing the property setter that would otherwise reflect it to the
  // host's `variant` attribute - so the ATTRIBUTE `:host([variant=...])`
  // selects on can silently disagree with the value actually in effect.
  // The grid's row-span broadcasts change only these two, so they have
  // their own effect: the appearance effect below never re-runs for them.
  useLayoutEffect(() => {
    if (!host) return;
    host.style.setProperty("--met-card-row-span", String(rowSpan));
    host.style.setProperty(
      "--met-card-header-link-span",
      String(headerLinkSpan),
    );
    return () => {
      host.style.removeProperty("--met-card-row-span");
      host.style.removeProperty("--met-card-header-link-span");
    };
  }, [host, rowSpan, headerLinkSpan]);

  useLayoutEffect(() => {
    if (!host) return;
    const vars = {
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
        titleSize,
        imageHeight,
        imageRadius,
        hoverIntensity,
        hoverDuration,
      }),
    };
    for (const [name, value] of Object.entries(vars)) {
      if (value === undefined) continue;
      host.style.setProperty(name, String(value));
    }
    host.setAttribute("data-resolved-hover-effect", resolvedHoverEffect);
    host.setAttribute("data-resolved-variant", variant);
    setOptionalAttr(
      host,
      "data-resolved-preset",
      preset && Object.hasOwn(PRESETS, preset) ? preset : undefined,
    );
    setOptionalAttr(host, "data-has-badge", badge ? "" : undefined);
    // Written only from a valid `media-width`; an author's own inline
    // `--met-card-media-width` is left alone.
    const ownMediaWidth =
      mediaWidth && SAFE_LENGTH.test(mediaWidth.trim())
        ? mediaWidth.trim()
        : undefined;
    if (ownMediaWidth) {
      host.style.setProperty("--met-card-media-width", ownMediaWidth);
    }
    // Unknown enum values (never validated at the element boundary) and the
    // defaults write no attribute at all, so the unmodified card has no CSS
    // surface beyond today's.
    setOptionalAttr(
      host,
      "data-resolved-appearance",
      APPEARANCES.includes(appearance) && appearance !== "filled"
        ? appearance
        : undefined,
    );
    setOptionalAttr(
      host,
      "data-resolved-density",
      DENSITIES.includes(density) && density !== "normal" ? density : undefined,
    );
    setOptionalAttr(
      host,
      "data-resolved-text-align",
      TEXT_ALIGNS.includes(textAlign as string) ? textAlign : undefined,
    );
    const isClickable = clickable && headerLinkRenders;
    if (isClickable) {
      adoptIntoShadowRoot(host, getSheet("card-clickable", CLICKABLE_CSS));
    }
    setOptionalAttr(host, "data-clickable", isClickable ? "" : undefined);
    return () => {
      host.removeAttribute("data-resolved-preset");
      host.removeAttribute("data-has-badge");
      if (
        ownMediaWidth &&
        host.style.getPropertyValue("--met-card-media-width") === ownMediaWidth
      ) {
        host.style.removeProperty("--met-card-media-width");
      }
      host.removeAttribute("data-resolved-appearance");
      host.removeAttribute("data-resolved-density");
      host.removeAttribute("data-resolved-text-align");
      host.removeAttribute("data-clickable");
      for (const name of Object.keys(vars)) {
        host.style.removeProperty(name);
      }
      host.removeAttribute("data-resolved-hover-effect");
      host.removeAttribute("data-resolved-variant");
    };
  }, [
    host,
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
    titleSize,
    imageHeight,
    imageRadius,
    hoverIntensity,
    hoverDuration,
    resolvedHoverEffect,
    variant,
    appearance,
    density,
    textAlign,
    clickable,
    headerLinkRenders,
    mediaWidth,
    preset,
    badge,
  ]);

  // Malformed/unrecognized `heading-level` (see the variant fallback's
  // own comment on why this can't be trusted to always be one of the
  // contract's declared enum values) falls back to level 3 rather than
  // indexing this map with `undefined` and crashing render.
  const HeadingTag = HEADING_TAGS[headingLevel] ?? HEADING_TAGS["3"];

  const resolvedAlt = decorative ? "" : (alt ?? "");
  useDiagnostic(
    "warn",
    !!image &&
      !decorative &&
      !alt &&
      "<met-card>: image has no alt text and is not marked decorative.",
  );

  // `imageRatio` describes the MEDIA BOX's own ratio, not the <img>'s -
  // an <img> already stretched to `width:100%; height:100%` inside a
  // box whose own height is otherwise fixed (Card.css's default
  // `--met-card-image-height`) has both dimensions definite, so CSS
  // `aspect-ratio` on the image itself can never have any layout effect
  // at all. When an explicit ratio is given and no explicit imageHeight
  // overrides it, the media box's own fixed-height default is relaxed
  // (`height: auto`) so the ratio actually governs its size; an explicit
  // `imageHeight` always wins over `imageRatio` (matches ordinary CSS
  // `aspect-ratio` + explicit `height` precedence).
  const mediaBoxStyle: CSSProperties = {};
  if (imageRatio) {
    mediaBoxStyle.aspectRatio = imageRatio;
    if (imageHeight === undefined) mediaBoxStyle.height = "auto";
  }

  // `auto` only while the image is lazy (resolveSizes); the <img> and its
  // sources share the result so every format picks the same width.
  const imageSizes = resolveSizes(
    serverImage?.sizes,
    loading === "lazy" && fetchPriority !== "high",
  );
  const mediaEl = hasMedia ? (
    <div
      className="met-card__media"
      part="media"
      data-status={ownHasMedia ? imgStatus : "empty"}
      style={mediaBoxStyle}
    >
      {ownHasMedia ? (
        <>
          <ResponsiveImage sources={serverImage?.sources} sizes={imageSizes}>
            <img
              ref={imgRef}
              className="met-card__image"
              part="image"
              src={image}
              srcSet={serverImage?.srcset}
              sizes={imageSizes}
              width={serverImage?.width}
              height={serverImage?.height}
              alt={resolvedAlt}
              loading={loading}
              fetchPriority={fetchPriority}
              decoding="async"
              style={{
                objectFit: resolvedImageFit,
                objectPosition: imagePosition,
              }}
              onLoad={() => setImgStatus("loaded")}
              onError={() => setImgStatus("error")}
            />
          </ResponsiveImage>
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
      {title ? (
        <HeadingTag className="met-card__title" part="title">
          {title}
        </HeadingTag>
      ) : null}
      {subtitle ? (
        <p className="met-card__subtitle" part="subtitle">
          {subtitle}
        </p>
      ) : null}
    </div>
  );

  return (
    <div
      className="met-card"
      style={stretch ? undefined : { display: "contents" }}
      data-orient={stretch ? orient.narrow : undefined}
      data-orient-wide={stretch ? orient.wide : undefined}
      data-has-media={stretch ? String(hasMedia) : undefined}
    >
      {headerLinkRenders ? (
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
      {badge ? (
        <span className="met-card__badge" part="badge">
          {badge}
        </span>
      ) : null}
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
