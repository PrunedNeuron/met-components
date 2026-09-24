type TabsElement = HTMLElement & {
  activate?: (
    id: string,
    options?: { focus?: boolean; updateUrl?: boolean },
  ) => void;
};

const highlightTimers = new WeakMap<HTMLElement, number>();

function prefersReducedMotion(): boolean {
  return (
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

function nextLayout(): Promise<void> {
  if (typeof requestAnimationFrame !== "function") {
    return new Promise((resolve) => setTimeout(resolve, 0));
  }
  return new Promise((resolve) => {
    requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
  });
}

function containingTabs(
  target: HTMLElement,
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

export function highlightScholarTarget(target: HTMLElement): void {
  const previous = highlightTimers.get(target);
  if (previous !== undefined) window.clearTimeout(previous);
  target.removeAttribute("data-met-target-highlight");
  // Restart a repeated navigation's transition/animation deterministically.
  void target.offsetWidth;
  target.setAttribute("data-met-target-highlight", "");
  const timer = window.setTimeout(() => {
    target.removeAttribute("data-met-target-highlight");
    highlightTimers.delete(target);
  }, 1600);
  highlightTimers.set(target, timer);
}

function writeFragment(id: string): void {
  const hash = `#${encodeURIComponent(id)}`;
  if (window.location.hash === hash) {
    history.replaceState(null, "", hash);
  } else {
    history.pushState(null, "", hash);
  }
}

export async function navigateToScholarTarget(
  target: HTMLElement,
  options: {
    updateFragment?: boolean;
    focus?: boolean;
    smooth?: boolean;
    highlight?: boolean;
  } = {},
): Promise<void> {
  for (const { tab, tabs } of containingTabs(target)) {
    if (tab.id && typeof tabs.activate === "function") {
      tabs.activate(tab.id, { focus: false, updateUrl: false });
    }
  }
  await nextLayout();
  target.scrollIntoView({
    behavior:
      prefersReducedMotion() || options.smooth === false ? "auto" : "smooth",
    block: "center",
    inline: "nearest",
  });
  if (options.highlight !== false) highlightScholarTarget(target);
  if (options.updateFragment !== false && target.id) writeFragment(target.id);
  if (options.focus) {
    const focusTarget =
      target.shadowRoot?.querySelector<HTMLElement>("a[href]") ?? target;
    focusTarget.focus({ preventScroll: true });
  }
}

let hashEnhancementInstalled = false;

/**
 * Adds target highlighting to initial/back-forward scholarly fragments.
 * Reuses `navigateToScholarTarget`'s own reveal sequencing (locate target
 * -> activate containing tabs via their public `activate()` -> wait for
 * layout/reveal -> scroll -> highlight) instead of racing Tabs' own,
 * separate URL-sync effect: without this, a target inside an initially
 * inactive `<met-tab>` could be highlighted while its panel is still
 * hidden, if Tabs' own reveal happened to settle later. Never rewrites
 * the fragment (already correct) or steals focus.
 */
export function installScholarHashEnhancement(): void {
  if (hashEnhancementInstalled || typeof window === "undefined") return;
  hashEnhancementInstalled = true;
  const enhance = () => {
    if (!window.location.hash) return;
    let id: string;
    try {
      id = decodeURIComponent(window.location.hash.slice(1));
    } catch {
      id = window.location.hash.slice(1);
    }
    const target = document.getElementById(id);
    if (!(target instanceof HTMLElement)) return;
    if (!target.matches("met-reference, met-figure, wiki-figure")) return;
    void navigateToScholarTarget(target, {
      updateFragment: false,
      focus: false,
    });
  };
  window.addEventListener("hashchange", enhance);
  queueMicrotask(enhance);
}
