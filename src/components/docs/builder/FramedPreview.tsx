import { useEffect, useRef, useState } from "react";
import type { HNode } from "../model/hast";
import {
  FRAME_READY_EVENT,
  FRAME_URL,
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
  // Counts the frame's loads, so a reloaded frame gets its content again.
  const [loads, setLoads] = useState(0);
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    const frame = frameRef.current;
    if (!frame) return;
    const onReady = () => {
      setPlaying(false);
      setLoads((n) => n + 1);
    };
    if (frame.contentWindow?.metPreviewFrame) onReady();
    frame.addEventListener(FRAME_READY_EVENT, onReady);
    return () => frame.removeEventListener(FRAME_READY_EVENT, onReady);
  }, []);

  const ready = loads > 0;
  useEffect(() => {
    if (loads > 0)
      frameRef.current?.contentWindow?.metPreviewFrame?.render(nodes, theme);
  }, [loads, nodes, theme]);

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
              frameRef.current?.contentWindow?.metPreviewFrame?.play(() =>
                setPlaying(false),
              );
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
