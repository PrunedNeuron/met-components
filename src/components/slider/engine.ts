/**
 * What a slider engine does. Two exist: scrolling (native CSS scroll-snap)
 * and fading (stacked slides). The controller owns everything else
 * (controls, autoplay, accessibility, events) and treats them alike.
 */
export type Engine = {
  /** Brings slide `index` into view. `instant` skips the animation. */
  goTo(index: number, instant?: boolean): void;
  /** How many positions can be rested on (slides, minus those showing together). */
  pages(): number;
  destroy(): void;
};

export type EngineOptions = {
  track: HTMLElement;
  slides: readonly HTMLElement[];
  /** The engine saw the active slide change - `user` when it was not asked to. */
  onVisible?(indices: ReadonlySet<number>): void;
  onIndex(index: number, byUser: boolean): void;
  /** A swipe/wheel asked for the neighbouring slide (fade engine only). */
  onStep(direction: 1 | -1): void;
  align: "start" | "center";
  /** The slide to start on (the scroll engine scrolls to it at once). */
  initial?: number;
  reducedMotion(): boolean;
};
