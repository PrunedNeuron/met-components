import Swiper from "swiper";
import swiperEffectFadeCss from "swiper/css/effect-fade?inline";
import swiperPaginationCss from "swiper/css/pagination?inline";
import swiperCoreCss from "swiper/css?inline";
import {
  A11y,
  Autoplay,
  EffectFade,
  Keyboard,
  Navigation,
  Pagination,
} from "swiper/modules";
import { adoptIntoShadowRoot, getSheet } from "./stylesheets";

/**
 * Carousel's own Swiper Core wiring, isolated in its own module and
 * statically imported by `Carousel.tsx`. Swiper stays confined to
 * `<met-carousel>`'s own lazily-fetched chunk either way - the lazy
 * boundary a page actually pays for is `entries/met-carousel.ts` itself
 * (only reached via `bootstrap.ts`'s `import.meta.glob`, when
 * `<met-carousel>` is genuinely present - see that file's own header
 * comment), and this module is a plain, ordinary dependency of
 * everything downstream of that one boundary. An earlier version of this
 * module was instead reached through a SECOND, sequential dynamic
 * `import()` inside `Carousel.tsx` - a page with no `<met-carousel>`
 * never paid for it either way, but a page WITH one paid for two
 * round trips in series (fetch the Carousel chunk, run it, discover the
 * `import()` call, fetch this chunk, run it, only THEN build the first
 * slide's own `<img>`) instead of one - see `scripts/check-bundle-size.mjs`'s
 * `SWIPER_MARKER`/carousel-chunk budget for how the merged chunk's size
 * is still verified to stay isolated from every OTHER component's own
 * chunk.
 *
 * Only the four modules Carousel's fixed feature set actually uses
 * (design.md/CAROUSEL.md's "don't expose every Swiper option") - importing
 * `swiper/modules` as a whole still tree-shakes down to just these once
 * bundled, since Vite/Rolldown can see exactly which named exports this
 * file destructures.
 *
 * Only the CSS each of those modules needs for its own layout MECHANICS
 * (slide flex sizing, fade positioning, pagination-bullet absolute
 * placement) - never `swiper/css/bundle` (every module's CSS, most of
 * them unused here). `swiper/css/navigation` is deliberately NOT
 * imported at all: Carousel's own nav `<button>`s (Carousel.tsx) never
 * carry the `.swiper-button-prev`/`-next` class names that stylesheet's
 * selectors target - matching `carousel_glass.txt`'s own `<button
 * class="carousel-nav ...">`, which never carried them either - so
 * Carousel.css alone is the one source of truth for their position/size/
 * appearance, with nothing to override.
 */
export { A11y, Autoplay, EffectFade, Keyboard, Navigation, Pagination, Swiper };

const SWIPER_ENGINE_SHEET_KEY = "swiper-engine";

/**
 * Adopts Swiper's own structural stylesheet into `node`'s shadow root -
 * see `shared/stylesheets.ts`'s `adoptIntoShadowRoot`/`getSheet`. Merged
 * into one cached `CSSStyleSheet` (parsed once, shared across every
 * `<met-carousel>` instance on the page) rather than adopting four
 * separate sheets - equivalent result, one fewer array to keep in sync.
 */
export function adoptSwiperStylesheet(node: Node): void {
  adoptIntoShadowRoot(
    node,
    getSheet(
      SWIPER_ENGINE_SHEET_KEY,
      swiperCoreCss + swiperEffectFadeCss + swiperPaginationCss,
    ),
  );
}
