/**
 * Strips HTML markup and decodes entities to produce read-aloud-safe
 * plain text from a possibly-HTML string - built specifically for
 * deriving an `<img alt>` value from `caption`/`title` (see Figure.tsx's
 * alt-text resolution), since a screen reader announces literal
 * markup/tag names as text when raw HTML ends up directly inside an
 * `alt` attribute value, rather than announcing the rendered content.
 *
 * Deliberately much narrower than RichCaption.tsx's sanitize+render
 * pipeline (`sanitizeRichText`/`RichCaption`): `alt` text is read-only
 * prose for assistive tech, so this never needs to preserve any markup
 * at all - only extract the words a screen reader should say, with a
 * word boundary where markup implied one (`<br>`).
 *
 * Security: this is a pure string transform and never hands its input
 * to an HTML parser (`innerHTML`, `DOMParser`, `<template>`, ...). The
 * input is often attribute text read straight off the DOM, and
 * re-parsing that as HTML is exactly what CodeQL's
 * `js/xss-through-dom` ("DOM text reinterpreted as HTML") forbids. The
 * result is plain text: callers must keep putting it through
 * `textContent`, `alt`/`setAttribute`, or an escaper - never `innerHTML`.
 * It is the same approach as the docs compiler's `plainText()` (a mirror
 * of inc/component.php), plus dropping `<script>`/`<style>` bodies.
 */

const NAMED_ENTITIES: Readonly<Record<string, string>> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
};

const ENTITY = /&(?:#([0-9]{1,7})|#[xX]([0-9a-fA-F]{1,6})|([a-zA-Z]+));/g;

function decodeEntities(text: string): string {
  return text.replace(
    ENTITY,
    (match, dec?: string, hex?: string, name?: string) => {
      if (name) return NAMED_ENTITIES[name] ?? match;
      const code = dec
        ? Number.parseInt(dec, 10)
        : Number.parseInt(hex ?? "", 16);
      const valid =
        code > 0 && code <= 0x10ffff && (code < 0xd800 || code > 0xdfff);
      return valid ? String.fromCodePoint(code) : match;
    },
  );
}

export function toPlainText(html: string): string {
  if (!html) return "";

  const text = html
    // Raw-text elements: their body is JS/CSS source, never prose.
    .replace(/<(script|style)\b[^>]*>[\s\S]*?(?:<\/\1\s*>|$)/gi, "")
    // A line break is a word boundary - keep one.
    .replace(/<br\b[^>]*>/gi, " ")
    // Every other tag (and comments) contributes no text of its own.
    .replace(/<!--[\s\S]*?(?:-->|$)/g, "")
    .replace(/<\/?[a-zA-Z][^>]*>/g, "");

  // Entities are decoded last, after all markup is gone, so an encoded
  // `&lt;b&gt;` reads as the literal text "<b>" - the same as the
  // browser's own textContent would give.
  return decodeEntities(text).replace(/\s+/g, " ").trim();
}
