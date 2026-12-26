import { useEffect, useMemo, useRef, useState } from "react";
import type { ImageStructuredDataProps } from "../../contracts/structuredData.shared";
import type { BadgePosition, BadgeVariant } from "../../shared/badge";
import { makeVarSetter } from "../../shared/cssVars";
import {
  type FigureDescriptor,
  resolveDescriptorRatio,
  setFigureDescriptor,
} from "../../shared/figureDescriptor";
import {
  dispatchMetrics,
  dispatchRequestOpen,
  dispatchStateChange,
} from "../../shared/figureEvents";
import type { FrameProps } from "../../shared/frameProps";
import { buildFrameStyleVars } from "../../shared/frameStyleVars";
import { dispatchHostEvent } from "../../shared/hostEvents";
import {
  displayDimensions,
  intrinsicDimensions,
  parseLength,
} from "../../shared/imageDimensions";
import { looksLikeSvgDefaultObjectSize } from "../../shared/imageIntrinsicSize";
import { Lightbox } from "../../shared/Lightbox";
import {
  addKnownModifier,
  applyCaptionPositionAndOverlayModifiers,
  parseModifiers,
} from "../../shared/modifiers";
import {
  resolveFigureAlt,
  warnIfMissingFigureAltText,
} from "../../shared/resolveFigureAlt";
import { resolveLightboxIntent } from "../../shared/resolveFigureLightbox";
import { readFallbackImage } from "../../shared/responsiveImage";
import { isSafeSrcset, isSafeUrl } from "../../shared/urlSafety";
import { useAttributionHtml } from "../../shared/useAttributionHtml";
import { useCaptionHtml } from "../../shared/useCaptionHtml";
import { useDiagnostic } from "../../shared/useDiagnostic";
import { useEntranceAnimation } from "../../shared/useEntranceAnimation";
import { useFigureCaptionBody } from "../../shared/useFigureCaptionBody";
import { useImageLoadStatus } from "../../shared/useImageLoadStatus";
import { useLightboxState } from "../../shared/useLightboxState";
import { DEFAULT_MAX_ZOOM } from "../../shared/useLightboxZoom";
import { FigureCore } from "./FigureCore";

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
  "card", // subtle border, soft shadow, tight padding
  "frame", // traditional: generous mat padding, hairline border, square corners - a picture-frame look, distinct from card
  "modern", // restrained academic card: secondary surface, thin border, clipped media, subtle shadow, padded muted caption - see Figure.css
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

export type FigureProps = FrameProps &
  ImageStructuredDataProps & {
    /** Stable document identifier used by fragment links and `<met-xref>`. */
    id?: string;
    /** Image URL — any format the browser supports (PNG, JPEG, SVG, WebP, AVIF, `data:` URIs, ...). */
    src: string;
    /**
     * Accessible alt text. Falls back to a plain-text derivation of
     * `caption`, then `title`, if either contains HTML (e.g. a rich-caption
     * link) — a screen reader would otherwise read the literal markup
     * instead of the caption's actual words. An explicit `alt=""` is
     * respected as a real, deliberate empty value (this image has no
     * useful alt text), distinct from `alt` simply being omitted.
     */
    alt?: string;
    /**
     * Marks the image as purely decorative for assistive technology — the
     * rendered `<img>` always gets `alt=""`, regardless of what
     * `alt`/`caption`/`title` would otherwise resolve to, and this also
     * suppresses the dev-time "missing accessible text" warning. Use only
     * when the image conveys no information a screen-reader user would
     * need beyond what the surrounding text/caption already says.
     */
    decorative?: boolean;
    /** Short label, e.g. `"Figure 1"`. */
    title?: string;
    /** The description. May contain HTML — see the "Rich captions" docs page. */
    caption?: string;
    /** Max width in px — the figure's rendered/CSS width, not the image file's real resolution. See `intrinsicWidth`/`intrinsicHeight` for that. */
    width?: number;
    /** CSS `aspect-ratio`, e.g. `"16/9"`, `"4/3"`. */
    ratio?: string;
    /**
     * The underlying image file's real pixel width — mapped directly onto
     * the native `<img width>` attribute, letting the browser reserve the
     * image's on-page footprint (and compute its aspect ratio) before it
     * has actually downloaded, reducing layout shift. Independent of
     * `width` (the figure's CSS-level max render width) and `ratio` — set
     * this to the source file's actual dimensions regardless of how large
     * the figure is styled to display. Only meaningful together with
     * `intrinsicHeight`.
     */
    intrinsicWidth?: number;
    /**
     * The underlying image file's real pixel height — mapped onto the
     * native `<img height>` attribute. See `intrinsicWidth`.
     */
    intrinsicHeight?: number;
    /**
     * Separate caption text shown ONLY in the lightbox, overriding the
     * normal caption there. Falls back to the regular title/caption when
     * omitted. Set to the literal string `"false"` to hide the lightbox
     * caption entirely (or use `hideLightboxCaption` instead).
     */
    lightboxCaption?: string;
    /**
     * Hides the lightbox caption entirely. Most lightbox usage repeats an
     * already-long on-page caption over the zoomed image less often than
     * not, hence the default; `showLightboxCaption` opts back in, and an
     * explicit `false` here always wins over that.
     * @default true
     */
    hideLightboxCaption?: boolean;
    /**
     * Opts back into showing the lightbox caption (`<met-figure
     * show-lightbox-caption lightbox>`).
     * @default false
     */
    showLightboxCaption?: boolean;
    /** Wraps the image in a link. Ignored if `lightbox` is also set. */
    href?: string;
    /**
     * Separate, higher-resolution image shown ONLY in the lightbox; the
     * on-page thumbnail keeps using `src`. Falls back to `src` when omitted.
     */
    fullSrc?: string;
    /**
     * Standard HTML `srcset` — a comma-separated list of image candidates
     * with a width (`"a.jpg 480w, b.jpg 900w"`) or pixel-density
     * (`"a.jpg 1x, b.jpg 2x"`) descriptor, letting the browser pick the
     * best-fitting file for the reader's actual viewport/DPR rather than
     * every visitor downloading one fixed-size image. Applies to the
     * on-page thumbnail only — the lightbox always shows `fullSrc`/`src`
     * at full resolution. `src` remains required as the fallback for
     * browsers that don't evaluate `srcset` at all.
     */
    srcset?: string;
    /**
     * Standard HTML `sizes` — tells the browser how wide the image will
     * actually render at various viewport widths (e.g.
     * `"(min-width: 640px) 600px, 100vw"`), so it can pick the right
     * `srcset` candidate without waiting for layout. Only meaningful
     * together with a width-descriptor `srcset` (the `w` form, not `x`).
     */
    sizes?: string;
    /**
     * Hints the browser's fetch scheduling priority for this image
     * (`HTMLImageElement.fetchPriority`) — `"high"` for a figure that's
     * immediately visible and important (e.g. the lead figure in a
     * case-study page), `"low"` to deprioritize one far down a long page.
     * Leave unset (`"auto"`, the default) for ordinary figures; the
     * browser's own heuristics are usually already correct.
     */
    fetchPriority?: "high" | "low" | "auto";
    /**
     * Where the imagery originates from — e.g. `"NASA GSFC"`, `"ECMWF ERA5"`.
     * Rendered as a small "Source: ..." line under the caption. May contain
     * HTML (a link), sanitized the same way as `caption`.
     */
    source?: string;
    /**
     * Who to credit — a photographer, data provider, or original author.
     * Rendered as a small "Credit: ..." line under the caption. May contain
     * HTML, sanitized the same way as `caption`.
     */
    credit?: string;
    /**
     * The usage license — e.g. `"CC BY 4.0"`, `"Public domain"`. Rendered
     * as a small "License: ..." line under the caption. May contain HTML
     * (e.g. a link to the license text), sanitized the same way as `caption`.
     */
    license?: string;

    // --- Discoverable alternatives to modifiers="..." tokens - purely
    // additive; `modifiers` keeps working unchanged (see frameProps.ts). ---

    // Legacy note: `fit`'s values were originally the literal strings
    // "natural"/"fit" (matching the modifiers tokens), renamed to real
    // object-fit vocabulary. Both legacy values are still accepted forever
    // (resolved in Figure() below) - "natural" is unchanged, "fit" is
    // deliberately re-pointed to "responsive" rather than kept as
    // "original", since cropping is never the intent either way.
    /**
     * How the image is sized within the figure: `"cover"` crops to fill
     * the figure's aspect-ratio box; `"responsive"` (default) never crops,
     * scaling to the figure's width; `"original"` renders at true pixel
     * size, centered, never enlarged.
     * @default "responsive"
     */
    fit?: "cover" | "responsive" | "original";
    /**
     * Page-flow positioning: text wraps for `"float-left"`/`"float-right"`,
     * `"side"` places image and caption side-by-side (≥640px), `"full-bleed"`
     * removes corner rounding and caption side-padding.
     */
    position?: "float-left" | "float-right" | "side" | "full-bleed";
    /**
     * `"none"` (default): caption sits below the image. `"always"`:
     * caption floats over the image. `"hover"`: caption floats over the
     * image, visible only on hover/focus.
     * @default "none"
     */
    captionOverlay?: "none" | "always" | "hover";
    /**
     * A short plain-text label on the image itself - a time, a panel
     * letter, a run name. Takes no layout space.
     */
    badge?: string;
    /** @default "frosted" */
    badgeVariant?: BadgeVariant;
    /** @default "top-right" */
    badgePosition?: BadgePosition;
    /**
     * Distance from that corner: one CSS length, or "vertical horizontal".
     * Percentages follow the image's size.
     * @default "0.5rem"
     */
    badgeInset?: string;
  };

/**
 * A single image with a caption, optional lightbox (zoom/pan), and
 * extensive styling props - the React component behind `<met-figure>`.
 * See `figureContract` (`src/contracts/figure.contract.ts`) for the
 * machine-readable version of this same public API.
 */
export function Figure({
  src: rawSrc,
  alt,
  decorative,
  title,
  caption,
  width,
  ratio,
  intrinsicWidth,
  intrinsicHeight,
  captionAlign,
  captionStyle = "default",
  captionTextWrap = "pretty",
  captionJustify = "responsive",
  captionPosition,
  captionDivider = "auto",
  lightboxCaption,
  hideLightboxCaption,
  showLightboxCaption,
  captionMinWidth,
  href,
  fullSrc: rawFullSrc,
  srcset: rawSrcset,
  sizes,
  fetchPriority,
  source,
  credit,
  license,
  modifiers,
  fit,
  variant,
  position,
  captionOverlay,
  badge,
  badgeVariant,
  badgePosition,
  badgeInset,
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
  loadAnimation = "fade-up",
  clickAction,
  zoomPan,
  lightbox,
  zoomable,
  maxZoom,
  container,
  runtimeDefaults,
}: FigureProps & {
  // The custom-element adapter injects this ShadowRoot automatically as
  // a `container` prop into every component it wraps (unconditionally,
  // regardless of the declared contract) - see
  // custom-elements/defineMetElement.ts and shared/hostEvents.ts. Kept out
  // of the exported FigureProps type deliberately, so it never shows up
  // in Storybook's auto-generated Controls table as a spurious prop.
  container?: ShadowRoot;
  // Also injected unconditionally by defineMetElement.ts -
  // `runtime.components.figure.defaults` (see shared/runtimeConfigStore.ts),
  // already applied automatically for every `configurableDefault` prop
  // EXCEPT the two flagged `contextDependent` on figure.contract.ts:
  // `lightbox` and `captionAlign` are consulted directly below instead,
  // since their own builtin fallback depends on another prop too (href;
  // the center-text modifier) - a flat auto-substitution can't express
  // that. `undefined` (no runtime config loaded, or the plain-React-
  // component case with no custom-element wrapper at all) means "defer
  // entirely to this component's own builtin fallback," exactly as if
  // runtime-config support didn't exist.
  runtimeDefaults?: {
    lightbox?: boolean;
    captionAlign?: "left" | "center" | "right" | "justify";
  };
}) {
  // Real DokuWiki/component content authored inside this figure's body
  // (`<met figure ...> ... </met>`, compiled server-side by
  // dokuwiki-plugin/metcomponents/syntax/figure-caption.php) - see
  // useFigureCaptionBody.ts's own comment. Takes precedence over the
  // `caption` attribute (never both) wherever a caption VALUE is needed;
  // `title` still applies either way. `plainText` (never live markup) is
  // the only thing anything other than FigureCore's own `<slot>` ever
  // sees of it - the alt-text fallback, the state-change descriptor
  // FigureGrid/Xref previews read, and the lightbox's own caption all
  // need a plain string, never a clone of the live citation elements.
  // Computed first (ahead of every other hook/derived value below, several
  // of which - `className`, `resolvedAlt`, `captionHtml` - already read
  // it) rather than nearer its first use.
  const hostEl =
    container instanceof ShadowRoot && container.host instanceof HTMLElement
      ? container.host
      : undefined;
  const { hasBodyCaption, plainText: bodyCaptionText } =
    useFigureCaptionBody(hostEl);
  const effectiveCaption = hasBodyCaption ? bodyCaptionText : caption;

  // Refuses an unsafe URL scheme (javascript:, an un-allowlisted custom
  // scheme) before it ever reaches a real `<a href>` or this href-
  // conditional lightbox default - see urlSafety.ts's own header comment
  // on why no earlier layer (attribute coercion, the Valibot schema) ever
  // checks this. An unsafe href is treated as though it were never given
  // at all (both here and for the lightbox default below), not rendered
  // as a dead/broken link.
  const safeHref = href && isSafeUrl(href, false) ? href : undefined;
  useDiagnostic(
    "error",
    href &&
      !safeHref &&
      `<met-figure>: href="${href}" was dropped - unsafe URL scheme.`,
  );

  // The image sources get the same scheme policy as the PHP plugin's
  // image-url/srcset attributes, for values that never passed through it
  // (raw HTML, a JS property assignment). An unsafe `src` becomes empty,
  // so the ordinary missing-image error state shows.
  // The custom-element adapter can omit a required React prop when an HTML
  // attribute is absent. Normalize that case once for the image, descriptor,
  // loading state and lightbox instead of passing undefined downstream.
  const src = rawSrc && isSafeUrl(rawSrc, true) ? rawSrc : "";
  const fullSrc =
    rawFullSrc && !isSafeUrl(rawFullSrc, true) ? undefined : rawFullSrc;
  // Candidates the server already wrote into the fallback <picture> for
  // THIS src: reused as they are (same URLs, so the browser keeps the file
  // it chose) unless the author wrote their own `srcset`.
  const serverImage = useMemo(
    () => (rawSrcset ? undefined : readFallbackImage(hostEl, src)),
    [hostEl, rawSrcset, src],
  );
  // (Server candidates arrive already checked - readFallbackImage().)
  const authoredSrcset =
    rawSrcset && !isSafeSrcset(rawSrcset, true) ? undefined : rawSrcset;
  const srcset = authoredSrcset ?? serverImage?.srcset;
  const sizesAttr = sizes ?? serverImage?.sizes;
  // The file's own size (authoritative: ratio, fit="original"). The
  // server delivers it on the host as intrinsic-width/-height; the
  // fallback <img>'s attributes are a DISPLAY size and never stand in for it.
  const intrinsic = intrinsicDimensions(intrinsicWidth, intrinsicHeight);
  // The <img>'s HTML width/height: the authored `width` at the file's
  // ratio (see shared/imageDimensions.ts), so the box is reserved before
  // the image loads and the element reports the size it is shown at.
  // Without known intrinsic metadata, the server's display size (same ratio).
  const displaySize =
    displayDimensions(intrinsic, parseLength(width)) ??
    intrinsicDimensions(serverImage?.displayWidth, serverImage?.displayHeight);
  useDiagnostic(
    "error",
    ((rawSrc != null && src !== rawSrc) ||
      fullSrc !== rawFullSrc ||
      authoredSrcset !== rawSrcset) &&
      "<met-figure>: an image URL (src, full-src or srcset) was dropped - unsafe URL scheme.",
  );

  // Explicit lightbox intent, folding in the deprecated `clickAction`
  // alias - `clickAction` is only ever consulted when `lightbox` itself
  // is completely absent (DEPRECATIONS.md's stated precedence), and it
  // maps its own "none"/"lightbox" values to explicit false/true so a
  // written `clickAction="none"` counts as a genuine, deliberate "off"
  // the same way `lightbox={false}` would - not "nothing was specified
  // either way". Threading this through `??` (rather than a ternary) is
  // deliberate and safe specifically because `??` only ever substitutes
  // on `null`/`undefined`, never on a real, present `false` - the same
  // guarantee resolveDefaults.ts's `resolvePropValue` documents at length
  // for this identical "an explicit falsy value must never collapse to
  // absent" requirement (design.md §20).
  // New baseline default (design.md's "Default Figure baseline"): the
  // lightbox is on unless an `href` was given and lightbox was never
  // explicitly requested one way or the other - a bare `<met-figure
  // href="...">` should stay a plain link, not silently grow an
  // unrequested lightbox interaction alongside it. This is design.md's
  // "explicit intent and default provenance" rule in miniature: an
  // explicit `href` wins over a merely inherited/defaulted lightbox, but
  // an explicitly-set `lightbox` (`true` OR `false`, directly or via
  // `clickAction`) always overrides this regardless of `href` - see
  // `explicitLightbox` above, whose own `??` carries the same
  // never-collapses-`false` guarantee into this line.
  //
  // A bespoke inline resolution rather than `resolveDefaults.ts`'s
  // `resolvePropValue` on purpose: that helper is a plain three-source
  // (explicit/runtime/builtin) precedence chain with a single fixed
  // fallback value, and has no notion of the fallback itself depending on
  // a THIRD prop (`href`) - forcing this href-conditional default through
  // it would need either hiding that logic behind an oddly-shaped call
  // site, or (once `runtimeDefaults` existed - see this function's own
  // params) duplicating resolvePropValue's explicit/runtime precedence
  // by hand anyway to graft the href fallback onto its result. The single
  // `??` chain below already gets both right at once: a site-configured
  // `runtime.components.figure.defaults.lightbox` (if present) plugs in
  // exactly where the href-conditional builtin default otherwise would,
  // consistent with every other configurableDefault prop's runtime tier
  // sitting between explicit and builtin - see
  // custom-elements/defineMetElement.ts's own comment on why this prop
  // specifically can't go through its generic auto-fill instead. The
  // explicit/clickAction-alias resolution itself is shared with
  // FigureGrid's legacy GridItem via resolveLightboxIntent (see that
  // module's own comment) - only the fallback value here (this
  // href-conditional formula) is Figure-specific.
  const isLightbox = resolveLightboxIntent({
    lightbox,
    clickAction,
    fallback: runtimeDefaults?.lightbox ?? !safeHref,
  });

  // Same explicit-wins-over-a-fixed-default pattern as lightbox above,
  // but with no href special case to complicate it: `zoomable` has no
  // relationship to any other prop (it's meaningless without the
  // lightbox itself being open at all - see its own TSDoc), so this really
  // is just "explicit (the real prop, or the legacy `zoomPan` alias)
  // wins, otherwise the new baseline default (`true`)" - `??`'s
  // never-collapses-`false` guarantee (see above) is exactly what makes
  // this single line already correct for an explicit `zoomable={false}`,
  // with nothing further to special-case.
  const isZoomable = zoomable ?? zoomPan ?? true;
  const resolvedMaxZoom = maxZoom ?? DEFAULT_MAX_ZOOM;

  const applied = parseModifiers(modifiers, KNOWN_MODIFIERS, "met-figure");
  // `fit` needs its own translation (not a direct addKnownModifier call
  // like variant/position below): its values were renamed to object-fit
  // vocabulary while the underlying "natural"/"fit" modifier tokens stay
  // as published content already uses them. Cast widened to also accept
  // fit's own legacy string values ("natural"/"fit", predating the
  // rename) directly as a plain attribute - see FigureProps' own comment.
  const rawFit = fit as string | undefined;
  const explicitFitModifier = applied.has("natural") || applied.has("fit");
  if (rawFit === "responsive" || rawFit === "natural") {
    applied.add("natural");
  } else if (rawFit === "original") {
    applied.add("fit");
  } else if (rawFit === "fit") {
    // Legacy value re-pointed to "responsive" rather than "original" -
    // never crop by default, regardless of which legacy spelling is used.
    applied.add("natural");
  } else if (rawFit === undefined && !explicitFitModifier) {
    // Default is no-crop: cropping risks cutting off panel labels/data
    // in scientific figures. fit="cover" remains available explicitly.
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
  applyCaptionPositionAndOverlayModifiers(applied, {
    captionPosition,
    captionOverlay,
  });
  const activeHoverEffects = parseModifiers(
    hoverEffect,
    KNOWN_HOVER_EFFECTS,
    "met-figure (hover-effect)",
  );
  const isCaptionTop = applied.has("caption-top");
  // New baseline default (design.md §19): "left" when nothing else
  // requests otherwise. `captionAlign` is a plain string enum, not a
  // boolean, so ?? already has exactly the right semantics here with no
  // explicit-false footgun to reason about the way lightbox/zoomable
  // above need - an author-given value is never nullish, so it always
  // wins outright. `runtimeDefaults?.captionAlign` (see this function's
  // own params) sits between explicit and the center-text-conditional
  // builtin fallback, same reasoning as `isLightbox` above - this prop is
  // `contextDependent` on figure.contract.ts specifically because that
  // conditional fallback exists, so defineMetElement.ts's generic
  // runtime-default auto-fill deliberately leaves it alone.
  const resolvedAlign =
    captionAlign ??
    runtimeDefaults?.captionAlign ??
    (applied.has("center-text") ? "center" : "left");

  // <a> and the lightbox's own click handler can't nest two interactive
  // elements; lightbox wins and href is dropped (with a warning).
  const useLink = !!safeHref && !isLightbox;
  useDiagnostic(
    "warn",
    !!safeHref &&
      isLightbox &&
      '<met-figure>: "href" is ignored when the lightbox is enabled (lightbox prop, or the legacy clickAction="lightbox") - the two are mutually exclusive interactions.',
  );

  // A missing/empty src is a routine authoring mistake (a blank attribute,
  // a namespace typo in a DokuWiki media path) - detecting it immediately
  // means the error state shows right away instead of only after the
  // browser gives up waiting on a request that was never going anywhere.
  const {
    status: imgStatus,
    setStatus: setImgStatus,
    imgRef,
    plainSrc,
    fail: failImg,
  } = useImageLoadStatus(src, !!srcset || !!serverImage?.sources.length);

  // fit="original" respects a raster image's true pixel resolution, but
  // a viewBox-only SVG (no width/height on its root) has no intrinsic
  // pixel size at all - the browser's CSS/SVG "default object size"
  // fallback (a fixed 300x150, letterboxed to the SVG's aspect ratio)
  // applies instead, ignoring the width prop entirely. Detected once the
  // image loads (the only way to tell "has a real size" from "browser
  // guessed one") and falls back to fit="responsive" behavior instead.
  const [imgHasNoIntrinsicSize, setImgHasNoIntrinsicSize] = useState(false);
  // The real loaded image's own natural aspect ratio, once known - see
  // this file's own `descriptorRatio` comment for why this exists.
  const [loadedAspectRatio, setLoadedAspectRatio] = useState<
    number | undefined
  >(undefined);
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

  // A CSS width:100% alone doesn't escape .met-figure's own
  // width:fit-content circularity - a percentage on a descendant of an
  // indeterminate-size ancestor resolves as auto, falling back to the
  // image's bogus fallback naturalWidth. Only an explicit pixel width
  // breaks that. Measured from .met-figure-container, the one ancestor
  // with a genuinely definite width (fills its parent up to
  // --met-figure-max-width, independent of its children's content).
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

  const { index, isOpen, isClosing, open, close, goTo } = useLightboxState(
    (i) => dispatchHostEvent(container, "met-figure-open", { index: i }),
    (i) => dispatchHostEvent(container, "met-figure-close", { index: i }),
  );
  const triggerRef = useRef<HTMLElement>(null);

  const entranceRef = useEntranceAnimation<HTMLElement>(loadAnimation);

  // Suppressed whenever the caption has no distinct section of its own to
  // bound a divider against: overlaid over the media (captionOverlay), or
  // variant="quiet" (zero chrome anywhere, by design) - regardless of what
  // captionDivider itself says. "auto" (the default) only shows the
  // divider for variant="modern"; "line" shows it for any variant (subject
  // to the same two suppressions); "none" always suppresses it.
  const showCaptionDivider =
    !applied.has("overlay") &&
    !applied.has("quiet") &&
    (captionDivider === "line" ||
      (captionDivider === "auto" && applied.has("modern")));

  const className = [
    "met-figure",
    ...Array.from(applied).map((m) => `met-figure--${m}`),
    ...Array.from(activeHoverEffects).map((m) => `met-figure--hover-${m}`),
    ...(isLightbox ? ["met-figure--lightbox"] : []),
    // Gives the figure a minimum reading width when a caption is present
    // (see Figure.css). Checked here rather than via captionHtml (computed
    // later) to avoid reordering.
    ...(title || caption || hasBodyCaption || source || credit || license
      ? ["met-figure--has-caption"]
      : []),
    ...(showCaptionDivider ? ["met-figure--caption-divider"] : []),
  ].join(" ");

  // Shared styling tokens - see shared/frameStyleVars.ts (also used by
  // FigureGrid). `ratio` is Figure-only, applied separately below.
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

  // See shared/resolveFigureAlt.ts's own comment for the full reasoning
  // (explicit-presence vs. decorative vs. the caption/title-derived
  // fallback) - shared with FigureGrid.tsx's legacy `images`-array
  // `GridItem`, which used to reimplement a narrower, drifted version of
  // this (a missing `alt` fell straight to `""` there, skipping the
  // caption/title fallback a standalone Figure with identical props would
  // apply).
  const resolvedAlt = resolveFigureAlt({
    alt,
    caption: effectiveCaption,
    title,
    decorative,
  });
  warnIfMissingFigureAltText("<met-figure>", {
    src,
    alt,
    caption: effectiveCaption,
    title,
    decorative,
  });

  // Combines title+caption into sanitized HTML, then post-processes for
  // auto-linked URLs and math - see shared/RichCaption.tsx. The `caption`
  // attribute is skipped entirely when a real body-caption is present
  // (precedence: body wins, never both) - `title` still merges in either
  // way, so a body-caption figure can still show a "Figure 1: " lead-in
  // ahead of its own real light-DOM content (FigureCore.tsx's own
  // `<slot name="caption">`).
  const captionHtml = useCaptionHtml(
    title,
    hasBodyCaption ? "" : caption,
    captionStyle,
  );

  // lightboxCaption="false" or hideLightboxCaption=true always hides it;
  // otherwise it's shown only when explicitly opted back in (see the
  // hideLightboxCaption/showLightboxCaption prop docs above).
  const lightboxDisabled =
    lightboxCaption === "false" ||
    hideLightboxCaption === true ||
    !(hideLightboxCaption === false || showLightboxCaption === true);
  // A body-caption's plain text (never its live markup - never the
  // slotted elements themselves) is what the lightbox falls back to when
  // no separate `lightboxCaption` was given: cloning/re-parenting the
  // real <met-cite>/<met-xref> elements into the lightbox would duplicate
  // their behavior (two live previews for the same citation), which
  // design.md explicitly rules out - a plain-text summary there instead
  // is still meaningful for a reader and stays inert.
  const lightboxCaptionHtml = useCaptionHtml(
    lightboxDisabled ? "" : title,
    lightboxDisabled ? "" : (lightboxCaption ?? effectiveCaption),
    captionStyle,

    { mirror: true },
  );
  const attributionHtml = useAttributionHtml(source, credit, license);

  // Parent/child coordination (design.md Part VI) - a Figure never knows
  // whether it's standalone or a future FigureGrid item, so it only ever
  // reports its own resolved state/emits a cancelable open request; a
  // listening parent decides what either means for it. Dispatched
  // whenever the descriptor-relevant resolved values actually change
  // (primitive dependencies, not the object itself, which would have a
  // new reference every render) - on initial mount too, satisfying
  // design.md §32's "on initial readiness and whenever gallery-relevant
  // resolved state changes".
  // Falls back to the real loaded image's own natural aspect ratio once
  // known, for a Figure given neither an explicit `ratio` nor
  // `intrinsicWidth`/`intrinsicHeight` (the ordinary, common authoring
  // case) - without this, `layout="justified"`'s row-packing math
  // (FigureGrid.tsx, reading each slotted child's own descriptor.ratio)
  // had no way to ever learn a plain slotted Figure's real proportions at
  // all, permanently treating it as square (`Number.NaN`, justifiedLayout.ts's
  // own "unknown ratio" fallback) even long after the image had actually
  // loaded and its true dimensions were sitting right there in
  // `handleImgLoad` below.
  const descriptorRatio =
    resolveDescriptorRatio(
      ratio,
      intrinsic?.width ?? displaySize?.width,
      intrinsic?.height ?? displaySize?.height,
    ) ?? loadedAspectRatio;
  useEffect(() => {
    const descriptor: FigureDescriptor = {
      src,
      fullSrc,
      alt: resolvedAlt,
      ratio: descriptorRatio,
      title,
      caption: effectiveCaption,
      badge,
      lightboxCaptionHtml,
      captionAlign: resolvedAlign,
      captionTextWrap,
      captionJustify,
      lightbox: isLightbox,
      zoomable: isZoomable,
      maxZoom: resolvedMaxZoom,
    };
    // Written BEFORE dispatch, and unconditionally (not only when a
    // parent happens to already be listening) - see
    // figureDescriptor.ts's own comment on `descriptorsByElement`. This
    // is what lets a FigureGrid that upgrades/starts listening AFTER
    // this child already reported its state still discover the current
    // descriptor immediately, instead of being stuck with `undefined`
    // until some unrelated future state change happens to fire another
    // event.
    const hostEl = (container as ShadowRoot | undefined)?.host;
    if (hostEl instanceof HTMLElement) {
      setFigureDescriptor(hostEl, descriptor);
    }
    dispatchStateChange(container, descriptor);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    container,
    src,
    fullSrc,
    resolvedAlt,
    descriptorRatio,
    title,
    effectiveCaption,
    badge,
    lightboxCaptionHtml,
    resolvedAlign,
    captionTextWrap,
    captionJustify,
    isLightbox,
    isZoomable,
    resolvedMaxZoom,
  ]);

  const handleImgLoad = () => {
    setImgStatus("loaded");
    const img = imgRef.current;
    if (img && img.naturalWidth > 0 && img.naturalHeight > 0) {
      const aspectRatio = img.naturalWidth / img.naturalHeight;
      dispatchMetrics(container, {
        naturalWidth: img.naturalWidth,
        naturalHeight: img.naturalHeight,
        aspectRatio,
      });
      setLoadedAspectRatio(aspectRatio);
    }
  };

  // The interceptable half of design.md §31's request/cancel pattern:
  // fires met-figure-request-open first, and only opens Figure's own
  // lightbox if nothing intercepted it - a FigureGrid that owns this
  // Figure as a direct child (once its own slotted-composition phase
  // lands) calls preventDefault() here and opens its shared gallery
  // instead. A safe no-op passthrough (always proceeds) for the current,
  // only real caller: a standalone Figure with no parent listening.
  const handleOpen = () => {
    if (!isLightbox) return;
    if (dispatchRequestOpen(container)) {
      open(0);
    }
  };

  return (
    // display:contents - purely so figureStyle's custom-property
    // overrides reach both the figure and the lightbox below it (a
    // sibling, not a descendant). See Figure.css's :host rule.
    <div style={figureStyle}>
      <FigureCore
        className={className}
        entranceRef={entranceRef}
        isLightbox={isLightbox}
        useLink={useLink}
        href={safeHref}
        triggerRef={triggerRef}
        onOpen={handleOpen}
        imgRef={imgRef}
        imgStatus={imgStatus}
        imgHasNoIntrinsicSize={imgHasNoIntrinsicSize}
        onImgLoad={handleImgLoad}
        onImgError={failImg}
        src={src}
        alt={resolvedAlt}
        width={displaySize?.width}
        height={displaySize?.height}
        // fit="original" shows the file at its own pixel size; with the
        // server's width-described candidates the browser would derive
        // that size from `sizes` instead, so it is pinned to the original.
        pixelWidth={
          fit === "original" &&
          !plainSrc &&
          !authoredSrcset &&
          (serverImage?.srcset || serverImage?.sources.length)
            ? // Without a `width` the server's display size IS the file's.
              (intrinsic?.width ??
              (parseLength(width) === undefined
                ? serverImage?.displayWidth
                : undefined))
            : undefined
        }
        srcset={plainSrc ? undefined : srcset}
        sizes={plainSrc ? undefined : sizesAttr}
        sources={plainSrc ? undefined : serverImage?.sources}
        fetchPriority={fetchPriority}
        badge={{
          text: badge,
          variant: badgeVariant,
          position: badgePosition,
          inset: badgeInset,
        }}
        isCaptionTop={isCaptionTop}
        captionHtml={captionHtml}
        hasBodyCaption={hasBodyCaption}
        attributionHtml={attributionHtml}
        resolvedAlign={resolvedAlign}
        captionStyle={captionStyle}
        captionTextWrap={captionTextWrap}
        captionJustify={captionJustify}
      />

      <Lightbox
        classPrefix="met-figure"
        images={[
          {
            src,
            fullSrc,
            alt: resolvedAlt,
            badge,
            captionHtml: lightboxCaptionHtml,
            captionAlign: resolvedAlign,
            captionTextWrap,
            captionJustify,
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
