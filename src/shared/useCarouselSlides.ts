import { useLayoutEffect, useState } from "react";
import { carouselSlideContract } from "../contracts/carousel-slide.contract";
import { parseAttributeValue } from "../custom-elements/propCoercion";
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
  caption: string;
  srcset: string | undefined;
  sizes: string | undefined;
  /** Already validated via `isSafeUrl` - `undefined` if absent or unsafe (dropped, with a console diagnostic - see below). */
  href: string | undefined;
  actionLabel: string | undefined;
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

function readDescriptor(element: HTMLElement): CarouselSlideDescriptor {
  const src = readAttrString(element, "src") ?? "";
  const alt = readAttrString(element, "alt") ?? "";
  const title = readAttrString(element, "title") ?? "";
  const caption = readAttrString(element, "caption") ?? "";
  const srcsetRaw = readAttrString(element, "srcset");
  const sizes = readAttrString(element, "sizes");
  const hrefRaw = readAttrString(element, "href");
  const actionLabel = readAttrString(element, "actionLabel");
  const target =
    readAttrString(element, "target") === "_self" ? "_self" : "_blank";

  const srcset = srcsetRaw && isSafeSrcset(srcsetRaw) ? srcsetRaw : undefined;
  if (srcsetRaw && !srcset) {
    console.error(
      `<met-carousel-slide>: srcset="${srcsetRaw}" was dropped - an unsafe candidate URL scheme.`,
    );
  }
  const href = hrefRaw && isSafeUrl(hrefRaw, false) ? hrefRaw : undefined;
  if (hrefRaw && !href) {
    console.error(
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
      setSlides(slideEls.map(readDescriptor));
    }

    const observer = new MutationObserver(sync);
    observer.observe(hostEl, {
      childList: true,
      attributes: true,
      subtree: true,
    });
    sync();

    return () => observer.disconnect();
  }, [host]);

  return slides;
}
