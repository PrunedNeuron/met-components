import type { BodyPiece } from "../../src/shared/referenceExtract";

/**
 * DokuWiki body markup -> body-model pieces, as the server reads its parser
 * calls (externallink, emphasis, sub/sup, monospace). Only the subset of
 * wiki syntax reference bodies in the corpus use.
 */
export function wikiPieces(markup: string): BodyPiece[] {
  const pieces: BodyPiece[] = [];
  const pattern =
    /\[\[([^|\]]+)(?:\|([^\]]*))?\]\]|\/\/(.+?)\/\/|\*\*(.+?)\*\*|<sub>(.+?)<\/sub>|<sup>(.+?)<\/sup>|''(.+?)''|(https?:\/\/[^\s\]"<>]+)/gu;
  let last = 0;
  for (const m of markup.matchAll(pattern)) {
    const index = m.index ?? 0;
    if (index > last) pieces.push({ text: markup.slice(last, index) });
    if (m[1] !== undefined) {
      pieces.push({ text: (m[2] ?? m[1]).trim() || m[1], href: m[1].trim() });
    } else if (m[3] !== undefined) pieces.push({ text: m[3], kinds: ["i"] });
    else if (m[4] !== undefined) pieces.push({ text: m[4], kinds: ["b"] });
    else if (m[5] !== undefined) pieces.push({ text: m[5], kinds: ["sub"] });
    else if (m[6] !== undefined) pieces.push({ text: m[6], kinds: ["sup"] });
    else if (m[7] !== undefined) pieces.push({ text: m[7], kinds: ["code"] });
    else if (m[8] !== undefined) pieces.push({ text: m[8], href: m[8] });
    last = index + m[0].length;
  }
  if (last < markup.length) pieces.push({ text: markup.slice(last) });
  return pieces;
}
