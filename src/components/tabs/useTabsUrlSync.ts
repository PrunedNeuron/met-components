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
};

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
}: UseTabsUrlSyncOptions): void {
  // Latest-ref pattern (matches Carousel.tsx's own `slidesRef`) - keeps
  // this effect's dependency array to the things that actually determine
  // whether it needs to re-attach its `hashchange` listener, rather than
  // re-running on every render merely because `requestActivate` is a
  // fresh closure this time.
  const requestActivateRef = useRef(requestActivate);
  requestActivateRef.current = requestActivate;
  const hasHandledInitialHashRef = useRef(false);

  useLayoutEffect(() => {
    if (!enabled || !hostEl) return;

    function resolveHash(): void {
      const hash = readHashId();
      if (!hash) return;

      if (tabIds.includes(hash)) {
        requestActivateRef.current(hash, "url", false, false);
        return;
      }

      const target = document.getElementById(hash);
      if (!target) return;
      const owningTab = target.closest(tabContract.tag);
      if (
        !(owningTab instanceof HTMLElement) ||
        owningTab.parentElement !== hostEl ||
        !owningTab.id
      ) {
        return;
      }
      requestActivateRef.current(owningTab.id, "reveal", false, false);
      // The panel is still `hidden` in THIS synchronous pass (the state
      // update above is async) - retry the scroll next frame, by which
      // point the light-DOM mutation effect has already unhidden it.
      requestAnimationFrame(() => {
        target.scrollIntoView({
          behavior:
            typeof window.matchMedia === "function" &&
            window.matchMedia("(prefers-reduced-motion: reduce)").matches
              ? "auto"
              : "smooth",
        });
      });
    }

    if (!hasHandledInitialHashRef.current) {
      hasHandledInitialHashRef.current = true;
      resolveHash();
    }

    window.addEventListener("hashchange", resolveHash);
    return () => window.removeEventListener("hashchange", resolveHash);
  }, [enabled, hostEl, tabIds]);
}
