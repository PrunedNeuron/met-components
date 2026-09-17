import { postProcess, sanitizeRichText } from "../../shared/RichCaption";
import type { CarouselSlideDescriptor } from "../../shared/useCarouselSlides";

/**
 * Builds one Carousel slide's actual rendered DOM subtree by hand, rather
 * than through React JSX - see `Carousel.tsx`'s own header comment for
 * why: Swiper Core needs to own `.swiper-wrapper`'s children directly
 * (cloning/repositioning them for `loop`/`effect: "fade"`), so letting
 * React's reconciler also touch that same subtree is the standard
 * Swiper+React footgun. This is the vanilla-DOM-building equivalent of
 * the legacy carousel's own `renderSlide()` template-literal function -
 * same flat structure (image, scrim, title, body text, CTA - no wrapper
 * around title/body/CTA, matching `.slide-caption`'s own direct children
 * in `carousel_glass.txt`) - but built via `createElement`/`textContent`
 * (never `innerHTML` string interpolation) since a slide's `title`/
 * `caption` are wiki-authored content, not a fixed developer-written
 * template.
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
  img.src = pendingSrc;
  if (pendingSrcset) img.srcset = pendingSrcset;
}

function buildImage(
  slide: CarouselSlideDescriptor,
  options: CreateCarouselSlideOptions,
): HTMLImageElement {
  const img = new Image();
  img.className = `met-carousel__image ${IMAGE_LOADING_CLASS}`;
  img.alt = slide.alt;
  if (slide.sizes) img.sizes = slide.sizes;
  // decoding="async" (not native loading="lazy" - see this file's own
  // header comment and activateCarouselSlideImage's) lets the browser
  // decode off the main thread without blocking first paint of whatever
  // else is already on screen; combined with the opacity-until-loaded
  // gating below, the image only ever becomes visible fully decoded and
  // ready to paint in one frame - never progressively, top-to-bottom, the
  // way the legacy carousel's un-gated <img> could.
  img.decoding = "async";

  if (options.eagerLoad) {
    img.fetchPriority = options.isInitiallyActive ? "high" : "auto";
    setImageSource(img, slide);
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

  return img;
}

/**
 * Flat caption structure - `<h3>` title, `<p>` description, optional
 * `<a>` CTA, no wrapper div around them - matching `carousel_glass.txt`'s
 * `.slide-caption > h3, p, a.slide-btn` exactly (its own actual width-
 * fitting behavior, `fitCaptionsToBalancedText()`, measures these same
 * three child types directly - see `useBalancedCarouselCaptions.ts`).
 */
function buildCaption(slide: CarouselSlideDescriptor): HTMLElement {
  const caption = document.createElement("div");
  caption.className = "met-carousel__caption";

  const title = document.createElement("h3");
  title.className = "met-carousel__title";
  const titleHtml = sanitizeRichText(slide.title ?? "");
  title.innerHTML = titleHtml;
  postProcess(title, titleHtml);
  caption.appendChild(title);

  const description = document.createElement("p");
  description.className = "met-carousel__description";
  const captionHtml = sanitizeRichText(slide.caption ?? "");
  description.innerHTML = captionHtml;
  postProcess(description, captionHtml);
  caption.appendChild(description);

  if (slide.href) {
    const cta = document.createElement("a");
    cta.className = "met-carousel__cta";
    cta.href = slide.href;
    cta.target = slide.target;
    if (slide.target === "_blank") cta.rel = "noopener noreferrer";
    cta.textContent = slide.actionLabel || "Learn more";
    caption.appendChild(cta);
  }

  return caption;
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
  slideEl.appendChild(buildCaption(slide));

  // Stops the caption's own opacity/transform entry transition (still
  // present - Carousel.css's `.met-carousel__caption` - see this file's
  // own header comment) from ever reaching a bubble-phase listener above
  // this element - registered on the CAPTURE phase specifically, so it
  // runs before any such listener a slide's own ancestors (including
  // Swiper itself) might have, regardless of exact listener registration
  // order. `e.target !== slideEl` lets the slide's OWN transitionend
  // (Swiper's own opacity fade, applied directly to this element) through
  // untouched - only a descendant-originated one is ever swallowed here.
  //
  // Root cause of a real, reproducible bug found during this component's
  // own development, confirmed still applicable after removing every
  // invented caption interaction: Swiper's fade effect listens for a
  // `transitionend` on the slide element to know its own opacity
  // transition finished, apparently matched by `event.propertyName` alone
  // rather than also checking `event.target` - the caption's own opacity/
  // transform transition bubbling up on every slide change is therefore
  // indistinguishable to Swiper from its own transition completing,
  // corrupting its internal "still animating" lock and leaving
  // `slidePrev()`/`slideNext()` (and their nav buttons) permanently inert
  // after the very first navigation.
  slideEl.addEventListener(
    "transitionend",
    (e) => {
      if (e.target !== slideEl) e.stopPropagation();
    },
    true,
  );

  return slideEl;
}
