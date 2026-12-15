import { useEffect, useState } from "react";
import { extractReadableText, SCHOLAR_LABEL_ATTR } from "./scholarHostLabel";

export type FigureCaptionBodyState = {
  hasBodyCaption: boolean;
  plainText: string;
};

const EMPTY: FigureCaptionBodyState = { hasBodyCaption: false, plainText: "" };

function readCaptionBody(
  host: HTMLElement | undefined,
): FigureCaptionBodyState {
  const slotted = host?.querySelector(':scope > [slot="caption"]');
  if (!slotted) return EMPTY;
  // extractReadableText() (never `.textContent` directly) substitutes a
  // nested <met-cite>/<met-xref>'s own resolved `data-met-label` for its
  // (light-DOM-empty) content - see scholarHostLabel.ts's own comment on
  // why that label only ever lives in that component's own shadow root
  // otherwise. This function never inspects shadow DOM itself.
  return { hasBodyCaption: true, plainText: extractReadableText(slotted) };
}

/**
 * Real DokuWiki/component content authored inside a figure's body (see
 * dokuwiki-plugin/metcomponents/syntax/figure-caption.php) arrives as a
 * real light-DOM child (`<span slot="caption">...</span>`), never a prop
 * - FigureCore.tsx projects it via a real `<slot name="caption">` so a
 * nested `<met-cite>`/`<met-xref>` stays a real element with its own
 * live hover/focus preview and click navigation (never cloned or
 * re-parented into anything else - a citation's behavior is never
 * duplicated). This hook only tracks WHETHER that slot has content and
 * its plain-text projection (needed for the alt-text/figureDescriptor/
 * lightbox fallbacks, which all need a plain string, never live markup)
 * - the actual on-page rendering is the browser's own native slot
 * projection, not React.
 *
 * Mirrors Reference.tsx's own `useReferenceHostState` MutationObserver
 * pattern for the identical reason: a DokuWiki page's light-DOM content
 * can change after this component's own initial mount (progressive
 * enhancement upgrading a still-parsing document), so `hasBodyCaption`
 * must react to that, not just read it once.
 */
export function useFigureCaptionBody(
  host: HTMLElement | undefined,
): FigureCaptionBodyState {
  const [state, setState] = useState(() => readCaptionBody(host));

  useEffect(() => {
    if (!host) {
      setState(EMPTY);
      return;
    }
    // Most caption-body mutations (an attribute or text edit that leaves
    // the plain text unchanged) must not re-render the whole figure.
    const sync = () => {
      const next = readCaptionBody(host);
      setState((prev) =>
        prev.hasBodyCaption === next.hasBodyCaption &&
        prev.plainText === next.plainText
          ? prev
          : next,
      );
    };
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(host, {
      childList: true,
      subtree: true,
      characterData: true,
      // A nested <met-cite>/<met-xref>'s own `data-met-label` (see
      // scholarHostLabel.ts) can resolve or change asynchronously - after
      // this figure's own initial mount, once the scholar registry syncs
      // - well after childList/characterData settle, so this must be
      // observed too for the derived plain text to stay reactive.
      attributes: true,
      attributeFilter: [SCHOLAR_LABEL_ATTR, "tex", "display", "data-tex"],
    });
    return () => observer.disconnect();
  }, [host]);

  return state;
}
