import {
  useEffect,
  useLayoutEffect,
  useState,
  useSyncExternalStore,
} from "react";
import type { SchemaProps } from "../../contracts/structuredData.shared";
import {
  BIBLIOGRAPHY_DATASET_ATTRIBUTES,
  type ReferenceSettings,
  readReferenceSettings,
  resolveReferencePresentation,
  STANDALONE_REFERENCE_SETTINGS,
  sameReferenceSettings,
} from "../../shared/bibliographySettings";
import {
  type AuthorConjunction,
  type AuthorStyle,
  type ContentSource,
  doiUrl,
  formatCitation,
  hasGeneratedReference,
  type ReferenceMetadata,
  readReferenceMetadata,
  referenceAuthoredBodyText,
  referenceFallbackParts,
  referenceToBibtex,
  resolveReferenceContent,
} from "../../shared/referenceMetadata";
import {
  installScholarHashEnhancement,
  navigateToScholarTarget,
} from "../../shared/scholarNavigation";
import {
  getCitationElements,
  getScholarRegistryVersion,
  subscribeScholarRegistry,
} from "../../shared/scholarRegistry";

export type ReferenceProps = SchemaProps & {
  /** Stable native HTML id. Required for normal citation targeting. */
  id: string;
  /** Override the bibliography's displayed-content source. */
  contentSource?: ContentSource;
  /** Override the bibliography's generated author formatting. */
  authorStyle?: AuthorStyle;
  /** Override the bibliography's word before the last generated author (`and`, `ampersand`, `none`). */
  authorConjunction?: AuthorConjunction;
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
  const parentEl = host?.parentElement ?? null;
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
        childList: true,
        attributes: true,
        attributeFilter: [...BIBLIOGRAPHY_DATASET_ATTRIBUTES],
      });
    }
    sync();
    return () => observer.disconnect();
  }, [host, parentEl]);
  return state;
}

/** The text a list-item marker shows for the list-like (legacy) layout. */
function listMarker(settings: ReferenceSettings): string | undefined {
  const n = settings.number ?? 1;
  if (settings.marker === "number") return `"${n}. "`;
  if (settings.marker === "bracket") return `"[${n}] "`;
  if (settings.marker === "dash") return '"\u2013  "';
  return undefined;
}

/** The glyph a marker column shows for the grid layouts. */
function columnMarker(settings: ReferenceSettings): string | undefined {
  const n = settings.number ?? 1;
  switch (settings.marker) {
    case "number":
      return String(n);
    case "bracket":
      return `[${n}]`;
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

/** Keep generated content in light DOM so the page's ordinary link styles apply. */
const generatedEntryKeys = new WeakMap<Element, string>();

function syncGeneratedEntry(
  host: HTMLElement,
  metadata: ReferenceMetadata,
  authorStyle: AuthorStyle,
  authorConjunction: AuthorConjunction,
): void {
  const parts = referenceFallbackParts(
    metadata,
    authorStyle,
    authorConjunction,
  );
  let entry = Array.from(host.children).find((child) =>
    child.hasAttribute("data-met-reference-generated"),
  );
  if (!entry) {
    entry = document.createElement("p");
    entry.setAttribute("data-met-reference-generated", "");
    entry.setAttribute("slot", "met-generated");
    host.append(entry);
  }
  const key = JSON.stringify(parts);
  if (generatedEntryKeys.get(entry) === key) return;

  const content = document.createDocumentFragment();
  let hasPart = false;
  const push = (node: Node | string, separator: string) => {
    if (hasPart) content.append(separator);
    content.append(node);
    hasPart = true;
  };
  if (parts.lead) push(parts.lead, "");
  if (parts.title) push(parts.title, parts.lead ? ": " : "");
  if (parts.container) {
    const container = document.createElement("i");
    container.textContent = parts.container;
    push(container, ", ");
  }
  if (parts.details) push(parts.details, ", ");
  const href = parts.doiUrl ?? parts.url;
  if (href) {
    const link = document.createElement("a");
    link.className = "urlextern";
    link.href = href;
    link.textContent = href;
    push(link, ", ");
  }
  const finalPart =
    href ?? parts.details ?? parts.container ?? parts.title ?? parts.lead;
  if (finalPart && !/[.!?]$/u.test(finalPart)) content.append(".");
  entry.replaceChildren(content);
  generatedEntryKeys.set(entry, key);
}

async function copyText(value: string): Promise<void> {
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(value);
    return;
  }
  const textarea = document.createElement("textarea");
  textarea.value = value;
  textarea.style.position = "fixed";
  textarea.style.opacity = "0";
  document.body.append(textarea);
  textarea.select();
  const copied = document.execCommand?.("copy") ?? false;
  textarea.remove();
  if (!copied) throw new Error("Clipboard copy is unavailable");
}

export function Reference({
  contentSource,
  authorStyle,
  authorConjunction,
  container,
}: ReferenceProps & { container?: ShadowRoot }) {
  useSyncExternalStore(
    subscribeScholarRegistry,
    getScholarRegistryVersion,
    getScholarRegistryVersion,
  );
  const host =
    container?.host instanceof HTMLElement ? container.host : undefined;
  const { hasBody, settings } = useReferenceHostState(host);
  const [status, setStatus] = useState("");
  const metadata = host ? readReferenceMetadata(host) : { id: "" };
  const {
    contentSource: source,
    authorStyle: style,
    authorConjunction: conjunction,
  } = resolveReferencePresentation(settings, {
    contentSource,
    authorStyle,
    authorConjunction,
  });
  const displayedContent = resolveReferenceContent(
    source,
    hasBody,
    hasGeneratedReference(metadata),
  );
  useLayoutEffect(() => {
    if (host && displayedContent === "generated") {
      syncGeneratedEntry(host, metadata, style, conjunction);
    }
  });
  const citations = metadata.id ? getCitationElements(metadata.id) : [];
  const firstCitation = citations[0];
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
  const marker = listLayout ? undefined : columnMarker(settings);
  const listStyleType = listLayout ? listMarker(settings) : undefined;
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
          {displayedContent === "manual" ? <slot /> : null}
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
                  target="_blank"
                  rel="noopener"
                  aria-label={`DOI${about} (opens in a new tab)`}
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
            <button
              className="met-reference__action"
              type="button"
              aria-label={`Copy BibTeX${about}`}
              onClick={() =>
                void copy(referenceToBibtex(metadata), "BibTeX copied")
              }
            >
              <CopyIcon />
              Copy BibTeX
            </button>
            {settings.backlinks && firstCitation ? (
              <a
                className="met-reference__action met-reference__action--backlink"
                href={`#${encodeURIComponent(firstCitation.id)}`}
                title="Return to the first citation"
                aria-label={`Cited ${citations.length} ${citations.length === 1 ? "time" : "times"}${about} - go to the first citation`}
                onClick={(event) => {
                  // Leave a modified click (open in new tab/window, ...)
                  // or a non-primary button to native anchor behavior,
                  // matching ScholarLink's own click handling.
                  if (
                    event.button !== 0 ||
                    event.metaKey ||
                    event.ctrlKey ||
                    event.shiftKey ||
                    event.altKey
                  ) {
                    return;
                  }
                  event.preventDefault();
                  void navigateToScholarTarget(firstCitation, {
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
