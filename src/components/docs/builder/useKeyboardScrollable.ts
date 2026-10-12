import { type RefObject, useEffect } from "react";

/**
 * Keeps scrollable regions reachable by keyboard (WCAG 2.1.1; axe's
 * "scrollable-region-focusable"): while `root` - or an element inside it
 * matching `selector` - actually overflows, it gets `tabindex="0"` and a
 * label, so arrow keys can scroll it; when it stops overflowing the tab
 * stop is removed again, so short examples do not add empty tab stops.
 * `selector` reaches into markup the docs do not render themselves
 * (Storybook's Source block viewport).
 */
export function useKeyboardScrollable(
  root: RefObject<HTMLElement | null>,
  label: string,
  selector?: string,
): void {
  useEffect(() => {
    const host = root.current;
    if (!host) return;
    // Only attributes this effect added are ever removed: an element that
    // was focusable on its own keeps its tabindex.
    const marked = new Set<HTMLElement>();
    const unmark = (el: HTMLElement) => {
      el.removeAttribute("tabindex");
      el.removeAttribute("role");
      el.removeAttribute("aria-label");
      marked.delete(el);
    };
    const update = () => {
      const targets = selector
        ? [...host.querySelectorAll<HTMLElement>(selector)]
        : [host];
      for (const el of targets) {
        const overflows =
          el.scrollWidth > el.clientWidth + 1 ||
          el.scrollHeight > el.clientHeight + 1;
        if (overflows && !el.hasAttribute("tabindex")) {
          el.tabIndex = 0;
          el.setAttribute("role", "region");
          el.setAttribute("aria-label", label);
          marked.add(el);
        } else if (!overflows && marked.has(el)) {
          unmark(el);
        }
      }
    };
    update();
    const resize =
      typeof ResizeObserver === "undefined" ? null : new ResizeObserver(update);
    resize?.observe(host);
    const mutations = new MutationObserver(update);
    mutations.observe(host, { childList: true, subtree: true });
    return () => {
      resize?.disconnect();
      mutations.disconnect();
      // A restarted effect (a new label, say) must find the elements as
      // they were, or it would neither relabel nor ever release them.
      for (const el of [...marked]) unmark(el);
    };
  }, [root, label, selector]);
}
