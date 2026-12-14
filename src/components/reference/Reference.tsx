import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useState,
  useSyncExternalStore,
} from "react";
import type { SchemaProps } from "../../contracts/structuredData.shared";
import {
  BIBLIOGRAPHY_DATASET_ATTRIBUTES,
  type ExportFormatSetting,
  owningBibliography,
  type ReferenceSettings,
  readReferenceSettings,
  resolveReferencePresentation,
  STANDALONE_REFERENCE_SETTINGS,
  sameReferenceSettings,
} from "../../shared/bibliographySettings";
import { copyText } from "../../shared/copyText";
import { isPlainPrimaryClick } from "../../shared/domEvents";
import type { ExtractMode } from "../../shared/extractMode";
import { documentAnchor } from "../../shared/fragment";
import {
  reconcileEnhancements,
  referenceEnhancements,
} from "../../shared/referenceEnhance";
import {
  type AuthorConjunction,
  type AuthorStyle,
  type ContainerStyle,
  type ContentDecision,
  type ContentSource,
  type DoiStyle,
  decideReferenceContent,
  doiUrl,
  exportableMetadata,
  formatCitation,
  type LinkTarget,
  type ReferenceMetadata,
  type ReferencePresentation,
  referenceAuthoredBodyText,
  referenceSegments,
  showReferenceBranch,
  type TitleStyle,
} from "../../shared/referenceMetadata";
import {
  installScholarHashEnhancement,
  navigateToScholarTarget,
} from "../../shared/scholarNavigation";
import {
  getCitationElements,
  getElementMetadata,
  getReferenceNumber,
  referenceSnapshot,
  subscribeScholarRegistry,
  withOwnReferenceMutations,
} from "../../shared/scholarRegistry";
import { addUrlBreaks } from "../../shared/urlBreaks";

export type ReferenceProps = SchemaProps & {
  /** Stable native HTML id. Required for normal citation targeting. */
  id: string;
  /** Override the bibliography's displayed-content source. */
  contentSource?: ContentSource;
  /** A named bundle of formatting settings (`meteo`, `apa`, `compact`); this reference's own settings win over it, and it wins over the bibliography's. */
  profile?: string;
  /** Override the bibliography's generated author formatting. */
  authorStyle?: AuthorStyle;
  /** Override the bibliography's word before the last generated author (`and`, `ampersand`, `none`). */
  authorConjunction?: AuthorConjunction;
  /** Override the bibliography's journal/container emphasis in a generated entry. */
  containerStyle?: ContainerStyle;
  /** Override the bibliography's title emphasis in a generated entry. */
  titleStyle?: TitleStyle;
  /** Override the bibliography's DOI form in a generated entry. */
  doiStyle?: DoiStyle;
  /** Override where this entry's rendered links open: `new-tab` (default) or `same-tab`. */
  linkTarget?: LinkTarget;
  /** Override the bibliography's metadata extraction from this entry's authored text. */
  extract?: ExtractMode;
  /** Short author label for citations; derived from `authors` (A / A and B / A et al.) when omitted. */
  authorShort?: string;
  year?: string;
  yearSuffix?: string;
  authors?: string;
  publicationTitle?: string;
  containerTitle?: string;
  volume?: string;
  issue?: string;
  pages?: string;
  doi?: string;
  url?: string;
  type?: string;
  bibtexKey?: string;
  publisher?: string;
  genre?: string;
  version?: string;
  processingLevel?: string;
  /** A related address (data, code, supplement, ...): `related-url`, `related-role`, `related-label`; `related-2-*`, `related-3-*` for more. */
  relatedUrl?: string;
  relatedRole?: string;
  relatedLabel?: string;
  eventDate?: string;
  eventPlace?: string;
  presentation?: string;
  editor?: string;
  isbn?: string;
  issn?: string;
  abstract?: string;
  language?: string;
  date?: string;
  arxiv?: string;
  pmid?: string;
  license?: string;
  keywords?: string;
};

const warnedDuplicateIds = new Set<string>();

const EXPORT_LABELS: Record<ExportFormatSetting, string> = {
  bibtex: "BibTeX",
  ris: "RIS",
  csl: "CSL-JSON",
};

function useReferenceHostState(host: HTMLElement | undefined) {
  const [state, setState] = useState(() => ({
    hasBody: Boolean(host && referenceAuthoredBodyText(host)),
    settings: host
      ? readReferenceSettings(host)
      : STANDALONE_REFERENCE_SETTINGS,
  }));
  // Derived at render time, not read fresh only inside the effect body:
  // a state-preserving cross-parent move (defineMetElement.ts's
  // connectedMoveCallback/deferred-disconnect fallback re-renders on every
  // move) never changes `host`'s identity, so an effect keyed only on
  // `[host]` would stay bound to the OLD bibliography parent forever.
  const parentEl = host ? (owningBibliography(host) ?? null) : null;
  useLayoutEffect(() => {
    if (!host) return;
    // Keeps the previous state when nothing it holds changed, so an
    // unrelated mutation (every sibling reference observes the same
    // bibliography) does not re-render this reference.
    const sync = () => {
      const hasBody = Boolean(referenceAuthoredBodyText(host));
      const settings = readReferenceSettings(host);
      setState((prev) =>
        prev.hasBody === hasBody &&
        sameReferenceSettings(prev.settings, settings)
          ? prev
          : { hasBody, settings },
      );
    };
    const observer = new MutationObserver(sync);
    observer.observe(host, {
      childList: true,
      subtree: true,
      characterData: true,
    });
    if (parentEl) {
      observer.observe(parentEl, {
        attributes: true,
        attributeFilter: [...BIBLIOGRAPHY_DATASET_ATTRIBUTES],
      });
    }
    // Registry changes this observer cannot see: an edit of the body
    // parked while the generated entry shows, and new site defaults
    // (runtime config) for a standalone reference.
    const unsubscribe = subscribeScholarRegistry(sync);
    sync();
    return () => {
      observer.disconnect();
      unsubscribe();
    };
  }, [host, parentEl]);
  return state;
}

/** The text a list-item marker shows for the list-like (legacy) layout. */
function listMarker(
  settings: ReferenceSettings,
  n: number | undefined,
): string | undefined {
  if (
    n === undefined &&
    (settings.marker === "number" || settings.marker === "bracket")
  ) {
    return '"?. "';
  }
  if (settings.marker === "number") return `"${n}. "`;
  if (settings.marker === "bracket") return `"[${n}] "`;
  if (settings.marker === "dash") return '"\u2013  "';
  return undefined;
}

/** The glyph a marker column shows for the grid layouts. */
function columnMarker(
  settings: ReferenceSettings,
  n: number | undefined = undefined,
): string | undefined {
  switch (settings.marker) {
    case "number":
      return String(n ?? "?");
    case "bracket":
      return `[${n ?? "?"}]`;
    case "disc":
      return "\u2022";
    case "circle":
      return "\u25E6";
    case "square":
      return "\u25AA";
    case "dash":
      return "\u2013";
    default:
      return undefined;
  }
}

/* Small 16-unit line icons, drawn in currentColor and hidden from
   assistive technology (every action already has a full accessible name). */
function Icon({ children }: { children: React.ReactNode }) {
  return (
    <svg
      className="met-reference__action-icon"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {children}
    </svg>
  );
}

const ExternalIcon = () => (
  <Icon>
    <path d="M9.5 2.5h4v4M13.5 2.5 7 9M11.5 9.5v3a1 1 0 0 1-1 1h-7a1 1 0 0 1-1-1v-7a1 1 0 0 1 1-1h3" />
  </Icon>
);

const CopyIcon = () => (
  <Icon>
    <rect x="5.5" y="5.5" width="8" height="8" rx="1.5" />
    <path d="M10.5 5.5v-2a1 1 0 0 0-1-1h-6a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2" />
  </Icon>
);

const BacklinkIcon = () => (
  <Icon>
    <path d="M6 4 2.5 7.5 6 11M2.5 7.5H10a3.5 3.5 0 0 1 0 7H8.5" />
  </Icon>
);

/** Unresolved findings, reconstruction blockers and notes (text carried
 * over as written), `; `-separated. */
const DIAGNOSTICS_ATTRIBUTE = "data-met-reference-diagnostics";

function referenceDiagnostics(
  metadata: ReferenceMetadata,
  decision: ContentDecision,
): string {
  const items = new Set<string>();
  for (const issue of metadata.issues ?? []) {
    if (issue.resolved || issue.code === "authors-incomplete") continue;
    items.add(issue.field ? `${issue.code}:${issue.field}` : issue.code);
  }
  for (const blocker of decision.blockers) items.add(blocker);
  for (const note of decision.notes ?? []) items.add(note);
  return [...items].join("; ");
}

/** Keep generated content in light DOM so the page's ordinary link styles apply. */
const generatedEntryKeys = new WeakMap<Element, string>();

/** Opens a rendered link in a new tab, or not; untouched when already so. */
function applyLinkTarget(link: Element, target: LinkTarget): void {
  // Other rel tokens (the server's `ugc nofollow`) are kept.
  const rel = (link.getAttribute("rel") ?? "")
    .split(/\s+/u)
    .filter((token) => token && token !== "noopener" && token !== "noreferrer");
  if (target === "new-tab") rel.push("noopener", "noreferrer");
  const nextRel = rel.join(" ");
  if (target === "new-tab") {
    if (link.getAttribute("target") !== "_blank")
      link.setAttribute("target", "_blank");
  } else if (link.hasAttribute("target")) link.removeAttribute("target");
  if (nextRel) {
    if (link.getAttribute("rel") !== nextRel) link.setAttribute("rel", nextRel);
  } else if (link.hasAttribute("rel")) link.removeAttribute("rel");
}

function syncGeneratedEntry(
  host: HTMLElement,
  metadata: ReferenceMetadata,
  presentation: ReferencePresentation,
  linkTarget: LinkTarget,
): void {
  // Built from the resolved record: explicit attributes and, where the
  // body was analysed, the fields extracted from it.
  const segments = referenceSegments(metadata, presentation);
  let entry = Array.from(host.children).find((child) =>
    child.hasAttribute("data-met-reference-generated"),
  );
  if (!entry) {
    entry = document.createElement("p");
    entry.setAttribute("data-met-reference-generated", "");
    entry.setAttribute("slot", "met-generated");
    host.append(entry);
  }
  const key = JSON.stringify([segments, linkTarget]);
  if (generatedEntryKeys.get(entry) === key) return;

  const content = document.createDocumentFragment();
  for (const segment of segments) {
    if (segment.kind === "text") {
      content.append(segment.value);
    } else if (segment.kind === "emphasis") {
      const node = document.createElement(segment.tag);
      node.textContent = segment.value;
      // Authored markup inside a styled field: <i><sub>2</sub></i>.
      if (segment.outer) {
        const outer = document.createElement(segment.outer);
        outer.append(node);
        content.append(outer);
      } else content.append(node);
    } else {
      const link = document.createElement("a");
      link.className = "urlextern";
      link.href = segment.href;
      link.textContent = segment.value;
      applyLinkTarget(link, linkTarget);
      // A link on a styled field's text: <i><a>Journal</a></i>.
      if (segment.outer) {
        const outer = document.createElement(segment.outer);
        outer.append(link);
        content.append(outer);
      } else content.append(link);
    }
  }
  entry.replaceChildren(content);
  // Break opportunities in long addresses, as prose links get them
  // (urlBreaks.ts), so a DOI wraps cleanly on a narrow screen.
  addUrlBreaks(entry);
  generatedEntryKeys.set(entry, key);
}

let referenceExportModule:
  | Promise<typeof import("../../shared/referenceExport")>
  | undefined;
/** The export formatters, loaded once and only when an export is wanted. */
function loadReferenceExport() {
  referenceExportModule ??= import("../../shared/referenceExport").catch(
    (error: unknown) => {
      referenceExportModule = undefined;
      throw error;
    },
  );
  return referenceExportModule;
}

export function Reference({
  contentSource,
  authorStyle,
  authorConjunction,
  containerStyle,
  titleStyle,
  doiStyle,
  linkTarget,
  profile,
  container,
}: ReferenceProps & { container?: ShadowRoot }) {
  const host =
    container?.host instanceof HTMLElement ? container.host : undefined;
  // Re-renders only when this reference's own metadata, number or
  // citations change - not on every change elsewhere on the page.
  const subscribe = useCallback(
    (listener: () => void) => subscribeScholarRegistry(listener),
    [],
  );
  const snapshot = useCallback(() => referenceSnapshot(host), [host]);
  useSyncExternalStore(subscribe, snapshot, snapshot);
  const { hasBody, settings } = useReferenceHostState(host);
  const [status, setStatus] = useState("");
  const [backlinkIndex, setBacklinkIndex] = useState(0);
  const metadata: ReferenceMetadata = host
    ? getElementMetadata(host)
    : { id: "" };
  const number = host ? getReferenceNumber(host) : undefined;
  const presentation = resolveReferencePresentation(settings, {
    contentSource,
    authorStyle,
    authorConjunction,
    containerStyle,
    titleStyle,
    doiStyle,
    linkTarget,
    profile,
  });
  const decision = decideReferenceContent(metadata, presentation, hasBody);
  const displayedContent = decision.content;
  useLayoutEffect(() => {
    if (!host) return;
    // Our own branch swap is not an edit of the reference: the registry
    // ignores it, so it never re-extracts or re-renders in a loop.
    withOwnReferenceMutations(host, () => {
      if (displayedContent === "generated") {
        syncGeneratedEntry(
          host,
          metadata,
          presentation,
          presentation.linkTarget,
        );
      }
      showReferenceBranch(host, displayedContent);
      // The enhanced view formats recognised fields of the authored body
      // in place (marked, so it never reads as authored markup); any other
      // view shows the body exactly as written.
      // Reconciled, so a changed container-style (or server markup made
      // with other settings) is rebuilt, and an unchanged view untouched.
      reconcileEnhancements(
        host,
        displayedContent === "enhanced"
          ? referenceEnhancements(
              metadata.bodyText ?? "",
              metadata,
              presentation.containerStyle,
            )
          : [],
      );
      for (const link of host.querySelectorAll("a[data-met-enhanced]"))
        applyLinkTarget(link, presentation.linkTarget);
    });
  });
  const strict =
    (host?.getAttribute("extract") ?? settings.extract) === "strict";
  const diagnostics = strict ? referenceDiagnostics(metadata, decision) : "";
  useLayoutEffect(() => {
    if (!host) return;
    // `extract="strict"`: what could not be read or reconstructed, as a
    // quiet attribute an audit (or a maintainer's inspector) reads.
    if (diagnostics) host.setAttribute(DIAGNOSTICS_ATTRIBUTE, diagnostics);
    else host.removeAttribute(DIAGNOSTICS_ATTRIBUTE);
  }, [host, diagnostics]);
  useEffect(() => {
    if (!import.meta.env.DEV || !diagnostics) return;
    console.warn(
      `<met-reference id="${metadata.id}">: extract="strict": ${diagnostics}. Explicit attributes correct or complete what extraction could not; uncertain fields stay unset.`,
    );
  }, [diagnostics, metadata.id]);
  const citations = metadata.id ? getCitationElements(metadata.id) : [];
  const backlinkTarget =
    citations[backlinkIndex % Math.max(citations.length, 1)];
  // A citation inside a caption's shadow root has no document-level id: a
  // modified click (new tab) or a no-JS reader goes to its figure instead.
  const backlinkAnchor = backlinkTarget && documentAnchor(backlinkTarget);
  const backlinkHrefId =
    backlinkAnchor && backlinkAnchor !== backlinkTarget && backlinkAnchor.id
      ? backlinkAnchor.id
      : (backlinkTarget?.id ?? "");
  // "Frech et al., 2017" - gives every repeated action button an
  // accessible name that says which entry it acts on.
  const shortLabel = metadata.id
    ? formatCitation([metadata], "bare")
    : undefined;

  useEffect(installScholarHashEnhancement, []);

  useEffect(() => {
    if (!import.meta.env.DEV || !host || !metadata.id) return;
    const duplicates = document.querySelectorAll(
      `met-reference[id="${CSS.escape(metadata.id)}"]`,
    );
    if (duplicates.length > 1 && !warnedDuplicateIds.has(metadata.id)) {
      warnedDuplicateIds.add(metadata.id);
      console.warn(
        `<met-reference>: ${duplicates.length} references share id="${metadata.id}"; citations link to the first one only.`,
      );
    }
  }, [host, metadata.id]);

  // A layout effect: the role lands in the same commit as the first render,
  // so no paint (or accessibility audit) sees a list whose children are not
  // yet list items.
  useLayoutEffect(() => {
    if (!host) return;
    // Ordinary ARIA list semantics (the bibliography's own <ul>/<ol> and
    // its entries as `listitem`s) rather than the deprecated DPUB
    // `doc-biblioentry` role. Only applied when actually inside a
    // bibliography: an orphaned `listitem` would itself be flagged.
    if (!settings.inBibliography) return;
    host.setAttribute("role", "listitem");
    return () => {
      if (host.getAttribute("role") === "listitem") {
        host.removeAttribute("role");
      }
    };
  }, [host, settings.inBibliography]);

  useEffect(() => {
    if (!status) return;
    const timer = window.setTimeout(() => setStatus(""), 2200);
    return () => window.clearTimeout(timer);
  }, [status]);

  const copy = async (value: string, success: string) => {
    try {
      await copyText(value);
      setStatus(success);
    } catch {
      setStatus("Copy failed");
    }
  };

  const listLayout = settings.variant === "legacy";
  const marker = listLayout ? undefined : columnMarker(settings, number);
  const listStyleType = listLayout ? listMarker(settings, number) : undefined;
  const about = shortLabel ? ` for ${shortLabel}` : "";

  return (
    <div
      className="met-reference"
      data-density={settings.density}
      data-variant={settings.variant}
      data-marker={settings.marker}
      data-has-marker={marker ? "true" : "false"}
      data-actions={settings.actions}
      style={listStyleType ? { listStyleType } : undefined}
      part="entry"
    >
      {marker ? (
        <span
          className="met-reference__number met-reference__marker"
          part="number marker"
          aria-hidden="true"
        >
          {marker}
        </span>
      ) : null}
      <div className="met-reference__main">
        <div className="met-reference__content" part="content">
          {displayedContent === "manual" || displayedContent === "enhanced" ? (
            <slot />
          ) : null}
          {displayedContent === "generated" ? (
            <slot name="met-generated" />
          ) : null}
        </div>
        {settings.actions !== "none" ? (
          <div className="met-reference__actions" part="actions">
            {metadata.doi ? (
              <>
                <a
                  className="met-reference__action"
                  href={doiUrl(metadata.doi)}
                  {...(presentation.linkTarget === "new-tab"
                    ? { target: "_blank", rel: "noopener noreferrer" }
                    : {})}
                  aria-label={`DOI${about}${presentation.linkTarget === "new-tab" ? " (opens in a new tab)" : ""}`}
                >
                  <ExternalIcon />
                  DOI
                </a>
                <button
                  className="met-reference__action"
                  type="button"
                  aria-label={`Copy DOI${about}`}
                  onClick={() =>
                    void copy(metadata.doi as string, "DOI copied")
                  }
                >
                  <CopyIcon />
                  Copy DOI
                </button>
              </>
            ) : null}
            {settings.exports.map((format) => (
              <button
                key={format}
                className="met-reference__action"
                type="button"
                aria-label={`Copy ${EXPORT_LABELS[format]}${about}`}
                // Fetched on intent, so the click copies within its own
                // user gesture (Safari's clipboard requires it).
                onPointerEnter={loadReferenceExport}
                onFocus={loadReferenceExport}
                onClick={() =>
                  void loadReferenceExport().then(
                    ({ exportReference }) =>
                      copy(
                        exportReference(
                          exportableMetadata(metadata, decision.content),
                          format,
                        ),
                        `${EXPORT_LABELS[format]} copied`,
                      ),
                    () => setStatus("Copy failed"),
                  )
                }
              >
                <CopyIcon />
                Copy {EXPORT_LABELS[format]}
              </button>
            ))}
            {settings.backlinks && backlinkTarget ? (
              <a
                className="met-reference__action met-reference__action--backlink"
                href={`#${encodeURIComponent(backlinkHrefId)}`}
                title={
                  citations.length > 1
                    ? `Go to citation ${(backlinkIndex % citations.length) + 1} of ${citations.length}`
                    : "Return to the citation"
                }
                aria-label={`Cited ${citations.length} ${citations.length === 1 ? "time" : "times"}${about} - go to citation ${(backlinkIndex % citations.length) + 1} of ${citations.length}`}
                onClick={(event) => {
                  // Leave a modified click (open in new tab/window, ...)
                  // or a non-primary button to native anchor behavior,
                  // matching ScholarLink's own click handling.
                  if (!isPlainPrimaryClick(event)) return;
                  event.preventDefault();
                  // Each activation visits the next citation in turn.
                  setBacklinkIndex((index) => index + 1);
                  void navigateToScholarTarget(backlinkTarget, {
                    updateFragment: true,
                    focus: true,
                  });
                }}
              >
                <BacklinkIcon />
                Cited {citations.length}×
              </a>
            ) : null}
            <span
              className="met-reference__status"
              role="status"
              aria-live="polite"
            >
              {status}
            </span>
          </div>
        ) : null}
      </div>
    </div>
  );
}
