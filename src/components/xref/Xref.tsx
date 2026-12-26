import { useEffect, useMemo, useSyncExternalStore } from "react";
import {
  findEquation,
  getEquationsVersion,
  subscribeEquations,
} from "../../shared/equationIndex";
import { toPlainText } from "../../shared/plainText";
import { ScholarLink } from "../../shared/ScholarLink";
import { resolveXrefPreviewEnabled } from "../../shared/scholarBibliographyScope";
import { useScholarHostLabel } from "../../shared/scholarHostLabel";
import {
  installScholarHashEnhancement,
  navigateToScholarTarget,
} from "../../shared/scholarNavigation";
import {
  getScholarFigureVersion,
  getScholarRegistryVersion,
  subscribeScholarFigures,
  subscribeScholarRegistry,
} from "../../shared/scholarRegistry";
import { NAME_ATTRIBUTES, shortenLabel } from "./labels";
import { previewTarget } from "./previewTarget";

export type XrefProps = {
  /** Stable id of the target document element. */
  target: string;
  /** Exact visible label; otherwise derived from supported targets. */
  text?: string;
  /** The derived label's length: the full title, or a shortened form (e.g. "Figure 2" -> "Fig. 2"). */
  format?: "full" | "short";
  /** Enables the read-only target hover/focus preview. */
  preview?: boolean;
  /** Smoothly scrolls to the target unless reduced motion is requested. */
  smooth?: boolean;
  /** Briefly highlights the revealed document target. */
  highlight?: boolean;
};

const warnedMissingTargets = new Set<string>();

/**
 * The name a non-figure target gives itself: a heading's own text (DokuWiki
 * gives every section heading an id, so `<met xref target="results">` just
 * works), or a component's title. A title's closing punctuation
 * (`title="Table 1."`) belongs to its caption, not to a sentence.
 */
function targetName(target: Element | null): string | undefined {
  if (!target) return undefined;
  if (/^h[1-6]$/.test(target.localName)) {
    const text = target.cloneNode(true) as Element;
    for (const link of text.querySelectorAll("[data-met-section-anchor]"))
      link.remove();
    return text.textContent?.replace(/\s+/g, " ").trim() || undefined;
  }
  const attribute = NAME_ATTRIBUTES[target.localName];
  const name = attribute && target.getAttribute(attribute);
  if (!name) return undefined;
  return (
    toPlainText(name)
      .trim()
      .replace(/\s*[.:]$/, "") || undefined
  );
}

export function Xref({
  target: rawTarget,
  text,
  format = "full",
  preview = true,
  smooth = true,
  highlight = true,
  container,
}: XrefProps & { container?: ShadowRoot }) {
  useSyncExternalStore(
    subscribeScholarRegistry,
    getScholarRegistryVersion,
    getScholarRegistryVersion,
  );
  // A figure's title, caption and picture come from its live descriptor; a
  // grid's and a table's from their attributes and nested figures.
  useSyncExternalStore(
    subscribeScholarFigures,
    getScholarFigureVersion,
    getScholarFigureVersion,
  );
  // Numbered equations: an `eq-...` label that is not a host id (a further
  // row of an `align`) resolves through the equation index.
  useSyncExternalStore(
    subscribeEquations,
    getEquationsVersion,
    getEquationsVersion,
  );
  const targetId = rawTarget?.trim();
  const equation = targetId ? findEquation(targetId) : undefined;
  const target = targetId
    ? (document.getElementById(targetId) ?? equation?.host ?? null)
    : null;
  const shown = previewTarget(target);
  // Only a single figure's name comes from its live descriptor; a grid's or
  // table's is its title attribute without closing punctuation (targetName).
  const isFigureTarget =
    target?.localName === "met-figure" || target?.localName === "wiki-figure";
  const equationNumber =
    equation?.number ??
    (target?.localName === "met-math" || target?.localName === "wiki-math"
      ? (target.getAttribute("data-equation-number") ?? undefined)
      : undefined);
  const derivedLabel =
    (isFigureTarget ? shown?.title : undefined) ||
    (equationNumber ? `Equation (${equationNumber})` : undefined) ||
    targetName(target) ||
    targetId;
  const label =
    text ||
    (format === "short" && derivedLabel
      ? shortenLabel(derivedLabel)
      : derivedLabel);

  const hostEl =
    container?.host instanceof HTMLElement ? container.host : undefined;
  // Unlike a citation (whose owning bibliography is unambiguous - see
  // Cite.tsx), a cross-reference's target has no bibliography of its own,
  // so this resolves whichever bibliography controls THIS xref's own
  // local content scope instead (see scholarBibliographyScope.ts's own
  // comment on that generic, Tabs-independent resolution). Both this and
  // the per-xref `preview` prop must allow it for the popover to show.
  const previewEnabled = preview && resolveXrefPreviewEnabled(hostEl);
  // Stable while its fields are unchanged, so an open preview neither
  // replays its entrance nor rebuilds its positioning on re-render.
  const imageKey = shown?.images.join("\n");
  // biome-ignore lint/correctness/useExhaustiveDependencies: `shown` is read anew on every render; its fields are the dependencies.
  const previewModel = useMemo(
    () =>
      shown && {
        kind: "figure" as const,
        noun: shown.kind,
        label: shown.title || text || "",
        title: shown.title,
        titleSource: shown.titleSource,
        captionSource: shown.captionSource,
        caption: shown.caption,
        images: shown.images,
      },
    [
      text,
      shown?.kind,
      shown?.title,
      shown?.titleSource,
      shown?.caption,
      shown?.captionSource,
      imageKey,
    ],
  );

  useScholarHostLabel(hostEl, targetId ? label : undefined);

  useEffect(installScholarHashEnhancement, []);
  useEffect(() => {
    if (
      import.meta.env.DEV &&
      targetId &&
      !target &&
      !warnedMissingTargets.has(targetId)
    ) {
      warnedMissingTargets.add(targetId);
      console.warn(
        `<met-xref>: no element with id="${targetId}" is currently present; keeping the cross-reference readable and its native fragment link intact.`,
      );
    }
  }, [target, targetId]);

  if (!targetId) {
    // Malformed markup (missing/blank target): fall back to plain, inert
    // readable text rather than a broken `#undefined` link.
    return text ?? null;
  }

  return (
    <ScholarLink
      href={`#${encodeURIComponent(targetId)}`}
      label={label}
      previewEnabled={previewEnabled}
      previewModel={previewModel}
      onNavigate={(event) => {
        if (!(target instanceof HTMLElement)) return;
        event.preventDefault();
        void navigateToScholarTarget(target, { smooth, highlight });
      }}
    />
  );
}
