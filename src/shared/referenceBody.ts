import { mapProse, mathSource } from "./mathSource";

/**
 * The canonical body model of a reference: what extraction reads and what
 * its fingerprint covers. Small and parser-free, so every reference can
 * compute it without loading the extractor.
 *
 * Canonical form (MIRRORED by bibextract.php bodyModel()/fingerprint()):
 * - prose is NFC with collapsed spaces. TeX retains whitespace and Unicode;
 * - links (`href`) and semantic spans (i, b, sub, sup, code) are
 *   half-open ranges in Unicode CODE POINTS (not UTF-16 units, not bytes);
 * - the fingerprint is FNV-1a 32 over the UTF-8 bytes of
 *   `v<version>\u0001<text>\u0001<start>:<end>:<href>\u0002...\u0001<start>:<end>:<kind>\u0002...`,
 *   written as 8 lowercase hex digits.
 */

type BodyLink = { start: number; end: number; href: string };
export type BodySpan = {
  start: number;
  end: number;
  kind: "i" | "b" | "sub" | "sup" | "code";
};
export type BodyModel = { text: string; links: BodyLink[]; spans: BodySpan[] };

/** One piece of authored content: text, optionally inside a link and
 * inside semantic markup (`kinds`, outer to inner; `kind` is the legacy
 * single-kind form and reads as `[kind]`). */
export type BodyPiece = {
  text: string;
  href?: string;
  kinds?: readonly BodySpan["kind"][];
  kind?: BodySpan["kind"];
};

/** Overlapping spans in canonical form: same-kind runs that touch, or are
 * separated only by a space, merged; sorted by start then kind. */
function canonicalSpans(
  spans: BodySpan[],
  chars: readonly string[],
): BodySpan[] {
  const sorted = [...spans].sort(
    (a, b) =>
      a.start - b.start || (a.kind < b.kind ? -1 : a.kind > b.kind ? 1 : 0),
  );
  const out: BodySpan[] = [];
  for (const span of sorted) {
    let open: BodySpan | undefined;
    for (let i = out.length - 1; i >= 0 && !open; i -= 1)
      if (out[i]?.kind === span.kind) open = out[i];
    const touches =
      open &&
      (span.start <= open.end ||
        chars.slice(open.end, span.start).every((char) => char === " "));
    if (open && touches) open.end = Math.max(open.end, span.end);
    else out.push({ ...span });
  }
  return out.sort(
    (a, b) =>
      a.start - b.start || (a.kind < b.kind ? -1 : a.kind > b.kind ? 1 : 0),
  );
}

export function buildBodyModel(pieces: readonly BodyPiece[]): BodyModel {
  const chars: string[] = [];
  const links: BodyLink[] = [];
  const spans: BodySpan[] = [];
  for (const piece of pieces) {
    const start = chars.length;
    // A newline terminates a TeX % comment. Normalize browser line
    // endings first, then collapse only prose, including at piece edges.
    const text = mapProse(piece.text.replace(/\r\n?/g, "\n"), (prose) =>
      prose.normalize("NFC").replace(/\s+/gu, " "),
    );
    const skip = text.startsWith(" ") && (!start || chars[start - 1] === " ");
    for (const char of skip ? text.slice(1) : text) chars.push(char);
    // A collapsed space at a piece's edge belongs to the text around it.
    const begin = chars[start] === " " ? start + 1 : start;
    let end = chars.length;
    if (end > begin && chars[end - 1] === " ") end -= 1;
    if (end <= begin) continue;
    if (piece.href) links.push({ start: begin, end, href: piece.href.trim() });
    for (const kind of new Set(piece.kinds ?? (piece.kind ? [piece.kind] : [])))
      spans.push({ start: begin, end, kind });
  }
  while (chars.length > 0 && chars[chars.length - 1] === " ") chars.pop();
  if (chars[0] === " ") {
    chars.shift();
    for (const range of [...links, ...spans]) {
      range.start = Math.max(0, range.start - 1);
      range.end -= 1;
    }
  }
  const length = chars.length;
  const clamp = <T extends { start: number; end: number }>(ranges: T[]) =>
    ranges
      .map((range) => ({ ...range, end: Math.min(range.end, length) }))
      .filter((range) => range.end > range.start);
  return {
    text: chars.join(""),
    links: clamp(links),
    spans: canonicalSpans(clamp(spans), chars),
  };
}

export const bodyModelFromText = (text: string): BodyModel =>
  buildBodyModel([{ text }]);

/** The text of a range of a body model (code points). */
export const bodySlice = (body: BodyModel, start: number, end: number) =>
  Array.from(body.text).slice(start, end).join("");

const SPAN_TAGS: Record<string, BodySpan["kind"]> = {
  i: "i",
  em: "i",
  cite: "i",
  b: "b",
  strong: "b",
  sub: "sub",
  sup: "sup",
  code: "code",
  tt: "code",
  kbd: "code",
};

/** Body-model pieces of authored DOM nodes (generated entries excluded by
 * the caller). Every element is walked: a link keeps the markup around it,
 * nested markup keeps every kind, and a link inside a link keeps the outer
 * destination (MIRRORED by component.php bodyPiecesFromCalls()). */
export function domBodyPieces(nodes: Iterable<Node>): BodyPiece[] {
  const pieces: BodyPiece[] = [];
  const walk = (
    node: Node,
    href: string | undefined,
    kinds: readonly BodySpan["kind"][],
  ) => {
    if (node.nodeType === Node.TEXT_NODE) {
      const text = node.textContent ?? "";
      // Adjacent text under the same link and formatting is one piece: a
      // <wbr> break opportunity (urlBreaks.ts) or a split text node must
      // not change what the body says.
      const last = pieces.at(-1);
      if (
        text &&
        last &&
        last.href === href &&
        (last.kinds ?? []).join() === kinds.join()
      ) {
        last.text += text;
        return;
      }
      if (text)
        pieces.push({
          text,
          ...(href ? { href } : {}),
          ...(kinds.length > 0 ? { kinds } : {}),
        });
      return;
    }
    if (!(node instanceof Element)) return;
    const source = mathSource(node);
    if (source !== undefined) {
      pieces.push({ text: source, href, kinds });
      return;
    }
    // An enhancement (referenceEnhance.ts) is a view of the body, not
    // part of it: its text is read as if the wrapper were not there.
    if (node.hasAttribute("data-met-enhanced")) {
      for (const child of node.childNodes) walk(child, href, kinds);
      return;
    }
    const tag = node.localName;
    if (tag === "br") {
      pieces.push({ text: " " });
      return;
    }
    const ownHref =
      tag === "a" && !href ? node.getAttribute("href") || undefined : undefined;
    const kind = SPAN_TAGS[tag];
    const inner = kind && !kinds.includes(kind) ? [...kinds, kind] : kinds;
    for (const child of node.childNodes) walk(child, href ?? ownHref, inner);
    if (/^(?:p|div|li|blockquote)$/u.test(tag)) pieces.push({ text: " " });
  };
  for (const node of nodes) walk(node, undefined, []);
  return pieces;
}

/**
 * FNV-1a 32 over the UTF-8 text alone, 8 hex digits: independent of the
 * rules version, for anchors (an ingested list item's `ref-<hash>`, see
 * component.php ingestBibliographyLists()).
 */
export function textHash(text: string): string {
  let hash = 0x811c9dc5;
  for (const byte of new TextEncoder().encode(text)) {
    hash ^= byte;
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, "0");
}

/** FNV-1a 32 over UTF-8 - see the module comment for the exact input. */
export function bodyFingerprint(
  body: BodyModel,
  version: number,
  context = "",
): string {
  // `context`: what else the extraction read (the explicit metadata that
  // informs segmentation, extractionContext()); empty for a body read on
  // its own, which keeps those fingerprints as they were.
  const input = `v${version}\u0001${body.text}\u0001${body.links.map((l) => `${l.start}:${l.end}:${l.href}`).join("\u0002")}\u0001${body.spans.map((s) => `${s.start}:${s.end}:${s.kind}`).join("\u0002")}${context ? `\u0001${context}` : ""}`;
  let hash = 0x811c9dc5;
  for (const byte of new TextEncoder().encode(input)) {
    hash ^= byte;
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, "0");
}
