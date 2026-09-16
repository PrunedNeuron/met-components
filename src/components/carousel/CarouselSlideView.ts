import { postProcess, sanitizeRichText } from "../../shared/RichCaption";
import type { CarouselSlideDescriptor } from "../../shared/useCarouselSlides";

/**
 * Builds one Carousel slide's actual rendered DOM subtree by hand, rather
 * than through React JSX - see `Carousel.tsx`'s own header comment for
 * why: Swiper Core needs to own `.swiper-wrapper`'s children directly
 * (cloning/repositioning them for `loop`/`effect: "fade"`), so letting
 * React's reconciler also touch that same subtree is the standard
 * Swiper+React footgun. This is the vanilla-DOM-building equivalent of
 * the legacy carousel's own `createSlide()` template-literal function -
 * same structure (image, scrim, title, body, CTA, chevron), but built via
 * `createElement`/`textContent` (never `innerHTML` string interpolation)
 * since a slide's `title`/`caption` are wiki-authored content, not a
 * fixed developer-written template.
 *
 * Every function here is a small, independently testable pure(ish) DOM
 * operation - `createCarouselSlideElement` builds and returns a detached
 * subtree; `initCarouselSlideCaptionExpand` (called by `Carousel.tsx`
 * only once the element is actually attached - layout measurement needs
 * a connected node) wires up the hover-to-expand behavior.
 */

const KEN_BURNS_ACTIVE_CLASS = "swiper-slide-active";
const IMAGE_LOADING_CLASS = "met-carousel__image--loading";
const IMAGE_ERROR_CLASS = "met-carousel__image--error";
const CAPTION_EXPANDED_CLASS = "met-carousel__caption--expanded";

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

function buildChevron(): SVGSVGElement {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("class", "met-carousel__chevron");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "2.5");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  for (const points of ["6 4 12 10 18 4", "6 12 12 18 18 12"]) {
    const polyline = document.createElementNS(
      "http://www.w3.org/2000/svg",
      "polyline",
    );
    polyline.setAttribute("points", points);
    svg.appendChild(polyline);
  }
  return svg;
}

function buildCaption(slide: CarouselSlideDescriptor): HTMLElement {
  const caption = document.createElement("div");
  caption.className = "met-carousel__caption";

  const title = document.createElement("h3");
  title.className = "met-carousel__title";
  const titleHtml = sanitizeRichText(slide.title ?? "");
  title.innerHTML = titleHtml;
  postProcess(title, titleHtml);

  const body = document.createElement("div");
  body.className = "met-carousel__caption-body";

  const description = document.createElement("p");
  description.className = "met-carousel__description";
  const captionHtml = sanitizeRichText(slide.caption ?? "");
  description.innerHTML = captionHtml;
  postProcess(description, captionHtml);
  body.appendChild(description);

  if (slide.href) {
    const cta = document.createElement("a");
    cta.className = "met-carousel__cta";
    cta.href = slide.href;
    cta.target = slide.target;
    if (slide.target === "_blank") cta.rel = "noopener noreferrer";
    cta.textContent = slide.actionLabel || "Learn more";
    body.appendChild(cta);
  }

  const chevronWrap = document.createElement("div");
  chevronWrap.className = "met-carousel__chevron-wrap";
  chevronWrap.setAttribute("aria-hidden", "true");
  chevronWrap.appendChild(buildChevron());

  caption.append(title, body, chevronWrap);
  return caption;
}

export function createCarouselSlideElement(
  slide: CarouselSlideDescriptor,
  options: CreateCarouselSlideOptions,
): HTMLElement {
  const slideEl = document.createElement("div");
  slideEl.className = options.isInitiallyActive
    ? `swiper-slide met-carousel__slide ${KEN_BURNS_ACTIVE_CLASS}`
    : "swiper-slide met-carousel__slide";
  slideEl.setAttribute("role", "group");
  slideEl.setAttribute(
    "aria-label",
    slide.alt || slide.title || `slide ${slide.href ?? ""}`,
  );

  slideEl.appendChild(buildImage(slide, options));
  slideEl.appendChild(buildCaption(slide));

  // Stops every descendant's own CSS transitionend (the caption's opacity/
  // transform reveal, the CTA's hover transition, the chevron's rotate,
  // the caption-body's max-height expand/collapse - all Carousel.css)
  // from ever reaching a listener above this element - registered on the
  // CAPTURE phase specifically, so it runs before any bubble-phase
  // listener a slide's own ancestors (including Swiper itself) might have,
  // regardless of exact listener registration order. `e.target !== slideEl`
  // lets the slide's OWN transitionend (Swiper's own opacity fade,
  // applied directly to this element) through untouched - only a
  // descendant-originated one is ever swallowed here.
  //
  // Root cause of a real, reproducible bug found during this component's
  // own development: Swiper's fade effect listens for a `transitionend`
  // on the slide element to know its own opacity transition finished,
  // apparently matched by `event.propertyName` alone rather than also
  // checking `event.target` - any one of this slide's own descendant
  // `opacity`/`transform` transitions bubbling up on every slide change
  // was therefore indistinguishable to Swiper from its own transition
  // completing, corrupting its internal "still animating" lock and
  // leaving `slidePrev()`/`slideNext()` (and their nav buttons)
  // permanently inert after the very first navigation. The image's own
  // Ken Burns effect is a CSS `animation`, not a `transition` (a distinct
  // event, `animationend`), so it was never affected either way.
  slideEl.addEventListener(
    "transitionend",
    (e) => {
      if (e.target !== slideEl) e.stopPropagation();
    },
    true,
  );

  return slideEl;
}

/**
 * Wires up the legacy carousel's own hover-to-expand caption behavior -
 * ported from its `initCaptionHover()`, same measurement approach
 * (collapsed height = one line's own line-height; expand to the caption
 * body's real `scrollHeight`), same "skip entirely if the caption already
 * fits in one line" short-circuit. Must run only once `slideEl` is
 * genuinely attached to a connected document - `getComputedStyle`/
 * `scrollHeight` need real layout, which a detached subtree (the state
 * `createCarouselSlideElement` returns it in) doesn't have.
 *
 * Returns a disposer removing the listeners this attaches - Carousel.tsx
 * discards the whole element (not this one measurement wiring in
 * isolation) whenever it rebuilds slide DOM, but calling it explicitly
 * keeps this function's own contract complete/self-contained rather than
 * relying on the caller to know that detail.
 */
export function initCarouselSlideCaptionExpand(
  slideEl: HTMLElement,
): () => void {
  const caption = slideEl.querySelector<HTMLElement>(".met-carousel__caption");
  const body = slideEl.querySelector<HTMLElement>(
    ".met-carousel__caption-body",
  );
  const description = slideEl.querySelector<HTMLElement>(
    ".met-carousel__description",
  );
  const chevronWrap = slideEl.querySelector<HTMLElement>(
    ".met-carousel__chevron-wrap",
  );
  const cta = slideEl.querySelector<HTMLElement>(".met-carousel__cta");
  if (!caption || !body || !description) return () => {};
  // Rebound to non-null-typed bindings: TS's control-flow narrowing of
  // the guard above doesn't persist into the nested `function`
  // declarations below (a known TS limitation for hoisted function
  // declarations, unlike arrow functions in the same scope) - these two
  // are read there.
  const captionEl: HTMLElement = caption;
  const bodyEl: HTMLElement = body;

  const lineHeightPx = Math.round(
    Number.parseFloat(getComputedStyle(description).lineHeight),
  );
  const collapsedHeight = Number.isNaN(lineHeightPx) ? 26 : lineHeightPx;
  body.style.maxHeight = `${collapsedHeight}px`;

  // Measure the fully-expanded height by briefly forcing the expanded
  // state, then reverting - the same "measure once at mount, don't
  // re-measure on resize" tradeoff the legacy implementation made.
  caption.classList.add(CAPTION_EXPANDED_CLASS);
  void body.offsetWidth;
  const fullHeight = body.scrollHeight;
  const descriptionHeight = description.scrollHeight;
  caption.classList.remove(CAPTION_EXPANDED_CLASS);

  const textFits = descriptionHeight <= collapsedHeight + 2;

  if (textFits) {
    if (chevronWrap) chevronWrap.style.display = "none";
    caption.style.cursor = "default";
    if (cta) {
      caption.classList.add(CAPTION_EXPANDED_CLASS);
      cta.style.transition = "none";
      cta.style.opacity = "1";
      cta.style.transform = "translateY(0)";
      body.style.maxHeight = `${fullHeight}px`;
    }
    return () => {};
  }

  function onEnter() {
    captionEl.classList.add(CAPTION_EXPANDED_CLASS);
    void bodyEl.offsetWidth;
    bodyEl.style.maxHeight = `${bodyEl.scrollHeight}px`;
  }
  function onLeave() {
    bodyEl.style.maxHeight = `${collapsedHeight}px`;
    bodyEl.addEventListener(
      "transitionend",
      () => captionEl.classList.remove(CAPTION_EXPANDED_CLASS),
      { once: true },
    );
  }
  captionEl.addEventListener("mouseenter", onEnter);
  captionEl.addEventListener("mouseleave", onLeave);
  return () => {
    captionEl.removeEventListener("mouseenter", onEnter);
    captionEl.removeEventListener("mouseleave", onLeave);
  };
}
