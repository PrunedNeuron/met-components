import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ensureElementsRegistered } from "../elementImporters";
import { hasCustomElement } from "../model/contractIndex";
import type { HNode } from "../model/hast";
import { componentNamesIn, type MountHandle, mountHNodes } from "./mountHNodes";
import { useKeyboardScrollable } from "./useKeyboardScrollable";

export type PreviewWidth = "narrow" | "tablet" | "full";
const WIDTHS: Record<PreviewWidth, { label: string; px: number | null }> = {
  narrow: { label: "Phone (360px)", px: 360 },
  tablet: { label: "Tablet (768px)", px: 768 },
  full: { label: "Full width", px: null },
};

/**
 * Renders the compiled AST as real DOM with the real, lazily registered
 * custom elements (via the production entry points in
 * elementImporters.ts - the same modules a DokuWiki page loads). No React
 * component of the library is rendered here; what you see is what the
 * HTML tab's markup becomes in a browser.
 */
export function Preview({
  nodes,
  unsupported,
  controls = true,
  minHeight = 160,
}: {
  nodes: HNode[];
  /** Why a preview is not possible (DokuWiki-only content). */
  unsupported?: string | null;
  controls?: boolean;
  minHeight?: number;
}) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  useKeyboardScrollable(stageRef, "Preview");
  const handleRef = useRef<MountHandle | null>(null);
  const [width, setWidth] = useState<PreviewWidth>("full");
  const [theme, setTheme] = useState<"light" | "dark">("light");
  const [loadError, setLoadError] = useState<string | null>(null);

  // A full AST walk - only when the document changes, not on width/theme
  // toggles.
  const names = useMemo(
    () =>
      componentNamesIn(unsupported ? [] : nodes)
        .filter(hasCustomElement)
        .sort()
        .join(","),
    [nodes, unsupported],
  );

  useEffect(() => {
    if (!names) return;
    let cancelled = false;
    ensureElementsRegistered(names.split(",")).catch((err: unknown) => {
      if (!cancelled)
        setLoadError(err instanceof Error ? err.message : String(err));
    });
    return () => {
      cancelled = true;
    };
  }, [names]);

  // A document with DokuWiki-only content has no faithful preview: the
  // compiled AST lacks those parts, so mounting it would show a plausible
  // but incomplete page. Show the notice alone instead.
  useLayoutEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    handleRef.current = mountHNodes(
      host,
      unsupported ? [] : nodes,
      handleRef.current,
    );
  }, [nodes, unsupported]);

  const px = WIDTHS[width].px;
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
        className="mcb-preview-stage"
        data-theme={theme}
        style={{ minHeight }}
      >
        {unsupported && <p className="mcb-msg mcb-msg--info">{unsupported}</p>}
        {loadError && <p className="mcb-msg mcb-msg--error">{loadError}</p>}
        <div
          ref={hostRef}
          className="mcb-preview-frame"
          data-testid="mcb-preview"
          style={px ? { width: `min(100%, ${px}px)` } : undefined}
        />
      </div>
    </div>
  );
}
