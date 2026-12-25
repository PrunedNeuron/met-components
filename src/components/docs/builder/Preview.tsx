import "./builder.css";
import { useRef, useState } from "react";
import type { HNode } from "../model/hast";
import { FramedPreview } from "./FramedPreview";
import type { PreviewTheme } from "./frameProtocol";
import { useKeyboardScrollable } from "./useKeyboardScrollable";
import { useMountedNodes } from "./useMountedNodes";

type PreviewWidth = "narrow" | "tablet" | "full";
const WIDTHS: Record<PreviewWidth, { label: string; px: number | null }> = {
  narrow: { label: "Phone (360px)", px: 360 },
  tablet: { label: "Tablet (768px)", px: 768 },
  full: { label: "Full width", px: null },
};
const DEVICE_HEIGHT = 640;
const NOTHING: HNode[] = [];

/** How an example that needs a page of its own is shown. */
export type PreviewWindow = {
  /** Pixels; omitted = the full width of the preview. */
  width?: number;
  height: number;
  /** Offers "Play scroll": the example is about scrolling. */
  scroll?: boolean;
};

/**
 * Renders the compiled AST as real DOM with the real, lazily registered
 * custom elements (via the production entry points in
 * elementImporters.ts - the same modules a DokuWiki page loads). No React
 * component of the library is rendered here; what you see is what the
 * HTML tab's markup becomes in a browser.
 *
 * Shown in the docs page itself, except at a device width and for examples
 * that need a `window`: those get a page of their own (FramedPreview).
 */
export function Preview({
  nodes,
  unsupported,
  controls = true,
  minHeight = 160,
  window: ownWindow,
  page = false,
}: {
  nodes: HNode[];
  /** Why a preview is not possible (DokuWiki-only content). */
  unsupported?: string | null;
  controls?: boolean;
  minHeight?: number;
  /** Show the preview in a page of its own, of this size. */
  window?: PreviewWindow;
  /** The preview is the page (a story's canvas): it must not scroll by itself. */
  page?: boolean;
}) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  useKeyboardScrollable(stageRef, "Preview");
  const [width, setWidth] = useState<PreviewWidth>("full");
  const [theme, setTheme] = useState<PreviewTheme>("light");

  const px = WIDTHS[width].px;
  const framed: PreviewWindow | undefined =
    px !== null
      ? { ...ownWindow, width: px, height: ownWindow?.height ?? DEVICE_HEIGHT }
      : ownWindow;
  // A document with DokuWiki-only content has no faithful preview: the
  // compiled AST lacks those parts, so mounting it would show a plausible
  // but incomplete page. Show the notice alone instead.
  const shown = unsupported ? NOTHING : nodes;
  const { error } = useMountedNodes(hostRef, framed ? NOTHING : shown);

  return (
    <div className="mcb-preview-wrap">
      {controls && (
        <div className="mcb-preview-bar">
          <span>Preview</span>
          <span className="mcb-spacer" />
          <fieldset className="mcb-seg" aria-label="Preview width">
            {(Object.keys(WIDTHS) as PreviewWidth[]).map((w) => (
              <button
                key={w}
                type="button"
                aria-pressed={width === w}
                onClick={() => setWidth(w)}
              >
                {WIDTHS[w].label}
              </button>
            ))}
          </fieldset>
          <fieldset className="mcb-seg" aria-label="Preview background">
            {(["light", "dark"] as const).map((t) => (
              <button
                key={t}
                type="button"
                aria-pressed={theme === t}
                onClick={() => setTheme(t)}
              >
                {t === "light" ? "Light" : "Dark"}
              </button>
            ))}
          </fieldset>
        </div>
      )}
      <div
        ref={stageRef}
        className={`mcb-preview-stage${page ? " mcb-preview-stage--page" : ""}`}
        data-theme={theme}
        style={{ minHeight }}
      >
        {unsupported && <p className="mcb-msg mcb-msg--info">{unsupported}</p>}
        {error && <p className="mcb-msg mcb-msg--error">{error}</p>}
        {framed && !unsupported && (
          <FramedPreview
            nodes={shown}
            theme={theme}
            width={framed.width}
            height={framed.height}
            play={framed.scroll}
            title="Preview in a window of its own"
          />
        )}
        <div
          ref={hostRef}
          className="mcb-preview-frame"
          data-testid="mcb-preview"
          hidden={!!framed}
        />
      </div>
    </div>
  );
}
