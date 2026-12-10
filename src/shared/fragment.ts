/**
 * URL-fragment helpers shared by `<met-tabs>` (useTabsUrlSync.ts,
 * Tabs.tsx) and scholarly navigation (scholarNavigation.ts), so every
 * component reads and writes `location.hash` the same way: decoded on
 * read, percent-encoded on write.
 */

/** The current fragment's id, decoded - `""` when there is none. */
export function readFragmentId(): string {
  const raw = window.location.hash;
  if (raw.length < 2) return "";
  try {
    return decodeURIComponent(raw.slice(1));
  } catch {
    // A malformed percent-escape: treat it as opaque rather than throw.
    return raw.slice(1);
  }
}

/** `#id`, percent-encoded so any authored id round-trips through the URL. */
export function fragmentFor(id: string): string {
  return `#${encodeURIComponent(id)}`;
}

/**
 * Writes `#id` to the URL without scrolling. `"push"` adds a history
 * entry, `"replace"` (the default) rewrites the current one; an unchanged
 * fragment is always replaced, never pushed twice.
 */
export function writeFragment(
  id: string,
  mode: "push" | "replace" = "replace",
): void {
  const hash = fragmentFor(id);
  if (mode === "push" && window.location.hash !== hash) {
    history.pushState(history.state, "", hash);
  } else {
    history.replaceState(history.state, "", hash);
  }
}

/**
 * Resolves after two animation frames - long enough for a DOM change made
 * now (e.g. un-hiding a `hidden="until-found"` panel, whose content
 * skipped layout while hidden) to have actually been laid out.
 */
export function nextLayout(): Promise<void> {
  if (typeof requestAnimationFrame !== "function") {
    return new Promise((resolve) => setTimeout(resolve, 0));
  }
  return new Promise((resolve) => {
    requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
  });
}

type TabsElement = HTMLElement & {
  activate?: (
    id: string,
    options?: { focus?: boolean; updateUrl?: boolean },
  ) => void;
};

/**
 * Every `<met-tab>` panel (with its `<met-tabs>` owner) containing
 * `target`, outermost first - nested tab sets included.
 */
export function containingTabs(
  target: Element,
): Array<{ tab: HTMLElement; tabs: TabsElement }> {
  const found: Array<{ tab: HTMLElement; tabs: TabsElement }> = [];
  let node: Element | null = target;
  while (node) {
    const tab: Element | null = node.closest("met-tab");
    if (!(tab instanceof HTMLElement)) break;
    const tabs: HTMLElement | null = tab.parentElement;
    if (tabs?.localName === "met-tabs") {
      found.push({ tab, tabs: tabs as TabsElement });
    }
    node = tabs?.parentElement ?? null;
  }
  return found.reverse();
}

/**
 * The direct `<met-tab>` child of `host` that contains `target`, climbing
 * past any nested tab set's own panels; `undefined` when `target` is not
 * inside `host`'s panels at all.
 */
export function owningTabOf(
  target: Element,
  host: HTMLElement,
): HTMLElement | undefined {
  return containingTabs(target).find(({ tabs }) => tabs === host)?.tab;
}

/** The document-level element a node sits in, crossing shadow roots. */
export function documentAnchor(element: Element): Element {
  let current: Element = element;
  for (;;) {
    const root = current.getRootNode();
    if (!(root instanceof ShadowRoot)) return current;
    current = root.host;
  }
}
