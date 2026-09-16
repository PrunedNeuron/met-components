import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type SwiperCore from "swiper";
import { dispatchHostEvent } from "../../shared/hostEvents";
import { ArrowLeft, ArrowRight, Pause, Play } from "../../shared/icons";
import {
  type CarouselSlideDescriptor,
  useCarouselSlides,
} from "../../shared/useCarouselSlides";
import {
  activateCarouselSlideImage,
  createCarouselSlideElement,
  initCarouselSlideCaptionExpand,
} from "./CarouselSlideView";

export type CarouselProps = {
  /** Accessible name for the carousel region, e.g. "PROM highlights". */
  label?: string;
  /** @default true */
  autoplay?: boolean;
  /** Milliseconds each slide stays on screen. @default 20000 */
  autoplayDelay?: number;
  /** The zero-based index of the slide shown first. @default 0 */
  initialSlide?: number;
};

// How many neighboring slides on each side load eagerly alongside the
// initially-active one - see CarouselSlideView.ts's own
// activateCarouselSlideImage. Kept at 1 (matching CAROUSEL.md's own
// "tuned to one adjacent slide") - large enough that a manual next/prev
// click almost always lands on an already-loading image, small enough
// that a 12-slide carousel never fetches more than 3 images up front.
const LAZY_PRELOAD_PREV_NEXT = 1;

/**
 * A plain content-equality signature for the slide array
 * `useCarouselSlides` returns - used as this component's own Swiper-
 * rebuild effect dependency instead of the array reference itself, which
 * changes on every light-DOM MutationObserver sync regardless of whether
 * anything a Carousel actually renders differently (see
 * `useCarouselSlides.ts`'s own header comment on why it re-reads on every
 * attribute mutation, not just childList changes). JSON.stringify rather
 * than a hand-picked join separator - simpler, and never ambiguous about
 * where one field/slide ends and the next begins.
 */
function slidesSignature(slides: readonly CarouselSlideDescriptor[]): string {
  return JSON.stringify(
    slides.map((s) => [
      s.src,
      s.alt,
      s.title,
      s.caption,
      s.srcset,
      s.sizes,
      s.href,
      s.actionLabel,
      s.target,
    ]),
  );
}

/**
 * `<met-carousel>`'s React component - Swiper Core lifecycle,
 * orchestration, and the fixed navigation/pagination/play-pause chrome.
 *
 * Deliberately does NOT render its slides through this render's own JSX.
 * Swiper Core needs to directly own `.swiper-wrapper`'s children - it
 * clones/repositions them for `loop: true` and the fade effect, and
 * drives touch/drag on them directly - so letting React's reconciler also
 * manage that same subtree on every re-render is the standard Swiper+
 * React failure mode (React throws trying to remove/reorder a node Swiper
 * already moved). The split instead is: this component's OWN chrome
 * (frame, pagination container, nav/play-pause buttons) is ordinary,
 * React-owned JSX - Swiper only ever reads/writes `classList`/`disabled`
 * on those via the real element refs passed as `navigation.nextEl`/
 * `prevEl`/`pagination.el`, never reparenting them. `.swiper-wrapper`
 * itself is rendered once, permanently empty in JSX
 * (`<div className="swiper-wrapper" ref={wrapperRef} />`); an effect
 * imperatively builds/replaces its real children via
 * `CarouselSlideView.ts`'s DOM-builder functions instead, and calls
 * `swiper.update()` (loop-aware) afterward.
 *
 * Swiper's own JS/CSS are loaded through one dynamic
 * `import("../../shared/swiperEngine")` call inside this component - never
 * a static import anywhere in `Carousel.element.ts`'s own module graph -
 * so Swiper stays confined to its own lazily-fetched chunk (see that
 * module's own header comment): a page with no `<met-carousel>` never
 * pays for it, and this component's own frame (fixed CSS height, see
 * Carousel.css) paints immediately, with zero layout shift, whether
 * Swiper has finished loading yet or not.
 */
export function Carousel({
  label,
  autoplay = true,
  autoplayDelay = 20_000,
  initialSlide = 0,
  container,
}: CarouselProps & { container?: ShadowRoot }) {
  const swiperRootRef = useRef<HTMLDivElement>(null);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const paginationRef = useRef<HTMLDivElement>(null);
  const prevRef = useRef<HTMLButtonElement>(null);
  const nextRef = useRef<HTMLButtonElement>(null);

  const slides = useCarouselSlides(container);
  const signature = useMemo(() => slidesSignature(slides), [slides]);
  // Escapes the async Swiper-mount effect's stale closure (see that
  // effect's own comment) - kept fresh on every render, synchronously,
  // so the dynamic import's continuation always sees whichever slides
  // were current by the time it actually resolves, regardless of how
  // many renders happened while it was in flight.
  const slidesRef = useRef(slides);
  slidesRef.current = slides;

  const reducedMotion =
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  // `prefers-reduced-motion: reduce` disables autoplay entirely (CAROUSEL.md
  // design), not merely a faster Swiper transition - see the `speed`
  // passed to `new Swiper()` below for the transition half of that.
  const autoplayEnabled = autoplay && !reducedMotion;

  const [isPlaying, setIsPlaying] = useState(autoplayEnabled);
  // The user-facing intent (what the play/pause button itself reflects) -
  // distinct from whether the engine is ACTUALLY rotating right now,
  // which also depends on transient conditions (off-screen, hidden tab)
  // that must never flip this button's own icon - see
  // syncEngineAutoplay's own comment.
  const desiredPlayingRef = useRef(autoplayEnabled);
  const inViewportRef = useRef(true);
  const tabHiddenRef = useRef(
    typeof document !== "undefined" && document.hidden,
  );

  const swiperRef = useRef<SwiperCore | null>(null);
  const captionDisposersRef = useRef<(() => void)[]>([]);
  const clampedInitialSlide = Math.max(0, Math.floor(initialSlide) || 0);
  // The signature rebuildSlideDom last actually rebuilt against - lets it
  // skip a genuinely redundant rebuild (see its own comment on why that
  // matters, not just for efficiency).
  const lastBuiltSignatureRef = useRef<string | null>(null);

  const rebuildSlideDom = useCallback((): void => {
    const wrapper = wrapperRef.current;
    if (!wrapper) return;
    const currentSignature = slidesSignature(slidesRef.current);
    // Skips a genuinely redundant rebuild - e.g. the live-edit effect
    // below firing from a MutationObserver sync that didn't actually
    // change any reported slide value. Cheap, and avoids the small
    // churn of discarding and recreating identical DOM nodes (which,
    // once Swiper exists, also means an avoidable loopDestroy()/
    // loopCreate()/update() pass - see the mount effect's own comment on
    // why that pair is never something to call gratuitously).
    if (currentSignature === lastBuiltSignatureRef.current) return;
    lastBuiltSignatureRef.current = currentSignature;

    for (const dispose of captionDisposersRef.current) dispose();
    captionDisposersRef.current = [];
    wrapper.replaceChildren();
    for (const [index, slide] of slidesRef.current.entries()) {
      const slideEl = createCarouselSlideElement(slide, {
        isInitiallyActive: index === clampedInitialSlide,
        eagerLoad:
          Math.abs(index - clampedInitialSlide) <= LAZY_PRELOAD_PREV_NEXT,
      });
      wrapper.appendChild(slideEl);
      captionDisposersRef.current.push(initCarouselSlideCaptionExpand(slideEl));
    }
    const swiper = swiperRef.current;
    if (!swiper) return;
    if (swiper.params.loop) {
      swiper.loopDestroy();
      swiper.loopCreate();
    }
    swiper.update();
  }, [clampedInitialSlide]);

  /**
   * The single source of truth for whether the engine should actually be
   * rotating right now: the user's own intent AND every transient
   * "would this benefit anyone" gate. Called after any one of those
   * changes - never touches `isPlaying`/`desiredPlayingRef`, which only
   * the play/pause button and the focus-in handler (a real, sticky pause,
   * not a transient gate - see the governor effect below) ever change.
   * Stable across renders (empty deps - it only ever reads refs), so
   * effects below can safely list it as a real dependency.
   */
  const syncEngineAutoplay = useCallback((): void => {
    const swiper = swiperRef.current;
    if (!swiper?.autoplay) return;
    const shouldRun =
      desiredPlayingRef.current &&
      inViewportRef.current &&
      !tabHiddenRef.current;
    if (shouldRun) swiper.autoplay.start();
    else swiper.autoplay.stop();
  }, []);

  // Mounts Swiper exactly once for this instance's lifetime.
  // biome-ignore lint/correctness/useExhaustiveDependencies: mount-once by design - autoplay/autoplayDelay/label/initialSlide/reducedMotion are read once here (a prop change mid-life isn't expected for this component, matching FigureGrid/Figure's own layout-affecting props); slidesRef/clampedInitialSlide are refs/derived-from-props already covered.
  useEffect(() => {
    let destroyed = false;

    (async () => {
      const engine = await import("../../shared/swiperEngine");
      if (destroyed) return;
      const root = swiperRootRef.current;
      if (!root) return;
      engine.adoptSwiperStylesheet(root);
      // Builds the real slide DOM BEFORE Swiper's own constructor ever
      // sees this wrapper - not merely "as early as possible". Swiper's
      // `loop: true` setup at construction time computes real internal
      // bookkeeping (loopedSlides, clone placement) from whatever slides
      // physically exist in `.swiper-wrapper` at that exact moment; a
      // component built here, then "corrected" afterward via
      // `loopDestroy()`/`loopCreate()` once the real content shows up,
      // does not fully reset that bookkeeping - confirmed directly (a
      // real, reproducible bug during this component's own development:
      // `slidePrev()` - both the button and the bare API call - went
      // permanently inert after such a correction, `slideNext()`
      // unaffected). Awaiting the dynamic import above already means
      // `slidesRef.current` is reliably fresh by this point (any
      // in-flight `useCarouselSlides` layout-effect update has long since
      // landed - see that ref's own comment), so there is no race left
      // to protect against by building twice.
      rebuildSlideDom();

      const swiper = new engine.Swiper(root, {
        modules: [
          engine.A11y,
          engine.Autoplay,
          engine.EffectFade,
          engine.Keyboard,
          engine.Navigation,
          engine.Pagination,
        ],
        loop: slidesRef.current.length > 1,
        initialSlide: clampedInitialSlide,
        speed: reducedMotion ? 0 : 700,
        effect: "fade",
        fadeEffect: { crossFade: true },
        // No `enabled: false` here - confirmed directly (a real,
        // reproducible bug during this component's own development) that
        // constructing Swiper's Autoplay module already disabled leaves
        // it permanently inert: `enabled` gates whether the module sets
        // itself up at all, not merely whether it starts, so a later
        // `swiper.autoplay.start()` call never actually starts anything.
        // Swiper is therefore allowed to auto-start normally here;
        // `syncEngineAutoplay()` (called once right below, and by the
        // viewport/focus governor effect) immediately corrects that to a
        // `stop()` if this instance shouldn't actually be running yet
        // (off-screen, hidden tab, or the user already paused it) - close
        // enough to instant that it's never visibly running first.
        autoplay: autoplayEnabled
          ? {
              delay: autoplayDelay,
              disableOnInteraction: false,
              pauseOnMouseEnter: true,
            }
          : false,
        pagination: {
          el: paginationRef.current ?? undefined,
          clickable: true,
          // false, matching the legacy carousel's own actual config
          // (not CAROUSEL.md's paraphrase, which says `true`) - dynamic
          // bullets use scale-based sizing for a tapering effect, which
          // fights the golden design's own fixed 26px-wide active pill
          // (Carousel.css) rather than complementing it.
          dynamicBullets: false,
        },
        navigation: {
          nextEl: nextRef.current ?? undefined,
          prevEl: prevRef.current ?? undefined,
        },
        keyboard: { enabled: true, onlyInViewport: true },
        a11y: {
          enabled: true,
          prevSlideMessage: "Previous slide",
          nextSlideMessage: "Next slide",
          paginationBulletMessage: "Go to slide {{index}}",
        },
        on: {
          slideChangeTransitionStart(instance) {
            const active = instance.slides[instance.activeIndex];
            if (active instanceof HTMLElement) {
              activateCarouselSlideImage(active);
            }
            for (let d = 1; d <= LAZY_PRELOAD_PREV_NEXT; d++) {
              const neighbor = instance.slides[instance.activeIndex + d];
              const other = instance.slides[instance.activeIndex - d];
              if (neighbor instanceof HTMLElement)
                activateCarouselSlideImage(neighbor);
              if (other instanceof HTMLElement)
                activateCarouselSlideImage(other);
            }
          },
          slideChange(instance) {
            dispatchHostEvent(container, "met-carousel-navigate", {
              index: instance.realIndex,
            });
          },
        },
      });
      swiperRef.current = swiper;
      if (autoplayEnabled) syncEngineAutoplay();
    })();

    return () => {
      destroyed = true;
      swiperRef.current?.destroy(true, true);
      swiperRef.current = null;
      for (const dispose of captionDisposersRef.current) dispose();
      captionDisposersRef.current = [];
    };
  }, []);

  // Rebuilds slide DOM whenever the slides' actual content changes - a
  // live-preview edit, or a slide added/removed/reordered. A no-op on the
  // very first render (the mount effect above already built the initial
  // set) since `swiperRef.current` is still null at that point.
  // biome-ignore lint/correctness/useExhaustiveDependencies: `signature` is deliberately a trigger-only dependency, never read inside this effect's own body directly - `rebuildSlideDom` itself reads the always-fresh `slidesRef` instead. Removing it (as the linter suggests) would stop this effect from ever re-running when slide content actually changes.
  useEffect(() => {
    if (!swiperRef.current) return;
    rebuildSlideDom();
  }, [signature, rebuildSlideDom]);

  // The autoplay governor: pauses while off-screen or the tab is hidden
  // (CAROUSEL.md - "Autoplay must consume no work when it cannot benefit
  // the user"), and stops rotation the moment keyboard focus enters the
  // carousel per the WAI-ARIA carousel pattern - deliberately NOT resumed
  // on focusout (only the play/pause button, a real user action,
  // restarts it after that).
  useEffect(() => {
    if (!autoplayEnabled) return;
    const root = swiperRootRef.current;
    if (!root) return;

    const observer = new IntersectionObserver(
      ([entry]) => {
        inViewportRef.current = entry?.isIntersecting ?? true;
        syncEngineAutoplay();
      },
      { threshold: 0 },
    );
    observer.observe(root);

    function onVisibilityChange() {
      tabHiddenRef.current = document.hidden;
      syncEngineAutoplay();
    }
    document.addEventListener("visibilitychange", onVisibilityChange);

    function onFocusIn() {
      if (!desiredPlayingRef.current) return;
      desiredPlayingRef.current = false;
      setIsPlaying(false);
      syncEngineAutoplay();
    }
    root.addEventListener("focusin", onFocusIn);

    return () => {
      observer.disconnect();
      document.removeEventListener("visibilitychange", onVisibilityChange);
      root.removeEventListener("focusin", onFocusIn);
    };
  }, [autoplayEnabled, syncEngineAutoplay]);

  function togglePlay(): void {
    const next = !desiredPlayingRef.current;
    desiredPlayingRef.current = next;
    setIsPlaying(next);
    syncEngineAutoplay();
  }

  return (
    <div className="met-carousel">
      <section
        className="met-carousel__viewport swiper"
        part="viewport"
        ref={swiperRootRef}
        aria-roledescription="carousel"
        aria-label={label || "Image carousel"}
      >
        <div className="swiper-wrapper" ref={wrapperRef} />
        <div
          className="swiper-pagination met-carousel__pagination"
          ref={paginationRef}
        />
        <button
          type="button"
          className="swiper-button-prev met-carousel__nav met-carousel__nav--prev"
          ref={prevRef}
          aria-label="Previous slide"
        >
          <ArrowLeft aria-hidden="true" />
        </button>
        <button
          type="button"
          className="swiper-button-next met-carousel__nav met-carousel__nav--next"
          ref={nextRef}
          aria-label="Next slide"
        >
          <ArrowRight aria-hidden="true" />
        </button>
        {autoplayEnabled && (
          <button
            type="button"
            className="met-carousel__play-pause"
            onClick={togglePlay}
            aria-label={isPlaying ? "Pause autoplay" : "Resume autoplay"}
          >
            {isPlaying ? (
              <Pause aria-hidden="true" />
            ) : (
              <Play aria-hidden="true" />
            )}
          </button>
        )}
      </section>
    </div>
  );
}
