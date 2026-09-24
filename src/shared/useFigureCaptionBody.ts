import { useEffect, useState } from "react";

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
  return { hasBodyCaption: true, plainText: slotted.textContent?.trim() ?? "" };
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
    const sync = () => setState(readCaptionBody(host));
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(host, {
      childList: true,
      subtree: true,
      characterData: true,
    });
    return () => observer.disconnect();
  }, [host]);

  return state;
}
