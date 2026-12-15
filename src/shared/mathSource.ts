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

export function normalizeProse(text: string): string {
  return mapProse(text.replace(/\r\n?/g, "\n"), (part) =>
    part.replace(/\s+/gu, " "),
  ).trim();
}

export function previewCaption(
  text: string,
  matches = findDelimitedMath(text),
): string {
  if (text.length <= 240) return text;
  const crossing = matches.find((m) => m.start < 237 && m.end > 237);
  const end = crossing?.end ?? 237;
  return end === text.length ? text : `${text.slice(0, end).trimEnd()}…`;
}

// Protect a TeX inequality such as $x<y$ before the HTML tokenizer
// mistakes it for an opening tag. Preserve explicit line-break markup.
// This only disambiguates text. Rich HTML still needs sanitization.
export function protectComparisons(html: string): string {
  if (!html.includes("<")) return html;
  let result = "",
    last = 0;
  for (const { start, end } of findDelimitedMath(html)) {
    const source = html.slice(start, end);
    if (!source.includes("<")) continue;
    result +=
      html.slice(last, start) +
      source.replace(/<(?=[a-z])(?![a-z][\w-]*(?:\s[^<>]*)?\/?>)/gi, "&lt;");
    last = end;
  }
  return result + html.slice(last);
}
