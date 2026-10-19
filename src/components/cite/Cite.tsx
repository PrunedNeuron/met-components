import { useEffect, useMemo, useSyncExternalStore } from "react";
import {
  type CitationMode,
  formatCitation,
} from "../../shared/referenceMetadata";
import { ScholarLink } from "../../shared/ScholarLink";
import { isCitationPreviewEnabled } from "../../shared/scholarBibliographyScope";
import { useScholarHostLabel } from "../../shared/scholarHostLabel";
import { navigateToScholarTarget } from "../../shared/scholarNavigation";
import {
  ensureCitationId,
  getReferenceElement,
  getReferenceMetadata,
  getScholarRegistryVersion,
  subscribeScholarRegistry,
} from "../../shared/scholarRegistry";

export type CiteProps = {
  /** Stable id of the target `<met-reference>`. */
  ref: string;
  /** Inline citation grammar for generated labels. */
  mode?: CitationMode;
  /** Exact visible label. Wins over generated author/year formatting. */
  text?: string;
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
  preview = true,
  smooth = true,
  highlight = true,
  container,
}: CiteProps & { container?: ShadowRoot }) {
  useSyncExternalStore(
    subscribeScholarRegistry,
    getScholarRegistryVersion,
    getScholarRegistryVersion,
  );
  const host = container?.host;
  const referenceId = rawRef?.trim();
  const metadata = referenceId ? getReferenceMetadata(referenceId) : undefined;
  const label =
    text ?? (metadata ? formatCitation([metadata], mode) : referenceId);
  // Bibliography-level `previews` (see Bibliography.tsx) is the primary,
  // author-facing switch - resolved from the reference's own owning
  // bibliography, never this citation's own position in the document
  // (design.md's "the reference target already identifies its owning
  // bibliography"). Both this and the per-citation `preview` prop must
  // allow it for the popover to actually show - an author can still force
  // a single citation off with `preview="false"` regardless of the
  // bibliography setting, but never needs to do the reverse (turn every
  // citation on one by one) just because the bibliography itself defaults
  // to enabled.
  const previewEnabled =
    preview && (referenceId ? isCitationPreviewEnabled(referenceId) : true);

  // `metadata` is shared per registry version (see scholarRegistry.ts),
  // so this stays stable across unrelated re-renders.
  const previewModel = useMemo(
    () =>
      metadata
        ? { kind: "citation" as const, metadata, triggerLabel: label }
        : undefined,
    [metadata, label],
  );

  useScholarHostLabel(
    host instanceof HTMLElement ? host : undefined,
    referenceId ? label : undefined,
  );

  useEffect(() => {
    if (!(host instanceof HTMLElement) || !referenceId) return;
    ensureCitationId(host, referenceId);
  }, [host, referenceId]);

  useEffect(() => {
    if (
      import.meta.env.DEV &&
      referenceId &&
      !metadata &&
      !warnedMissingReferences.has(referenceId)
    ) {
      warnedMissingReferences.add(referenceId);
      console.warn(
        `<met-cite>: no <met-reference id="${referenceId}"> is currently present; keeping the citation readable and its native fragment link intact.`,
      );
    }
  }, [metadata, referenceId]);

  if (!referenceId) {
    // Malformed markup (missing/blank ref): fall back to plain, inert
    // readable text rather than a broken `#undefined` link. See ARCHITECTURE
    // on scholarly components never throwing for author mistakes.
    return text ?? null;
  }

  return (
    <ScholarLink
      href={`#${encodeURIComponent(referenceId)}`}
      label={label}
      previewEnabled={previewEnabled}
      previewModel={previewModel}
      onNavigate={(event) => {
        const target = getReferenceElement(referenceId);
        if (!target) return;
        event.preventDefault();
        void navigateToScholarTarget(target, { smooth, highlight });
      }}
    />
  );
}
