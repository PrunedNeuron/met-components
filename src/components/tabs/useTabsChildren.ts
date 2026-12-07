import { useLayoutEffect, useRef, useState } from "react";
import { tabContract } from "../../contracts/tab.contract";
import { parseAttributeValue } from "../../custom-elements/propCoercion";
import { isTabIconName, type TabIconName } from "./tabIconNames";

// A brand-new component with no legacy alias (see tabs.contract.ts's own
// header comment) - no `...aliases` spread needed, matching
// slide child registration's own identical reasoning.
const TAB_TAG_NAMES = new Set<string>([tabContract.tag]);

function isTabElement(node: Element): node is HTMLElement {
  return TAB_TAG_NAMES.has(node.tagName.toLowerCase());
}

/** `<met-tab ignored>` - left out of the tab set entirely (tab.contract.ts). */
function isIgnoredTab(element: Element): boolean {
  return (
    parseAttributeValue(
      tabContract.props.ignored.kind,
      element.getAttribute(tabContract.props.ignored.attribute as string),
    ) === true
  );
}

/** The direct `<met-tab>` children that take part in the tab set. */
function participatingTabs(host: Element): HTMLElement[] {
  return Array.from(host.children).filter(
    (child): child is HTMLElement =>
      isTabElement(child) && !isIgnoredTab(child),
  );
}

const IGNORED_HIDDEN_ATTR = "data-met-ignored-hidden";

/**
 * Keeps every ignored direct `<met-tab>` out of view (it has no button to
 * reveal it), marking the ones hidden here - and un-hides a marked tab
 * that is no longer ignored, so un-ignoring restores it even when the
 * tab set does not enhance (Tabs.tsx manages `hidden` itself otherwise).
 */
function syncIgnoredVisibility(host: Element): void {
  for (const child of Array.from(host.children)) {
    if (!isTabElement(child)) continue;
    if (isIgnoredTab(child)) {
      child.hidden = true;
      child.setAttribute(IGNORED_HIDDEN_ATTR, "");
    } else if (child.hasAttribute(IGNORED_HIDDEN_ATTR)) {
      child.removeAttribute(IGNORED_HIDDEN_ATTR);
      child.hidden = false;
    }
  }
}

export type TabDescriptor = {
  /** The real `<met-tab>` light-DOM element this descriptor was read from - never rendered, moved, or cloned (TABS.md §5). */
  element: HTMLElement;
  /** Native `Element.id` - read directly, not through `tabContract`'s attribute machinery (see `defineMetLightElement.ts`'s own comment on why `id` is skipped there entirely). Empty string if absent - a structural validation problem `Tabs.tsx`'s own enhancement effect surfaces, not this hook's concern. */
  id: string;
  label: string;
  /** Optional text for the button on a narrow strip (`short-label` attribute), trimmed - empty string when absent. */
  shortLabel: string;
  disabled: boolean;
  /** Optional short badge text (`badge` attribute), trimmed - empty string when absent. */
  badge: string;
  /** Optional tooltip/description (`hint` attribute), trimmed - empty string when absent. */
  hint: string;
  /** Optional decorative icon (`icon` attribute) - only a known name, else undefined. */
  icon: TabIconName | undefined;
};

/** Undoes any enhancement-time mutation, restoring exactly the server-rendered stacked fallback (TABS.md §4/§15's "a partially-upgraded broken tab system is worse than an ordinary long document"). Lives here (not `Tabs.tsx`) since this hook's own `sync()` below also needs it, for a panel removed/reparented out of `<met-tabs>` while the instance stays enhanced. */
export function resetTabToFallback(tabEl: HTMLElement): void {
  tabEl.hidden = false;
  tabEl.removeAttribute("inert");
  tabEl.removeAttribute("role");
  tabEl.removeAttribute("aria-labelledby");
  tabEl.removeAttribute("tabindex");
  tabEl.removeAttribute("data-met-initial");
  if (tabEl.hasAttribute("data-met-tab-aria-label")) {
    tabEl.removeAttribute("aria-label");
    tabEl.removeAttribute("data-met-tab-aria-label");
  }
  if ("ariaLabelledByElements" in tabEl) {
    (
      tabEl as { ariaLabelledByElements: Element[] | null }
    ).ariaLabelledByElements = null;
  }
  const heading = tabEl.querySelector<HTMLElement>(
    "[data-met-tab-fallback-heading]",
  );
  if (heading) heading.hidden = false;
}

function readDescriptor(element: HTMLElement): TabDescriptor {
  const labelRaw = parseAttributeValue(
    tabContract.props.label.kind,
    element.getAttribute(tabContract.props.label.attribute as string),
  );
  const disabledRaw = parseAttributeValue(
    tabContract.props.disabled.kind,
    element.getAttribute(tabContract.props.disabled.attribute as string),
  );
  const badgeRaw = element.getAttribute(
    tabContract.props.badge.attribute as string,
  );
  const shortLabelRaw = element.getAttribute(
    tabContract.props.shortLabel.attribute as string,
  );
  const hintRaw = element.getAttribute(
    tabContract.props.hint.attribute as string,
  );
  const iconRaw = element
    .getAttribute(tabContract.props.icon.attribute as string)
    ?.trim()
    .toLowerCase();
  return {
    element,
    id: element.id,
    label: typeof labelRaw === "string" ? labelRaw : "",
    shortLabel: shortLabelRaw?.trim() ?? "",
    disabled: disabledRaw === true,
    badge: badgeRaw?.trim() ?? "",
    hint: hintRaw?.trim() ?? "",
    icon: iconRaw && isTabIconName(iconRaw) ? iconRaw : undefined,
  };
}

/**
 * Tracks a `<met-tabs>` instance's direct `<met-tab>` light-DOM children -
 * the Tabs analog of `slide child registration`, reading each child's
 * `id`/`label`/`disabled` straight off its raw HTML attributes (never
 * through its typed accessor properties) for the identical upgrade-order
 * reason: `<met-tabs>` and `<met-tab>` upgrade independently (two separate
 * `entries/*.ts` chunks), so a not-yet-upgraded `<met-tab>` still has no
 * coerced properties at the exact moment this hook first syncs.
 *
 * DELIBERATE DEVIATION from `slide child registration`'s own observation
 * scope: that hook observes `attributes: true` + `subtree: true` +
 * `characterData: true` (any change anywhere inside a slide, since a
 * slide's own body content IS part of its descriptor - see that hook's
 * own comment). A tab panel's authored BODY CONTENT must never trigger a
 * Tabs re-render at all (TABS.md §5's "never React-render scientific
 * content", taken to its logical conclusion for OBSERVATION too, not just
 * rendering - editing a paragraph inside a panel is not a "did the tab
 * list change" event). This hook therefore observes, deliberately
 * narrowly:
 *
 *   - `childList` on the host itself (add/remove/reorder of direct
 *     `<met-tab>` children);
 *   - `attributes` with `attributeFilter: ["id", "label", "disabled", ...]`
 *     (also `badge`, `hint` and `ignored`),
 *     scoped to each direct `<met-tab>` child individually (one
 *     `observe()` call per child, no `subtree`) - so a live-preview edit
 *     to a tab's own identity/label/enabled state is caught, but nothing
 *     happening inside that tab's own authored content ever is.
 *
 * One `MutationObserver` instance total (multiple `observe()` targets on
 * it, which the API fully supports) - not one per child - matching this
 * project's "at most one MutationObserver per instance" performance
 * target.
 */
export function useTabsChildren(container: unknown): TabDescriptor[] {
  const host = (container as ShadowRoot | undefined)?.host;
  // Read synchronously on the first render, not only in the effect below:
  // the panels are already in the page, so starting from an empty list
  // would cost a render (and a spurious "no <met-tab> children" warning)
  // before the strip can appear. The effect re-reads and keeps this array
  // when nothing differs.
  const [children, setChildren] = useState<TabDescriptor[]>(() =>
    host instanceof HTMLElement
      ? participatingTabs(host).map(readDescriptor)
      : [],
  );
  // Tracks every `<met-tab>` this hook currently believes is a direct
  // child - diffed against the freshly-read set on every sync() so an
  // element that just disappeared (removed or reparented elsewhere,
  // rather than simply reordered) can be reset to plain fallback state
  // before it's dropped from `children` and forgotten entirely (a real
  // removed panel would otherwise stay however Tabs.tsx's own state-
  // mutation effect last left it - hidden/inert/tabpanel-roled).
  const trackedElementsRef = useRef<Set<HTMLElement>>(new Set());

  // useLayoutEffect, not useEffect - matching slide child registration's own
  // reasoning: the initial sync must land before first paint so a page
  // that's pure slotted composition doesn't flash an un-enhanced/empty
  // state for one frame.
  useLayoutEffect(() => {
    if (!(host instanceof HTMLElement)) {
      setChildren([]);
      return;
    }
    const hostEl = host;
    const observer = new MutationObserver(sync);

    function sync() {
      // An `ignored` tab is treated exactly like a removed one: dropped
      // from the set (and reset below if it was tracked), then kept hidden.
      const tabEls = participatingTabs(hostEl);
      const nextTracked = new Set(tabEls);
      for (const previouslyTracked of trackedElementsRef.current) {
        if (!nextTracked.has(previouslyTracked)) {
          resetTabToFallback(previouslyTracked);
        }
      }
      trackedElementsRef.current = nextTracked;
      syncIgnoredVisibility(hostEl);
      const next = tabEls.map(readDescriptor);
      // Keeps the previous array when no descriptor changed, so consumers
      // keyed on it (URL sync, validation) do not re-run for a no-op
      // mutation such as whitespace text added to the host.
      setChildren((prev) =>
        prev.length === next.length &&
        prev.every(
          (tab, i) =>
            tab.element === next[i]?.element &&
            tab.id === next[i]?.id &&
            tab.label === next[i]?.label &&
            tab.shortLabel === next[i]?.shortLabel &&
            tab.disabled === next[i]?.disabled &&
            tab.badge === next[i]?.badge &&
            tab.hint === next[i]?.hint &&
            tab.icon === next[i]?.icon,
        )
          ? prev
          : next,
      );

      // Re-establish observation on every sync, covering children that
      // were just added/reordered - simpler and, for the small number of
      // tabs a real tablist ever has, cheaper than tracking an
      // already-observed set to diff against.
      observer.disconnect();
      observer.observe(hostEl, { childList: true });
      for (const tabEl of tabEls) {
        observer.observe(tabEl, {
          attributes: true,
          attributeFilter: [
            "id",
            "label",
            "short-label",
            "disabled",
            "badge",
            "hint",
            "icon",
            "ignored",
          ],
        });
      }
      // Ignored tabs are not tracked, but un-ignoring one must re-sync.
      for (const child of Array.from(hostEl.children)) {
        if (isTabElement(child) && isIgnoredTab(child)) {
          observer.observe(child, {
            attributes: true,
            attributeFilter: ["ignored"],
          });
        }
      }
    }

    sync();
    return () => observer.disconnect();
  }, [host]);

  return children;
}
