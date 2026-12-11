/**
 * The authored body with the presentation applied in place (MIRRORED by
 * component.php styledBodySegments(), held to
 * tests/fixtures/bibliography/pipeline.json).
 *
 * When a generated entry would lose part of the body (a note no field
 * holds, a PMID it does not print, ...), the body stays as written, but
 * the fields extraction located in it are still styled as the generated
 * entry styles them: the journal by `container-style`, the title by
 * `title-style` (a book's by `container-style`). Everything else - the
 * authored links, emphasis and wording - is kept unchanged.
 *
 * `null` when styling changes nothing (no field located, or already styled
 * as asked), or when the body holds structure a segment list cannot carry
 * (sub/superscript, code, emphasis inside a link, bold-italic): the body is
 * then shown exactly as authored.
 */
import type { BodyModel } from "./referenceBody";
import type {
  ReferenceMetadata,
  ReferencePresentation,
  ReferenceSegment,
} from "./referenceMetadata";

type Style = "plain" | "italic" | "bold" | "quoted";
type Tag = "" | "i" | "b";

const QUOTES = new Set(["“", "”", '"', "‘", "’", "'"]);

/** The code-point range of `value` in `chars`, at or after `from`. */
function locate(
  chars: readonly string[],
  value: string | undefined,
  from: number,
): { start: number; end: number } | undefined {
  const needle = Array.from(value?.replace(/\s+/gu, " ").trim() ?? "");
  if (needle.length === 0) return undefined;
  for (let start = from; start + needle.length <= chars.length; start += 1) {
    let match = true;
    for (let k = 0; k < needle.length && match; k += 1)
      match = chars[start + k] === needle[k];
    if (match) return { start, end: start + needle.length };
  }
  return undefined;
}

export function styledBodySegments(
  body: BodyModel,
  metadata: ReferenceMetadata,
  presentation: ReferencePresentation = {},
): ReferenceSegment[] | null {
  const chars = Array.from(body.text);
  if (chars.length === 0) return null;
  const tags: Tag[] = chars.map(() => "");
  const linkAt: number[] = chars.map(() => -1);
  body.links.forEach((link, index) => {
    for (let k = link.start; k < link.end; k += 1) linkAt[k] = index;
  });
  for (const span of body.spans) {
    if (span.kind !== "i" && span.kind !== "b") return null;
    for (let k = span.start; k < span.end; k += 1) {
      if (linkAt[k] !== -1) return null;
      if (tags[k] !== "" && tags[k] !== span.kind) return null;
      tags[k] = span.kind;
    }
  }

  const containerStyle: Style = presentation.containerStyle ?? "italic";
  const titleStyle: Style =
    metadata.type === "book"
      ? containerStyle
      : (presentation.titleStyle ?? "plain");
  let changed = false;
  const opens = new Map<number, string>();
  const closes = new Map<number, string>();
  const apply = (range: { start: number; end: number }, style: Style) => {
    for (let k = range.start; k < range.end; k += 1)
      if (linkAt[k] !== -1) return;
    const tag: Tag = style === "italic" ? "i" : style === "bold" ? "b" : "";
    for (let k = range.start; k < range.end; k += 1) {
      if (tags[k] !== tag) changed = true;
      tags[k] = tag;
    }
    const quoted =
      QUOTES.has(chars[range.start - 1] ?? "") ||
      QUOTES.has(chars[range.end] ?? "");
    if (style === "quoted" && !quoted) {
      changed = true;
      opens.set(range.start, "“");
      closes.set(range.end - 1, "”");
    }
  };
  const title = locate(chars, metadata.title?.replace(/\.+$/u, ""), 0);
  if (title) apply(title, titleStyle);
  const container = locate(chars, metadata.containerTitle, title?.end ?? 0);
  if (container) apply(container, containerStyle);
  if (!changed) return null;

  const segments: ReferenceSegment[] = [];
  let k = 0;
  while (k < chars.length) {
    const link = linkAt[k] as number;
    if (link !== -1) {
      const range = body.links[link] as BodyModel["links"][number];
      segments.push({
        kind: "link",
        value: chars.slice(range.start, range.end).join(""),
        href: range.href,
      });
      k = range.end;
      continue;
    }
    const tag = tags[k] as Tag;
    let value = "";
    while (k < chars.length && linkAt[k] === -1 && tags[k] === tag) {
      value += (opens.get(k) ?? "") + chars[k] + (closes.get(k) ?? "");
      k += 1;
    }
    const last = segments[segments.length - 1];
    if (tag === "") {
      if (last?.kind === "text") last.value += value;
      else segments.push({ kind: "text", value });
    } else segments.push({ kind: "emphasis", tag, value });
  }
  return segments;
}
