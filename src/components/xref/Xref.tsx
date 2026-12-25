import { useEffect, useMemo, useSyncExternalStore } from "react";
import {
  findEquation,
  getEquationsVersion,
  subscribeEquations,
} from "../../shared/equationIndex";
import { getFigureDescriptor } from "../../shared/figureDescriptor";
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
import { isSafeUrl } from "../../shared/urlSafety";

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

/** The short forms journals use in running text (Copernicus/AMS house
 * style): Fig./Figs., Eq./Eqs., Sect./Sects.; "Table" is not abbreviated. */
const SHORT_FORMS: ReadonlyArray<[RegExp, string]> = [
  [/^Figures\s+/, "Figs. "],
  [/^Figure\s+/, "Fig. "],
  [/^Equations\s+/, "Eqs. "],
  [/^Equation\s+/, "Eq. "],
  [/^Sections\s+/, "Sects. "],
  [/^Section\s+/, "Sect. "],
];

/** Shortens a label only when it clearly begins with one of those words -
 * anything else is returned unchanged rather than guessed at. */
function shortenLabel(label: string): string {
  for (const [pattern, short] of SHORT_FORMS) {
    if (pattern.test(label)) return label.replace(pattern, short);
  }
  return label;
}

/** The attribute that names a component a cross-reference can point at. */
const NAME_ATTRIBUTES: Record<string, string> = {
  "met-table": "title",
  "met-figure-grid": "title",
  "met-tab": "label",
  "met-bibliography": "label",
  "met-project-section": "heading",
  "met-project-body": "heading",
  "met-project-references": "heading",
};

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
  // A figure target's title/caption/image come from its live descriptor.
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
  const figure =
    target instanceof HTMLElement &&
    (target.localName === "met-figure" || target.localName === "wiki-figure")
      ? target
      : undefined;
  const descriptor = figure ? getFigureDescriptor(figure) : undefined;
  const titleRaw =
    descriptor?.title || figure?.getAttribute("title") || undefined;
  const title = titleRaw ? toPlainText(titleRaw) : undefined;
  const captionRaw =
    descriptor?.caption || figure?.getAttribute("caption") || undefined;
  const body = figure?.querySelector(':scope > [slot="caption"]');
  // A body descriptor is already plain text. Parsing it as markup again
  // would discard literal text and decode entities twice.
  const caption = body ? captionRaw : captionRaw && toPlainText(captionRaw);
  const captionSource = body ?? captionRaw;
  const source = descriptor?.src || figure?.getAttribute("src") || undefined;
  const image = source && isSafeUrl(source, true) ? source : undefined;
  const equationNumber =
    equation?.number ??
    (target?.localName === "met-math" || target?.localName === "wiki-math"
      ? (target.getAttribute("data-equation-number") ?? undefined)
      : undefined);
  const derivedLabel =
    title ||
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
  const isFigure = Boolean(figure);
  const previewModel = useMemo(
    () =>
      isFigure
        ? {
            kind: "figure" as const,
            label: title || "Figure",
            title,
            titleSource: titleRaw,
            captionSource,
            caption,
            image,
          }
        : undefined,
    [isFigure, title, titleRaw, caption, captionSource, image],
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
