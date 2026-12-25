/**
 * Decides whether autoplay is running and when the next slide is due.
 *
 * Runs only while every one of these holds: the author asked for it, the
 * reader has not stopped it, the pointer is not over it, no finger is on
 * it, it is on screen, the tab is visible and reduced motion is off.
 *
 * "Stopped" is deliberate and permanent until the play button is pressed:
 * keyboard focus entering the slider (WAI-ARIA carousel pattern) or the
 * pause button. Hover/touch only pause, and resume with the time that was
 * left, so a slide is never cut short.
 */
export type AutoplayOptions = {
  host: HTMLElement;
  delay(): number;
  /** Time is up: show the next slide. */
  onDue(): void;
  /** `running` changed (drives the progress animation and the button). */
  onRunning(running: boolean): void;
  /** `stopped` changed for a reason the reader caused. */
  onStopped(stopped: boolean): void;
};

export class AutoplayGovernor {
  readonly #o: AutoplayOptions;
  #wanted = false;
  #stopped = false;
  #hover = false;
  #touch = false;
  #inView = true;
  #tabVisible = true;
  #reduced = false;
  #running = false;
  #timer = 0;
  #remaining = 0;
  #startedAt = 0;
  readonly #io: IntersectionObserver;
  readonly #mql: MediaQueryList | null;

  constructor(options: AutoplayOptions) {
    this.#o = options;
    this.#tabVisible = document.visibilityState !== "hidden";
    this.#mql =
      typeof matchMedia === "function"
        ? matchMedia("(prefers-reduced-motion: reduce)")
        : null;
    this.#reduced = this.#mql?.matches ?? false;
    this.#io = new IntersectionObserver((entries) => {
      const last = entries[entries.length - 1];
      if (!last) return;
      this.#inView = last.isIntersecting;
      this.#sync();
    });
  }

  connect(): void {
    const host = this.#o.host;
    this.#io.observe(host);
    document.addEventListener("visibilitychange", this.#onVisibility);
    this.#mql?.addEventListener("change", this.#onMotion);
    host.addEventListener("pointerenter", this.#onEnter);
    host.addEventListener("pointerleave", this.#onLeave);
    host.addEventListener("touchstart", this.#onTouchStart, { passive: true });
    host.addEventListener("touchend", this.#onTouchEnd, { passive: true });
    host.addEventListener("touchcancel", this.#onTouchEnd, { passive: true });
    host.addEventListener("focusin", this.#onFocusIn);
  }

  disconnect(): void {
    const host = this.#o.host;
    this.#io.disconnect();
    document.removeEventListener("visibilitychange", this.#onVisibility);
    this.#mql?.removeEventListener("change", this.#onMotion);
    host.removeEventListener("pointerenter", this.#onEnter);
    host.removeEventListener("pointerleave", this.#onLeave);
    host.removeEventListener("touchstart", this.#onTouchStart);
    host.removeEventListener("touchend", this.#onTouchEnd);
    host.removeEventListener("touchcancel", this.#onTouchEnd);
    host.removeEventListener("focusin", this.#onFocusIn);
    this.#clear();
    this.#running = false;
    // No leave/end event follows once the element is gone: a slider moved
    // while the pointer was over it would stay paused for good.
    this.#hover = false;
    this.#touch = false;
  }

  get running(): boolean {
    return this.#running;
  }
  get stopped(): boolean {
    return this.#stopped;
  }
  /** Reduced motion turns autoplay off entirely, not just paused. */
  get available(): boolean {
    return this.#wanted && !this.#reduced;
  }

  /** The author's `autoplay` attribute. */
  setWanted(wanted: boolean): void {
    this.#wanted = wanted;
    this.#sync();
  }

  /** The reader pressed the play/pause button. */
  toggle(): void {
    this.setStopped(!this.#stopped);
  }

  setStopped(stopped: boolean): void {
    if (this.#stopped === stopped) return;
    this.#stopped = stopped;
    this.#o.onStopped(stopped);
    this.#sync();
  }

  /** A slide was shown by any means: the next one is due a full delay from now. */
  restart(): void {
    this.#remaining = this.#o.delay();
    if (this.#running) this.#arm();
  }

  readonly #onVisibility = (): void => {
    this.#tabVisible = document.visibilityState !== "hidden";
    this.#sync();
  };
  readonly #onMotion = (): void => {
    this.#reduced = this.#mql?.matches ?? false;
    this.#sync();
    this.#o.onRunning(this.#running);
  };
  readonly #onEnter = (e: PointerEvent): void => {
    if (e.pointerType === "touch") return;
    this.#hover = true;
    this.#sync();
  };
  readonly #onLeave = (): void => {
    this.#hover = false;
    this.#sync();
  };
  readonly #onTouchStart = (): void => {
    this.#touch = true;
    this.#sync();
  };
  readonly #onTouchEnd = (): void => {
    this.#touch = false;
    this.#sync();
  };
  readonly #onFocusIn = (e: FocusEvent): void => {
    // The play/pause button decides for itself; a pointer click on a control
    // is not "keyboard focus" and only pauses while the pointer is there.
    const target = e.target;
    if (!(target instanceof Element)) return;
    if (target.closest("[data-met-slider-play]")) return;
    if (target.matches(":focus-visible")) this.setStopped(true);
  };

  #sync(): void {
    const should =
      this.#wanted &&
      !this.#reduced &&
      !this.#stopped &&
      !this.#hover &&
      !this.#touch &&
      this.#inView &&
      this.#tabVisible;
    if (should === this.#running) return;
    this.#running = should;
    if (should) {
      if (this.#remaining <= 0) this.#remaining = this.#o.delay();
      this.#arm();
    } else {
      // Keep what was left so a hover does not cost the slide its time.
      if (this.#timer) {
        this.#remaining = Math.max(
          0,
          this.#remaining - (performance.now() - this.#startedAt),
        );
      }
      this.#clear();
    }
    this.#o.onRunning(should);
  }

  #arm(): void {
    this.#clear();
    this.#startedAt = performance.now();
    this.#timer = window.setTimeout(
      () => {
        this.#timer = 0;
        this.#remaining = this.#o.delay();
        this.#o.onDue();
        // `onDue` shows the next slide, which calls `restart()`; arm again only
        // if it did not (e.g. a single slide).
        if (this.#running && !this.#timer) this.#arm();
      },
      Math.max(0, this.#remaining),
    );
  }

  #clear(): void {
    if (this.#timer) window.clearTimeout(this.#timer);
    this.#timer = 0;
  }
}
