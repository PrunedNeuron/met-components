import { createElement, Fragment, type ReactNode } from "react";
import { disabledOnPage } from "./delimiterMath";
import { findDelimitedMath } from "./mathDelimiters.mjs";

/**
 * Plain attribute text (a card title, a subtitle) with its delimited math
 * (`$…$`, `\(…\)`, …) rendered as <met-math>, the same element the plugin
 * and the body-content scanner produce. Everything else stays text, so the
 * attribute keeps its plain-text meaning: no HTML is ever parsed. The
 * plugin's `math_delimiters=off` leaves the text as it is.
 *
 * The <met-math> elements live in the caller's shadow root, where the
 * page's element discovery (bootstrap.ts) does not look, so the element
 * is loaded here.
 */
export function TextWithMath({ text }: { text: string }): ReactNode {
  if (disabledOnPage()) return text;
  const matches = findDelimitedMath(text);
  if (matches.length === 0) return text;
  void import("../components/math/Math.element");
  const parts: ReactNode[] = [];
  let pos = 0;
  for (const match of matches) {
    if (match.start > pos) parts.push(text.slice(pos, match.start));
    parts.push(
      createElement("met-math", {
        key: match.start,
        tex: match.tex,
        display: match.display ? "" : undefined,
      }),
    );
    pos = match.end;
  }
  if (pos < text.length) parts.push(text.slice(pos));
  return createElement(Fragment, null, ...parts);
}
