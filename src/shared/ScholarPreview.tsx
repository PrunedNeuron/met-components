import {
  autoUpdate,
  computePosition,
  flip,
  hide,
  offset,
  shift,
  size,
} from "@floating-ui/dom";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Math as InlineMath } from "../components/math/Math";
import { ensureCopyMathAsTexListener } from "./copyableMath";
import { copyText } from "./copyText";
import { disabledOnPage } from "./delimiterMath";
import { isPlainPrimaryClick } from "./domEvents";
import { loadRichCore } from "./lazyRichCore";
import { fragmentReference } from "./lineFragment";
import { findDelimitedMath } from "./mathDelimiters.mjs";
import { mapProse, normalizeProse, previewCaption } from "./mathSource";
import { prefersReducedMotion } from "./prefersReducedMotion";
import { doiUrl, type ReferenceMetadata } from "./referenceMetadata";
import { readableContent } from "./scholarHostLabel";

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
      titleSource?: string;
      captionSource?: string | Element;
      /** What the link reveals. */
      noun: "figure" | "table";
      /** Every picture of the target, in order; the first few are shown. */
      images: string[];
    };

export type ScholarPreviewProps = {
  id: string;
  open: boolean;
  trigger: HTMLElement | null;
  /** Which line fragment of a wrapped trigger to anchor to: the one the
   * pointer opened it from. Defaults to the first (keyboard focus). */
  anchorLine?: number;
  model?: ScholarPreviewModel;
  onPointerEnter: () => void;
  onPointerLeave: () => void;
  onPointerDown: () => void;
  onFocusChange?: (focused: boolean) => void;
  /** The sheet's close button or swipe-down on small screens. */
  onRequestClose?: () => void;
  /** Activating "Go to entry": the same navigation as the trigger link. */
  onNavigate?: (event: React.MouseEvent<HTMLAnchorElement>) => void;
};

/** A bottom sheet only where there is no hover to keep a floating card
 * open (a phone); a narrow desktop window keeps the anchored card, which
 * a mouse can reach. The width must stay within the sheet rules'
 * `(max-width: 560px)` in scholar-inline.css. */
const SHEET_MEDIA = "(max-width: 560px) and (hover: none)";

/** Pins the sheet to the visible viewport: on a phone, a page wider than
 * the screen (or pinch zoom) makes the layout viewport wider than what is
 * on screen, and a CSS-only `left/right: 8px` would then run off-screen. */
function placeSheet(preview: HTMLElement): void {
  const viewport = window.visualViewport;
  preview.style.left = "";
  preview.style.top = "";
  preview.style.visibility = "";
  if (!viewport) return;
  const bottomGap = window.innerHeight - (viewport.offsetTop + viewport.height);
  preview.style.setProperty(
    "--met-scholar-sheet-left",
    `${Math.round(viewport.offsetLeft)}px`,
  );
  preview.style.setProperty(
    "--met-scholar-sheet-width",
    `${Math.round(viewport.width)}px`,
  );
  preview.style.setProperty(
    "--met-scholar-sheet-bottom",
    `${Math.max(0, Math.round(bottomGap))}px`,
  );
}

/** Swipe-down on the sheet's handle dismisses it. */
function useSwipeToDismiss(onDismiss: (() => void) | undefined) {
  const start = useRef<{ y: number; id: number } | undefined>(undefined);
  return {
    onPointerDown: (event: React.PointerEvent<HTMLElement>) => {
      start.current = { y: event.clientY, id: event.pointerId };
      event.currentTarget.setPointerCapture(event.pointerId);
    },
    onPointerMove: (event: React.PointerEvent<HTMLElement>) => {
      if (start.current?.id !== event.pointerId) return;
      const sheet = event.currentTarget.closest<HTMLElement>(
        ".met-scholar-preview",
      );
      const dy = Math.max(0, event.clientY - start.current.y);
      sheet?.style.setProperty("--met-scholar-drag", `${dy}px`);
    },
    onPointerUp: (event: React.PointerEvent<HTMLElement>) => {
      if (start.current?.id !== event.pointerId) return;
      const dy = event.clientY - start.current.y;
      start.current = undefined;
      const sheet = event.currentTarget.closest<HTMLElement>(
        ".met-scholar-preview",
      );
      sheet?.style.removeProperty("--met-scholar-drag");
      if (dy > 56) onDismiss?.();
    },
    onPointerCancel: (event: React.PointerEvent<HTMLElement>) => {
      start.current = undefined;
      event.currentTarget
        .closest<HTMLElement>(".met-scholar-preview")
        ?.style.removeProperty("--met-scholar-drag");
    },
  };
}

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
  preprint: "Preprint",
  unpublished: "Preprint",
  manual: "Manual",
  booklet: "Booklet",
  proceedings: "Proceedings",
  patent: "Patent",
  standard: "Standard",
  presentation: "Presentation",
  speech: "Presentation",
  poster: "Poster",
  map: "Map",
  "post-weblog": "Blog post",
  online: "Web page",
  webpage: "Web page",
};

/** A figure "title" that is only its numbering ("Figure 2", "Fig. 3b",
 * "Abb. 4", "Table II"): shown once, as the eyebrow, never repeated as a
 * heading. */
const NUMBERING_LABEL =
  /^(?:fig(?:ure)?|abb(?:ildung)?|tab(?:le|elle)?|plate|map|chart)\.?\s*(?:\d+|[ivxlc]+)[a-z]?[.:]?$/iu;

function figureHeading(model: {
  label: string;
  title?: string;
  noun: "figure" | "table";
}): {
  eyebrow: string;
  heading?: string;
} {
  const title = tidyPreviewText(model.title);
  const noun = model.noun === "table" ? "Table" : "Figure";
  if (!title || NUMBERING_LABEL.test(title)) {
    // "Table 1." - the period belongs to the caption that follows it there.
    const name = title.replace(/[.:]$/u, "");
    return { eyebrow: name || tidyPreviewText(model.label) || noun };
  }
  return { eyebrow: noun, heading: title };
}

/** A reference's `type` for the eyebrow: the known BibTeX/CSL types read
 * as words; any other value is shown as written ("Preprint", "Poster"). */
function typeLabel(type: string | undefined): string {
  const value = tidyPreviewText(type);
  if (!value) return "Reference";
  const known = TYPE_LABELS[value.toLowerCase()];
  if (known) return known;
  const words = value.replace(/[-_]+/gu, " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** Key this component by its text. Unchanged fields survive closing, while
 * changed fields wait for an open preview before starting a conversion.
 * No custom-element host means no registration with the equation index. */
function PreviewText({
  text: plain,
  open,
  source,
  excerpt,
}: {
  text: string;
  open: boolean;
  source?: string | Element;
  excerpt?: boolean;
}) {
  const [started, setStarted] = useState(open);
  const [parsed, setParsed] = useState<{
    source: string;
    content: ReturnType<typeof readableContent>;
  }>();
  const enabled = (open || started) && !disabledOnPage();
  const markup =
    typeof source === "string" && source.includes("<") && /[$\\]/.test(plain)
      ? source
      : undefined;
  useEffect(() => {
    if (open) setStarted(true);
  }, [open]);
  useEffect(() => {
    if (!open || !enabled || !markup || parsed?.source === markup) return;
    let cancelled = false;
    void loadRichCore()
      .then((core) => {
        if (!cancelled)
          setParsed({
            source: markup,
            content: readableContent(core.previewFragment(markup)),
          });
      })
      .catch((error) => console.warn("Could not read figure preview", error));
    return () => {
      cancelled = true;
    };
  }, [open, enabled, markup, parsed]);
  const content = useMemo(() => {
    if (!enabled) return { text: plain, matches: [] };
    if (source instanceof Element) return readableContent(source);
    if (markup)
      return parsed?.source === markup
        ? parsed.content
        : { text: plain, matches: [] };
    return { text: plain, matches: findDelimitedMath(plain) };
  }, [enabled, plain, source, markup, parsed]);
  const text = excerpt
    ? previewCaption(content.text, content.matches)
    : content.text;
  const matches =
    text === content.text
      ? content.matches
      : content.matches.filter((match) => match.end <= text.length - 1);
  useEffect(() => {
    if (matches.length) ensureCopyMathAsTexListener();
  }, [matches.length]);
  if (!matches.length) return text;
  const parts = [];
  let pos = 0;
  for (const match of matches) {
    parts.push(text.slice(pos, match.start));
    parts.push(
      <InlineMath
        key={match.start}
        tex={match.tex}
        display={match.display}
        numbered={false}
      />,
    );
    pos = match.end;
  }
  parts.push(text.slice(pos));
  return <>{parts}</>;
}

/** A preview is a glance at the target, not the gallery itself. */
const MAX_PREVIEW_IMAGES = 4;

/** One picture fills the card's width; several share it as thumbnails, with
 * a count of those left out. */
function PreviewImages({ images }: { images: string[] }) {
  if (images.length === 0) return null;
  if (images.length === 1)
    return (
      <img className="met-scholar-preview__image" src={images[0]} alt="" />
    );
  const shown = images.slice(0, MAX_PREVIEW_IMAGES);
  const hidden = images.length - shown.length;
  return (
    <div className="met-scholar-preview__images" data-count={shown.length}>
      {shown.map((src, index) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: one cell per position, and a grid may repeat a picture
        <img key={index} src={src} alt="" />
      ))}
      {hidden > 0 ? (
        <span className="met-scholar-preview__more">+{hidden}</span>
      ) : null}
    </div>
  );
}

/** Collapses authored whitespace (line breaks, indentation, non-breaking
 * runs) that would otherwise open wide gaps in the preview. */
function tidyPreviewText(value: string | undefined): string {
  return normalizeProse(value ?? "");
}

/** "Journal 22(10), 2617–2631" - the department convention, typographic dash. */
function publicationLine(metadata: ReferenceMetadata): string {
  const volume = metadata.volume
    ? `${metadata.volume}${metadata.issue ? `(${metadata.issue})` : ""}`
    : "";
  const pages = mapProse(metadata.pages ?? "", (part) =>
    part.replace(/\s*(?:--?|\u2013|\u2014)\s*/gu, "\u2013"),
  );
  const details = [volume, pages].filter(Boolean).join(", ");
  return tidyPreviewText(
    [metadata.containerTitle, details].filter(Boolean).join(" "),
  );
}

function identifierHref(metadata: ReferenceMetadata): string | undefined {
  if (metadata.doi) return doiUrl(metadata.doi);
  if (metadata.url && /^https?:\/\//iu.test(metadata.url)) return metadata.url;
  if (metadata.arxiv) return `https://arxiv.org/abs/${metadata.arxiv}`;
  return undefined;
}

async function writeClipboard(text: string): Promise<boolean> {
  try {
    await copyText(text);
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
  close: "M4.5 4.5l7 7M11.5 4.5l-7 7",
  quote:
    "M3.25 9.5c0-2.5 1-4.25 3-5M3.25 9.5a1.75 1.75 0 1 0 3.5 0 1.75 1.75 0 0 0-3.5 0ZM9.25 9.5c0-2.5 1-4.25 3-5M9.25 9.5a1.75 1.75 0 1 0 3.5 0 1.75 1.75 0 0 0-3.5 0Z",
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
            <span className="met-scholar-preview__label">
              {metadata.doi ? "Open DOI" : "Open"}
            </span>
            <span className="met-scholar-preview__label-short">Open</span>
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
            <span className="met-scholar-preview__label">
              {copied === "doi" ? "Copied" : "Copy DOI"}
            </span>
            <span className="met-scholar-preview__label-short">
              {copied === "doi" ? "Copied" : "DOI"}
            </span>
          </button>
        ) : null}
        {citation ? (
          <button
            type="button"
            className="met-scholar-preview__action"
            onClick={() => void copy("citation", citation)}
          >
            <Icon name={copied === "citation" ? "done" : "quote"} />
            <span className="met-scholar-preview__label">
              {copied === "citation" ? "Copied" : "Copy citation"}
            </span>
            <span className="met-scholar-preview__label-short">
              {copied === "citation" ? "Copied" : "Cite"}
            </span>
          </button>
        ) : null}
        {model.entryHref ? (
          <a
            className="met-scholar-preview__action met-scholar-preview__action--entry"
            href={model.entryHref}
            onClick={(event) => {
              if (!isPlainPrimaryClick(event)) return;
              onNavigate?.(event);
            }}
          >
            <Icon name="entry" />
            <span className="met-scholar-preview__label">Go to entry</span>
            <span className="met-scholar-preview__label-short">Entry</span>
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
  anchorLine = 0,
  model,
  onPointerEnter,
  onPointerLeave,
  onPointerDown,
  onFocusChange,
  onNavigate,
  onRequestClose,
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
  // Only whether there is a model matters here: a refreshed model (the
  // registry re-parsed a reference) must not replay the enter transition.
  const hasModel = Boolean(model);
  useLayoutEffect(() => {
    const preview = previewRef.current;
    if (!preview) return;
    const popover = preview as HTMLDivElement & {
      showPopover?: () => void;
      hidePopover?: () => void;
    };

    window.clearTimeout(closeTimerRef.current);
    clearOpenRaf(openRafRef);

    if (open && hasModel) {
      preview.dataset.closing = "false";
      // A sheet dismissed mid-drag must not reopen offset.
      preview.style.removeProperty("--met-scholar-drag");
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
  }, [open, hasModel]);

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
    const sheetQuery =
      typeof window.matchMedia === "function"
        ? window.matchMedia(SHEET_MEDIA)
        : undefined;
    const viewport = window.visualViewport;
    const onViewport = () => {
      if (preview.dataset.layout === "sheet") placeSheet(preview);
    };
    viewport?.addEventListener("resize", onViewport);
    viewport?.addEventListener("scroll", onViewport);
    let revision = 0;
    const stop = autoUpdate(trigger, preview, () => {
      const current = ++revision;
      // Small screens: a bottom sheet, placed entirely by CSS.
      if (model.kind === "citation" && sheetQuery?.matches) {
        preview.dataset.layout = "sheet";
        preview.style.removeProperty("--met-scholar-available-width");
        preview.dataset.side = "bottom";
        placeSheet(preview);
        return;
      }
      delete preview.dataset.layout;
      preview.style.removeProperty("--met-scholar-sheet-left");
      preview.style.removeProperty("--met-scholar-sheet-width");
      preview.style.removeProperty("--met-scholar-sheet-bottom");
      void computePosition(fragmentReference(trigger, anchorLine), preview, {
        strategy: "fixed",
        placement: "bottom",
        middleware: [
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
            apply({ availableHeight, availableWidth, elements }) {
              if (current !== revision) return;
              elements.floating.style.setProperty(
                "--met-scholar-available-width",
                `${Math.max(0, Math.floor(availableWidth))}px`,
              );
              elements.floating.style.setProperty(
                "--met-scholar-preview-available",
                `${Math.max(120, Math.floor(availableHeight))}px`,
              );
            },
          }),
          hide({ strategy: "referenceHidden" }),
        ],
      }).then(({ x, y, placement, middlewareData }) => {
        if (current !== revision) return;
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
    return () => {
      revision++;
      stop();
      viewport?.removeEventListener("resize", onViewport);
      viewport?.removeEventListener("scroll", onViewport);
    };
  }, [open, trigger, model, anchorLine]);

  const supportsPopover =
    typeof HTMLElement !== "undefined" &&
    "showPopover" in HTMLElement.prototype;

  const isCitation = model?.kind === "citation";
  const swipe = useSwipeToDismiss(onRequestClose);
  const bodyId = `${id}-body`;
  const renderText = (text: string) => (
    <PreviewText key={text} open={open} text={text} />
  );
  const citationTitle =
    model?.kind === "citation" ? tidyPreviewText(model.displayText) : "";
  const publication =
    model?.kind === "citation" ? publicationLine(model.metadata) : "";
  const eyebrow =
    model?.kind === "citation"
      ? [
          typeLabel(model.metadata.type),
          model.metadata.year
            ? `${model.metadata.year}${model.metadata.yearSuffix ?? ""}`
            : undefined,
        ]
          .filter(Boolean)
          .join(" · ")
      : model
        ? figureHeading(model).eyebrow
        : undefined;
  const figureTitle =
    model?.kind === "figure" ? figureHeading(model).heading : undefined;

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
      {isCitation ? (
        <div className="met-scholar-preview__sheet-bar">
          <div
            className="met-scholar-preview__grabber"
            aria-hidden="true"
            {...swipe}
          />
          <button
            type="button"
            className="met-scholar-preview__close"
            aria-label="Close preview"
            onClick={onRequestClose}
          >
            <Icon name="close" />
          </button>
        </div>
      ) : null}
      {model?.kind === "figure" && hasOpened ? (
        <PreviewImages images={model.images} />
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
                {renderText(citationTitle)}
              </p>
              {model.displayIsEntry ? null : (
                <div className="met-scholar-preview__meta">
                  {model.authorLabel ? (
                    <p className="met-scholar-preview__authors">
                      {renderText(tidyPreviewText(model.authorLabel))}
                    </p>
                  ) : null}
                  {publication ? (
                    <p className="met-scholar-preview__publication">
                      {renderText(publication)}
                    </p>
                  ) : null}
                </div>
              )}
            </>
          ) : (
            <>
              {figureTitle ? (
                <p className="met-scholar-preview__title">
                  <PreviewText
                    key={model.titleSource ?? figureTitle}
                    open={open}
                    text={figureTitle}
                    source={model.titleSource}
                  />
                </p>
              ) : null}
              {model.caption &&
              tidyPreviewText(model.caption) !== figureTitle ? (
                <div className="met-scholar-preview__meta">
                  <p>
                    <PreviewText
                      key={
                        typeof model.captionSource === "string"
                          ? model.captionSource
                          : model.caption
                      }
                      open={open}
                      text={model.caption}
                      source={model.captionSource}
                      excerpt
                    />
                  </p>
                </div>
              ) : null}
              <p className="met-scholar-preview__hint">
                Click to reveal this {model.noun}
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
