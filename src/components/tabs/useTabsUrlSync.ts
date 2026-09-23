import { useLayoutEffect, useRef } from "react";
import { tabContract } from "../../contracts/tab.contract";
import type { TabsActivationSource } from "./Tabs.stateTransition";

function readHashId(): string {
  const raw = window.location.hash;
  if (raw.length < 2) return "";
  try {
    return decodeURIComponent(raw.slice(1));
  } catch {
    // A malformed percent-escape in the fragment - treat it as opaque
    // rather than throwing out of an effect over something no tab id
    // could ever legitimately be anyway.
    return raw.slice(1);
  }
}

export type UseTabsUrlSyncOptions = {
  hostEl: HTMLElement | undefined;
  /** `syncUrl && state.enhanced` - see this hook's own header comment for why both gate it. */
  enabled: boolean;
  /** This instance's own direct `<met-tab>` ids, in document order - identity-stable across renders that don't genuinely add/remove/reorder a tab (see `useTabsChildren.ts`), which is what makes this a safe effect dependency. */
  tabIds: readonly string[];
  /**
   * Routes a URL-discovered activation through the same one state-
   * transition path every other activation source uses (TABS.md §11).
   * `updateUrl` is always `false` for calls this hook itself makes - a
   * hash-driven activation must never write straight back to the URL it
   * just read (TABS.md §10's "never rewrite the URL" for reveal, and
   * decision 5's "never touch history for a hashchange-originated
   * activation").
   */
  requestActivate: (
    id: string,
    source: Extract<TabsActivationSource, "url" | "reveal">,
    focusButton: boolean,
    updateUrl: boolean,
  ) => void;
  /**
   * Forces a fresh resolution as if nothing were currently active - called
   * when the fragment itself resolves to empty (e.g. the Back button
   * returning past this instance's very first tab-originated history
   * entry). Unlike `requestActivate`, this has no specific tab id to ask
   * for - it re-derives the instance's own default (authored `active`, or
   * the first enabled tab) exactly as a fresh mount would.
   */
  requestReset: (source: Extract<TabsActivationSource, "url">) => void;
};

/**
 * Walks upward from `target` to find the direct `<met-tab>` child of
 * `hostEl` that contains it - unlike a single `target.closest(tabContract
 * .tag)`, which returns only the INNERMOST `<met-tab>` ancestor, this
 * keeps climbing past any nested `<met-tabs>` instance's own panels until
 * it reaches the one that's genuinely a direct child of THIS `hostEl`.
 * Needed so a deep link into content inside a nested tab system reveals
 * every containing ancestor panel, not just the innermost instance's own -
 * each independently-running `useTabsUrlSync` calls this with its own
 * `hostEl`, so the inner and outer instances each correctly find and
 * reveal their own containing panel with no cross-instance coordination.
 */
function findOwningTab(
  target: Element,
  hostEl: HTMLElement,
): HTMLElement | undefined {
  let node: Element | null = target;
  while (node) {
    const owningTab: Element | null = node.closest(tabContract.tag);
    if (!(owningTab instanceof HTMLElement)) return undefined;
    if (owningTab.parentElement === hostEl) return owningTab;
    node = owningTab.parentElement;
  }
  return undefined;
}

/**
 * TABS.md §10 - the URL fragment is the foundational hook later scholarly
 * citation cross-references will target, so this needs to compose
 * correctly with multiple independent `<met-tabs>` instances on one page
 * from day one, per this feature's own decision 5:
 *
 *   - a fragment matching one of THIS instance's own direct tab ids
 *     activates it directly (`source: "url"`);
 *   - a fragment matching some OTHER element's id, that turns out to live
 *     inside one of THIS instance's own direct `<met-tab>` panels, reveals
 *     that panel (`source: "reveal"`) without touching the URL, then
 *     scrolls the real target into view once the panel is actually
 *     unhidden (a plain URL-triggered anchor scroll on page load cannot
 *     reach an element that was still `hidden` at that moment);
 *   - a fragment resolving to neither is simply irrelevant to this
 *     instance - no special cross-instance coordination is needed, since
 *     every instance only ever asks "is this fragment about ME?" on its
 *     own children.
 *
 * Runs once for the page's initial fragment, then again on every later
 * `hashchange` (back/forward, a same-page link, manual editing) for as
 * long as this instance stays connected and enabled.
 */
export function useTabsUrlSync({
  hostEl,
  enabled,
  tabIds,
  requestActivate,
  requestReset,
}: UseTabsUrlSyncOptions): void {
  // Latest-ref pattern (matches Carousel.tsx's own `slidesRef`) - keeps
  // this effect's dependency array to the things that actually determine
  // whether it needs to re-attach its `hashchange` listener, rather than
  // re-running on every render merely because `requestActivate`/
  // `requestReset` are fresh closures this time.
  const requestActivateRef = useRef(requestActivate);
  requestActivateRef.current = requestActivate;
  const requestResetRef = useRef(requestReset);
  requestResetRef.current = requestReset;

  useLayoutEffect(() => {
    if (!enabled || !hostEl) return;
    // A fresh, narrowed `const` - unlike the destructured `hostEl` param
    // itself, this one binding's narrowing (guaranteed `HTMLElement`, not
    // `| undefined`) is what TS actually carries into the nested
    // `resolveHash` closure below.
    const connectedHostEl = hostEl;

    function resolveHash(): void {
      const hash = readHashId();
      if (!hash) {
        // The fragment itself reset to empty - most commonly the Back
        // button returning past this instance's very first tab-originated
        // `history.pushState` entry (which pushed OVER the original
        // hashless load, so Back lands on an empty fragment rather than
        // any tab-specific one). Re-derive this instance's own default
        // rather than leaving the UI on whatever was last selected while
        // the URL itself shows nothing. Harmless to call unconditionally
        // (including on a genuinely hashless initial page load): it just
        // re-resolves to the exact same default the structural effect
        // already picked, a no-op.
        requestResetRef.current("url");
        return;
      }

      if (tabIds.includes(hash)) {
        // Fragment ids are document-global. In malformed markup with
        // duplicate ids, only the element the browser itself resolves as
        // the canonical #hash target may activate its owning Tabs instance.
        const directTarget = document.getElementById(hash);
        if (
          directTarget instanceof HTMLElement &&
          directTarget.parentElement === connectedHostEl
        ) {
          requestActivateRef.current(hash, "url", false, false);
        }
        return;
      }

      const target = document.getElementById(hash);
      if (!target) return;
      const owningTab = findOwningTab(target, connectedHostEl);
      if (!owningTab?.id) return;
      requestActivateRef.current(owningTab.id, "reveal", false, false);
      // The panel is still `hidden` in THIS synchronous pass (the state
      // update above is async) - retry the scroll next frame, by which
      // point the light-DOM mutation effect has already unhidden it.
      // Double-rAF, not a single one: un-hiding an element that was
      // `content-visibility: hidden` (the `hidden="until-found"` path) can
      // need a frame of its own to actually perform the layout work that
      // attribute value deliberately skipped while hidden, before this
      // target's geometry is reliably available - a single rAF
      // occasionally raced ahead of that layout under real-world timing
      // variance (confirmed via a flaky Playwright run), landing
      // `scrollIntoView` against stale/zeroed geometry. Waiting one
      // additional frame is the standard, minimal fix for "wait until a
      // DOM change just made has actually been laid out."
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          target.scrollIntoView({
            behavior:
              typeof window.matchMedia === "function" &&
              window.matchMedia("(prefers-reduced-motion: reduce)").matches
                ? "auto"
                : "smooth",
          });
        });
      });
    }

    // Called on every run of this effect, not merely once - a tab or
    // descendant that starts matching the CURRENT fragment only after
    // being added later (a live-child mutation this effect's own `tabIds`
    // dependency already re-runs it for) must still be reprocessed, since
    // no new `hashchange` fires on its own to retry the lookup. Safe to
    // call unconditionally: `Tabs.tsx`'s own URL-write effect keeps
    // `location.hash` in sync with the live selection whenever `syncUrl`
    // is on, so re-running this after an unrelated `tabIds` change simply
    // re-requests whatever's already active (a no-op) unless the fragment
    // genuinely now resolves to something new.
    resolveHash();

    window.addEventListener("hashchange", resolveHash);
    return () => window.removeEventListener("hashchange", resolveHash);
  }, [enabled, hostEl, tabIds]);
}
