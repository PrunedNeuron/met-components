import Swiper from "swiper";
import swiperEffectFadeCss from "swiper/css/effect-fade?inline";
import swiperNavigationCss from "swiper/css/navigation?inline";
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
 * Carousel's own Swiper Core wiring, isolated in one module so Swiper's
 * JS and CSS both live behind a single dynamic `import("./swiperEngine")`
 * call in `Carousel.tsx` - never a static import anywhere in
 * `Carousel.element.ts`'s own module graph. That's what keeps Swiper
 * confined to its own lazily-fetched chunk (a `swiper-*.js` chunk, not a
 * `met-*`/`wiki-*` one - see scripts/check-bundle-size.mjs's own budget
 * split): a page with no `<met-carousel>` never pays for it at all, and a
 * page with one pays once, shared across every carousel instance on it
 * (this module's own top-level imports only ever run once - the platform
 * module cache already deduplicates concurrent `import()` calls for the
 * same specifier, so no extra memoization wrapper is needed here the way
 * `mathjax/engine.ts`'s `ensureEngine()` needs one for its own actual
 * async setup work; there is none here beyond the import itself).
 *
 * Only the four modules Carousel's fixed feature set actually uses
 * (design.md/CAROUSEL.md's "don't expose every Swiper option") - importing
 * `swiper/modules` as a whole still tree-shakes down to just these once
 * bundled, since Vite/Rolldown can see exactly which named exports this
 * file destructures.
 *
 * Only the CSS each of those modules needs for its own layout MECHANICS
 * (slide flex sizing, fade positioning, nav/pagination absolute
 * placement) - never `swiper/css/bundle` (every module's CSS, most of
 * them unused here) and never Swiper's own default nav-arrow/pagination
 * *appearance* CSS, which Carousel.css fully overrides with the legacy
 * design's own values (real Lucide icons via shared/icons.tsx replace
 * Swiper's default icon-font arrows entirely).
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
      swiperCoreCss +
        swiperEffectFadeCss +
        swiperNavigationCss +
        swiperPaginationCss,
    ),
  );
}
