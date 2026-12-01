import {
  autoUpdate,
  computePosition,
  flip,
  offset,
  shift,
  size,
} from "@floating-ui/dom";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { prefersReducedMotion } from "./prefersReducedMotion";
import type { ReferenceMetadata } from "./referenceMetadata";

/** Must stay in sync with --met-scholar-preview-exit-duration in
 * scholar-inline.css - the JS timer that finally calls hidePopover() adds
 * a small buffer on top so a slow paint never cuts the CSS transition
 * short. */
const EXIT_DURATION_MS = 135;

type OpenRaf = { first: number; second: number };

function clearOpenRaf(ref: { current: OpenRaf | undefined }): void {
  if (!ref.current) return;
  cancelAnimationFrame(ref.current.first);
  cancelAnimationFrame(ref.current.second);
  ref.current = undefined;
}

export type ScholarPreviewModel =
  | { kind: "citation"; metadata: ReferenceMetadata; triggerLabel: string }
  | {
      kind: "figure";
      label: string;
      title?: string;
      caption?: string;
      image?: string;
    };

export type ScholarPreviewProps = {
  id: string;
  open: boolean;
  trigger: HTMLElement | null;
  model?: ScholarPreviewModel;
  onPointerEnter: () => void;
  onPointerLeave: () => void;
  onPointerDown: () => void;
};

function publicationLine(metadata: ReferenceMetadata): string {
  return [
    metadata.containerTitle,
    metadata.volume
      ? `vol. ${metadata.volume}${metadata.issue ? `(${metadata.issue})` : ""}`
      : undefined,
    metadata.pages ? `pp. ${metadata.pages}` : undefined,
  ]
    .filter(Boolean)
    .join(" · ");
}

export function ScholarPreview({
  id,
  open,
  trigger,
  model,
  onPointerEnter,
  onPointerLeave,
  onPointerDown,
}: ScholarPreviewProps) {
  const previewRef = useRef<HTMLDivElement>(null);
  // Preview imagery is real network/decode work; deferred until the
  // preview has actually been opened at least once (never eagerly for
  // every closed xref on the page), then kept mounted so it doesn't
  // re-fetch on every subsequent open.
  const [hasOpened, setHasOpened] = useState(open);
  useEffect(() => {
    if (open) setHasOpened(true);
  }, [open]);

  const closeTimerRef = useRef<number | undefined>(undefined);
  const openRafRef = useRef<OpenRaf | undefined>(undefined);

  // Drives data-open/data-closing directly on the DOM node (imperative,
  // not React state) - purely a visual/animation concern with no bearing
  // on anything else rendered, and it needs precise control over exactly
  // when hidePopover() actually runs relative to the CSS transition.
  useLayoutEffect(() => {
    const preview = previewRef.current;
    if (!preview) return;
    const popover = preview as HTMLDivElement & {
      showPopover?: () => void;
      hidePopover?: () => void;
    };

    window.clearTimeout(closeTimerRef.current);
    clearOpenRaf(openRafRef);

    if (open && model) {
      preview.dataset.closing = "false";
      try {
        if (!preview.matches(":popover-open")) popover.showPopover?.();
      } catch {
        // The element may have disconnected between React commit and this
        // effect. Its `hidden` fallback below still leaves no dead overlay.
      }
      // Starts from the closed visual baseline, then flips to the open
      // state on the next paint so the enter transition actually runs
      // (a same-frame attribute change would never transition).
      preview.dataset.open = "false";
      const first = requestAnimationFrame(() => {
        const second = requestAnimationFrame(() => {
          preview.dataset.open = "true";
        });
        openRafRef.current = { first, second };
      });
      openRafRef.current = { first, second: 0 };
      return;
    }

    preview.dataset.open = "false";
    const wasOpenOrClosing =
      preview.dataset.closing === "true" || preview.matches(":popover-open");
    if (!wasOpenOrClosing) return;

    if (prefersReducedMotion()) {
      preview.dataset.closing = "false";
      try {
        if (preview.matches(":popover-open")) popover.hidePopover?.();
      } catch {
        // See above.
      }
      return;
    }

    preview.dataset.closing = "true";
    closeTimerRef.current = window.setTimeout(() => {
      preview.dataset.closing = "false";
      try {
        if (preview.matches(":popover-open")) popover.hidePopover?.();
      } catch {
        // See above.
      }
    }, EXIT_DURATION_MS + 20);
  }, [open, model]);

  useEffect(
    () => () => {
      window.clearTimeout(closeTimerRef.current);
      clearOpenRaf(openRafRef);
    },
    [],
  );

  useEffect(() => {
    const preview = previewRef.current;
    if (!open || !trigger || !preview || !model) return;
    return autoUpdate(trigger, preview, () => {
      void computePosition(trigger, preview, {
        strategy: "fixed",
        placement: "bottom",
        middleware: [
          offset(9),
          flip({ padding: 12 }),
          shift({ padding: 12 }),
          // On a short screen (a landscape phone) neither side of the
          // citation may have room for the whole preview, and flip() alone
          // then leaves it running off-screen. Cap it to the space
          // actually available (scholar-inline.css takes the smaller of this and its own maximum), so it
          // scrolls internally instead.
          size({
            padding: 12,
            apply({ availableHeight, elements }) {
              elements.floating.style.setProperty(
                "--met-scholar-preview-available",
                `${Math.max(120, Math.floor(availableHeight))}px`,
              );
            },
          }),
        ],
      }).then(({ x, y, placement }) => {
        preview.style.left = `${Math.round(x)}px`;
        preview.style.top = `${Math.round(y)}px`;
        preview.dataset.side = placement.split("-")[0];
      });
    });
  }, [open, trigger, model]);

  const supportsPopover =
    typeof HTMLElement !== "undefined" &&
    "showPopover" in HTMLElement.prototype;

  return (
    <div
      id={id}
      ref={previewRef}
      className="met-scholar-preview"
      part="preview"
      role="tooltip"
      // React supports the Popover API's string mode through its DOM typing.
      popover="manual"
      hidden={!supportsPopover && !open}
      aria-hidden={!open}
      onPointerEnter={onPointerEnter}
      onPointerLeave={onPointerLeave}
      onPointerDown={onPointerDown}
    >
      {model?.kind === "figure" && model.image && hasOpened ? (
        <img className="met-scholar-preview__image" src={model.image} alt="" />
      ) : null}
      {model ? (
        <div className="met-scholar-preview__body">
          <div className="met-scholar-preview__eyebrow">
            {model.kind === "citation"
              ? `Citation${model.metadata.year ? ` · ${model.metadata.year}${model.metadata.yearSuffix ?? ""}` : ""}`
              : model.label}
          </div>
          <div className="met-scholar-preview__title">
            {model.kind === "citation"
              ? model.metadata.title ||
                model.metadata.bodyText ||
                model.triggerLabel
              : model.title || model.caption || model.label}
          </div>
          {model.kind === "citation" ? (
            <div className="met-scholar-preview__meta">
              <span>
                {model.metadata.authors ||
                  model.triggerLabel.replace(/[()]/g, "")}
              </span>
              {publicationLine(model.metadata) ? (
                <span>{publicationLine(model.metadata)}</span>
              ) : null}
              {model.metadata.doi ? (
                <span className="met-scholar-preview__doi">
                  doi:{model.metadata.doi}
                </span>
              ) : null}
            </div>
          ) : model.caption && model.caption !== model.title ? (
            <div className="met-scholar-preview__meta">{model.caption}</div>
          ) : null}
          <div className="met-scholar-preview__hint">
            {model.kind === "citation"
              ? "Click to jump to the full bibliography entry"
              : "Click to reveal this figure"}
          </div>
        </div>
      ) : null}
    </div>
  );
}
