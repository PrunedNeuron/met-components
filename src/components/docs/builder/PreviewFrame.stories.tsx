import type { Meta, StoryObj } from "@storybook/react-vite";
import "./builder.css";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { HNode } from "../model/hast";
import {
  type FrameCommand,
  type FrameEvent,
  frameMessage,
  type PreviewTheme,
} from "./frameProtocol";
import { playScroll } from "./playScroll";
import { useMountedNodes } from "./useMountedNodes";

/**
 * The document inside every framed preview (see FramedPreview.tsx) - not a
 * page for readers, so it is kept out of the sidebar and the docs manifest.
 * It mounts whatever its parent page sends, as that page itself would.
 */
const meta: Meta = {
  title: "Tools/Preview frame",
  tags: ["!dev", "!autodocs", "!manifest"],
  parameters: { layout: "fullscreen", controls: { disable: true } },
};
export default meta;

function FrameDocument() {
  const [state, setState] = useState<{ nodes: HNode[]; theme: PreviewTheme }>({
    nodes: [],
    theme: "light",
  });
  const hostRef = useRef<HTMLDivElement | null>(null);
  const { error, remount } = useMountedNodes(hostRef, state.nodes);

  useEffect(() => {
    const parent = window.parent;
    if (parent === window) return;
    const send = (event: FrameEvent) =>
      parent.postMessage(event, window.location.origin);
    let stop: (() => void) | null = null;
    const onMessage = (event: MessageEvent) => {
      const message = frameMessage<FrameCommand>(event, parent);
      if (message?.type === "met-preview:render") {
        setState({ nodes: message.nodes, theme: message.theme });
      } else if (message?.type === "met-preview:play") {
        stop?.();
        // From the top with fresh elements: an entrance on scroll plays
        // once per element.
        window.scrollTo({ top: 0, behavior: "instant" });
        remount();
        stop = playScroll(hostRef.current, () =>
          send({ type: "met-preview:played" }),
        );
      }
    };
    window.addEventListener("message", onMessage);
    send({ type: "met-preview:ready" });
    return () => {
      stop?.();
      window.removeEventListener("message", onMessage);
    };
  }, [remount]);

  // The page background, not only the stage's: the page may be shorter
  // than the frame.
  useLayoutEffect(() => {
    document.documentElement.style.background =
      state.theme === "dark" ? "#111923" : "#ffffff";
  }, [state.theme]);

  return (
    <div
      className="mcb-preview-stage mcb-preview-stage--page sb-unstyled"
      data-theme={state.theme}
    >
      {error && <p className="mcb-msg mcb-msg--error">{error}</p>}
      <div
        ref={hostRef}
        className="mcb-preview-frame"
        data-testid="mcb-preview"
      />
    </div>
  );
}

export const Frame: StoryObj = { render: () => <FrameDocument /> };
