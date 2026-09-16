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
 * renders nothing of its own. It exists only so its light-DOM element
 * gets the same typed, coerced accessor properties every other
 * `met-components` custom element gets (via `defineMetElement`/
 * `propCoercion.ts`) - `Carousel` (its only real reader) then reads a
 * slide's resolved `src`/`alt`/`title`/... directly off the live element
 * as plain typed properties, rather than re-parsing raw HTML attribute
 * strings itself. See `shared/useCarouselSlides.ts` for how Carousel
 * discovers and tracks these as its own light-DOM children, and
 * `components/carousel/Carousel.tsx`'s own header comment for why the
 * actual rendered slide markup lives entirely in Carousel's Shadow DOM
 * instead of here.
 */
export function CarouselSlide(_props: CarouselSlideProps): null {
  return null;
}
