import type { HNode } from "../model/hast";

/**
 * The messages between a docs page and the preview frame
 * (PreviewFrame.stories.tsx) it embeds. The frame is a page of its own, so
 * what depends on a real viewport - `position: sticky`, entrances on
 * scroll, media queries at a phone's width - behaves as on a wiki page.
 */
export type PreviewTheme = "light" | "dark";

/** Page to frame. */
export type FrameCommand =
  | { type: "met-preview:render"; nodes: HNode[]; theme: PreviewTheme }
  | { type: "met-preview:play" };

/** Frame to page. */
export type FrameEvent =
  | { type: "met-preview:ready" }
  | { type: "met-preview:played" };

/** Storybook's id of the frame story. */
const FRAME_STORY_ID = "tools-preview-frame--frame";

/** `a11y.manual`: the a11y addon must not audit the embedded frame by itself. */
export const FRAME_URL = `iframe.html?id=${FRAME_STORY_ID}&viewMode=story&globals=a11y.manual:!true`;

/** Data of a message from `source` on this same origin, if it is one of ours. */
export function frameMessage<T extends FrameCommand | FrameEvent>(
  event: MessageEvent,
  source: MessageEventSource | null | undefined,
): T | null {
  if (!source || event.source !== source) return null;
  if (event.origin !== window.location.origin) return null;
  const data: unknown = event.data;
  return typeof data === "object" &&
    data !== null &&
    "type" in data &&
    typeof data.type === "string" &&
    data.type.startsWith("met-preview:")
    ? (data as T)
    : null;
}
