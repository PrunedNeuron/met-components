import { decodeHTML } from "entities/decode";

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
 * of inc/component.php), plus dropping `<script>`/`<style>` bodies and
 * decoding the full WHATWG named-entity set (`entities`, the decoder
 * behind htmlparser2/cheerio), so the text matches what the browser's own
 * `textContent` gave before.
 */

// One tag. Quoted attribute values may contain ">" (`<span title="a>b">`).
const ATTRS = String.raw`(?:[^>"']|"[^"]*"|'[^']*')*`;
const RAW_TEXT = /<(script|style)\b[^>]*>[\s\S]*?(?:<\/\1\s*>|$)/gi;
const COMMENT = /<!--[\s\S]*?(?:-->|$)/g;
const LINE_BREAK = new RegExp(`<br\\b${ATTRS}>`, "gi");
const TAG = new RegExp(`</?[a-zA-Z]${ATTRS}>`, "g");

export function toPlainText(html: string): string {
  if (!html) return "";

  const text = html
    // Raw-text elements: their body is JS/CSS source, never prose.
    .replace(RAW_TEXT, "")
    .replace(COMMENT, "")
    // A line break is a word boundary - keep one.
    .replace(LINE_BREAK, " ")
    // Every other tag contributes no text of its own; its content stays.
    .replace(TAG, "");

  // Entities are decoded last, after all markup is gone, so an encoded
  // `&lt;b&gt;` reads as the literal text "<b>" - the same as the
  // browser's own textContent would give.
  return decodeHTML(text).replace(/\s+/g, " ").trim();
}
