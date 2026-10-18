import { useLayoutEffect, useRef, useState } from "react";
import { cardSectionContract } from "../../contracts/card-section.contract";
import {
  CARD_STRUCTURE_CHANGE_EVENT,
  type CardStructureChangeDetail,
} from "../../shared/cardGridEvents";
import { createSlotOwnership } from "../../shared/slotOwnership";

// No aliases - these are new components (see the task's own "no legacy
// wiki-* aliases needed" note), so just the one canonical tag.
const CARD_SECTION_TAG_NAMES = new Set<string>([cardSectionContract.tag]);

function isCardSectionElement(node: Element): node is HTMLElement {
  return CARD_SECTION_TAG_NAMES.has(node.tagName.toLowerCase());
}

export type CardSection = {
  element: HTMLElement;
  slotName: string;
};

/**
 * Tracks a `<met-card>`'s direct light-DOM `<met-card-section>` children -
 * the same discovery/reactivity shape as `useFigureChildren`
 * (MutationObserver + `useLayoutEffect`), built on the shared, narrowly-
 * scoped `slotOwnership.ts` primitive rather than a second hand-copied
 * slot-bookkeeping implementation, but otherwise Card-specific (no
 * descriptors, no collection defaults - those stay Figure/CardGrid
 * concerns respectively).
 *
 * Dispatches `CARD_STRUCTURE_CHANGE_EVENT` (bubbling) whenever the
 * section count actually changes, so a `<met-card-grid>` ancestor can
 * recompute its grid-wide `maxSectionCount` - see cardGridEvents.ts.
 */
export function useCardSections(container: unknown): CardSection[] {
  const host = (container as ShadowRoot | undefined)?.host;
  const [sections, setSections] = useState<CardSection[]>([]);
  const lastCountRef = useRef<number>(-1);
  const lastHasMediaRef = useRef<boolean | undefined>(undefined);

  useLayoutEffect(() => {
    if (!(host instanceof HTMLElement)) {
      setSections([]);
      return;
    }
    const hostEl = host;
    const ownership = createSlotOwnership("met-card-section-slot");
    let trackedElements: HTMLElement[] = [];

    function sync() {
      const sectionEls = Array.from(hostEl.children).filter(
        isCardSectionElement,
      );
      const stillTracked = new Set(sectionEls);
      for (const el of trackedElements) {
        if (!stillTracked.has(el)) ownership.restoreSlot(el);
      }
      trackedElements = sectionEls;
      const next = sectionEls.map((element) => ({
        element,
        slotName: ownership.slotNameFor(element),
      }));
      // An `image` attribute change also lands here; keep the previous
      // array (no card re-render) when the sections themselves are equal.
      setSections((prev) =>
        prev.length === next.length &&
        prev.every(
          (section, i) =>
            section.element === next[i]?.element &&
            section.slotName === next[i]?.slotName,
        )
          ? prev
          : next,
      );
      const hasMedia = hostEl.hasAttribute("image");
      if (
        sectionEls.length !== lastCountRef.current ||
        hasMedia !== lastHasMediaRef.current
      ) {
        lastCountRef.current = sectionEls.length;
        lastHasMediaRef.current = hasMedia;
        hostEl.dispatchEvent(
          new CustomEvent<CardStructureChangeDetail>(
            CARD_STRUCTURE_CHANGE_EVENT,
            {
              bubbles: true,
              detail: { sectionCount: sectionEls.length, hasMedia },
            },
          ),
        );
      }
    }

    const observer = new MutationObserver(sync);
    observer.observe(hostEl, {
      childList: true,
      attributes: true,
      attributeFilter: ["image"],
    });
    sync();

    return () => {
      observer.disconnect();
      ownership.restoreAll();
    };
  }, [host]);

  return sections;
}
