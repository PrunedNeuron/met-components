export type CarouselSlideProps = {
  /** Image URL - any format the browser supports. */
  src: string;
  /** Accessible alt text. */
  alt?: string;
  /** Short heading shown over the image. */
  title?: string;
  /** The slide's body text. May contain rich HTML - see the "Rich captions" docs page. */
  caption?: string;
  /** Standard HTML `srcset`, for a higher-resolution image on denser displays. */
  srcset?: string;
  /** Standard HTML `sizes`. Only meaningful together with a width-descriptor `srcset`. */
  sizes?: string;
  /** Wraps the slide's call-to-action button around this URL. No button renders without it. */
  href?: string;
  /** The call-to-action button's label. Only meaningful together with `href`. */
  actionLabel?: string;
  /** Where `href` opens. */
  target?: "_blank" | "_self";
};

/**
 * `<met-carousel-slide>`'s React component - deliberately headless: it
 * renders nothing of its own, and the custom element doesn't render it at
 * all (CarouselSlide.element.ts registers a light element via
 * `defineMetLightElement`, so the slide's fallback image keeps rendering
 * until its parent carousel upgrades). The element still gets the same
 * typed, coerced accessor properties (`propCoercion.ts`) for
 * JS/programmatic authoring (`el.src = "..."`). `Carousel`
 * (its only real reader) does NOT read those properties, though -
 * `shared/useCarouselSlides.ts`'s own `readDescriptor` reads a slide's
 * resolved `src`/`alt`/`title`/... straight off its raw HTML attributes
 * instead (see that function's own header comment on why: a slide child
 * can still be a plain, not-yet-upgraded `HTMLElement` with no coerced
 * properties at all the moment Carousel's own MutationObserver first
 * syncs, since `<met-carousel>`/`<met-carousel-slide>` upgrade
 * independently). See `components/carousel/Carousel.tsx`'s own header
 * comment for why the actual rendered slide markup lives entirely in
 * Carousel's Shadow DOM instead of here.
 */
export function CarouselSlide(_props: CarouselSlideProps): null {
  return null;
}
