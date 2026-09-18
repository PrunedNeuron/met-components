/**
 * The container-width cut point Carousel.css's own `@container
 * met-carousel` rule uses to switch `.met-carousel__caption` between its
 * two compositions (wide centered glass pill / tray normal-flow card
 * below the media). CSS has no way to import a JS constant, so this
 * number and Carousel.css's own `(max-width: 639.98px)` query are two
 * independent sources of truth - keep them hand-in-sync if either ever
 * changes.
 */
export const CAROUSEL_TRAY_MAX_WIDTH = 640;
