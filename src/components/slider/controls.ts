import type { SliderConfig } from "./config";

const SVG_NS = "http://www.w3.org/2000/svg";

/**
 * The carousel's own glyphs - lucide's ArrowLeft / ArrowRight / Pause / Play
 * (lucide-react 1.x path data), drawn as outlines with round caps - so the
 * classic slider is indistinguishable from the carousel it replaces.
 */
const ICONS = {
  prev: ["m12 19-7-7 7-7", "M19 12H5"],
  next: ["M5 12h14", "m12 5 7 7-7 7"],
  pause: [
    "M15 3h3a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1h-3a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z",
    "M6 3h3a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z",
  ],
  play: [
    "M5 5a2 2 0 0 1 3.008-1.728l11.997 6.998a2 2 0 0 1 .003 3.458l-12 7A2 2 0 0 1 5 19z",
  ],
} as const;

/**
 * Presentation classes a page template may stamp onto every button in the
 * content (DokuWiki's bootstrap3 adds `btn btn-default` from script.js).
 * They would repaint the glass controls as grey Bootstrap buttons.
 */
const TEMPLATE_BUTTON_CLASS = /^btn(?:-[a-z]+)?$/;

function icon(name: keyof typeof ICONS): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "2");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("focusable", "false");
  for (const d of ICONS[name]) {
    const path = document.createElementNS(SVG_NS, "path");
    path.setAttribute("d", d);
    svg.append(path);
  }
  return svg;
}

function button(
  className: string,
  label: string,
  svg?: SVGSVGElement,
): HTMLButtonElement {
  const b = document.createElement("button");
  b.type = "button";
  b.className = className;
  b.setAttribute("aria-label", label);
  if (svg) b.append(svg);
  return b;
}

/** Removes template presentation classes from the controls' buttons. */
export function dropTemplateButtonClasses(root: ParentNode): void {
  for (const b of root.querySelectorAll<HTMLElement>("button[class]")) {
    for (const name of [...b.classList]) {
      if (TEMPLATE_BUTTON_CLASS.test(name)) b.classList.remove(name);
    }
  }
}

export type ControlsHandlers = {
  prev(): void;
  next(): void;
  goTo(index: number): void;
  togglePlay(): void;
};

export type SlideInfo = {
  /** Slides in the slider. */
  count: number;
  /** Positions that can be rested on: one dot per page, not per slide. */
  pages: number;
  thumbs: readonly (string | null)[];
};

/**
 * The slider's generated controls. They are absolutely positioned over the
 * media (CSS), so adding them moves nothing. Everything here is built from
 * the resolved config, once; `update` only flips attributes.
 */
export class Controls {
  readonly el: HTMLElement;
  readonly #cfg: SliderConfig;
  readonly #count: number;
  readonly #pages: number;
  readonly #prev: HTMLButtonElement | null;
  readonly #next: HTMLButtonElement | null;
  readonly #play: HTMLButtonElement | null;
  readonly #items: HTMLElement[] = [];
  readonly #counter: HTMLElement | null = null;
  readonly #list: HTMLElement | null = null;
  readonly #live: HTMLElement;
  readonly #classGuard: MutationObserver | null;
  #playLabelState: boolean | null = null;

  constructor(cfg: SliderConfig, info: SlideInfo, handlers: ControlsHandlers) {
    this.#cfg = cfg;
    this.#count = info.count;
    this.#pages = Math.max(1, info.pages);
    const el = document.createElement("div");
    el.className = "met-slider__controls";
    this.el = el;

    const movable = info.pages > 1;
    this.#prev =
      cfg.arrows && movable
        ? button(
            "met-slider__nav met-slider__nav--prev",
            cfg.labels.prev,
            icon("prev"),
          )
        : null;
    this.#next =
      cfg.arrows && movable
        ? button(
            "met-slider__nav met-slider__nav--next",
            cfg.labels.next,
            icon("next"),
          )
        : null;
    this.#prev?.setAttribute("part", "nav");
    this.#next?.setAttribute("part", "nav");
    this.#prev?.addEventListener("click", handlers.prev);
    this.#next?.addEventListener("click", handlers.next);
    if (this.#prev) el.append(this.#prev);
    if (this.#next) el.append(this.#next);

    if (cfg.autoplay && movable) {
      this.#play = button("met-slider__play", cfg.labels.pause, icon("pause"));
      this.#play.setAttribute("data-met-slider-play", "");
      this.#play.addEventListener("click", handlers.togglePlay);
      el.append(this.#play);
    } else {
      this.#play = null;
    }

    if (movable && cfg.pagination !== "none") {
      const list = document.createElement("div");
      list.className = `met-slider__pagination met-slider__pagination--${cfg.pagination}`;
      list.setAttribute("part", "pagination");
      this.#list = list;
      if (cfg.pagination === "counter") {
        const counter = document.createElement("span");
        counter.className = "met-slider__counter";
        list.append(counter);
        this.#counter = counter;
      } else {
        const group = document.createElement("div");
        group.className = "met-slider__items";
        group.setAttribute("role", "group");
        group.setAttribute("aria-label", cfg.labels.region);
        // Thumbnails stand for slides; dots and progress segments for
        // the positions the slider can rest on.
        const thumbs = cfg.pagination === "thumbs";
        const n = thumbs ? info.count : this.#pages;
        for (let i = 0; i < n; i++) {
          const item = button(
            "met-slider__item",
            `${cfg.labels.slide} ${i + 1}`,
          );
          if (thumbs) {
            const src = info.thumbs[i];
            if (src) {
              const img = document.createElement("img");
              img.src = src;
              img.alt = "";
              img.loading = "lazy";
              img.decoding = "async";
              img.draggable = false;
              item.append(img);
            }
          } else if (cfg.pagination === "progress") {
            item.append(document.createElement("span"));
          }
          item.addEventListener("click", () => handlers.goTo(i));
          group.append(item);
          this.#items.push(item);
        }
        list.append(group);
      }
      el.append(list);
    }

    // Announces slide changes only while nothing rotates by itself (WAI-ARIA).
    const live = document.createElement("div");
    live.className = "met-slider__live";
    live.setAttribute("aria-live", "polite");
    live.setAttribute("aria-atomic", "true");
    this.#live = live;
    el.append(live);

    // A template script may class every button in the page after this ran.
    this.#classGuard =
      typeof MutationObserver === "function"
        ? new MutationObserver(() => dropTemplateButtonClasses(el))
        : null;
    this.#classGuard?.observe(el, {
      subtree: true,
      attributes: true,
      attributeFilter: ["class"],
    });
  }

  /** Mark `index` active and refresh anything that depends on it. */
  update(index: number, pages: number, announce: boolean): void {
    const last = Math.max(0, pages - 1);
    this.#items.forEach((item, i) => {
      const active = i === index;
      if (active) item.setAttribute("aria-current", "true");
      else item.removeAttribute("aria-current");
      // Dynamic window for long lists: distance from the active dot.
      item.dataset.distance = String(Math.min(3, Math.abs(i - index)));
    });
    if (this.#list && this.#cfg.pagination === "dots") {
      this.#list.style.setProperty("--met-slider-active", String(index));
      this.#list.style.setProperty(
        "--met-slider-total",
        String(this.#items.length),
      );
      this.#list.toggleAttribute("data-dynamic", this.#items.length > 5);
    }
    if (this.#list && this.#cfg.pagination === "thumbs") {
      this.#revealThumb(index);
    }
    if (this.#counter) {
      this.#counter.textContent = `${index + 1} / ${this.#count}`;
    }
    const atStart = index <= 0 && !this.#cfg.loop;
    const atEnd = index >= last && !this.#cfg.loop;
    this.#setDisabled(this.#prev, atStart);
    this.#setDisabled(this.#next, atEnd);
    if (announce) {
      this.#live.textContent = `${index + 1} / ${this.#count}`;
    }
  }

  /** How many positions the controls were built for. */
  get pages(): number {
    return this.#pages;
  }

  setPlaying(running: boolean, stopped: boolean): void {
    const state = !stopped;
    if (this.#play && state !== this.#playLabelState) {
      this.#playLabelState = state;
      this.#play.setAttribute(
        "aria-label",
        state ? this.#cfg.labels.pause : this.#cfg.labels.play,
      );
      this.#play.replaceChildren(icon(state ? "pause" : "play"));
    }
    this.el.toggleAttribute("data-running", running);
  }

  /** The live region is for rotating-off moments only. */
  clearAnnouncement(): void {
    this.#live.textContent = "";
  }

  /** Keeps the active thumbnail inside the strip without scrolling the page. */
  #revealThumb(index: number): void {
    const strip = this.#list;
    const item = this.#items[index];
    if (!strip || !item || strip.scrollWidth <= strip.clientWidth) return;
    const box = strip.getBoundingClientRect();
    const rect = item.getBoundingClientRect();
    const pad = 8;
    let delta = 0;
    if (rect.left < box.left + pad) delta = rect.left - box.left - pad;
    else if (rect.right > box.right - pad) delta = rect.right - box.right + pad;
    if (delta) strip.scrollBy({ left: delta, behavior: "smooth" });
  }

  #setDisabled(button: HTMLButtonElement | null, disabled: boolean): void {
    if (!button) return;
    if (disabled) button.setAttribute("aria-disabled", "true");
    else button.removeAttribute("aria-disabled");
  }

  destroy(): void {
    this.#classGuard?.disconnect();
    this.el.remove();
  }
}
