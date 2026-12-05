import { useLayoutEffect, useRef } from "react";
import {
  CARD_STRUCTURE_CHANGE_EVENT,
  type CardStructureChangeDetail,
} from "../../shared/cardGridEvents";
import {
  directSections,
  hasOwnMedia,
  STRETCH_ATTRIBUTE,
} from "./cardStructure";

/**
 * Marks the card host while it lays out its own content (see
 * `cardStructure.isStretchCard`) and tells an owning grid when that
 * changes, so the grid's aggregate stops (or starts) counting this card.
 * Must be called BEFORE `useCardSections`: layout effects run in hook
 * order, so the very first structure-change that hook dispatches already
 * sees the marker.
 */
export function useStretchMarker(
  host: HTMLElement | undefined,
  /** The resolved `layout` while stretching, else undefined. */
  mode: string | undefined,
): void {
  const stretch = mode !== undefined;
  const previous = useRef<boolean | undefined>(undefined);
  useLayoutEffect(() => {
    if (!host) return;
    if (mode !== undefined) host.setAttribute(STRETCH_ATTRIBUTE, mode);
    else host.removeAttribute(STRETCH_ATTRIBUTE);
    if (previous.current !== undefined && previous.current !== stretch) {
      host.dispatchEvent(
        new CustomEvent<CardStructureChangeDetail>(
          CARD_STRUCTURE_CHANGE_EVENT,
          {
            bubbles: true,
            detail: {
              sectionCount: directSections(host).length,
              hasMedia: hasOwnMedia(host),
            },
          },
        ),
      );
    }
    previous.current = stretch;
    return () => host.removeAttribute(STRETCH_ATTRIBUTE);
  }, [host, mode, stretch]);
}
