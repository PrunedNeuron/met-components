import { useCallback, useEffect, useMemo, useSyncExternalStore } from "react";
import {
  bibliographyCitationStyle,
  owningBibliography,
  readReferenceSettings,
  resolveReferencePresentation,
} from "../../shared/bibliographySettings";
import {
  buildCitationParts,
  type CitationMode,
  type CitationPart,
  citationPartsText,
  decideReferenceContent,
  formatAuthors,
  formatCitation,
  formatReferenceFallback,
  type ReferenceMetadata,
} from "../../shared/referenceMetadata";
import { ScholarLink } from "../../shared/ScholarLink";
import type { ScholarPreviewModel } from "../../shared/ScholarPreview";
import { isCitationPreviewEnabled } from "../../shared/scholarBibliographyScope";
import { useScholarHostLabel } from "../../shared/scholarHostLabel";
import { navigateToScholarTarget } from "../../shared/scholarNavigation";
import {
  CITATION_MIRROR_ATTRIBUTE,
  citationSnapshot,
  ensureCitationId,
  getReferenceElement,
  getReferenceMetadata,
  getReferenceNumber,
  parseCitationRefs,
  registerCitation,
  subscribeScholarRegistry,
} from "../../shared/scholarRegistry";

export type CiteProps = {
  /** Id of the target `<met-reference>` - or several, separated by spaces or commas. */
  ref: string;
  /** Inline citation grammar: parenthetical, narrative, bare, author, or year. */
  mode?: CitationMode;
  /** Exact visible label. Wins over generated formatting. */
  text?: string;
  /** Id of the bibliography whose citation style governs this citation. */
  scope?: string;
  /** Text before the cited items, e.g. "see" or "e.g.,". */
  prenote?: string;
  /** Locator or note after them, e.g. "p. 12" or "Fig. 3". */
  postnote?: string;
  /** Groups same-author years and compresses number ranges (`auto`), or lists every item (`none`). */
  collapse?: "auto" | "none";
  /** Enables the read-only bibliographic hover/focus preview. */
  preview?: boolean;
  /** Smoothly scrolls to the target unless reduced motion is requested. */
  smooth?: boolean;
  /** Briefly highlights the revealed bibliography target. */
  highlight?: boolean;
};

const warnedMissingReferences = new Set<string>();

export function Cite({
  ref: rawRef,
  mode = "parenthetical",
  text,
  scope,
  prenote,
  postnote,
  collapse = "auto",
  preview = true,
  smooth = true,
  highlight = true,
  container,
}: CiteProps & { container?: ShadowRoot }) {
  const host = container?.host;
  const ids = useMemo(() => parseCitationRefs(rawRef), [rawRef]);
  const firstId = ids[0];
  // Re-renders only when something this citation shows changed: its
  // references' metadata, numbers or bibliography settings.
  const snapshot = useCallback(
    () => `${citationSnapshot(ids)}|${scope ?? ""}`,
    [ids, scope],
  );
  const version = useSyncExternalStore(
    subscribeScholarRegistry,
    snapshot,
    snapshot,
  );
  const mirror = host?.getAttribute(CITATION_MIRROR_ATTRIBUTE) === "mirror";
  // Missing references stay readable as their id (and count as
  // unresolved); `metadata` objects are shared per registry version, so
  // this list only changes when the registry does.
  // biome-ignore lint/correctness/useExhaustiveDependencies: `version` is the registry's change signal.
  const resolved = useMemo(
    () =>
      ids.map((id) => ({
        id,
        metadata: getReferenceMetadata(id),
      })),
    [ids, version],
  );
  const references: ReferenceMetadata[] = resolved.map(
    (item) => item.metadata ?? { id: item.id },
  );
  const missing = resolved
    .filter((item) => !item.metadata)
    .map((item) => item.id);
  // The governing bibliography: the one named by `scope`, else the one
  // the first cited reference belongs to. Its style applies; references
  // of any other bibliography are cited author-year (isForeign), since
  // every bibliography numbers from 1.
  const scoped = scope ? document.getElementById(scope) : null;
  const governing =
    scoped?.localName === "met-bibliography"
      ? scoped
      : owningBibliography(firstId ? getReferenceElement(firstId) : undefined);
  const style = bibliographyCitationStyle(governing ?? undefined);
  const parts: CitationPart[] = buildCitationParts(references, {
    mode,
    style,
    collapse: collapse !== "none",
    prefix: prenote?.trim() || undefined,
    suffix: postnote?.trim() || undefined,
    numberOf: (id) => {
      const element = getReferenceElement(id);
      return element ? getReferenceNumber(element) : undefined;
    },
    isForeign: (id) => {
      const element = getReferenceElement(id);
      return Boolean(element && owningBibliography(element) !== governing);
    },
  });
  const label = text ?? (parts.length ? citationPartsText(parts) : firstId);

  useScholarHostLabel(
    host instanceof HTMLElement ? host : undefined,
    firstId ? label : undefined,
  );

  useEffect(() => {
    if (!(host instanceof HTMLElement) || !firstId || mirror) return;
    ensureCitationId(host, firstId);
  }, [host, firstId, mirror]);

  // A citation inside a shadow root (a figure caption) is invisible to a
  // document query: it registers itself, so backlinks and counts see it.
  // The document observer cannot see attribute changes in a shadow root,
  // so a changed `ref` re-registers it, which re-syncs the index.
  const targetsKey = ids.join(" ");
  useEffect(() => {
    if (!(host instanceof HTMLElement) || mirror) return;
    if (!(host.getRootNode() instanceof ShadowRoot)) return;
    void targetsKey;
    return registerCitation(host);
  }, [host, mirror, targetsKey]);

  // A styling hook only - an unresolved citation stays readable as is.
  const unresolved = missing.length > 0;
  useEffect(() => {
    if (!(host instanceof HTMLElement)) return;
    host.toggleAttribute("data-unresolved", unresolved);
    return () => host.removeAttribute("data-unresolved");
  }, [host, unresolved]);

  const missingKey = missing.join(" ");
  useEffect(() => {
    if (!import.meta.env.DEV || !missingKey) return;
    for (const id of missingKey.split(" ")) {
      if (warnedMissingReferences.has(id)) continue;
      warnedMissingReferences.add(id);
      console.warn(
        `<met-cite>: no <met-reference id="${id}"> is currently present; keeping the citation readable and its native fragment link intact.`,
      );
    }
  }, [missingKey]);

  if (!firstId) {
    // Malformed markup (missing/blank ref): fall back to plain, inert
    // readable text rather than a broken `#undefined` link. See ARCHITECTURE
    // on scholarly components never throwing for author mistakes.
    return text ?? null;
  }

  const metadataById = new Map(
    resolved.map((item) => [item.id, item.metadata]),
  );
  const renderLink = (target: string, value: string, key?: number) => (
    <CitationLink
      key={key}
      target={target}
      label={value}
      metadata={metadataById.get(target)}
      preview={preview}
      smooth={smooth}
      highlight={highlight}
    />
  );

  // An authored `text` is one link to the first reference, as before.
  if (text !== undefined) return renderLink(firstId, text);

  // Superscript citations raise only their number group: a narrative
  // citation keeps its author on the line ("Frech et al.¹").
  const runs: Array<{ superscript: boolean; parts: CitationPart[] }> = [];
  for (const part of parts) {
    const superscript = Boolean(part.superscript);
    const last = runs[runs.length - 1];
    if (last && last.superscript === superscript) last.parts.push(part);
    else runs.push({ superscript, parts: [part] });
  }
  let key = 0;
  const renderPart = (part: CitationPart) => {
    key += 1;
    const node =
      part.kind === "link"
        ? renderLink(part.target, part.value, key)
        : part.value;
    // "1–3": the hidden member links are read and focusable; the dash is
    // only seen.
    if (part.rangeMember) {
      return (
        <span key={`m-${key}`} className="met-cite__range-member">
          {node}
        </span>
      );
    }
    if (part.presentational) {
      return (
        <span key={`p-${key}`} aria-hidden="true">
          {node}
        </span>
      );
    }
    return node;
  };
  return runs.map((run) =>
    run.superscript ? (
      <sup key={`sup-${key}`} className="met-cite__sup">
        {run.parts.map(renderPart)}
      </sup>
    ) : (
      run.parts.map(renderPart)
    ),
  );
}

function CitationLink({
  target,
  label,
  metadata,
  preview,
  smooth,
  highlight,
}: {
  target: string;
  label: string;
  metadata: ReferenceMetadata | undefined;
  preview: boolean;
  smooth: boolean;
  highlight: boolean;
}) {
  // Bibliography-level `previews` (see Bibliography.tsx) is the primary,
  // author-facing switch - resolved from the reference's own owning
  // bibliography. Both it and the per-citation `preview` prop must allow
  // the popover.
  const previewEnabled = preview && isCitationPreviewEnabled(target);
  const previewModel = useMemo<ScholarPreviewModel | undefined>(() => {
    if (!metadata) return undefined;
    const element = getReferenceElement(target);
    const settings = element ? readReferenceSettings(element) : undefined;
    const presentation =
      settings && element
        ? resolveReferencePresentation(settings, {
            contentSource: element.getAttribute("content-source"),
            authorStyle: element.getAttribute("author-style"),
            authorConjunction: element.getAttribute("author-conjunction"),
            containerStyle: element.getAttribute("container-style"),
            titleStyle: element.getAttribute("title-style"),
            doiStyle: element.getAttribute("doi-style"),
          })
        : {
            contentSource: "generated" as const,
            authorStyle: "meteo" as const,
            authorConjunction: "and" as const,
            containerStyle: "italic" as const,
            titleStyle: "plain" as const,
            doiStyle: "url" as const,
          };
    const decision = decideReferenceContent(
      metadata,
      presentation,
      Boolean(metadata.bodyText),
    );
    const triggerLabel = formatCitation([metadata], "bare");
    const citationText =
      decision.content === "manual"
        ? metadata.bodyText
        : decision.segments
          ? // A kept body, styled in place: its text as shown.
            decision.segments.map((segment) => segment.value).join("")
          : // Exactly the entry the bibliography renders, from the same
            // resolved record and presentation.
            formatReferenceFallback(
              metadata,
              presentation.authorStyle,
              presentation.authorConjunction,
              {
                containerStyle: presentation.containerStyle,
                titleStyle: presentation.titleStyle,
                doiStyle: presentation.doiStyle,
              },
            );
    // A long author list is shortened to three names for the card; the
    // full list stays in the bibliography entry.
    const authorList = (metadata.authors ?? "")
      .split(";")
      .map((name) => name.trim())
      .filter(Boolean);
    const shownAuthors =
      authorList.length > 4
        ? authorList.slice(0, 3).join("; ")
        : metadata.authors;
    const authorLabel =
      formatAuthors(
        shownAuthors,
        presentation.authorStyle,
        authorList.length > 4 ? "none" : presentation.authorConjunction,
      ) || triggerLabel.replace(/[()]/g, "");
    return {
      kind: "citation" as const,
      metadata,
      triggerLabel,
      displayText: metadata.title || citationText || triggerLabel,
      // Without a title, the card shows the entry itself rather than
      // restating authors and journal beneath it.
      displayIsEntry: !metadata.title && Boolean(citationText),
      authorLabel:
        authorList.length > 4 ? `${authorLabel}, et al.` : authorLabel,
      citationText,
      entryHref: `#${encodeURIComponent(target)}`,
    };
  }, [metadata, target]);
  return (
    <ScholarLink
      href={`#${encodeURIComponent(target)}`}
      label={label}
      previewEnabled={previewEnabled}
      previewModel={previewModel}
      onNavigate={(event) => {
        const element = getReferenceElement(target);
        if (!element) return;
        event.preventDefault();
        void navigateToScholarTarget(element, { smooth, highlight });
      }}
    />
  );
}
