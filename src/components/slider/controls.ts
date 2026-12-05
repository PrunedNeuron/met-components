import type { SliderConfig } from "./config";

const SVG_NS = "http://www.w3.org/2000/svg";

/** Lucide's chevrons, pause and play (the same glyphs the carousel uses), as plain paths. */
const ICONS = {
  prev: ["m15 18-6-6 6-6"],
  next: ["m9 18 6-6-6-6"],
  pause: ["M14 4h4v16h-4z", "M6 4h4v16H6z"],
  play: ["M6 3l14 9-14 9z"],
} as const;

function icon(name: keyof typeof ICONS): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute(
    "fill",
    name === "pause" || name === "play" ? "currentColor" : "none",
  );
  svg.setAttribute("stroke", "currentColor");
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

export type ControlsHandlers = {
  prev(): void;
  next(): void;
  goTo(index: number): void;
  togglePlay(): void;
};

export type SlideInfo = { count: number; thumbs: readonly (string | null)[] };

/**
 * The slider's generated controls. They are absolutely positioned over the
 * media (CSS), so adding them moves nothing. Everything here is built from
 * the resolved config, once; `update` only flips attributes.
 */
export class Controls {
  readonly el: HTMLElement;
  readonly #cfg: SliderConfig;
  readonly #count: number;
  readonly #prev: HTMLButtonElement | null;
  readonly #next: HTMLButtonElement | null;
  readonly #play: HTMLButtonElement | null;
  readonly #items: HTMLElement[] = [];
  readonly #counter: HTMLElement | null = null;
  readonly #list: HTMLElement | null = null;
  readonly #live: HTMLElement;
  #playLabelState: boolean | null = null;

  constructor(cfg: SliderConfig, info: SlideInfo, handlers: ControlsHandlers) {
    this.#cfg = cfg;
    this.#count = info.count;
    const el = document.createElement("div");
    el.className = "met-slider__controls";
    this.el = el;

    this.#prev =
      cfg.arrows && info.count > 1
        ? button(
            "met-slider__nav met-slider__nav--prev",
            cfg.labels.prev,
            icon("prev"),
          )
        : null;
    this.#next =
      cfg.arrows && info.count > 1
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

    if (cfg.autoplay) {
      this.#play = button("met-slider__play", cfg.labels.pause, icon("pause"));
      this.#play.setAttribute("data-met-slider-play", "");
      this.#play.addEventListener("click", handlers.togglePlay);
      el.append(this.#play);
    } else {
      this.#play = null;
    }

    if (info.count > 1 && cfg.pagination !== "none") {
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
        for (let i = 0; i < info.count; i++) {
          const item = button(
            "met-slider__item",
            `${cfg.labels.slide} ${i + 1}`,
          );
          if (cfg.pagination === "thumbs") {
            const src = info.thumbs[i];
            if (src) {
              const img = document.createElement("img");
              img.src = src;
              img.alt = "";
              img.loading = "lazy";
              img.decoding = "async";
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
  }

  /** Mark `index` active and refresh anything that depends on it. */
  update(index: number, pages: number, announce: boolean): void {
    const last = Math.max(0, pages - 1);
    this.#items.forEach((item, i) => {
      const active = i === index;
      if (active) item.setAttribute("aria-current", "true");
      else item.removeAttribute("aria-current");
      // `dynamic` window for long lists: distance from the active dot.
      item.dataset.distance = String(Math.min(3, Math.abs(i - index)));
    });
    if (this.#list && this.#cfg.pagination === "dots") {
      this.#list.style.setProperty("--met-slider-active", String(index));
      this.#list.style.setProperty("--met-slider-total", String(this.#count));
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

  #setDisabled(button: HTMLButtonElement | null, disabled: boolean): void {
    if (!button) return;
    if (disabled) button.setAttribute("aria-disabled", "true");
    else button.removeAttribute("aria-disabled");
  }

  destroy(): void {
    this.el.remove();
  }
}
