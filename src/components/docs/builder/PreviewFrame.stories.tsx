import type { Meta, StoryObj } from "@storybook/react-vite";
import "./builder.css";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { HNode } from "../model/hast";
import { FRAME_READY_EVENT, type PreviewTheme } from "./frameProtocol";
import { playScroll } from "./playScroll";
import { useMountedNodes } from "./useMountedNodes";

/**
 * The document inside every framed preview (see FramedPreview.tsx) - not a
 * page for readers, so it is kept out of the sidebar and the docs manifest.
 * It mounts whatever its parent page hands it, as that page itself would.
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
    let stop: (() => void) | null = null;
    window.metPreviewFrame = {
      render: (nodes, theme) => setState({ nodes, theme }),
      play: (onDone) => {
        stop?.();
        // From the top with fresh elements: an entrance on scroll plays
        // once per element.
        window.scrollTo({ top: 0, behavior: "instant" });
        remount();
        stop = playScroll(hostRef.current, onDone);
      },
    };
    window.frameElement?.dispatchEvent(new Event(FRAME_READY_EVENT));
    return () => {
      stop?.();
      delete window.metPreviewFrame;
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
