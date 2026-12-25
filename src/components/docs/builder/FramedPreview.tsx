import { useEffect, useRef, useState } from "react";
import type { HNode } from "../model/hast";
import {
  FRAME_URL,
  type FrameCommand,
  type FrameEvent,
  frameMessage,
  type PreviewTheme,
} from "./frameProtocol";

/**
 * A preview in a page of its own (PreviewFrame.stories.tsx), `width` by
 * `height`: sticky parts stick to its window, entrances play as they scroll
 * into it, and media queries see its width.
 */
export function FramedPreview({
  nodes,
  theme = "light",
  width,
  height,
  play = false,
  title,
}: {
  nodes: HNode[];
  theme?: PreviewTheme;
  /** Pixels; omitted = the full width. */
  width?: number;
  height: number;
  /** Offers "Play scroll". */
  play?: boolean;
  title: string;
}) {
  const frameRef = useRef<HTMLIFrameElement | null>(null);
  const [ready, setReady] = useState(false);
  const [playing, setPlaying] = useState(false);

  const send = (command: FrameCommand) =>
    frameRef.current?.contentWindow?.postMessage(
      command,
      window.location.origin,
    );

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      const message = frameMessage<FrameEvent>(
        event,
        frameRef.current?.contentWindow,
      );
      if (message?.type === "met-preview:ready") setReady(true);
      else if (message?.type === "met-preview:played") setPlaying(false);
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, []);

  // biome-ignore lint/correctness/useExhaustiveDependencies: `send` only reads a ref.
  useEffect(() => {
    if (ready) send({ type: "met-preview:render", nodes, theme });
  }, [ready, nodes, theme]);

  return (
    <div className="mcb-window" style={width ? { width } : undefined}>
      {play && (
        <div className="mcb-window-bar">
          <span>Scroll inside this window, or</span>
          <button
            type="button"
            className="mcb-button"
            disabled={!ready || playing}
            onClick={() => {
              setPlaying(true);
              send({ type: "met-preview:play" });
            }}
          >
            {playing ? "Playing…" : "Play scroll"}
          </button>
        </div>
      )}
      <iframe
        ref={frameRef}
        src={FRAME_URL}
        title={title}
        loading="lazy"
        data-ready={ready}
        style={{ height }}
      />
    </div>
  );
}
