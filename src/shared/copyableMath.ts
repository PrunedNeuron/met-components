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
 * observe every copy anywhere in the page.
 *
 * `selection.getRangeAt(0)` - NOT `Selection.getComposedRanges()` - is
 * used to resolve the actual Range. A version of this file briefly
 * preferred `getComposedRanges()` instead, based on a real, direct
 * report ("copying still gives Unicode, not LaTeX") that reproduced in
 * Chrome and not Firefox, theorizing that `getRangeAt(0)` was
 * retargeting a selection's containers to the shadow HOST rather than
 * the real nodes inside a shadow root nested in a top-layer <dialog>.
 * That theory did not survive direct testing: built and run against a
 * real selection spanning this exact lightbox structure (a shadow root
 * inside a <dialog> promoted via showModal()) in real, current
 * Chromium, `getRangeAt(0)` resolved correctly to the actual caption
 * body element every time - and `getComposedRanges()`, even when handed
 * the exact (and only) shadow root the selection's real containers live
 * in, returned a StaticRange retargeted to `document.body` instead,
 * which `cloneContents()` then read as "no math in this selection at
 * all" (zero `[data-tex]` descendants, since the real math elements
 * never left the shadow root that clone was scoped outside of) - the
 * EXACT failure mode ("Unicode instead of LaTeX") this was meant to
 * fix, now reproduced BY the fix itself, confirmed directly rather than
 * assumed. Reverted for that reason - a demonstrated regression beats an
 * unverified theory, however well-reasoned the theory read at the time.
 *
 * The original Chrome-specific report (Unicode glyphs copied instead of
 * LaTeX, not reproducing in Firefox) remains real and is not explained
 * by this finding - `getRangeAt(0)` works correctly for every selection
 * shape testable in this environment (a full programmatic
 * selectNodeContents() across the caption body), but a genuine mouse
 * drag, which is what the user actually does, could not be reproduced
 * here at all: Playwright's synthetic mouse events do not reliably
 * create a real selection inside this shadow-DOM-in-top-layer structure
 * (confirmed separately - they land with an empty Selection, a distinct,
 * known Playwright limitation, not a finding about the real browser).
 * If the Chrome-specific gap persists after this revert, it likely lives
 * in exactly the one shape untestable here - a genuine, partial,
 * mid-text-node mouse selection - not in the full-element case this file
 * can actually verify.
 */
export function ensureCopyMathAsTexListener(): void {
  if (copyListenerRegistered) return;
  copyListenerRegistered = true;
  document.addEventListener("copy", (e) => {
    const selection = document.getSelection();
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
