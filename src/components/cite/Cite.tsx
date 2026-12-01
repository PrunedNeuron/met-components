import { useEffect, useMemo, useSyncExternalStore } from "react";
import {
  referenceCitationStyle,
  referenceNumber,
} from "../../shared/bibliographySettings";
import {
  buildCitationParts,
  type CitationMode,
  type CitationPart,
  citationPartsText,
  formatCitation,
  type ReferenceMetadata,
} from "../../shared/referenceMetadata";
import { ScholarLink } from "../../shared/ScholarLink";
import type { ScholarPreviewModel } from "../../shared/ScholarPreview";
import { isCitationPreviewEnabled } from "../../shared/scholarBibliographyScope";
import { useScholarHostLabel } from "../../shared/scholarHostLabel";
import { navigateToScholarTarget } from "../../shared/scholarNavigation";
import {
  ensureCitationId,
  getReferenceElement,
  getReferenceMetadata,
  getScholarRegistryVersion,
  parseCitationRefs,
  subscribeScholarRegistry,
} from "../../shared/scholarRegistry";

export type CiteProps = {
  /** Id of the target `<met-reference>` - or several, separated by spaces or commas. */
  ref: string;
  /** Inline citation grammar: parenthetical, narrative, bare, author, or year. */
  mode?: CitationMode;
  /** Exact visible label. Wins over generated formatting. */
  text?: string;
  /** Text before the cited items, e.g. "see" or "e.g.,". */
  prefix?: string;
  /** Locator or note after them, e.g. "p. 12" or "Fig. 3". */
  suffix?: string;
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
  prefix,
  suffix,
  collapse = "auto",
  preview = true,
  smooth = true,
  highlight = true,
  container,
}: CiteProps & { container?: ShadowRoot }) {
  const version = useSyncExternalStore(
    subscribeScholarRegistry,
    getScholarRegistryVersion,
    getScholarRegistryVersion,
  );
  const host = container?.host;
  const ids = useMemo(() => parseCitationRefs(rawRef), [rawRef]);
  const firstId = ids[0];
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
  // The document-level style is the bibliography's: a citation follows the
  // bibliography its (first) reference belongs to.
  const style = referenceCitationStyle(
    firstId ? getReferenceElement(firstId) : undefined,
  );
  const parts: CitationPart[] = buildCitationParts(references, {
    mode,
    style,
    collapse: collapse !== "none",
    prefix: prefix?.trim() || undefined,
    suffix: suffix?.trim() || undefined,
    numberOf: (id) => {
      const element = getReferenceElement(id);
      return element ? referenceNumber(element) : undefined;
    },
  });
  const label = text ?? (parts.length ? citationPartsText(parts) : firstId);

  useScholarHostLabel(
    host instanceof HTMLElement ? host : undefined,
    firstId ? label : undefined,
  );

  useEffect(() => {
    if (!(host instanceof HTMLElement) || !firstId) return;
    ensureCitationId(host, firstId);
  }, [host, firstId]);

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
  const content =
    text !== undefined
      ? renderLink(firstId, text)
      : parts.map((part, index) =>
          part.kind === "link"
            ? renderLink(part.target, part.value, index)
            : part.value,
        );

  return style === "superscript" &&
    mode !== "narrative" &&
    mode !== "author" ? (
    <sup className="met-cite__sup">{content}</sup>
  ) : (
    content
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
  const previewModel = useMemo<ScholarPreviewModel | undefined>(
    () =>
      metadata
        ? {
            kind: "citation" as const,
            metadata,
            // The whole item ("Grabowski, 2014"), not just the linked part
            // of a grouped citation ("2014").
            triggerLabel: formatCitation([metadata], "bare"),
          }
        : undefined,
    [metadata],
  );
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
