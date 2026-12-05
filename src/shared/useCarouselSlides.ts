import { useLayoutEffect, useState } from "react";
import { carouselSlideContract } from "../contracts/carousel-slide.contract";
import { parseAttributeValue } from "../custom-elements/propCoercion";
import { type ResponsiveSource, readFallbackImage } from "./responsiveImage";
import { isSafeSrcset, isSafeUrl } from "./urlSafety";

// No `...aliases` spread (contrast useFigureChildren.ts's identical-in-
// spirit set) - carouselSlideContract is a brand-new component with no
// legacy alias to also recognize (see carousel.contract.ts's own header
// comment), and TS narrows its literal contract type to have no
// `aliases` property at all when the object literal never sets one.
const CAROUSEL_SLIDE_TAG_NAMES = new Set<string>([carouselSlideContract.tag]);

function isCarouselSlideElement(node: Element): node is HTMLElement {
  return CAROUSEL_SLIDE_TAG_NAMES.has(node.tagName.toLowerCase());
}

export type CarouselSlideDescriptor = {
  /** The real `<met-carousel-slide>` light-DOM element this descriptor was read from - a stable identity across re-renders/re-syncs for the same slide, used as Carousel's own React key and as the identity `Carousel.tsx`'s slide-DOM-rebuild effect diffs against. */
  element: HTMLElement;
  src: string;
  alt: string;
  title: string;
  /**
   * The slide's caption HTML - from BODY CONTENT (the preferred authoring
   * form, non-whitespace body always wins) if any, else the `caption`
   * attribute (compact/legacy alternative), else empty. Always a raw,
   * unsanitized HTML string regardless of source - `Carousel.tsx`'s
   * `CarouselCaption` is the one place either form is ever sanitized/
   * rendered, via `sanitizeRichText()` + `RichCaption`, so both forms
   * resolve to identical rendering. See `readDescriptor` below.
   */
  caption: string;
  srcset: string | undefined;
  sizes: string | undefined;
  /** AVIF/WebP `<source>`s the server wrote into this slide's fallback `<picture>` (none when the author gave their own `srcset`). */
  sources: ResponsiveSource[];
  /** Already validated via `isSafeUrl` - `undefined` if absent or unsafe (dropped, with a console diagnostic - see below). */
  href: string | undefined;
  /** Always a real, non-empty string - defaults to the contract's own `actionLabel.default` ("More Information") when omitted, or when authored as empty/whitespace-only (never renders an unlabeled CTA). */
  actionLabel: string;
  target: "_blank" | "_self";
};

/**
 * Reads one slide's authored values straight off its HTML attributes
 * (via `carouselSlideContract`'s own attribute names + `parseAttributeValue`
 * - the exact same parsing `defineMetElement.ts` itself uses), rather than
 * through `<met-carousel-slide>`'s typed accessor properties. This is
 * upgrade-order-safe by construction: `<met-carousel>` and
 * `<met-carousel-slide>` are independently, lazily upgraded (two separate
 * `entries/*.ts` chunks - see `bootstrap.ts`), so a slide child can still
 * be a plain, not-yet-upgraded `HTMLElement` (no coerced `.src`/`.alt`/...
 * properties at all) at the exact moment the parent's own MutationObserver
 * first syncs - reading its properties would silently see every field as
 * empty. A raw HTML attribute, in contrast, exists the instant it's
 * parsed, independent of upgrade timing entirely - so this always sees
 * the authored value, upgraded or not, with no need to detect/await the
 * child's own definition. String/enum props (every one this slide has)
 * always reflect a later JS-side property assignment back to the
 * attribute too (see propCoercion.ts's `shouldReflectToAttribute`), so
 * this stays exactly as correct for `el.src = "..."`-style JS authoring
 * as it is for wiki-authored markup.
 */
function readAttrString(
  element: HTMLElement,
  propName: keyof typeof carouselSlideContract.props,
): string | undefined {
  const entry = carouselSlideContract.props[propName];
  const value = parseAttributeValue(
    entry.kind,
    element.getAttribute(entry.attribute as string),
  );
  return typeof value === "string" ? value : undefined;
}

/**
 * The slide's rich-HTML BODY content (the preferred authoring form - see
 * carousel-slide.contract.ts's own header comment) - read straight off
 * the light-DOM element's serialized children, the same raw HTML string
 * shape `sanitizeRichText()` already expects for the `caption` attribute
 * today. Trimmed so indentation/newline whitespace between the slide's
 * own opening tag and its `</met>` never counts as "body content
 * present" below.
 *
 * A slide rendered from real DokuWiki markup never actually reaches here
 * with body content of its own - `syntax/rich.php` already compiles any
 * authored body into the `caption` attribute server-side (see that
 * file's own header comment on why: never as live page HTML), so this
 * only ever finds real body content for DIRECT custom-element/JS
 * authoring that skips the DokuWiki compiler entirely (Storybook, tests,
 * hand-written HTML) - a fundamentally different trust boundary, since
 * whoever writes that markup already has full page-authoring capability.
 */
function readBodyCaptionHtml(element: HTMLElement): string {
  // The DokuWiki plugin renders the slide's image as an
  // `<img slot="met-fallback">` (or a `<picture slot="met-fallback">`
  // around it) for the page's first paint (see fallbackImage() in
  // component.php) - not caption content. Removed from
  // an inert copy (a <template>), never from the page.
  if (!element.querySelector(':scope > [slot="met-fallback"]')) {
    return element.innerHTML.trim();
  }
  const body = document.createElement("template");
  body.innerHTML = element.innerHTML;
  for (const child of [...body.content.children]) {
    if (child.getAttribute("slot") === "met-fallback") child.remove();
  }
  return body.innerHTML.trim();
}

// Each slide's diagnostics are logged once, not on every re-read (every
// mutation anywhere under the carousel re-reads every slide).
const reportedBySlide = new WeakMap<HTMLElement, Set<string>>();
function reportOnce(
  element: HTMLElement,
  level: "warn" | "error",
  message: string,
): void {
  const reported = reportedBySlide.get(element) ?? new Set<string>();
  if (reported.has(message)) return;
  reported.add(message);
  reportedBySlide.set(element, reported);
  console[level](message);
}

function sameDescriptor(
  a: CarouselSlideDescriptor,
  b: CarouselSlideDescriptor,
): boolean {
  const keys = Object.keys(a) as (keyof CarouselSlideDescriptor)[];
  return (
    keys.length === Object.keys(b).length &&
    keys.every((key) =>
      key === "sources"
        ? JSON.stringify(a.sources) === JSON.stringify(b.sources)
        : a[key] === b[key],
    )
  );
}

function readDescriptor(element: HTMLElement): CarouselSlideDescriptor {
  const src = readAttrString(element, "src") ?? "";
  const alt = readAttrString(element, "alt") ?? "";
  const title = readAttrString(element, "title") ?? "";
  const srcsetRaw = readAttrString(element, "srcset");
  const authoredSizes = readAttrString(element, "sizes");
  // The server's own candidates for THIS src (see responsiveImage.ts),
  // unless the author wrote a `srcset` of their own.
  const server = srcsetRaw ? undefined : readFallbackImage(element, src);
  const sizes = authoredSizes ?? server?.sizes;
  const hrefRaw = readAttrString(element, "href");

  // Body content (preferred) wins over the `caption` attribute
  // (compact/legacy) when both are present - never concatenated. See
  // this function's own return type doc and carousel-slide.contract.ts's
  // header comment for the full priority rule.
  const attrCaption = readAttrString(element, "caption") ?? "";
  const bodyCaption = readBodyCaptionHtml(element);
  const caption = bodyCaption || attrCaption;
  if (bodyCaption && attrCaption) {
    reportOnce(
      element,
      "warn",
      '<met-carousel-slide>: "caption" is ignored when body content is provided - the two are mutually exclusive interactions.',
    );
  }

  const targetAttr = readAttrString(element, "target");
  const target: "_blank" | "_self" =
    targetAttr === "_blank" || targetAttr === "_self"
      ? targetAttr
      : (carouselSlideContract.props.target.default ?? "_self");
  // An empty or whitespace-only `action-label` is treated the same as
  // omitted - a CTA button with no visible label is useless/inaccessible
  // regardless of which authoring mistake produced it (an empty string,
  // or e.g. `action-label="   "`), so this always falls back to the
  // contract's own canonical default rather than ever rendering one.
  const actionLabelRaw = readAttrString(element, "actionLabel");
  const actionLabel =
    actionLabelRaw !== undefined && actionLabelRaw.trim() !== ""
      ? actionLabelRaw
      : carouselSlideContract.props.actionLabel.default;

  // Server candidates arrive already checked (readFallbackImage()).
  const authoredSrcset =
    srcsetRaw && isSafeSrcset(srcsetRaw) ? srcsetRaw : undefined;
  const srcset = authoredSrcset ?? server?.srcset;
  const sources = server?.sources ?? [];
  if (srcsetRaw && !authoredSrcset) {
    reportOnce(
      element,
      "error",
      `<met-carousel-slide>: srcset="${srcsetRaw}" was dropped - an unsafe candidate URL scheme.`,
    );
  }
  const href = hrefRaw && isSafeUrl(hrefRaw, false) ? hrefRaw : undefined;
  if (hrefRaw && !href) {
    reportOnce(
      element,
      "error",
      `<met-carousel-slide>: href="${hrefRaw}" was dropped - unsafe URL scheme.`,
    );
  }

  return {
    element,
    src,
    alt,
    title,
    caption,
    srcset,
    sizes,
    sources,
    href,
    actionLabel,
    target,
  };
}

/**
 * Tracks a Carousel's slotted `<met-carousel-slide>` light-DOM children -
 * the direct analog of `useFigureChildren.ts` for FigureGrid, simplified
 * considerably since a carousel slide is pure content data with no
 * collection-default injection and no derived/computed state of its own
 * to report back (contrast `useFigureChildren`'s `FigureDescriptor`,
 * populated only once a slotted Figure has actually rendered and resolved
 * its own lightbox/zoom/ratio state) - a slide's typed properties ARE its
 * descriptor, readable synchronously the moment its element exists (see
 * `readDescriptor` above).
 *
 * That simplicity is also why this observes `attributes: true` (with
 * `subtree: true`, so it covers the children themselves, not just this
 * component's own host) alongside `childList: true`, rather than
 * `useFigureChildren`'s own `met-figure-state-change` event: there is no
 * per-child computed/resolved state that could lag behind a raw attribute
 * change here, so a live-preview edit to e.g. a slide's `caption`
 * attribute is exactly as significant as one adding/removing a whole
 * slide - both simply need a fresh read of every tracked child's current
 * properties, which this MutationObserver callback already does either way.
 * `characterData: true` extends this same reasoning to a slide's BODY
 * CONTENT (the preferred caption form, see `readBodyCaptionHtml` below) -
 * a live-preview text edit inside a slide's body is exactly as
 * significant as an attribute edit, and needs the same fresh re-read.
 *
 * No slot-based DOM projection either (contrast `useFigureChildren`'s own
 * per-child `slot`/`<li>` wrapper) - `<met-carousel-slide>` never renders
 * anything of its own (`CarouselSlide.tsx` always returns `null`), so
 * there is nothing to project; `Carousel.tsx` builds its own, entirely
 * separate slide DOM from these descriptors instead (see that file's own
 * header comment on why, and `CarouselSlideView.ts`).
 */
export function useCarouselSlides(
  container: unknown,
): CarouselSlideDescriptor[] {
  const host = (container as ShadowRoot | undefined)?.host;
  const [slides, setSlides] = useState<CarouselSlideDescriptor[]>([]);

  // useLayoutEffect, not useEffect - the initial sync (discovering
  // whichever slides are already in the DOM) must land before first
  // paint, matching useFigureChildren's own reasoning: a page that's pure
  // slotted composition would otherwise flash an empty carousel for one
  // frame before catching up to the children that were there all along.
  useLayoutEffect(() => {
    if (!(host instanceof HTMLElement)) {
      setSlides([]);
      return;
    }
    const hostEl = host;

    function sync() {
      const slideEls = Array.from(hostEl.children).filter(
        isCarouselSlideElement,
      );
      const next = slideEls.map(readDescriptor);
      // The observer fires for any mutation under the carousel; keep the
      // previous array when no slide's data changed, so Carousel does not
      // re-render (and re-sanitize every caption) for nothing.
      setSlides((prev) =>
        prev.length === next.length &&
        prev.every((slide, i) => sameDescriptor(slide, next[i] as typeof slide))
          ? prev
          : next,
      );
    }

    const observer = new MutationObserver(sync);
    observer.observe(hostEl, {
      childList: true,
      attributes: true,
      subtree: true,
      characterData: true,
    });
    sync();

    return () => observer.disconnect();
  }, [host]);

  return slides;
}
