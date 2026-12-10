import {
  autoUpdate,
  computePosition,
  flip,
  hide,
  inline,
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
  | {
      kind: "citation";
      metadata: ReferenceMetadata;
      triggerLabel: string;
      displayText: string;
      /** True when displayText is the whole entry (no separate title). */
      displayIsEntry?: boolean;
      authorLabel: string;
      /** The rendered entry as plain text, for "Copy citation". */
      citationText?: string;
      /** In-page address of the bibliography entry. */
      entryHref?: string;
    }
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
  onFocusChange?: (focused: boolean) => void;
  /** Activating "Go to entry": the same navigation as the trigger link. */
  onNavigate?: (event: React.MouseEvent<HTMLAnchorElement>) => void;
};

const TYPE_LABELS: Record<string, string> = {
  article: "Journal article",
  "article-journal": "Journal article",
  book: "Book",
  inbook: "Book chapter",
  incollection: "Book chapter",
  chapter: "Book chapter",
  inproceedings: "Conference paper",
  "paper-conference": "Conference paper",
  techreport: "Report",
  report: "Report",
  phdthesis: "Thesis",
  mastersthesis: "Thesis",
  thesis: "Thesis",
  dataset: "Dataset",
  software: "Software",
  misc: "Reference",
  online: "Web page",
  webpage: "Web page",
};

/** Collapses authored whitespace (line breaks, indentation, non-breaking
 * runs) that would otherwise open wide gaps in the preview. */
export function tidyPreviewText(value: string | undefined): string {
  return (value ?? "").replace(/[\s\u00a0]+/gu, " ").trim();
}

/** "Journal 22(10), 2617–2631" - the department convention, typographic dash. */
export function publicationLine(metadata: ReferenceMetadata): string {
  const volume = metadata.volume
    ? `${metadata.volume}${metadata.issue ? `(${metadata.issue})` : ""}`
    : "";
  const pages = (metadata.pages ?? "").replace(
    /\s*(?:--?|\u2013|\u2014)\s*/gu,
    "\u2013",
  );
  const details = [volume, pages].filter(Boolean).join(", ");
  return tidyPreviewText(
    [metadata.containerTitle, details].filter(Boolean).join(" "),
  );
}

function identifierHref(metadata: ReferenceMetadata): string | undefined {
  if (metadata.doi) return `https://doi.org/${metadata.doi}`;
  if (metadata.url && /^https?:\/\//iu.test(metadata.url)) return metadata.url;
  if (metadata.arxiv) return `https://arxiv.org/abs/${metadata.arxiv}`;
  return undefined;
}

async function writeClipboard(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

const ICONS = {
  open: "M9.5 2.75h3.75v3.75M13 3 8 8M7 3.25H5A2.25 2.25 0 0 0 2.75 5.5v5.5A2.25 2.25 0 0 0 5 13.25h5.5A2.25 2.25 0 0 0 12.75 11V9",
  copy: "M7 5.25h4.5A1.75 1.75 0 0 1 13.25 7v4.5a1.75 1.75 0 0 1-1.75 1.75H7a1.75 1.75 0 0 1-1.75-1.75V7A1.75 1.75 0 0 1 7 5.25ZM10.75 5.25V4.5A1.75 1.75 0 0 0 9 2.75H4.5A1.75 1.75 0 0 0 2.75 4.5V9a1.75 1.75 0 0 0 1.75 1.75h.75",
  done: "M3.75 8.25 6.5 11l5.75-6",
  entry: "M8 3.25v9.5M4.25 9 8 12.75 11.75 9",
} as const;

function Icon({ name }: { name: keyof typeof ICONS }) {
  return (
    <svg
      className="met-scholar-preview__icon"
      viewBox="0 0 16 16"
      width="15"
      height="15"
      aria-hidden="true"
      focusable="false"
    >
      <path d={ICONS[name]} />
    </svg>
  );
}

type CopyKey = "doi" | "citation";

function PreviewActions({
  model,
  onNavigate,
}: {
  model: Extract<ScholarPreviewModel, { kind: "citation" }>;
  onNavigate?: (event: React.MouseEvent<HTMLAnchorElement>) => void;
}) {
  const [copied, setCopied] = useState<CopyKey | "failed" | undefined>();
  const resetRef = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(resetRef.current), []);
  const copy = async (key: CopyKey, text: string) => {
    const ok = await writeClipboard(text);
    setCopied(ok ? key : "failed");
    window.clearTimeout(resetRef.current);
    resetRef.current = window.setTimeout(() => setCopied(undefined), 1800);
  };
  const { metadata } = model;
  const href = identifierHref(metadata);
  const citation = tidyPreviewText(model.citationText);
  const status =
    copied === "doi"
      ? "DOI copied"
      : copied === "citation"
        ? "Citation copied"
        : copied === "failed"
          ? "Copying is not available here"
          : "";
  return (
    <>
      <div className="met-scholar-preview__actions">
        {href ? (
          <a
            className="met-scholar-preview__action"
            href={href}
            target="_blank"
            rel="noopener noreferrer"
          >
            <Icon name="open" />
            <span>{metadata.doi ? "Open DOI" : "Open"}</span>
            <span className="met-scholar-preview__sr">
              {" "}
              (opens in a new tab)
            </span>
          </a>
        ) : null}
        {metadata.doi ? (
          <button
            type="button"
            className="met-scholar-preview__action"
            onClick={() => void copy("doi", metadata.doi ?? "")}
          >
            <Icon name={copied === "doi" ? "done" : "copy"} />
            <span>{copied === "doi" ? "Copied" : "Copy DOI"}</span>
          </button>
        ) : null}
        {citation ? (
          <button
            type="button"
            className="met-scholar-preview__action"
            onClick={() => void copy("citation", citation)}
          >
            <Icon name={copied === "citation" ? "done" : "copy"} />
            <span>{copied === "citation" ? "Copied" : "Copy citation"}</span>
          </button>
        ) : null}
        {model.entryHref ? (
          <a
            className="met-scholar-preview__action met-scholar-preview__action--entry"
            href={model.entryHref}
            onClick={(event) => {
              if (
                event.button !== 0 ||
                event.metaKey ||
                event.ctrlKey ||
                event.shiftKey ||
                event.altKey
              ) {
                return;
              }
              onNavigate?.(event);
            }}
          >
            <Icon name="entry" />
            <span>Go to entry</span>
          </a>
        ) : null}
      </div>
      <span className="met-scholar-preview__sr" role="status">
        {status}
      </span>
    </>
  );
}

export function ScholarPreview({
  id,
  open,
  trigger,
  model,
  onPointerEnter,
  onPointerLeave,
  onPointerDown,
  onFocusChange,
  onNavigate,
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
          // A citation wrapped across two lines anchors to the fragment
          // under the pointer, not the bounding box of both lines.
          inline(),
          offset(9),
          flip({ padding: 12, fallbackAxisSideDirection: "start" }),
          shift({ padding: 8, crossAxis: true }),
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
          hide({ strategy: "referenceHidden" }),
        ],
      }).then(({ x, y, placement, middlewareData }) => {
        preview.style.left = `${Math.round(x)}px`;
        preview.style.top = `${Math.round(y)}px`;
        preview.dataset.side = placement.split("-")[0];
        // The trigger scrolled out of view (or into a clipped container):
        // never leave a card floating over unrelated content.
        preview.style.visibility = middlewareData.hide?.referenceHidden
          ? "hidden"
          : "";
      });
    });
  }, [open, trigger, model]);

  const supportsPopover =
    typeof HTMLElement !== "undefined" &&
    "showPopover" in HTMLElement.prototype;

  const isCitation = model?.kind === "citation";
  const bodyId = `${id}-body`;
  const citationTitle =
    model?.kind === "citation" ? tidyPreviewText(model.displayText) : "";
  const publication =
    model?.kind === "citation" ? publicationLine(model.metadata) : "";
  const eyebrow =
    model?.kind === "citation"
      ? [
          TYPE_LABELS[(model.metadata.type ?? "").toLowerCase()] ?? "Reference",
          model.metadata.year
            ? `${model.metadata.year}${model.metadata.yearSuffix ?? ""}`
            : undefined,
        ]
          .filter(Boolean)
          .join(" · ")
      : model?.label;

  return (
    <div
      id={id}
      ref={previewRef}
      className="met-scholar-preview"
      part="preview"
      // With actions inside, the card is a non-modal dialog the keyboard
      // can enter (it directly follows its trigger in focus order); a
      // figure preview stays a plain tooltip.
      {...(isCitation
        ? {
            role: "dialog",
            "aria-label": "Reference preview",
            "aria-describedby": bodyId,
          }
        : { role: "tooltip" })}
      // React supports the Popover API's string mode through its DOM typing.
      popover="manual"
      hidden={!supportsPopover && !open}
      aria-hidden={!open}
      inert={!open}
      onPointerEnter={onPointerEnter}
      onPointerLeave={onPointerLeave}
      onPointerDown={onPointerDown}
      onFocus={() => onFocusChange?.(true)}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
          onFocusChange?.(false);
        }
      }}
    >
      {model?.kind === "figure" && model.image && hasOpened ? (
        <img className="met-scholar-preview__image" src={model.image} alt="" />
      ) : null}
      {model ? (
        <div className="met-scholar-preview__body" id={bodyId}>
          <div className="met-scholar-preview__eyebrow">{eyebrow}</div>
          {model.kind === "citation" ? (
            <>
              <p
                className={
                  model.displayIsEntry
                    ? "met-scholar-preview__entry"
                    : "met-scholar-preview__title"
                }
              >
                {citationTitle}
              </p>
              {model.displayIsEntry ? null : (
                <div className="met-scholar-preview__meta">
                  {model.authorLabel ? (
                    <p className="met-scholar-preview__authors">
                      {tidyPreviewText(model.authorLabel)}
                    </p>
                  ) : null}
                  {publication ? (
                    <p className="met-scholar-preview__publication">
                      {publication}
                    </p>
                  ) : null}
                </div>
              )}
            </>
          ) : (
            <>
              <p className="met-scholar-preview__title">
                {tidyPreviewText(model.title || model.caption || model.label)}
              </p>
              {model.caption && model.caption !== model.title ? (
                <div className="met-scholar-preview__meta">
                  <p>{tidyPreviewText(model.caption)}</p>
                </div>
              ) : null}
              <p className="met-scholar-preview__hint">
                Click to reveal this figure
              </p>
            </>
          )}
        </div>
      ) : null}
      {model?.kind === "citation" ? (
        <PreviewActions model={model} onNavigate={onNavigate} />
      ) : null}
    </div>
  );
}
