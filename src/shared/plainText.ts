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
 * at all (links, icons, inline formatting) - only extract the words a
 * screen reader should actually say, with sensible word-boundary
 * handling where markup implied one (`<br>`).
 *
 * Implementation note: this project has no existing "extract plain text
 * from HTML" helper to stay consistent with (RichCaption.tsx/
 * useCaptionHtml.ts both build/sanitize HTML, they never reduce it to
 * plain text) - the approach here (a detached, never-appended element +
 * `.textContent`) is the standard DOM-native way to do this, works
 * identically in jsdom (this project's Vitest environment) since
 * `innerHTML`'s HTML-parsing/entity-decoding is part of the DOM API
 * jsdom implements, not something added by attaching to a real document,
 * and needs no separate sanitization pass first: `innerHTML`-inserted
 * `<script>` elements never execute regardless of attachment, and this
 * only ever reads `.textContent` back out, never renders the element.
 */
export function toPlainText(html: string): string {
  if (!html) return "";

  // A <br> is a line break, i.e. a word boundary - collapsing it away to
  // nothing (which is what .textContent alone would do, since it has no
  // concept of layout/line breaks at all) would mash the words on either
  // side of it together with no separator. Handled before parsing, as a
  // literal space, rather than trying to recover it after the fact.
  const withLineBreaks = html.replace(/<br\s*\/?>/gi, " ");

  const el = document.createElement("div");
  // Never appended to `document` - parsed entirely off-screen. The
  // browser's/jsdom's own HTML parser handles nested tags and entity
  // decoding (`&amp;`, `&#39;`, ...) as a side effect of building the
  // element tree; `.textContent` then just concatenates every resulting
  // text node, in document order, regardless of nesting depth.
  el.innerHTML = withLineBreaks;
  // `<script>`/`<style>` content is stored as a text-node child of the
  // element itself, so `.textContent` would otherwise include raw JS/CSS
  // source verbatim in the "plain text" - never something a screen
  // reader should announce as part of the alt text. These never execute
  // either way (see this file's own header comment), this is purely
  // about what ends up in the extracted text.
  for (const scriptOrStyle of el.querySelectorAll("script, style")) {
    scriptOrStyle.remove();
  }
  const text = el.textContent ?? "";

  // Collapses the run of whitespace the <br>-to-space substitution above
  // (or ordinary multi-line/multi-space source HTML) can leave behind,
  // and trims the ends - alt text should read as one clean sentence, not
  // carry incidental source formatting.
  return text.replace(/\s+/g, " ").trim();
}
