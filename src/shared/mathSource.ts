import { findDelimitedMath } from "./mathDelimiters.mjs";

/** Preserve the source of a math host instead of reading its fallback or glyphs. */
export function mathSource(element: Element): string | undefined {
  if (element.localName === "mjx-container")
    return element.getAttribute("data-tex") ?? undefined;
  if (element.localName !== "met-math" && element.localName !== "wiki-math")
    return;
  const tex = element.getAttribute("tex");
  if (!tex) return element.getAttribute("data-tex") ?? undefined;
  return delimitedSource(
    tex,
    element.hasAttribute("display") &&
      element.getAttribute("display") !== "false",
  );
}

export function delimitedSource(tex: string, display: boolean): string {
  return display ? `\\[${tex}\\]` : `\\(${tex}\\)`;
}

export function mapProse(
  text: string,
  transform: (part: string) => string,
): string {
  let result = "";
  let start = 0;
  for (const match of findDelimitedMath(text)) {
    result +=
      transform(text.slice(start, match.start)) +
      text.slice(match.start, match.end);
    start = match.end;
  }
  return result + transform(text.slice(start));
}

export function previewCaption(text: string): string {
  if (text.length <= 240) return text;
  const crossing = findDelimitedMath(text).find(
    (m) => m.start < 237 && m.end > 237,
  );
  const end = crossing?.end ?? 237;
  return end === text.length ? text : `${text.slice(0, end).trimEnd()}…`;
}
