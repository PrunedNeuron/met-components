/**
 * The canonical body model of a reference: what extraction reads and what
 * its fingerprint covers. Small and parser-free, so every reference can
 * compute it without loading the extractor.
 *
 * Canonical form (MIRRORED by bibextract.php bodyModel()/fingerprint()):
 * - text is NFC, every whitespace run is one U+0020, trimmed;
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

/** One piece of authored content: text, optionally inside a link or span. */
export type BodyPiece = {
  text: string;
  href?: string;
  kind?: BodySpan["kind"];
};

const WHITESPACE = /\s/u;

export function buildBodyModel(pieces: readonly BodyPiece[]): BodyModel {
  const chars: string[] = [];
  const links: BodyLink[] = [];
  const spans: BodySpan[] = [];
  for (const piece of pieces) {
    const start = chars.length;
    for (const char of Array.from(piece.text.normalize("NFC"))) {
      if (WHITESPACE.test(char)) {
        if (chars.length > 0 && chars[chars.length - 1] !== " ")
          chars.push(" ");
      } else {
        chars.push(char);
      }
    }
    // A collapsed space at a piece's edge belongs to the text around it.
    const begin = chars[start] === " " ? start + 1 : start;
    let end = chars.length;
    if (end > begin && chars[end - 1] === " ") end -= 1;
    if (end <= begin) continue;
    if (piece.href) links.push({ start: begin, end, href: piece.href.trim() });
    if (piece.kind) spans.push({ start: begin, end, kind: piece.kind });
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
  return { text: chars.join(""), links: clamp(links), spans: clamp(spans) };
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

/** Body-model pieces of authored DOM nodes (generated entries excluded by the caller). */
export function domBodyPieces(nodes: Iterable<Node>): BodyPiece[] {
  const pieces: BodyPiece[] = [];
  const walk = (node: Node, inherited?: Omit<BodyPiece, "text">) => {
    if (node.nodeType === Node.TEXT_NODE) {
      pieces.push({ text: node.textContent ?? "", ...inherited });
      return;
    }
    if (!(node instanceof Element)) return;
    const tag = node.localName;
    if (tag === "a" && node.getAttribute("href") && !inherited?.href) {
      pieces.push({
        text: node.textContent ?? "",
        href: node.getAttribute("href") ?? "",
      });
      return;
    }
    if (tag === "br") {
      pieces.push({ text: " " });
      return;
    }
    const kind = SPAN_TAGS[tag];
    if (kind && !inherited?.kind && !inherited?.href) {
      pieces.push({ text: node.textContent ?? "", kind });
      return;
    }
    for (const child of node.childNodes) walk(child, inherited);
    if (/^(?:p|div|li|blockquote)$/u.test(tag)) pieces.push({ text: " " });
  };
  for (const node of nodes) walk(node);
  return pieces;
}

/** FNV-1a 32 over UTF-8 - see the module comment for the exact input. */
export function bodyFingerprint(body: BodyModel, version: number): string {
  const input = `v${version}\u0001${body.text}\u0001${body.links.map((l) => `${l.start}:${l.end}:${l.href}`).join("\u0002")}\u0001${body.spans.map((s) => `${s.start}:${s.end}:${s.kind}`).join("\u0002")}`;
  let hash = 0x811c9dc5;
  for (const byte of new TextEncoder().encode(input)) {
    hash ^= byte;
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, "0");
}
