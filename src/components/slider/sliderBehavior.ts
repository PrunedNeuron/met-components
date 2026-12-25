import type { LightElementBehavior } from "../../custom-elements/defineMetLightElement";
import { isRtl } from "../../shared/direction";
import { loadRichCore } from "../../shared/lazyRichCore";
import { prefersReducedMotion } from "../../shared/prefersReducedMotion";
import { AutoplayGovernor } from "./autoplay";
import { fitCaption } from "./captionFit";
import {
  radiusPx,
  resolveConfig,
  resolveMobileVariant,
  type SliderConfig,
  type SliderHost,
  type SliderTier,
  safeColor,
  safeCssValue,
  toRatio,
} from "./config";
import { Controls, dropTemplateButtonClasses } from "./controls";
import type { Engine } from "./engine";
import { createFadeEngine } from "./fadeEngine";
import { createScrollEngine } from "./scrollEngine";
import { ensureSlideMarkup, replaceSlideCaption } from "./slideMarkup";

type Reason = "user" | "autoplay" | "api" | "resize";
type Mode = "fade" | "scroll";

const DEFAULT_FADE_MS = 700;
/** Slides beyond these are not given a chance to download until they are near. */
const WARM_AHEAD = 1;
/**
 * The page's fragment, decoded. A malformed escape (`#100%`, `#%E9`) is
 * taken as written: an unrelated link must not stop the slider starting.
 */
function pageFragment(): string {
  const raw = location.hash.slice(1);
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

/** A slide's generated accessible name. */
const POSITION_LABEL = /^\d+ of \d+$/;

/** Something inside a slide that already gives the strip a keyboard stop. */
const FOCUSABLE_IN_SLIDE =
  'a[href], button, input, select, textarea, summary, iframe, [contenteditable=""], [contenteditable="true"], [tabindex]:not([tabindex="-1"])';
/** Auto ratio is kept between 4:5 and 21:9 so a freak image cannot break the layout. */
const AUTO_RATIO_MIN = 4 / 5;
const AUTO_RATIO_MAX = 21 / 9;
/**
 * Classes a page template stamps onto every heading in the content
 * (DokuWiki bootstrap3: `page-header pb-3 mb-4 mt-5`, some of them
 * `!important`). On a slide title they would add a rule and big margins.
 */
const TEMPLATE_HEADING_CLASS = /^(?:page-header|[mp][trblxy]?-(?:\d|auto))$/;
/** Text the rich pipeline might change: math delimiters or anything linkable. */
const RICH_TEXT = /\$|\\\(|\\\[|\\begin\{|\b[a-z][\w+.-]*:\/\/|\bwww\./i;

/** Strips template heading classes from the slide titles. */
function dropTemplateHeadingClasses(root: ParentNode): void {
  for (const h of root.querySelectorAll<HTMLElement>(
    ".met-slide__title[class]",
  )) {
    for (const name of [...h.classList]) {
      if (TEMPLATE_HEADING_CLASS.test(name)) h.classList.remove(name);
    }
  }
}

/** The smallest width-descriptor candidate of `srcset`, else `fallback`. */
function smallestCandidate(
  srcset: string | null,
  fallback: string | null,
): string | null {
  let best: { url: string; w: number } | null = null;
  for (const part of (srcset ?? "").split(",")) {
    const [url, descriptor] = part.trim().split(/\s+/);
    const w = Number.parseInt(descriptor ?? "", 10);
    if (url && w > 0 && (!best || w < best.w)) best = { url, w };
  }
  return best?.url ?? fallback;
}

/**
 * `<met-slider>` enhances the server-rendered slides in place: it never
 * rebuilds them, only marks which is active, scrolls or fades between them,
 * adds overlay controls and runs autoplay. Appearance - including whether it
 * fades or scrolls - is `inc/slider.css`; this reads the layout CSS chose.
 */
export class SliderBehavior implements LightElementBehavior {
  readonly #host: SliderHost;
  #track: HTMLElement | null = null;
  /** The slides the current engine was built on, in order. */
  #builtSlides: readonly HTMLElement[] = [];
  #slides: HTMLElement[] = [];
  #cfg: SliderConfig | null = null;
  #signature = "";
  #engine: Engine | null = null;
  #mode: Mode | null = null;
  #tier: SliderTier = "wide";
  #controls: Controls | null = null;
  #index = 0;
  #reason: Reason = "api";
  #connected = false;
  #built = false;
  #width = 0;
  #frame = 0;
  readonly #frames = new Set<number>();
  #announce = false;
  readonly #governor: AutoplayGovernor;
  readonly #resize: ResizeObserver;
  readonly #children: MutationObserver;

  constructor(host: HTMLElement) {
    this.#host = host;
    this.#governor = new AutoplayGovernor({
      host,
      delay: () => this.#cfg?.delay ?? 20_000,
      onDue: () => this.#autoAdvance(),
      onRunning: () => this.#syncPlaying(),
      onStopped: (stopped) => {
        this.#syncPlaying();
        this.#emit(stopped ? "met-slider-pause" : "met-slider-play", {});
      },
    });
    this.#resize = new ResizeObserver(() => this.#onResize());
    this.#children = new MutationObserver((records) =>
      this.#onChanges(records),
    );

    Object.defineProperties(host, {
      next: { value: () => this.step(1, "api"), configurable: true },
      prev: { value: () => this.step(-1, "api"), configurable: true },
      goTo: {
        value: (i: number) => this.goTo(i, "api"),
        configurable: true,
      },
      play: {
        value: () => this.#governor.setStopped(false),
        configurable: true,
      },
      pause: {
        value: () => this.#governor.setStopped(true),
        configurable: true,
      },
      index: { get: () => this.#index, configurable: true },
      playing: { get: () => this.#governor.running, configurable: true },
    });
  }

  // Lifecycle ---------------------------------------------------------

  connected(): void {
    this.#connected = true;
    this.#host.addEventListener("keydown", this.#onKeydown);
    window.addEventListener("hashchange", this.#onHash);
    this.#governor.connect();
    this.#resize.observe(this.#host);
    this.#children.observe(this.#host, { childList: true });
    void document.fonts?.ready.then(() => this.#fitActive());
  }

  disconnected(): void {
    this.#connected = false;
    this.#pending = new WeakMap();
    this.#prepared = new WeakSet();
    this.#complete = new WeakSet();
    this.#visible = new Set();
    this.#host.removeEventListener("keydown", this.#onKeydown);
    window.removeEventListener("hashchange", this.#onHash);
    this.#governor.disconnect();
    this.#resize.disconnect();
    this.#children.disconnect();
    if (this.#frame) cancelAnimationFrame(this.#frame);
    this.#frame = 0;
    for (const id of this.#frames) cancelAnimationFrame(id);
    this.#frames.clear();
    this.#engine?.destroy();
    this.#engine = null;
    this.#mode = null;
    this.#controls?.destroy();
    this.#controls = null;
    this.#signature = "";
    this.#built = false;
  }

  attributeChanged(): void {
    if (this.#connected) this.#scheduleUpdate();
  }

  update(): void {
    if (!this.#connected) return;
    this.#children.disconnect();
    this.#sync();
    this.#children.observe(this.#host, { childList: true });
    if (this.#track) this.#children.observe(this.#track, { childList: true });
    for (const slide of this.#slides) {
      this.#children.observe(slide, { attributeFilter: ["caption"] });
      const text = slide.querySelector(".met-slide__text");
      if (text)
        this.#children.observe(text, {
          childList: true,
          characterData: true,
          subtree: true,
          attributeFilter: ["data-met-rich", "data-no-math", "contenteditable"],
        });
    }
  }

  // Drain synchronous renderer writes before the observer runs. Preserve
  // edits to other slides, including changes in the same microtask.
  #onChanges(records: MutationRecord[], committed?: HTMLElement): void {
    let changed = false;
    for (const { target } of records) {
      if (committed?.contains(target)) continue;
      const node = target instanceof Element ? target : target.parentElement;
      if (node?.closest("mjx-container")) continue;
      changed = true;
      const text = node?.closest<HTMLElement>(".met-slide__text");
      if (!text) continue;
      this.#prepared.delete(text);
      this.#complete.delete(text);
      this.#pending.delete(text);
    }
    if (changed) this.#scheduleUpdate();
  }

  #scheduleUpdate(): void {
    if (this.#frame) return;
    this.#frame = requestAnimationFrame(() => {
      this.#frame = 0;
      this.update();
    });
  }

  // Public API ----------------------------------------------------------

  step(direction: 1 | -1, reason: Reason): void {
    const pages = this.#engine?.pages() ?? 0;
    if (pages < 2) return;
    let next = this.#index + direction;
    if (next >= pages) {
      if (!this.#cfg?.loop) return;
      next = 0;
    } else if (next < 0) {
      if (!this.#cfg?.loop) return;
      next = pages - 1;
    }
    this.goTo(next, reason);
  }

  goTo(index: number, reason: Reason): void {
    const engine = this.#engine;
    if (!engine || !Number.isFinite(index)) return;
    const target = Math.min(Math.max(0, Math.trunc(index)), engine.pages() - 1);
    this.#reason = reason;
    this.#announce = reason === "user";
    engine.goTo(target, reason === "resize");
  }

  #autoAdvance(): void {
    const pages = this.#engine?.pages() ?? 0;
    if (pages < 2) return;
    // A slideshow wraps; only a manual press stops at the end.
    this.goTo((this.#index + 1) % pages, "autoplay");
  }

  // Building ------------------------------------------------------------

  #sync(): void {
    const host = this.#host;
    let track = host.querySelector<HTMLElement>(":scope > .met-slider__track");
    if (!track) {
      // Hand-written or JS-authored markup: gather the slides into the
      // viewport the server would have written.
      track = document.createElement("div");
      track.className = "met-slider__track";
      track.setAttribute("part", "viewport");
      track.append(...host.querySelectorAll(":scope > met-slide"));
      host.prepend(track);
    }
    track.append(...host.querySelectorAll(":scope > met-slide"));
    this.#track = track;
    // Which preset the phone layout shows: the server writes the same
    // attribute, so the stylesheet never has to guess before this runs.
    host.setAttribute("data-mobile-variant", resolveMobileVariant(host));
    const tier = this.#readTier();
    this.#tier = tier;
    const cfg = resolveConfig(host, tier);
    this.#cfg = cfg;
    this.#slides = [...track.children].filter(
      (n): n is HTMLElement => n.localName === "met-slide",
    );
    const count = this.#slides.length;
    this.#slides.forEach((slide, i) => {
      ensureSlideMarkup(slide, cfg.headingLevel);
      const caption = slide.getAttribute("caption");
      if (this.#captions.has(slide) && this.#captions.get(slide) !== caption)
        replaceSlideCaption(slide);
      this.#captions.set(slide, caption);
      slide.setAttribute("part", "slide");
      slide.dataset.index = String(i);
      if (!slide.hasAttribute("role")) slide.setAttribute("role", "group");
      slide.setAttribute("aria-roledescription", "slide");
      // Written here or by the server ("2 of 5"), so it follows a slide that
      // is added, removed or moved; an authored label is left alone.
      const name = slide.getAttribute("aria-label");
      if (name === null || POSITION_LABEL.test(name)) {
        slide.setAttribute("aria-label", `${i + 1} of ${count}`);
      }
      slide
        .querySelector(".met-slide__caption")
        ?.setAttribute("part", "caption");
      dropTemplateHeadingClasses(slide);
      this.#watchImages(slide);
    });
    host.setAttribute("role", "region");
    host.setAttribute("aria-roledescription", "carousel");
    host.setAttribute("aria-label", cfg.labels.region);
    host.setAttribute("data-dir", this.#direction());
    this.#syncVars();

    const mode = this.#readMode();
    const signature = JSON.stringify([cfg, count, mode, tier, this.#thumbs()]);
    // The engines hold the slide elements themselves, so new or reordered
    // slides need a rebuild even when their count is the same.
    const sameSlides =
      this.#builtSlides.length === count &&
      this.#slides.every((slide, i) => slide === this.#builtSlides[i]);
    const changed = signature !== this.#signature || !sameSlides;
    if (changed) {
      const first = !this.#built;
      this.#signature = signature;
      this.#builtSlides = this.#slides;
      this.#rebuild(mode, first);
    }
    this.#governor.setWanted(cfg.autoplay && count > 1);
    // A new delay (or autoplay turned on) is due a full delay from now, not
    // from whatever the previous settings had left.
    if (changed) this.#governor.restart();
    this.#syncPlaying();
    this.#richCaptions();
    host.setAttribute("data-ready", "");
  }

  #rebuild(mode: Mode, first: boolean): void {
    const cfg = this.#cfg;
    const track = this.#track;
    if (!cfg || !track) return;
    this.#engine?.destroy();
    this.#controls?.destroy();
    this.#engine = null;
    this.#controls = null;

    const count = this.#slides.length;
    if (count === 0) return;
    if (first) this.#index = this.#startIndex(cfg, count);
    this.#index = Math.min(this.#index, count - 1);
    this.#visible = new Set();
    this.#mode = mode;
    this.#host.setAttribute("data-mode", mode);

    const base = {
      track,
      slides: this.#slides,
      align: cfg.align,
      initial: this.#index,
      reducedMotion: prefersReducedMotion,
      onVisible: (indices: ReadonlySet<number>) => {
        if (
          !this.#connected ||
          this.#track !== track ||
          this.#engine !== engine
        )
          return;
        this.#visible = indices;
        this.#presentCaptions();
      },
      onIndex: (i: number, byUser: boolean) =>
        this.#commit(i, byUser ? "user" : this.#reason),
      onStep: (d: 1 | -1) => this.step(d, "user"),
    };
    if (mode === "fade") {
      for (const [i, s] of this.#slides.entries()) {
        s.toggleAttribute("data-active", i === this.#index);
      }
      this.#engine = createFadeEngine({
        ...base,
        wheel: cfg.wheel,
        duration: () => this.#fadeMs(),
      });
    } else {
      for (const s of this.#slides) s.inert = false;
      this.#engine = createScrollEngine(base);
    }

    const engine = this.#engine;
    this.#syncTrackFocus(mode);
    const controls = this.#buildControls();
    this.#markActive();
    controls?.update(this.#index, this.#engine.pages(), false);
    this.#syncPlaying();
    this.#built = true;
  }

  /**
   * A strip that scrolls must be reachable from the keyboard (WCAG 2.1.1):
   * when no slide holds anything focusable (a gallery of bare pictures),
   * the track itself takes focus, and the host's arrow keys then work.
   */
  #syncTrackFocus(mode: Mode): void {
    const track = this.#track;
    if (!track) return;
    const needs = mode === "scroll" && !track.querySelector(FOCUSABLE_IN_SLIDE);
    if (needs) track.tabIndex = 0;
    else if (track.getAttribute("tabindex") === "0") {
      track.removeAttribute("tabindex");
    }
  }

  /** (Re)creates the overlay controls for the current page count. */
  #buildControls(): Controls | null {
    const cfg = this.#cfg;
    if (!cfg || !this.#engine) return null;
    this.#controls?.destroy();
    const controls = new Controls(
      cfg,
      {
        count: this.#slides.length,
        pages: this.#engine.pages(),
        thumbs: this.#thumbs(),
      },
      {
        prev: () => this.step(-1, "user"),
        next: () => this.step(1, "user"),
        goTo: (i) => this.goTo(i, "user"),
        togglePlay: () => this.#governor.toggle(),
      },
    );
    this.#host.append(controls.el);
    dropTemplateButtonClasses(controls.el);
    this.#controls = controls;
    return controls;
  }

  /**
   * A slide's image fades in once it has loaded instead of popping in over
   * the placeholder. The server-prioritised image is never hidden.
   */
  #watchImages(slide: HTMLElement): void {
    for (const img of slide.querySelectorAll<HTMLImageElement>(
      ".met-slide__media img:not([data-met-media])",
    )) {
      if (img.hasAttribute("data-loaded") || img.hasAttribute("data-loading"))
        continue;
      if (img.complete) {
        img.setAttribute("data-loaded", "");
        continue;
      }
      img.setAttribute("data-loading", "");
      const done = () => {
        img.removeAttribute("data-loading");
        img.setAttribute("data-loaded", "");
      };
      img.addEventListener("load", done, { once: true });
      img.addEventListener("error", done, { once: true });
    }
  }

  #startIndex(cfg: SliderConfig, count: number): number {
    const hash = pageFragment();
    if (hash) {
      const byId = this.#slides.findIndex((s) => s.id === hash);
      if (byId >= 0) return byId;
    }
    return Math.min(cfg.initial, count - 1);
  }

  /** The tier the stylesheet chose for the slider's current width. */
  #readTier(): SliderTier {
    const track = this.#track;
    if (!track) return "wide";
    const value = getComputedStyle(track)
      .getPropertyValue("--met-slider-tier")
      .trim();
    return value === "narrow" ? "narrow" : "wide";
  }

  #readMode(): Mode {
    const track = this.#track;
    if (!track) return "scroll";
    const value = getComputedStyle(track)
      .getPropertyValue("--met-slider-mode")
      .trim();
    return value === "fade" ? "fade" : "scroll";
  }

  #direction(): "ltr" | "rtl" {
    const forced = this.#host.direction;
    if (forced === "ltr" || forced === "rtl") return forced;
    return isRtl(this.#host) ? "rtl" : "ltr";
  }

  #fadeMs(): number {
    return this.#host.duration ?? DEFAULT_FADE_MS;
  }

  #thumbs(): (string | null)[] {
    if (this.#cfg?.pagination !== "thumbs") return [];
    return this.#slides.map((slide) => {
      const explicit = slide.getAttribute("thumb");
      if (explicit) return explicit;
      const img = slide.querySelector("img");
      return smallestCandidate(
        img?.getAttribute("srcset") ?? null,
        img?.getAttribute("src") ?? slide.getAttribute("src"),
      );
    });
  }

  /** Private custom properties `inc/slider.css` reads; the public `--met-slider-*` stay the author's. */
  #syncVars(): void {
    const h = this.#host;
    const set = (name: string, value: string | null) => {
      const prop = `--met-slider-${name}-attr`;
      if (value === null) h.style.removeProperty(prop);
      else if (h.style.getPropertyValue(prop) !== value) {
        h.style.setProperty(prop, value);
      }
    };
    set("gap", safeCssValue(h.gap));
    set("height", safeCssValue(h.height));
    set("position", safeCssValue(h.position));
    set("easing", safeCssValue(h.easing));
    set(
      "duration",
      typeof h.duration === "number" ? `${Math.max(0, h.duration)}ms` : null,
    );
    set(
      "per-view",
      h.hasAttribute("per-view") &&
        typeof h.perView === "number" &&
        h.perView >= 1
        ? String(Math.min(6, Math.floor(h.perView)))
        : null,
    );
    set("ratio", toRatio(h.ratio) ?? this.#autoRatio());
    set("radius", radiusPx(h.radius));
    set("border-color", safeColor(h.borderColor));
    set("accent", safeColor(h.accentColor));
    h.style.setProperty("--met-slider-delay", `${this.#cfg?.delay ?? 20000}ms`);
  }

  /** `ratio="auto"`: the first image's own ratio, from its width/height attributes (no layout read). */
  #autoRatio(): string | null {
    if (this.#host.ratio?.trim() !== "auto") return null;
    const img = this.#slides[0]?.querySelector("img");
    const w = Number(img?.getAttribute("width"));
    const hgt = Number(img?.getAttribute("height"));
    if (!(w > 0 && hgt > 0)) return null;
    const r = Math.min(AUTO_RATIO_MAX, Math.max(AUTO_RATIO_MIN, w / hgt));
    return `${r.toFixed(4)} / 1`;
  }

  // State changes -------------------------------------------------------

  #commit(index: number, reason: Reason): void {
    if (index === this.#index) return;
    const previous = this.#index;
    this.#index = index;
    // From the first change on, a slide's caption plays its entrance.
    this.#host.setAttribute("data-animate", "");
    this.#markActive();
    this.#controls?.update(
      index,
      this.#engine?.pages() ?? 0,
      this.#announce && !this.#governor.running,
    );
    this.#announce = false;
    this.#governor.restart();
    this.#fitActive();
    this.#emit("met-slider-change", { index, previous, reason });
  }

  /** `data-active` (scroll mode; the fade engine owns it there) and the `data-warm` window. */
  #markActive(): void {
    const slides = this.#slides;
    const together = Math.max(
      1,
      slides.length - (this.#engine?.pages() ?? slides.length) + 1,
    );
    if (this.#mode === "fade") {
      this.#visible = new Set([this.#index]);
      this.#presentCaptions();
    }
    const lo = this.#index - WARM_AHEAD;
    const hi = this.#index + together - 1 + WARM_AHEAD;
    slides.forEach((slide, i) => {
      if (this.#mode !== "fade") {
        slide.toggleAttribute("data-active", i === this.#index);
      }
      slide.toggleAttribute("data-warm", i >= lo && i <= hi);
    });
  }

  #syncPlaying(): void {
    const g = this.#governor;
    this.#host.toggleAttribute("data-autoplay", g.available);
    this.#host.toggleAttribute("data-playing", g.running);
    this.#controls?.setPlaying(g.running, g.stopped);
    if (g.running) this.#controls?.clearAnnouncement();
  }

  #emit(type: string, detail: Record<string, unknown>): void {
    this.#host.dispatchEvent(
      new CustomEvent(type, { detail, bubbles: true, composed: true }),
    );
  }

  // Events --------------------------------------------------------------

  #onResize(): void {
    const width = this.#host.getBoundingClientRect().width;
    if (Math.abs(width - this.#width) < 1) return;
    const first = this.#width === 0;
    this.#width = width;
    if (!this.#built) return;
    const mode = this.#readMode();
    if (mode !== this.#mode || this.#readTier() !== this.#tier) {
      // Another layout, or another preset with its own defaults: rebuild,
      // on the same slide.
      this.#signature = "";
      this.#sync();
      return;
    }
    const pages = this.#engine?.pages() ?? 0;
    if (this.#controls && pages !== this.#controls.pages) {
      // More or fewer cards fit now: one dot per position, and an index
      // past the last position comes back to it.
      this.#index = Math.min(this.#index, Math.max(0, pages - 1));
      this.#buildControls();
      this.#syncPlaying();
    }
    this.#controls?.update(this.#index, pages, false);
    this.#markActive();
    this.#fitActive();
    if (first && this.#mode === "scroll" && this.#index > 0) {
      this.#engine?.goTo(this.#index, true);
    }
  }

  readonly #onKeydown = (e: KeyboardEvent): void => {
    if (!this.#cfg?.keyboard || e.defaultPrevented) return;
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const t = e.target;
    if (
      t instanceof HTMLElement &&
      (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))
    ) {
      return;
    }
    const rtl = this.#host.getAttribute("data-dir") === "rtl";
    let handled = true;
    switch (e.key) {
      case "ArrowRight":
        this.step(rtl ? -1 : 1, "user");
        break;
      case "ArrowLeft":
        this.step(rtl ? 1 : -1, "user");
        break;
      case "Home":
        this.goTo(0, "user");
        break;
      case "End":
        this.goTo((this.#engine?.pages() ?? 1) - 1, "user");
        break;
      default:
        handled = false;
    }
    if (handled) e.preventDefault();
  };

  readonly #onHash = (): void => {
    const id = pageFragment();
    const i = this.#slides.findIndex((s) => s.id === id);
    if (i >= 0) this.goTo(i, "api");
  };

  /** A one-shot frame callback that disconnecting cancels. */
  #raf(fn: () => void): void {
    const id = requestAnimationFrame(() => {
      this.#frames.delete(id);
      fn();
    });
    this.#frames.add(id);
  }

  #fitActive(): void {
    if (this.#cfg?.variant !== "classic") return;
    const slide = this.#slides[this.#index];
    this.#raf(() =>
      fitCaption(slide?.querySelector<HTMLElement>(".met-slide__caption")),
    );
  }

  readonly #captions = new WeakMap<HTMLElement, string | null>();
  #visible: ReadonlySet<number> = new Set();
  #pending = new WeakMap<HTMLElement, symbol>();
  #prepared = new WeakSet<HTMLElement>();
  readonly #sources = new WeakMap<HTMLElement, string | null>();
  #complete = new WeakSet<HTMLElement>();

  #presentCaptions(): void {
    for (const index of this.#visible) {
      const slide = this.#slides[index];
      if (slide) this.#enhanceCaption(slide);
    }
  }

  #richCaptions(): void {
    for (const slide of this.#slides) this.#enhanceCaption(slide);
  }

  // Sanitize and link all captions, but let the engine's actual presented
  // set (not data-warm or the autoplay destination) authorize typesetting.
  #enhanceCaption(slide: HTMLElement): void {
    const text = slide.querySelector<HTMLElement>(".met-slide__text");
    const pending = this.#pending;
    if (!text || pending.has(text) || this.#complete.has(text)) return;
    const html = text.getAttribute("data-met-rich");
    if (!html && !RICH_TEXT.test(text.textContent ?? "")) return;
    const presented = () => this.#visible.has(Number(slide.dataset.index));
    if (this.#prepared.has(text) && !presented()) return;
    const token = Symbol();
    pending.set(text, token);
    const committed = () => this.#onChanges(this.#children.takeRecords(), text);
    const current = () => {
      this.#onChanges(this.#children.takeRecords());
      return (
        this.#connected &&
        this.#pending === pending &&
        pending.get(text) === token &&
        slide.parentElement === this.#track &&
        slide.contains(text) &&
        slide.getAttribute("caption") === this.#captions.get(slide) &&
        text.isConnected &&
        text.getAttribute("data-met-rich") === html
      );
    };
    void loadRichCore()
      .then(async (core) => {
        if (!current()) return;
        // A direct DOM edit supersedes the original SSR attribute. Only
        // replay the sanitized attribute when that source itself changes.
        if (this.#sources.get(text) !== html) {
          this.#sources.set(text, html);
          if (html) text.innerHTML = core.sanitizeRichText(html);
        }
        if (!this.#prepared.has(text)) {
          core.prepareRichDom(text);
          committed();
          this.#prepared.add(text);
          text.setAttribute("data-met-enhanced", "");
          this.#fitActive();
        }
        if (!presented()) return;
        if ((await core.typesetMath(text, current, committed)) && current()) {
          this.#complete.add(text);
          if (presented()) this.#fitActive();
        }
      })
      .catch((error) =>
        console.warn("Slider caption enhancement failed", error),
      )
      .finally(() => {
        if (pending.get(text) === token) pending.delete(text);
      });
  }
}
