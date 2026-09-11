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
 * composed path passes through, falling back to `document.getSelection()`.
 *
 * Chrome (not Firefox) retargets a shadow-crossing selection when exposed
 * through `document.getSelection()`: both boundary points collapse onto
 * the shadow host's position in the light DOM, and the resulting range
 * reports itself as `collapsed` even for a real, non-empty selection -
 * silently defeating a naive `if (range.collapsed) return` guard and
 * falling through to the browser's default copy (rendered Unicode glyphs,
 * not LaTeX). `shadowRoot.getSelection()` - Chrome's own non-standard
 * extension - returns the real, un-retargeted Selection for that root
 * instead. `Selection.getComposedRanges()`, the standards-track
 * alternative, was tried first and rejected: it exhibited the same
 * retargeting bug in the Chromium version this was tested against.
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
 * Registers one idempotent document-level `copy` handler that swaps any
 * rendered-math element within the copied selection for its original
 * LaTeX source, so copying a caption (or a standalone `<met-math>`)
 * pastes back real LaTeX instead of rendered glyphs. The same technique
 * as KaTeX's official `copy-tex` module, generalized to a shared
 * `data-tex` attribute so it works for MathJax too (this project's
 * default engine, with no built-in equivalent).
 *
 * A `copy` event is composed and bubbling, so one listener on `document`
 * observes copies from inside any open shadow root - see
 * `resolveSelection` for how the Selection itself is resolved correctly
 * across that boundary.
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
