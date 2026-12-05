/**
 * The rich-text pipeline (DOMPurify, URL auto-linking, math) is loaded only
 * when a component needs it, so a plain page never downloads it. One shared
 * promise per page, whichever component asks first.
 */
export type RichCore = typeof import("./richTextCore");

let richCore: RichCore | null = null;
let richCoreLoading: Promise<RichCore> | null = null;

export function loadRichCore(): Promise<RichCore> {
  richCoreLoading ??= import("./richTextCore").then((core) => {
    richCore = core;
    return core;
  });
  return richCoreLoading;
}

/** The pipeline once it has loaded, else `null`. */
export function loadedRichCore(): RichCore | null {
  return richCore;
}
