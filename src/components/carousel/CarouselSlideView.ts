import { resolveSizes } from "../../shared/responsiveImage";
import type { CarouselSlideDescriptor } from "../../shared/useCarouselSlides";

/**
 * Builds one Carousel slide's actual rendered DOM subtree by hand, rather
 * than through React JSX - see `Carousel.tsx`'s own header comment for
 * why: Swiper Core needs to own `.swiper-wrapper`'s children directly
 * (cloning/repositioning them for `loop`/`effect: "fade"`), so letting
 * React's reconciler also touch that same subtree is the standard
 * Swiper+React footgun.
 *
 * A slide's own DOM is just its image (plus the bottom scrim, a pure CSS
 * `::before` - see Carousel.css). The caption - title/description/CTA -
 * is deliberately NOT built here: it lives OUTSIDE `.swiper-wrapper`
 * entirely, as a single persistent overlay Carousel.tsx renders as
 * ordinary React JSX (`CarouselCaption`), updated from the active slide's
 * descriptor on every `slideChange`. This is a structural fix, not a
 * stylistic one - Swiper's `effect: "fade"` animates `.swiper-slide`'s
 * own `opacity` directly (confirmed empirically: sampling
 * `getComputedStyle(slide).opacity` mid-transition ramps smoothly from 0
 * to 1 over the full 700ms crossfade), and a `backdrop-filter` element
 * living inside an ancestor whose `opacity` is actively animated hits a
 * different compositing path than one with a static, always-1 ancestor
 * chain - it visibly renders with weaker/less blur until that ancestor's
 * opacity settles back at 1. Moving the glass caption to a sibling of
 * `.met-carousel__viewport` (both children of `.met-carousel__frame`, an
 * ancestor chain Swiper never touches) removes the problem at its source
 * instead of choreographing around it.
 *
 * `createCarouselSlideElement` builds and returns a detached subtree;
 * `activateCarouselSlideImage` promotes a lazily-built slide's image to
 * actually fetch.
 */

const ACTIVE_SLIDE_CLASS = "swiper-slide-active";
const IMAGE_LOADING_CLASS = "met-carousel__image--loading";
const IMAGE_ERROR_CLASS = "met-carousel__image--error";

export type CreateCarouselSlideOptions = {
  /** Whether this slide should render as Swiper's initially active one (before Swiper itself has loaded/initialized - see Carousel.tsx's own header comment on why this is seeded up front rather than left blank until Swiper takes over). */
  isInitiallyActive: boolean;
  /** Whether this slide's image should fetch immediately - the first slide, plus whichever neighbors `lazyPreloadPrevNext` covers (see `activateCarouselSlideImage` below for how a slide initially built with this `false` gets promoted later). */
  eagerLoad: boolean;
};

function setImageSource(
  img: HTMLImageElement,
  slide: CarouselSlideDescriptor,
): void {
  img.src = slide.src;
  if (slide.srcset) img.srcset = slide.srcset;
}

/**
 * Promotes a not-yet-loaded slide's image to actually fetch - the
 * explicit, Shadow-DOM-safe lazy-loading mechanism Carousel uses instead
 * of the native `<img loading="lazy">` attribute, which `Figure.tsx`'s
 * own header comment already documents as unreliable inside a Shadow
 * DOM. Idempotent - a slide already carrying a real `src` (built
 * `eagerLoad: true`, or already promoted by an earlier call) is a no-op,
 * so `Carousel.tsx`'s `slideChange` handler can call this unconditionally
 * for every currently-nearby slide on every transition without
 * re-triggering a request that's already in flight/complete.
 */
export function activateCarouselSlideImage(slideEl: HTMLElement): void {
  const img = slideEl.querySelector<HTMLImageElement>(".met-carousel__image");
  const pendingSrc = img?.dataset.pendingSrc;
  if (!img || !pendingSrc) return;
  delete img.dataset.pendingSrc;
  const pendingSrcset = img.dataset.pendingSrcset;
  delete img.dataset.pendingSrcset;
  // Sources first: an <img> inside a <picture> picks its file from them,
  // so they must be in place before the image is given its own src.
  for (const source of img.parentElement?.querySelectorAll<HTMLSourceElement>(
    ":scope > source[data-pending-srcset]",
  ) ?? []) {
    source.srcset = source.dataset.pendingSrcset ?? "";
    delete source.dataset.pendingSrcset;
  }
  img.src = pendingSrc;
  if (pendingSrcset) img.srcset = pendingSrcset;
}

function buildImage(
  slide: CarouselSlideDescriptor,
  options: CreateCarouselSlideOptions,
): HTMLElement {
  const img = new Image();
  img.className = `met-carousel__image ${IMAGE_LOADING_CLASS}`;
  img.alt = slide.alt;
  // Never `auto`: this carousel lazy-loads in script, not with native
  // `loading=lazy`, which is what `auto` requires.
  const sizes = resolveSizes(slide.sizes, false);
  if (sizes) img.sizes = sizes;
  // decoding="async" (not native loading="lazy" - see this file's own
  // header comment and activateCarouselSlideImage's) lets the browser
  // decode off the main thread without blocking first paint of whatever
  // else is already on screen; combined with the opacity-until-loaded
  // gating below, the image only ever becomes visible fully decoded and
  // ready to paint in one frame - never progressively, top-to-bottom, the
  // way the legacy carousel's un-gated <img> could.
  img.decoding = "async";

  // The server's AVIF/WebP candidates, in its preference order, are in
  // place BEFORE the image gets a src (an <img> inside a <picture> picks
  // its file from them). A lazy slide keeps them inert (data-pending-
  // srcset) until activated, or the <picture> would fetch an image that is
  // not supposed to load yet.
  let root: HTMLElement = img;
  if (slide.sources.length > 0) {
    const picture = document.createElement("picture");
    picture.className = "met-picture";
    for (const source of slide.sources) {
      const el = document.createElement("source");
      el.type = source.type;
      if (sizes) el.sizes = sizes;
      if (options.eagerLoad) el.srcset = source.srcset;
      else el.dataset.pendingSrcset = source.srcset;
      picture.appendChild(el);
    }
    picture.appendChild(img);
    root = picture;
  }

  if (options.eagerLoad) {
    img.fetchPriority = options.isInitiallyActive ? "high" : "auto";
    setImageSource(img, slide);
    // Already fully available - typically the server-rendered fallback
    // image this replaces, still on screen. Fading in from transparent
    // would blank the handoff for nothing, so show it at once instead,
    // decoded synchronously so its first painted frame is a complete one.
    // Anything else (still loading, a srcset still selecting) takes the
    // gated reveal below.
    if (img.complete && img.naturalWidth > 0) {
      img.decoding = "sync";
      img.classList.remove(IMAGE_LOADING_CLASS);
    }
  } else {
    // Deliberately NOT setting img.src at all yet - see
    // activateCarouselSlideImage's own comment. dataset (not a plain JS
    // closure variable) so a fresh createCarouselSlideElement call is
    // never needed just to promote this later; Carousel.tsx only ever
    // holds a reference to the built element, not this options object.
    img.dataset.pendingSrc = slide.src;
    if (slide.srcset) img.dataset.pendingSrcset = slide.srcset;
  }

  /**
   * Reveals the image once it's genuinely ready to paint in one frame -
   * not merely once the `load` event fires. `load` only means the bytes
   * are down; the browser may still decode a large photo across several
   * frames after that, which is exactly the visible top-to-bottom paint
   * this component exists to eliminate (see this file's own header
   * comment). `img.decode()` (supported in every browser this project
   * targets) forces that decode to finish off the main thread and
   * resolves only once the image is actually paint-ready, so the opacity
   * transition below only ever starts on a fully decoded frame.
   *
   * A `decode()` rejection does NOT mean the image failed - it can reject
   * for reasons unrelated to the image's own validity (e.g. the browser
   * aborting a decode already in flight because `src` changed again -
   * see `activateCarouselSlideImage`). Since `load` already fired
   * successfully by the time this runs, the image is real and displayable
   * either way - a rejection here still reveals it (`loaded` stays
   * `true`), it just skips the "wait for a fully decoded frame"
   * refinement for that one image rather than hiding it indefinitely.
   */
  async function reveal(loaded: boolean): Promise<void> {
    if (loaded && typeof img.decode === "function") {
      try {
        await img.decode();
      } catch {
        // See this function's own comment - fall through and reveal anyway.
      }
    }
    img.classList.remove(IMAGE_LOADING_CLASS);
    img.classList.toggle(IMAGE_ERROR_CLASS, !loaded);
  }
  img.addEventListener("load", () => void reveal(true), { once: true });
  img.addEventListener("error", () => void reveal(false), { once: true });
  // The cached-image race (see shared/useImageLoadStatus.ts's identical
  // fix): a cached image can already be `.complete` the instant `src` is
  // assigned above, before either listener has any chance to fire.
  if (options.eagerLoad && img.complete) {
    void reveal(img.naturalWidth > 0);
  }

  return root;
}

export function createCarouselSlideElement(
  slide: CarouselSlideDescriptor,
  options: CreateCarouselSlideOptions,
): HTMLElement {
  const slideEl = document.createElement("div");
  slideEl.className = options.isInitiallyActive
    ? `swiper-slide met-carousel__slide ${ACTIVE_SLIDE_CLASS}`
    : "swiper-slide met-carousel__slide";
  slideEl.setAttribute("role", "group");
  slideEl.setAttribute(
    "aria-label",
    slide.alt || slide.title || `slide ${slide.href ?? ""}`,
  );

  slideEl.appendChild(buildImage(slide, options));

  // Stops a DESCENDANT's own opacity/transform transition (e.g. this
  // slide's own image's load-fade - `buildImage`'s `reveal()` above) from
  // ever reaching a bubble-phase listener above this element - registered
  // on the CAPTURE phase specifically, so it runs before any such
  // listener a slide's own ancestors (including Swiper itself) might
  // have, regardless of exact listener registration order. `e.target !==
  // slideEl` lets the slide's OWN transitionend (Swiper's own opacity
  // fade, applied directly to this element) through untouched - only a
  // descendant-originated one is ever swallowed here.
  //
  // Root cause of a real, reproducible bug found during this component's
  // own development: Swiper's fade effect listens for a `transitionend`
  // on the slide element to know its own opacity transition finished,
  // apparently matched by `event.propertyName` alone rather than also
  // checking `event.target` - a descendant's own opacity/transform
  // transition bubbling up is therefore indistinguishable to Swiper from
  // its own transition completing, corrupting its internal "still
  // animating" lock and leaving `slidePrev()`/`slideNext()` (and their
  // nav buttons) permanently inert after the very first navigation. Still
  // needed even now that the caption itself has moved out of this
  // element entirely (see this file's own header comment) - the image's
  // own load-fade transition is reason enough on its own.
  slideEl.addEventListener(
    "transitionend",
    (e) => {
      if (e.target !== slideEl) e.stopPropagation();
    },
    true,
  );

  return slideEl;
}
