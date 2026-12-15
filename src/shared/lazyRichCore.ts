/**
 * The rich-text pipeline (DOMPurify, URL auto-linking, math) is loaded only
 * when a component needs it, so a plain page never downloads it. One shared
 * promise per page, whichever component asks first.
 */
export type RichCore = typeof import("./richTextCore");

let richCoreLoading: Promise<RichCore> | null = null;

export function loadRichCore(): Promise<RichCore> {
  richCoreLoading ??= import("./richTextCore").catch((error) => {
    richCoreLoading = null;
    throw error;
  });
  return richCoreLoading;
}
