import { useLayoutEffect } from "react";

/**
 * One indicator that slides between tabs instead of each tab growing its
 * own: the list publishes the active tab's box as custom properties
 * (`--met-tabs-ind-x/-y/-w/-h`, relative to the list's padding box), and
 * a single `.met-tabs__indicator` element moves there with a compositor-only
 * `translate`/`scale` transition (Tabs.css).
 *
 * `data-indicator` on the list is `"ready"` once the first position is
 * written - until then (and before the upgrade, in the server-rendered
 * strip) each variant draws its active state on the tab itself, so the
 * first paint is identical with or without this hook. The first placement
 * never animates; later ones do.
 *
 * Writes go straight to the element's style: a tab change or a resize
 * costs one layout read and a few style writes, never a React render.
 */
export function useSlidingIndicator(
  list: HTMLElement | null,
  activeSelector: string,
  activeKey: string | undefined,
): void {
  // biome-ignore lint/correctness/useExhaustiveDependencies: activeKey re-measures when the selected tab changes.
  useLayoutEffect(() => {
    if (!list) return;
    let frame = 0;
    const place = () => {
      const active = list.querySelector<HTMLElement>(activeSelector);
      if (!active || active.offsetParent === null) {
        list.removeAttribute("data-indicator");
        return;
      }
      list.style.setProperty("--met-tabs-ind-x", `${active.offsetLeft}px`);
      list.style.setProperty("--met-tabs-ind-y", `${active.offsetTop}px`);
      list.style.setProperty("--met-tabs-ind-w", `${active.offsetWidth}px`);
      list.style.setProperty("--met-tabs-ind-h", `${active.offsetHeight}px`);
      if (list.getAttribute("data-indicator") !== "ready") {
        // Placed without a transition, then allowed to animate from the
        // next frame on.
        list.setAttribute("data-indicator", "placed");
        cancelAnimationFrame(frame);
        frame = requestAnimationFrame(() => {
          if (list.getAttribute("data-indicator") === "placed") {
            list.setAttribute("data-indicator", "ready");
          }
        });
      }
    };
    place();
    const observer =
      typeof ResizeObserver === "function" ? new ResizeObserver(place) : null;
    observer?.observe(list);
    for (const child of Array.from(list.children)) observer?.observe(child);
    // Web fonts change label widths after the first paint.
    document.fonts?.ready.then(place).catch(() => {});
    return () => {
      observer?.disconnect();
      cancelAnimationFrame(frame);
    };
    // activeKey: re-measure when the selection moves.
  }, [list, activeSelector, activeKey]);
}

/**
 * A soft highlight that follows the pointer from tab to tab (the `ghost`
 * variant): `.met-tabs__hover` is placed on the hovered tab through
 * `--met-tabs-hov-*`. Entering the strip fades it in where the pointer is
 * (`data-hover="enter"`); moving between tabs glides it (`"on"`); leaving
 * fades it out. Mouse and pen only - touch has no hover.
 */
export function useHoverHighlight(
  list: HTMLElement | null,
  enabled: boolean,
): void {
  useLayoutEffect(() => {
    if (!list || !enabled) return;
    let frame = 0;
    const onOver = (event: PointerEvent) => {
      if (event.pointerType === "touch") return;
      const tab = (event.target as Element | null)?.closest<HTMLElement>(
        ".met-tabs__tab",
      );
      if (!tab || !list.contains(tab) || tab.matches(":disabled")) return;
      list.style.setProperty("--met-tabs-hov-x", `${tab.offsetLeft}px`);
      list.style.setProperty("--met-tabs-hov-y", `${tab.offsetTop}px`);
      list.style.setProperty("--met-tabs-hov-w", `${tab.offsetWidth}px`);
      list.style.setProperty("--met-tabs-hov-h", `${tab.offsetHeight}px`);
      if (!list.hasAttribute("data-hover")) {
        list.setAttribute("data-hover", "enter");
        cancelAnimationFrame(frame);
        frame = requestAnimationFrame(() => {
          if (list.getAttribute("data-hover") === "enter") {
            list.setAttribute("data-hover", "on");
          }
        });
      }
    };
    const onLeave = () => {
      cancelAnimationFrame(frame);
      list.removeAttribute("data-hover");
    };
    list.addEventListener("pointerover", onOver);
    list.addEventListener("pointerleave", onLeave);
    return () => {
      list.removeEventListener("pointerover", onOver);
      list.removeEventListener("pointerleave", onLeave);
      onLeave();
    };
  }, [list, enabled]);
}
