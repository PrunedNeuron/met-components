import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type SwiperCore from "swiper";
import { dispatchHostEvent } from "../../shared/hostEvents";
import { ArrowLeft, ArrowRight, Pause, Play } from "../../shared/icons";
import { RichCaption, sanitizeRichText } from "../../shared/RichCaption";
import {
  A11y,
  Autoplay,
  adoptSwiperStylesheet,
  EffectFade,
  Keyboard,
  Navigation,
  Pagination,
  Swiper,
} from "../../shared/swiperEngine";
import {
  type CarouselSlideDescriptor,
  useCarouselSlides,
} from "../../shared/useCarouselSlides";
import {
  activateCarouselSlideImage,
  createCarouselSlideElement,
} from "./CarouselSlideView";
import { useAdaptiveNavContrast } from "./useAdaptiveNavContrast";
import { useBalancedCarouselCaptions } from "./useBalancedCarouselCaptions";

/**
 * The single, persistent caption overlay - a sibling of
 * `.met-carousel__viewport` (both children of `.met-carousel__frame`),
 * never a slide's own descendant (see Carousel.css's own header comment
 * on `.met-carousel__caption` for why that split is load-bearing, not
 * stylistic). Its content swaps to `slide`'s on every `slideChange`;
 * `activeIndex` is used only as the inner content wrapper's React `key`,
 * forcing a fresh DOM node on every slide change so its CSS entrance
 * `animation` reliably replays (a `transition` needs an actual property
 * change to retrigger; a freshly-inserted element's `animation` always
 * plays from its own start).
 *
 * Flat caption structure - `<h3>` title, `<p>` description, optional
 * `<a>` CTA, no wrapper around them - matching `carousel_glass.txt`'s own
 * `.slide-caption > h3, p, a.slide-btn` exactly, same as
 * `CarouselSlideView.ts`'s own now-removed `buildCaption` built by hand.
 * Ordinary React JSX is correct here specifically because this element
 * lives OUTSIDE `.swiper-wrapper` - Swiper never reparents/clones it, so
 * there's no risk of React's reconciler and Swiper Core fighting over the
 * same subtree (contrast a slide's own DOM, still built by hand for
 * exactly that reason - see CarouselSlideView.ts's own header comment).
 */
export function CarouselCaption({
  slide,
  activeIndex,
  animate = true,
}: {
  slide: CarouselSlideDescriptor | undefined;
  activeIndex: number;
  /**
   * Whether the content wrapper's entrance should actually play. Must be
   * `false` for the very first slide shown on initial page load -
   * unlike the previous, `transition`-based entrance (which never fires
   * on an element's first style resolution, only on a LATER change),
   * this wrapper's `animation` plays on its own first paint too, always
   * - so without this, the first slide's caption/CTA would visibly fade
   * in on every fresh page load, when it previously appeared instantly.
   * A real, confirmed regression this fixed: axe's color-contrast check
   * caught the CTA mid-fade (its still-animating opacity blending its
   * text/background toward whatever's behind it) during the very same
   * "at rest" scan that used to run well after any animation. Carousel.tsx
   * only passes `false` for the render before the very first real
   * `slideChange` has ever fired - every actual navigation afterward
   * still animates in normally.
   */
  animate?: boolean;
}) {
  // No title, no caption, no CTA - an image-only slide. Omitting the
  // whole overlay (rather than rendering an empty, padded glass panel)
  // and each individual field (rather than an empty <h3>/<p> leaving
  // dead spacing/a stray divider next to whichever field IS filled in)
  // matches the same already-established idiom this component uses for
  // the CTA itself (`slide.href && <a>...`), just applied consistently
  // to every field instead of only the one that happened to be optional
  // from the start.
  if (!slide || (!slide.title && !slide.caption && !slide.href)) return null;
  return (
    <div className="met-carousel__caption">
      <div
        className="met-carousel__caption-content"
        key={activeIndex}
        style={animate ? undefined : { animation: "none" }}
      >
        {slide.title && (
          <RichCaption
            html={sanitizeRichText(slide.title)}
            as="h3"
            className="met-carousel__title"
          />
        )}
        {slide.caption && (
          <RichCaption
            html={sanitizeRichText(slide.caption)}
            as="p"
            className="met-carousel__description"
          />
        )}
        {slide.href && (
          <a
            className="met-carousel__cta"
            href={slide.href}
            target={slide.target}
            rel={slide.target === "_blank" ? "noopener noreferrer" : undefined}
          >
            {slide.actionLabel}
          </a>
        )}
      </div>
    </div>
  );
}

export type CarouselProps = {
  /** Accessible name for the carousel region, e.g. "PROM highlights". */
  label?: string;
  /** @default true */
  autoplay?: boolean;
  /** Milliseconds each slide stays on screen - matches the legacy carousel's own `delay: 20000`. @default 20000 */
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
 * Index arithmetic for `LAZY_PRELOAD_PREV_NEXT` neighbors of `activeIndex`
 * in a `count`-slide loop - wraps around both ends (so the previous
 * neighbor of slide 0 is the LAST slide, not a negative/nonexistent one),
 * matching how Swiper's own `loop: true` actually connects slides.
 */
function loopAwareNeighborIndices(
  activeIndex: number,
  count: number,
): number[] {
  if (count <= 1) return [];
  const neighbors: number[] = [];
  for (let d = 1; d <= LAZY_PRELOAD_PREV_NEXT; d++) {
    neighbors.push((((activeIndex + d) % count) + count) % count);
    neighbors.push((((activeIndex - d) % count) + count) % count);
  }
  return neighbors;
}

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
 * Swiper's own JS/CSS are a plain static import of `shared/swiperEngine`
 * (see that module's own header comment) - `Carousel.element.ts` is
 * already the one lazy chunk boundary a page pays for only when
 * `<met-carousel>` is actually present; a SECOND, sequential dynamic
 * `import()` inside this component, on top of that, would only delay
 * building the first slide's own `<img>` (and therefore its network
 * request) by an extra full round trip for no isolation benefit - Swiper
 * ends up in the same already-lazy chunk either way.
 */
export function Carousel({
  label,
  autoplay = true,
  autoplayDelay = 20_000,
  initialSlide = 0,
  container,
}: CarouselProps & { container?: ShadowRoot }) {
  // The `container-type: inline-size` box Carousel.css's own `@container
  // met-carousel` rules key off - a dedicated wrapper around both
  // `.met-carousel__viewport` (Swiper's root, sized by `aspect-ratio`, an
  // `overflow: hidden` box Swiper's fade effect owns) and `CarouselCaption`
  // (a sibling of the viewport, never the other way around - see
  // CarouselCaption's own header comment on why). Also what
  // useBalancedCarouselCaptions below measures/observes - it needs the
  // caption's own new lowest common ancestor with the viewport, not the
  // viewport itself, now that the caption has moved outside it.
  const frameRef = useRef<HTMLDivElement>(null);
  const swiperRootRef = useRef<HTMLDivElement>(null);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const paginationRef = useRef<HTMLDivElement>(null);
  const prevRef = useRef<HTMLButtonElement>(null);
  const nextRef = useRef<HTMLButtonElement>(null);

  const slides = useCarouselSlides(container);
  const signature = useMemo(() => slidesSignature(slides), [slides]);
  // Kept fresh on every render, synchronously - the mount/rebuild
  // effects below always read "whatever slides are current right now"
  // through this, never a stale render's own closed-over array.
  const slidesRef = useRef(slides);
  slidesRef.current = slides;
  const clampedInitialSlide = Math.max(0, Math.floor(initialSlide) || 0);
  // Mirrors carousel.contract.ts's own `autoplayDelay.min: 1000` (not
  // imported directly - that contract module itself imports
  // `CarouselProps` FROM this file, so importing it back here would be
  // circular). `parseAttributeValue` (custom-elements/propCoercion.ts)
  // only ever does TYPE coercion for a raw wiki-authored attribute like
  // `autoplay-delay="0"`, never range validation against a contract's
  // declared `min`/`max` (those only ever feed a Valibot schema used for
  // JSON runtime-config validation, a separate path entirely - see
  // componentContract.ts) - so an explicit, too-small, or negative
  // authored value would otherwise reach Swiper's own `autoplay.delay`
  // completely unclamped, at worst producing an effectively-continuous
  // slide change loop.
  const clampedAutoplayDelay = Math.max(1000, Math.floor(autoplayDelay) || 0);
  // The active slide's index (Swiper's own `realIndex`, loop-aware) -
  // drives which slide's data the single `CarouselCaption` overlay below
  // currently renders. Updated from the mount effect's own `slideChange`
  // handler, kept separate from `swiperRef`/`builtSlideElsRef` (neither
  // of which are themselves reactive state React would re-render on).
  const [activeSlideIndex, setActiveSlideIndex] = useState(clampedInitialSlide);
  // Flips true the moment the FIRST real `slideChange` fires (from any
  // source - a click, autoplay, keyboard, a swipe) - see
  // `CarouselCaption`'s own `animate` prop comment for why the very
  // first render must NOT play its entrance animation, only every one
  // after an actual navigation.
  const hasNavigatedOnceRef = useRef(false);
  // The real (non-clone) slide elements `rebuildSlideDom` most recently
  // built, in the same order as `slidesRef.current` - the loop-aware
  // preload logic in the mount effect's `slideChangeTransitionStart`
  // indexes into this directly, rather than Swiper's own
  // `instance.slides` (which also holds its internally-managed loop
  // clones, at indices this component has no reason to reason about).
  const builtSlideElsRef = useRef<HTMLElement[]>([]);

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

    wrapper.replaceChildren();
    const builtEls: HTMLElement[] = [];
    const slideCount = slidesRef.current.length;
    // The CURRENTLY active slide once Swiper exists, not always
    // `clampedInitialSlide` - a live-preview edit (this function's own
    // rebuild path, not just its initial build) can fire long after the
    // user has already navigated away from the initial slide. Eager-
    // loading based on the stale initial index alone would rebuild the
    // slide the user is actually looking at with only a `data-pending-src`
    // (see CarouselSlideView.ts's own `activateCarouselSlideImage`) -
    // nothing about a same-signature DOM rebuild itself re-promotes that,
    // only a real Swiper `slideChangeTransitionStart` does, leaving the
    // active frame blank until the next navigation.
    const activeIndexForPreload =
      swiperRef.current?.realIndex ?? clampedInitialSlide;
    const eagerIndices = new Set([
      clampedInitialSlide,
      activeIndexForPreload,
      ...loopAwareNeighborIndices(clampedInitialSlide, slideCount),
      ...loopAwareNeighborIndices(activeIndexForPreload, slideCount),
    ]);
    for (const [index, slide] of slidesRef.current.entries()) {
      const slideEl = createCarouselSlideElement(slide, {
        isInitiallyActive: index === clampedInitialSlide,
        eagerLoad: eagerIndices.has(index),
      });
      wrapper.appendChild(slideEl);
      builtEls.push(slideEl);
    }
    builtSlideElsRef.current = builtEls;
    const swiper = swiperRef.current;
    if (!swiper) return;
    // Re-derives (never trusts a value baked in at construction time) -
    // the mount effect below can genuinely construct Swiper before
    // `useCarouselSlides`'s own slides have landed in `slidesRef` yet
    // (a real, confirmed React effect-ordering race across the two
    // independent things called back to back there: building this
    // wrapper's initial DOM, and constructing `new Swiper()` itself -
    // both read `slidesRef.current`, but a cascading layout-effect
    // update from `useCarouselSlides` can still be in flight at that
    // exact moment). Explicitly re-syncing `swiper.params.loop` here,
    // every time this function actually rebuilds, means a Carousel that
    // was constructed with too few slides to loop upgrades to real
    // looping the moment its real slide content arrives - not stuck
    // non-looping for its whole lifetime.
    const shouldLoop = builtEls.length > 1;
    if (swiper.params.loop !== shouldLoop) swiper.params.loop = shouldLoop;
    if (swiper.params.loop) {
      swiper.loopDestroy();
      swiper.loopCreate();
    }
    swiper.update();
    // `swiper.update()` alone does not re-run the navigation module's own
    // enabled/disabled bookkeeping (it only reacts to specific events -
    // `toEdge`/`fromEdge`/`lock`/`unlock`/`init` - none of which
    // `loopCreate()`/`update()` emit) - without this, a Carousel that
    // upgraded from non-looping to looping just above (see this
    // function's own comment) would keep its prev/next buttons
    // permanently disabled at whichever slide they happened to be
    // disabled at before the upgrade.
    swiper.navigation?.update();
    // A11y's own `updateNavigation()` (the `a11y` module) deliberately
    // does nothing at all while `params.loop` is true (loop mode has no
    // real beginning/end for it to ever disable) - meaning it never
    // clears an `aria-disabled="true"` a genuinely non-looping instance
    // set before this rebuild upgraded it to real looping. Clearing it
    // directly here is the one place left that still needs to.
    if (shouldLoop) {
      prevRef.current?.removeAttribute("aria-disabled");
      nextRef.current?.removeAttribute("aria-disabled");
    }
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

  const getActiveImage = useCallback((): HTMLImageElement | null => {
    const swiper = swiperRef.current;
    if (!swiper) return null;
    const activeEl = builtSlideElsRef.current[swiper.realIndex];
    return (
      activeEl?.querySelector<HTMLImageElement>(".met-carousel__image") ?? null
    );
  }, []);
  // Adaptive nav-arrow contrast - see that hook's own header comment.
  // `recomputeNavContrast` is called directly from the mount effect's
  // own `slideChangeTransitionEnd` and `resize` Swiper event handlers
  // below, plus once right after construction for the initial slide.
  const { recompute: recomputeNavContrast } = useAdaptiveNavContrast(
    prevRef,
    nextRef,
    getActiveImage,
  );

  // Mounts Swiper exactly once for this instance's lifetime. Synchronous
  // (no dynamic import - see this component's own header comment) - the
  // browser can start fetching the first slide's image the moment this
  // effect runs, with no second network round trip in between.
  // biome-ignore lint/correctness/useExhaustiveDependencies: mount-once by design - autoplay/autoplayDelay/label/initialSlide/reducedMotion are read once here (a prop change mid-life isn't expected for this component, matching FigureGrid/Figure's own layout-affecting props); slidesRef/clampedInitialSlide are refs/derived-from-props already covered.
  useEffect(() => {
    const root = swiperRootRef.current;
    if (!root) return;
    adoptSwiperStylesheet(root);
    // Builds the real slide DOM BEFORE Swiper's own constructor ever
    // sees this wrapper - not merely "as early as possible". Swiper's
    // `loop: true` setup at construction time computes real internal
    // bookkeeping (loopedSlides, clone placement) from whatever slides
    // physically exist in `.swiper-wrapper` at that exact moment; a
    // component built here, then "corrected" afterward via
    // `loopDestroy()`/`loopCreate()` once the real content shows up,
    // does not fully reset that bookkeeping (a real, reproducible bug
    // during this component's own development: `slidePrev()` went
    // permanently inert after such a correction).
    rebuildSlideDom();

    const swiper = new Swiper(root, {
      modules: [A11y, Autoplay, EffectFade, Keyboard, Navigation, Pagination],
      // `builtSlideElsRef` (set by `rebuildSlideDom()` just above), not
      // `slidesRef.current.length` directly - see `rebuildSlideDom`'s
      // own comment on why `slidesRef` itself can still be stale here.
      // Reading the count of what was ACTUALLY just built is correct
      // whenever real slide content is already available synchronously
      // (the common case); on the rarer timing race where it isn't yet,
      // this starts non-looping and `rebuildSlideDom`'s own self-
      // correction upgrades it to real looping moments later, once the
      // real slides land - never permanently stuck.
      loop: builtSlideElsRef.current.length > 1,
      initialSlide: clampedInitialSlide,
      speed: reducedMotion ? 0 : 700,
      grabCursor: true,
      effect: "fade",
      fadeEffect: { mode: "cross-fade" },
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
            delay: clampedAutoplayDelay,
            disableOnInteraction: false,
            pauseOnMouseEnter: true,
          }
        : false,
      pagination: {
        el: paginationRef.current ?? undefined,
        clickable: true,
        dynamicBullets: true,
      },
      navigation: {
        nextEl: nextRef.current ?? undefined,
        prevEl: prevRef.current ?? undefined,
      },
      // Starts disabled - the mount-once focus-scoping effect below
      // enables/disables it as focus enters/leaves this instance's own
      // root. Swiper's `onlyInViewport` check is geometry-only (is this
      // instance's element on-screen), not focus-aware, so leaving it
      // enabled unconditionally would make every carousel simultaneously
      // in the viewport react to the same keypress at once.
      keyboard: { enabled: false, onlyInViewport: true },
      a11y: {
        enabled: true,
        prevSlideMessage: "Previous slide",
        nextSlideMessage: "Next slide",
        paginationBulletMessage: "Go to slide {{index}}",
      },
      on: {
        slideChangeTransitionStart(instance) {
          // Promotes every slide image's own GPU layer only for the
          // duration of the cross-fade itself (released again in
          // `slideChangeTransitionEnd` below) - carousel_glass.txt's own
          // `setWC("opacity")`/`setWC("auto")`, scoped to this instance's
          // own built elements rather than a page-global
          // `document.querySelectorAll`. No permanent `will-change` -
          // every image not actually mid-transition stays off the
          // compositor.
          for (const slideEl of builtSlideElsRef.current) {
            const img = slideEl.querySelector<HTMLElement>(
              ".met-carousel__image",
            );
            if (img) img.style.willChange = "opacity";
          }

          // Indexes `builtSlideElsRef` (this component's own real,
          // non-clone slide elements) by `realIndex` with loop-aware
          // wraparound - NOT `instance.slides[instance.activeIndex ± d]`,
          // which walks Swiper's own internally-managed array of real
          // slides interleaved with its loop clones. That matters most
          // exactly at the loop boundary: slide 0's "previous" neighbor
          // is the last slide, not nothing, and this must resolve to the
          // same persistent element the user actually ends up looking at
          // once Swiper's own loop bookkeeping swaps a clone back for it.
          const builtEls = builtSlideElsRef.current;
          const realIndex = instance.realIndex;
          const active = builtEls[realIndex];
          if (active) activateCarouselSlideImage(active);
          for (const neighborIndex of loopAwareNeighborIndices(
            realIndex,
            builtEls.length,
          )) {
            const neighbor = builtEls[neighborIndex];
            if (neighbor) activateCarouselSlideImage(neighbor);
          }
        },
        slideChangeTransitionEnd() {
          for (const slideEl of builtSlideElsRef.current) {
            const img = slideEl.querySelector<HTMLElement>(
              ".met-carousel__image",
            );
            if (img) img.style.willChange = "auto";
          }
          recomputeNavContrast();
        },
        slideChange(instance) {
          hasNavigatedOnceRef.current = true;
          setActiveSlideIndex(instance.realIndex);
          dispatchHostEvent(container, "met-carousel-navigate", {
            index: instance.realIndex,
          });
        },
        // Swiper's own settled-resize signal, not a second independent
        // observer - see useAdaptiveNavContrast.ts's own header comment
        // on why sampling only after Swiper itself has finished
        // reacting to a resize (not merely "a resize was observed")
        // matters here.
        resize() {
          recomputeNavContrast();
        },
      },
    });
    swiperRef.current = swiper;
    if (autoplayEnabled) syncEngineAutoplay();
    recomputeNavContrast();

    return () => {
      swiperRef.current?.destroy(true, true);
      swiperRef.current = null;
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
    // Also covers the mount effect's own construction-time
    // `recomputeNavContrast()` call finding no real slides yet (the
    // same React effect-ordering race `rebuildSlideDom`'s own comment
    // documents) - once real slide content actually lands here, the
    // active image is worth (re-)sampling too, not just re-rendering.
    recomputeNavContrast();
  }, [signature, rebuildSlideDom, recomputeNavContrast]);

  // Balances the single caption overlay's multi-line text to its own
  // natural width - see that hook's own header comment. Re-runs on the
  // initial build (the mount effect's own `rebuildSlideDom()` call above
  // already built the very first slide set by the time this fires),
  // whenever slide content changes OR the active slide itself changes
  // (the one caption element's own text swaps on every navigation - see
  // Carousel.css's own header comment on `.met-carousel__caption`), the
  // viewport resizes, or fonts finish loading.
  useBalancedCarouselCaptions(frameRef, `${signature}|${activeSlideIndex}`);

  // The autoplay governor: pauses while off-screen or the tab is hidden
  // (CAROUSEL.md - "Autoplay must consume no work when it cannot benefit
  // the user"), and stops rotation the moment keyboard focus enters the
  // carousel per the WAI-ARIA carousel pattern - deliberately NOT resumed
  // on focusout (only the play/pause button, a real user action,
  // restarts it after that).
  useEffect(() => {
    if (!autoplayEnabled) {
      // A later re-render can still flip `autoplay` false after this
      // instance's Swiper was already constructed with it enabled (e.g.
      // a live-preview attribute edit) - the play/pause button disappears
      // from this effect's own early return below, but without this, the
      // already-running Swiper autoplay timer itself never actually
      // stops (its own construction is mount-once - see the mount
      // effect's own comment - so a later prop change never reaches it
      // any other way).
      swiperRef.current?.autoplay?.stop();
      return;
    }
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

  // Scopes arrow-key navigation to whichever carousel instance the user
  // is actually interacting with - Swiper's own Keyboard module listens
  // at `document` level, and its `onlyInViewport` option only checks
  // this instance's own on-screen geometry, so two carousels both
  // visible at once would otherwise both advance on a single keypress.
  // Two independent signals gate it, matching the two ways a user
  // actually singles out one carousel:
  //  - Hover: mirrors the `pauseOnMouseEnter` autoplay governor above.
  //    Needed for the plain mouse-click case too, not just hover-and-
  //    leave - Swiper's own core input handling calls `preventDefault()`
  //    on a pointerdown whose target isn't one of ITS OWN known
  //    focusable-element tags (`button`/`input`/... - confirmed by
  //    reading `onTouchStart` in swiper-core.mjs), which is exactly what
  //    a click on the slide `<img>` itself is - suppressing the
  //    browser's own default click-to-focus behavior. A plain click
  //    still fires `pointerenter` first, so hover alone already covers
  //    it correctly.
  //  - Focus: a keyboard-only user Tabs directly to a nav button,
  //    pagination bullet, or CTA link (all real, unaffected by the
  //    above - Tab-driven focus never goes through touchstart handling)
  //    without ever hovering this instance at all.
  useEffect(() => {
    const root = swiperRootRef.current;
    if (!root) return;

    let hovered = false;
    let focused = false;
    function sync() {
      if (hovered || focused) swiperRef.current?.keyboard?.enable();
      else swiperRef.current?.keyboard?.disable();
    }
    function onPointerEnter() {
      hovered = true;
      sync();
    }
    function onPointerLeave() {
      hovered = false;
      sync();
    }
    function onFocusIn() {
      focused = true;
      sync();
    }
    function onFocusOut(event: FocusEvent) {
      if (root?.contains(event.relatedTarget as Node | null)) return;
      focused = false;
      sync();
    }
    root.addEventListener("pointerenter", onPointerEnter);
    root.addEventListener("pointerleave", onPointerLeave);
    root.addEventListener("focusin", onFocusIn);
    root.addEventListener("focusout", onFocusOut);
    return () => {
      root.removeEventListener("pointerenter", onPointerEnter);
      root.removeEventListener("pointerleave", onPointerLeave);
      root.removeEventListener("focusin", onFocusIn);
      root.removeEventListener("focusout", onFocusOut);
    };
  }, []);

  function togglePlay(): void {
    const next = !desiredPlayingRef.current;
    desiredPlayingRef.current = next;
    setIsPlaying(next);
    syncEngineAutoplay();
  }

  return (
    <div className="met-carousel">
      <div className="met-carousel__frame" ref={frameRef}>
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
          {/* No swiper-button-prev/next classes - carousel_glass.txt's own
              <button class="carousel-nav carousel-nav--prev"> doesn't carry
              them either. Swiper's navigation module wires up via the real
              DOM refs passed as navigation.nextEl/prevEl (Carousel.tsx's
              own mount effect), never CSS class name matching, and still
              toggles .swiper-button-disabled on these elements regardless
              of what other classes they carry - so nothing functional
              depends on these two classes; omitting them also means
              swiper/css/navigation's own default position/size CSS never
              applies here even as a baseline, leaving `.met-carousel__nav`
              (Carousel.css) as the one and only source of truth for how
              these buttons look. */}
          <button
            type="button"
            className="met-carousel__nav met-carousel__nav--prev"
            ref={prevRef}
            aria-label="Previous slide"
          >
            <ArrowLeft aria-hidden="true" />
          </button>
          <button
            type="button"
            className="met-carousel__nav met-carousel__nav--next"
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
        <CarouselCaption
          slide={slides[activeSlideIndex] ?? slides[0]}
          activeIndex={activeSlideIndex}
          animate={hasNavigatedOnceRef.current}
        />
      </div>
    </div>
  );
}
