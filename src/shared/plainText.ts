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

  // Parse in an isolated document and walk text nodes, rather than writing
  // untrusted input through `innerHTML`.
  const doc = new DOMParser().parseFromString(html, "text/html");
  const parts: string[] = [];

  const walk = (node: Node): void => {
    if (node.nodeType === Node.TEXT_NODE) {
      parts.push(node.textContent ?? "");
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return;

    const element = node as Element;
    const tag = element.localName.toLowerCase();

    // Preserve line-break semantics as word boundaries.
    if (tag === "br") {
      parts.push(" ");
      return;
    }

    // Exclude non-readable source text from output.
    if (tag === "script" || tag === "style") {
      return;
    }

    for (const child of Array.from(element.childNodes)) {
      walk(child);
    }
  };

  for (const child of Array.from(doc.body.childNodes)) {
    walk(child);
  }

  // Collapse incidental formatting whitespace to clean prose.
  return parts.join("").replace(/\s+/g, " ").trim();
}
