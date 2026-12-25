import type { HNode } from "../model/hast";

/**
 * How a docs page drives the preview frame (PreviewFrame.stories.tsx) it
 * embeds. The frame is a page of its own, so what depends on a real
 * viewport - `position: sticky`, entrances on scroll, media queries at a
 * phone's width - behaves as on a wiki page.
 *
 * Both pages are on this origin, so the parent calls the frame directly.
 * There is no `message` listener, and so nothing another window could send
 * content to.
 */
export type PreviewTheme = "light" | "dark";

type PreviewFrameApi = {
  render: (nodes: HNode[], theme: PreviewTheme) => void;
  /** Scrolls the frame through its content once, then calls `onDone`. */
  play: (onDone: () => void) => void;
};

declare global {
  interface Window {
    metPreviewFrame?: PreviewFrameApi;
  }
}

/** Dispatched on the `<iframe>` element once `metPreviewFrame` is there. */
export const FRAME_READY_EVENT = "met-preview-ready";

/** Storybook's id of the frame story. */
const FRAME_STORY_ID = "tools-preview-frame--frame";

/** `a11y.manual`: the a11y addon must not audit the embedded frame by itself. */
export const FRAME_URL = `iframe.html?id=${FRAME_STORY_ID}&viewMode=story&globals=a11y.manual:!true`;
