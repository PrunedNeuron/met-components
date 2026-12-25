/**
 * Scrolls a preview the way a reader would: down (or sideways) through the
 * first thing in it that scrolls, a pause, and back up. Used by "Play
 * scroll", so scroll behavior can be watched without finding what to scroll.
 */

const isScrollable = (value: string) => value === "auto" || value === "scroll";

/** The first element under `root`, shadow trees included, that scrolls. */
function innerScroller(root: ParentNode): HTMLElement | null {
  for (const el of root.querySelectorAll<HTMLElement>("*")) {
    const style = getComputedStyle(el);
    if (
      (el.scrollHeight > el.clientHeight + MIN_DISTANCE &&
        isScrollable(style.overflowY)) ||
      (el.scrollWidth > el.clientWidth + MIN_DISTANCE &&
        isScrollable(style.overflowX))
    ) {
      return el;
    }
    const nested = el.shadowRoot && innerScroller(el.shadowRoot);
    if (nested) return nested;
  }
  return null;
}

/** Less than this is rounding or a shadow's room, not something to scroll. */
const MIN_DISTANCE = 24;

/** What to scroll: the page when it is taller than its window. */
function findScroller(root: ParentNode | null): HTMLElement | null {
  const page = document.scrollingElement as HTMLElement | null;
  if (page && page.scrollHeight > page.clientHeight + MIN_DISTANCE) return page;
  return root ? innerScroller(root) : null;
}

const PIXELS_PER_SECOND = 320;
const PAUSE_MS = 700;

/** Starts the playback; `done` runs when it ends by itself. Returns a stop function. */
export function playScroll(
  root: ParentNode | null,
  done: () => void,
): () => void {
  let stopped = false;
  const wait = (ms: number) =>
    new Promise<void>((resolve) => window.setTimeout(resolve, ms));
  const stop = () => {
    stopped = true;
    for (const event of READER_EVENTS) window.removeEventListener(event, end);
  };
  // The reader taking over always wins.
  const end = () => {
    if (stopped) return;
    stop();
    done();
  };
  for (const event of READER_EVENTS)
    window.addEventListener(event, end, { passive: true, once: true });

  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const to = async (el: HTMLElement, axis: "top" | "left", target: number) => {
    const key = axis === "top" ? "scrollTop" : "scrollLeft";
    const from = el[key];
    const duration = Math.max(
      600,
      (Math.abs(target - from) / PIXELS_PER_SECOND) * 1000,
    );
    if (reduced) {
      el.scrollTo({ [axis]: target, behavior: "instant" });
      return;
    }
    const start = performance.now();
    await new Promise<void>((resolve) => {
      const step = (now: number) => {
        if (stopped) return resolve();
        const t = Math.min(1, Math.max(0, (now - start) / duration));
        el.scrollTo({
          [axis]: from + (target - from) * t,
          behavior: "instant",
        });
        if (t < 1) requestAnimationFrame(step);
        else resolve();
      };
      requestAnimationFrame(step);
    });
  };

  void (async () => {
    // Remounted elements lay out first.
    await wait(PAUSE_MS / 2);
    const el = stopped ? null : findScroller(root);
    if (el) {
      for (const [axis, end] of [
        ["top", el.scrollHeight - el.clientHeight],
        ["left", el.scrollWidth - el.clientWidth],
      ] as const) {
        if (end <= MIN_DISTANCE) continue;
        for (const target of [end, 0]) {
          if (!stopped) await to(el, axis, target);
          if (!stopped) await wait(PAUSE_MS);
        }
      }
    }
    end();
  })();
  return stop;
}

const READER_EVENTS = ["wheel", "touchstart", "pointerdown", "keydown"];
