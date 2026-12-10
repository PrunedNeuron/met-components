import {
  containingTabs,
  documentAnchor,
  nextLayout,
  readFragmentId,
  writeFragment,
} from "./fragment";
import { scrollIntoViewBelowChrome } from "./scrollOffset";

const highlightTimers = new WeakMap<HTMLElement, number>();

function highlightScholarTarget(target: HTMLElement): void {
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

const COLLAPSIBLE_SECTION = /^met-project-(section|body|references)$/;

export async function navigateToScholarTarget(
  target: HTMLElement,
  options: {
    updateFragment?: boolean;
    focus?: boolean;
    smooth?: boolean;
    highlight?: boolean;
  } = {},
): Promise<void> {
  // A target inside a collapsed project section: open it first (a pushed
  // fragment fires neither `hashchange` nor `beforematch`).
  // A citation in a figure caption sits in the figure's shadow root: its
  // tabs and sections are the figure's.
  const anchor = documentAnchor(target);
  for (let el = anchor.parentElement; el; el = el.parentElement) {
    if (
      COLLAPSIBLE_SECTION.test(el.localName) &&
      el.hasAttribute("data-collapsed")
    ) {
      (el as HTMLElement & { open?: boolean }).open = true;
    }
  }
  for (const { tab, tabs } of containingTabs(anchor)) {
    if (tab.id && typeof tabs.activate === "function") {
      tabs.activate(tab.id, { focus: false, updateUrl: false });
    }
  }
  await nextLayout();
  scrollIntoViewBelowChrome(target, {
    block: "center",
    smooth: options.smooth,
  });
  if (options.highlight !== false) highlightScholarTarget(target);
  if (options.updateFragment !== false && target.id)
    writeFragment(target.id, "push");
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
    const id = readFragmentId();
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
