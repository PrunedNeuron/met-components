import { decodeHTML } from "entities/decode";
import { findDelimitedMath } from "./mathDelimiters.mjs";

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

/** Index just past the `>` closing a tag opened at `start`, honouring quotes. */
function tagEnd(html: string, start: number): number {
  let quote = "";
  for (let i = start; i < html.length; i++) {
    const ch = html[i];
    if (quote) {
      if (ch === quote) quote = "";
    } else if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (ch === ">") {
      return i + 1;
    }
  }
  return html.length;
}

const isLetter = (ch: string | undefined): boolean =>
  ch !== undefined && /[a-zA-Z]/.test(ch);

/** Lower-cased name of the tag opening at `start` (just past `<` or `</`). */
function tagName(html: string, start: number): string {
  let end = start;
  while (end < html.length && /[a-zA-Z0-9-]/.test(html[end] ?? "")) end++;
  return html.slice(start, end).toLowerCase();
}

/**
 * One left-to-right pass, the way the HTML tokenizer reads markup: text is
 * copied, tags and comments are skipped, `<br>` leaves a space, and a
 * `<script>`/`<style>` body (JS/CSS source, never prose) is skipped whole.
 * A `<` that does not start a tag stays as text, as it does in HTML.
 */
function stripMarkup(html: string): string {
  if (!html.includes("<")) return html;
  // An unescaped comparison in TeX (e.g. $x<y$) is not an HTML tag.
  // Only accept matches starting outside markup, never inside an attribute.
  const ends = new Map(findDelimitedMath(html).map((m) => [m.start, m.end]));
  let out = "";
  let i = 0;
  while (i < html.length) {
    const end = ends.get(i);
    if (end !== undefined) {
      out += html.slice(i, end);
      i = end;
      continue;
    }
    const ch = html[i] as string;
    if (ch !== "<") {
      out += ch;
      i++;
      continue;
    }
    if (html.startsWith("<!--", i)) {
      const close = html.indexOf("-->", i + 4);
      i = close === -1 ? html.length : close + 3;
      continue;
    }
    const closing = html[i + 1] === "/";
    const nameStart = i + (closing ? 2 : 1);
    if (closing && html[nameStart] === ">") {
      i = nameStart + 1; // `</>` is dropped, as the HTML parser does
      continue;
    }
    if (!isLetter(html[nameStart])) {
      out += ch;
      i++;
      continue;
    }
    const name = tagName(html, nameStart);
    i = tagEnd(html, nameStart);
    if (name === "br") {
      out += " ";
    } else if (!closing && (name === "script" || name === "style")) {
      const close = html.toLowerCase().indexOf(`</${name}`, i);
      i = close === -1 ? html.length : tagEnd(html, close);
    }
  }
  return out;
}

export function toPlainText(html: string): string {
  if (!html) return "";
  // Entities are decoded last, after all markup is gone, so an encoded
  // `&lt;b&gt;` reads as the literal text "<b>" - the same as the
  // browser's own textContent would give.
  return decodeHTML(stripMarkup(html)).replace(/\s+/g, " ").trim();
}
