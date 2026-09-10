// Ordered LaTeX-delimiter scan matching the same four delimiter pairs
// both KaTeX's auto-render and MathJax's own findMath are configured
// with (RichCaption.tsx's postProcessWithKatex/postProcessWithMathJax,
// and mathjax/engine.ts's own `inlineMath` option) - $$...$$ and \[...\]
// for display math, $...$ and \(...\) for inline. $$ is listed before a
// bare $ so a display expression is never mis-split into two adjacent
// inline ones.
const MATH_DELIMITER_RE =
  /\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\]|\$[^\n$]+?\$|\\\([\s\S]+?\\\)/g;

/**
 * Every math expression's ORIGINAL source text, in document order,
 * exactly as the author wrote it (delimiters included) - the
 * copy-as-LaTeX mechanism's ground truth. Scans the RAW caption html
 * string (before either engine has replaced anything), so this never
 * depends on what a specific engine's own rendered output happens to
 * preserve.
 */
export function extractMathSources(html: string): string[] {
  return html.match(MATH_DELIMITER_RE) ?? [];
}

/**
 * Tags each of `el`'s rendered math elements (matching `rendererSelector`
 * - ".katex" or "mjx-container", in document order) with its own
 * original source as a `data-tex` attribute, IF AND ONLY IF the count
 * matches exactly what extractMathSources found in the original html.
 * A mismatch means something about this specific caption confused the
 * naive regex differently than the real renderer's own delimiter scanner
 * did (a stray literal "$" inside inline code, for instance) - rather
 * than risk pairing the wrong source to the wrong element, this simply
 * skips tagging entirely for that caption. Copying it then falls back to
 * the browser's own default selection behavior, not silently-wrong
 * LaTeX - a safe degradation, not a regression, since nothing was
 * copyable-as-LaTeX before this feature existed either.
 */
export function tagRenderedMathWithSources(
  el: HTMLElement,
  html: string,
  rendererSelector: string,
): void {
  const sources = extractMathSources(html);
  const rendered = el.querySelectorAll<HTMLElement>(rendererSelector);
  if (sources.length === 0 || sources.length !== rendered.length) return;
  rendered.forEach((node, i) => {
    const source = sources[i];
    if (source) node.setAttribute("data-tex", source);
  });
}

// Chrome (Blink)-only, non-standard extension - not in TS's lib.dom.d.ts.
// See resolveSelection's own comment for why this is what actually fixes
// the Chrome-specific bug: Selection API retargeting collapses
// `document.getSelection()` to a useless point for a real mouse-drag
// selection made inside a shadow root, and this is the one API that
// returns the real, un-retargeted Selection for that shadow root.
declare global {
  interface ShadowRoot {
    getSelection?(): Selection | null;
  }
}

/**
 * Resolves the Selection that actually contains the copied content,
 * preferring one scoped to the innermost shadow root the `copy` event's
 * composed path passes through (Chrome), falling back to
 * `document.getSelection()` (Firefox, and any copy that never touches a
 * shadow root at all).
 *
 * This is THE fix for the long-standing Chrome-only "copies Unicode
 * glyphs, not LaTeX" report (Firefox never had this bug). Confirmed
 * directly with a Playwright-driven real mouse-drag selection (not a
 * programmatic one - see below for why that distinction is exactly what
 * hid this) over a caption inside this project's real shadow-DOM
 * structure: in Chrome, `document.getSelection().getRangeAt(0)` returned
 * a RETARGETED range - both boundary points collapsed onto the shadow
 * HOST's position in the light DOM (`<body>`, offset = the host's own
 * child index), not the real text/math nodes inside the shadow root.
 * This is the Selection API spec's own documented behavior for exposing
 * a shadow-crossing selection through `document`/`Document.getSelection`
 * (encapsulation: a shadow root's internal structure isn't supposed to
 * leak out through the document-level Selection) - Firefox is simply
 * more lenient here and exposes the real internal nodes anyway, which is
 * why this only ever reproduced in Chrome.
 *
 * Critically, the retargeted range - real, non-collapsed selection or
 * not - reports itself as COLLAPSED (both boundary points landed on the
 * exact same host position), so the previous `if (range.collapsed)
 * return` guard silently bailed out on every real mouse-drag selection
 * in Chrome, leaving the browser's own default copy to run - which
 * copies the rendered Unicode text, exactly the reported bug.
 *
 * A prior attempt at this exact fix used `Selection.getComposedRanges()`
 * (the standards-track API meant to solve exactly this) and reverted it
 * after finding it ALSO returned a range retargeted to `document.body`
 * in this Chromium - apparently incomplete in this engine version.
 * `shadowRoot.getSelection()` - Chrome's own older, non-standard
 * extension for exactly this use case - was verified directly instead
 * (same Playwright real-mouse-drag harness): it returns a Selection
 * whose Range has the actual text nodes as its boundary containers, and
 * `cloneContents()` on it correctly finds the tagged `[data-tex]`
 * element. The shadow root to call it on is found by walking the
 * `copy` event's own `composedPath()` (available since it's a composed,
 * bubbling event - see ensureCopyMathAsTexListener's own comment) for
 * the first element carrying a `.shadowRoot`, which is exactly the
 * shadow tree the real selection lives in since the path starts at the
 * actual (real, not retargeted) originating node.
 */
function resolveSelection(e: Event): Selection | null {
  if (typeof e.composedPath === "function") {
    for (const node of e.composedPath()) {
      if (!(node instanceof Element) || !node.shadowRoot) continue;
      const scoped = node.shadowRoot.getSelection?.();
      if (scoped) return scoped;
      break;
    }
  }
  return document.getSelection();
}

let copyListenerRegistered = false;

/**
 * Registers ONE document-level `copy` handler (idempotent - safe to call
 * from every RichCaption/Math mount) that swaps any rendered-math
 * element within the copied selection for its own original LaTeX source
 * text, so pasting a copied caption (or a standalone <met-math>
 * expression) back out gives real, pasteable LaTeX instead of MathJax/
 * KaTeX's rendered HTML or a garbled Unicode approximation of the
 * glyphs. Standard technique for this - the same one KaTeX's own
 * official `copy-tex` contrib module uses (https://katex.org/docs/browser)
 * - generalized here to work for either engine off one shared `data-tex`
 * attribute convention rather than depending on KaTeX's own embedded
 * MathML annotation, since this project's DEFAULT engine is MathJax, not
 * KaTeX (see mathConfig.ts) - MathJax's CHTML output has no equivalent
 * built in.
 *
 * A single bubble-phase listener on `document` - a `copy` event is a
 * composed, bubbling event that reaches `document` from inside any open
 * shadow root (confirmed directly via Playwright against this project's
 * actual shadow-DOM-per-component structure), so this is enough to
 * observe every copy anywhere in the page. See resolveSelection's own
 * comment for how the Selection itself is resolved - NOT simply
 * `document.getSelection()`, which is what previously made this whole
 * mechanism silently no-op on a real Chrome mouse-drag selection.
 */
export function ensureCopyMathAsTexListener(): void {
  if (copyListenerRegistered) return;
  copyListenerRegistered = true;
  document.addEventListener("copy", (e) => {
    const selection = resolveSelection(e);
    if (!selection || selection.isCollapsed || selection.rangeCount === 0) {
      return;
    }
    const range = selection.getRangeAt(0);
    if (range.collapsed) return;
    const fragment = range.cloneContents();
    const mathNodes = fragment.querySelectorAll("[data-tex]");
    if (mathNodes.length === 0) return;
    for (const node of mathNodes) {
      node.replaceWith(
        document.createTextNode(node.getAttribute("data-tex") ?? ""),
      );
    }
    const text = fragment.textContent ?? "";
    if (!text) return;
    // Only overrides the plain-text clipboard payload - rich-text apps
    // (a copy pasted into a word processor, say) still get the browser's
    // normal HTML fallback for everything outside the math, since this
    // never touches "text/html". preventDefault only once there's
    // actually a math node to substitute; an ordinary text-only
    // selection is left to the browser's own default copy behavior
    // entirely, untouched.
    e.clipboardData?.setData("text/plain", text);
    e.preventDefault();
  });
}
