import {
  useEffect,
  useLayoutEffect,
  useState,
  useSyncExternalStore,
} from "react";
import {
  formatReferenceFallback,
  readReferenceMetadata,
  referenceToBibtex,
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

export type ReferenceProps = {
  /** Stable native HTML id. Required for normal citation targeting. */
  id: string;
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
};

type BibliographySettings = {
  numbered: boolean;
  actions: "auto" | "none";
  backlinks: boolean;
  density: "compact" | "comfortable";
  variant: "plain" | "soft" | "legacy";
  /** Whether this reference is a direct child of a `<met-bibliography>` - only then is it a real list item (see the `role="listitem"` effect below: an orphaned listitem with no `role="list"` ancestor would itself be an accessibility violation). */
  inBibliography: boolean;
  number?: number;
};

const standaloneSettings: BibliographySettings = {
  numbered: false,
  actions: "auto",
  backlinks: true,
  density: "compact",
  variant: "plain",
  inBibliography: false,
};

function readSettings(host: HTMLElement): BibliographySettings {
  const parent = host.parentElement;
  if (parent?.localName !== "met-bibliography") return standaloneSettings;
  const references = Array.from(parent.children).filter(
    (child) => child.localName === "met-reference",
  );
  return {
    numbered: parent.dataset.metBibliographyNumbered !== "false",
    actions: parent.dataset.metBibliographyActions === "none" ? "none" : "auto",
    backlinks: parent.dataset.metBibliographyBacklinks !== "false",
    density:
      parent.dataset.metBibliographyDensity === "comfortable"
        ? "comfortable"
        : "compact",
    variant:
      parent.dataset.metBibliographyVariant === "soft"
        ? "soft"
        : parent.dataset.metBibliographyVariant === "legacy"
          ? "legacy"
          : "plain",
    inBibliography: true,
    number: Math.max(1, references.indexOf(host) + 1),
  };
}

function sameSettings(
  a: BibliographySettings,
  b: BibliographySettings,
): boolean {
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]) as Set<
    keyof BibliographySettings
  >;
  return [...keys].every((key) => a[key] === b[key]);
}

function useReferenceHostState(host: HTMLElement | undefined) {
  const [state, setState] = useState(() => ({
    hasBody: Boolean(host?.textContent?.trim()),
    settings: host ? readSettings(host) : standaloneSettings,
  }));
  // Derived at render time, not read fresh only inside the effect body -
  // see useCardGridCoordination.ts's own identical `gridEl` pattern for
  // the full reasoning. A state-preserving cross-parent move (via
  // defineMetElement.ts's connectedMoveCallback/deferred-disconnect
  // fallback, both of which call #render() on every move) never changes
  // `host`'s own identity, so an effect keyed only on `[host]` would stay
  // bound to the OLD bibliography parent forever after such a move -
  // `parentEl` gives React a genuinely new dependency VALUE to detect
  // that the parent changed, even though `host` itself didn't.
  const parentEl = host?.parentElement ?? null;
  useLayoutEffect(() => {
    if (!host) return;
    // Keeps the previous state when nothing it holds changed, so an
    // unrelated mutation (every sibling reference observes the same
    // bibliography) does not re-render this reference.
    const sync = () => {
      const hasBody = Boolean(host.textContent?.trim());
      const settings = readSettings(host);
      setState((prev) =>
        prev.hasBody === hasBody && sameSettings(prev.settings, settings)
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
        attributeFilter: [
          "data-met-bibliography-variant",
          "data-met-bibliography-numbered",
          "data-met-bibliography-actions",
          "data-met-bibliography-backlinks",
          "data-met-bibliography-density",
        ],
      });
    }
    sync();
    return () => observer.disconnect();
  }, [host, parentEl]);
  return state;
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
  const citations = metadata.id ? getCitationElements(metadata.id) : [];
  const firstCitation = citations[0];

  useEffect(installScholarHashEnhancement, []);

  useEffect(() => {
    if (!host) return;
    // Ordinary, current ARIA list semantics (a `role="list"` bibliography
    // container - see Bibliography.tsx - and its entries as `listitem`s)
    // rather than the deprecated DPUB `doc-biblioentry` role. Only applied
    // when actually inside a bibliography: an orphaned `listitem` with no
    // `role="list"` ancestor would itself be flagged.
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

  return (
    <div
      className="met-reference"
      data-density={settings.density}
      data-variant={settings.variant}
      data-numbered={settings.numbered}
      part="entry"
    >
      {settings.numbered && settings.variant !== "legacy" ? (
        <span
          className="met-reference__number"
          part="number"
          aria-hidden="true"
        >
          {settings.number}
        </span>
      ) : null}
      <div className="met-reference__main">
        <div className="met-reference__content" part="content">
          {hasBody ? <slot /> : formatReferenceFallback(metadata)}
        </div>
        {settings.actions === "auto" && settings.variant !== "legacy" ? (
          <div className="met-reference__actions" part="actions">
            {metadata.doi ? (
              <>
                <a
                  className="met-reference__action"
                  href={`https://doi.org/${encodeURI(metadata.doi)}`}
                  target="_blank"
                  rel="noreferrer"
                >
                  DOI ↗
                </a>
                <button
                  className="met-reference__action"
                  type="button"
                  onClick={() =>
                    void copy(metadata.doi as string, "DOI copied")
                  }
                >
                  Copy DOI
                </button>
              </>
            ) : null}
            <button
              className="met-reference__action"
              type="button"
              onClick={() =>
                void copy(referenceToBibtex(metadata), "BibTeX copied")
              }
            >
              Copy BibTeX
            </button>
            {settings.backlinks && firstCitation ? (
              <a
                className="met-reference__action met-reference__action--backlink"
                href={`#${encodeURIComponent(firstCitation.id)}`}
                title="Return to the first citation"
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
