/**
 * The container-width cut points Carousel.css's own `@container
 * met-carousel` rules use to switch `.met-carousel__caption` between its
 * three compositions (wide centered glass pill / intermediate lower-third
 * band / narrow normal-flow card). CSS has no way to import a JS constant,
 * so these two numbers and Carousel.css's own `(max-width: 639.98px)` /
 * `(max-width: 479.98px)` queries are two independent sources of truth -
 * keep them hand-in-sync if either ever changes.
 */
export const CAROUSEL_INTERMEDIATE_MAX_WIDTH = 640;
export const CAROUSEL_NARROW_MAX_WIDTH = 480;
